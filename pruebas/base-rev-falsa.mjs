// ORDEN 1-226 (r4m): DOS BASES CON LA SEMANTICA DE LA sim-010 PARA LAS PRUEBAS DE CONCURRENCIA, con la MISMA interfaz de supabase-js
// que usa el cliente (from(t).select(c).eq(…).maybeSingle() · update(b).eq(…).select(c) · insert(b).select(c)):
//   · baseRevFalsa(): un doble en memoria. session_drawings y session_chart_config con rev (DEFAULT 0; alta → 1; UPDATE → +1;
//     updated_at del servidor; lo que mande el cliente en rev o updated_at no cuenta) y sus claves unicas (23505). sim_sessions,
//     sin nada especial. Que replica la base de verdad lo mide pruebas/sim-010-doble.mjs contra PostgreSQL con la sim-010.
//   · basePg(): PostgreSQL 17 desechable con el montaje de produccion + sim-004b…010 (pruebas/montaje-v1.mjs), y un psql
//     persistente por cliente como authenticated (la RLS, los permisos y el disparador de verdad).
// Las dos aceptan `retraso(fase, op)`: una promesa ANTES de llegar a la base (fase 'ida') y otra con la respuesta ya calculada
// ('vuelta'): asi las pruebas fabrican lecturas retenidas, respuestas tardias y escrituras que se cruzan. La operacion se aplica en
// la base de una vez, entre las dos (como una peticion de PostgREST: una transaccion).
import { spawn } from 'node:child_process'
import { readFileSync } from 'node:fs'
import path from 'node:path'

export const UNICAS = { session_drawings: ['session_id', 'pair'], session_chart_config: ['session_id'], sim_sessions: ['id'] }
export const CON_REV = new Set(['session_drawings', 'session_chart_config'])
const copia = x => x === undefined ? undefined : structuredClone(x)
const proyecta = (f, cols) => { if (!cols || cols === '*') return copia(f); const o = {}; for (const c of cols.split(',').map(x => x.trim())) o[c] = copia(f[c] ?? null); return o }

// el constructor de consultas comun: recoge la operacion y la entrega a `ejecuta(op)` (→ promesa de { data, error })
function cliente(ejecuta, marca = null) {
  return {
    from(tabla) {
      const op = { tabla, tipo: 'select', filtros: [], cuerpo: null, cols: null, modo: null, marca }
      const q = {
        select(c = '*') { if (op.tipo === 'select') op.cols = c; else op.devuelve = c; return q },
        update(b) { op.tipo = 'update'; op.cuerpo = copia(b); return q },
        insert(b) { op.tipo = 'insert'; op.cuerpo = copia(b); return q },
        eq(c, v) { op.filtros.push([c, v]); return q },
        maybeSingle() { op.modo = 'maybe'; return q },
        order() { return q }, limit() { return q }, setHeader() { return q },
        then(ok, ko) { return ejecuta(op).then(ok, ko) },
      }
      return q
    },
  }
}

export function baseRevFalsa({ retraso = async () => {} } = {}) {
  const filas = new Map()      // tabla → array
  let reloj = Date.parse('2026-11-06T08:00:00.000Z')
  const de = t => { if (!filas.has(t)) filas.set(t, []); return filas.get(t) }
  const log = []
  function aplica(op) {
    const fs = de(op.tabla), casa = f => op.filtros.every(([c, v]) => f[c] != null && String(f[c]) === String(v))
    if (CON_REV.has(op.tabla)) for (const f of fs) f.rev ??= 0
    if (op.tipo === 'select') {
      const r = fs.filter(casa).map(f => proyecta(f, op.cols))
      if (op.modo === 'maybe') return r.length <= 1 ? { data: r[0] ?? null, error: null } : { data: null, error: { code: 'PGRST116' } }
      return { data: r, error: null }
    }
    if (op.tipo === 'insert') {
      const n = { ...copia(op.cuerpo) }
      const u = UNICAS[op.tabla]
      if (u && fs.some(f => u.every(c => String(f[c]) === String(n[c])))) return { data: null, error: { code: '23505', message: 'duplicate key value violates unique constraint' } }
      if (CON_REV.has(op.tabla)) { n.rev = 1; n.updated_at = new Date(++reloj).toISOString() }
      fs.push(n)
      return { data: op.devuelve ? [proyecta(n, op.devuelve)] : null, error: null }
    }
    const sel = fs.filter(casa)
    for (const f of sel) {
      const rev = f.rev
      Object.assign(f, copia(op.cuerpo))
      if (CON_REV.has(op.tabla)) { f.rev = rev + 1; f.updated_at = new Date(++reloj).toISOString() }
    }
    return { data: op.devuelve ? sel.map(f => proyecta(f, op.devuelve)) : null, error: null }
  }
  const ejecuta = async op => {
    // un fallo de red (inyectado por la prueba en retraso): como supabase-js, { error } y nada llega a la base
    try { await retraso('ida', op) } catch (e) { const r = { data: null, error: { code: '', message: String(e?.message ?? e) } }; log.push({ op: copia(op), r, t: globalThis.__ahoraV?.(), fallo: true }); return r }
    const r = aplica(op)
    log.push({ op: copia(op), r: copia(r), t: globalThis.__ahoraV?.() })
    await retraso('vuelta', op, r)
    return copia(r)
  }
  // supabaseDe(marca): el mismo cliente, con las peticiones marcadas (p. ej. la pestaña), para los retrasos
  return { supabase: cliente(ejecuta), supabaseDe: m => cliente(ejecuta, m), filas: t => de(t), pon: (t, f) => de(t).push(copia(f)), log, aplica }
}

// ── PostgreSQL ────────────────────────────────────────────────────────────────────────────────────────────────────────────────
const L = v => (v == null ? 'NULL' : `'${(typeof v === 'object' ? JSON.stringify(v) : String(v)).replace(/'/g, "''")}'`)
const COL = /^[a-z_]+$/
const comoValor = (tabla, c, v) => tabla === 'session_chart_config' && c === 'config' ? `${L(v)}::jsonb` : L(v)
// la operacion como SQL que devuelve un texto JSON (y nunca falla: el error, con su SQLSTATE, va dentro; ensayo.ejecuta)
export function sqlDe(op) {
  if (!COL.test(op.tabla)) throw new Error('tabla rara ' + op.tabla)
  const donde = op.filtros.length ? ' where ' + op.filtros.map(([c, v]) => { if (!COL.test(c)) throw new Error('columna rara ' + c); return `${c}::text = ${L(v)}` }).join(' and ') : ''
  const cols = x => (x && x !== '*' ? x.split(',').map(s => s.trim()) : null)
  const json = (fuente, c) => c ? `json_build_object(${c.map(k => `'${k}', ${fuente}.${k}`).join(', ')})` : `row_to_json(${fuente})`
  if (op.tipo === 'select') {
    const c = cols(op.cols)
    return `select coalesce(json_agg(${json('x', c)}), '[]')::text from public.${op.tabla} x${donde}`
  }
  if (op.tipo === 'insert') {
    const ks = Object.keys(op.cuerpo); ks.forEach(k => { if (!COL.test(k)) throw new Error('columna rara ' + k) })
    return `with x as (insert into public.${op.tabla} (${ks.join(', ')}) values (${ks.map(k => comoValor(op.tabla, k, op.cuerpo[k])).join(', ')}) returning *) select coalesce(json_agg(${json('x', cols(op.devuelve))}), '[]')::text from x`
  }
  const ks = Object.keys(op.cuerpo); ks.forEach(k => { if (!COL.test(k)) throw new Error('columna rara ' + k) })
  return `with x as (update public.${op.tabla} set ${ks.map(k => `${k} = ${comoValor(op.tabla, k, op.cuerpo[k])}`).join(', ')}${donde} returning *) select coalesce(json_agg(${json('x', cols(op.devuelve))}), '[]')::text from x`
}
// la respuesta como la da supabase-js
function forma(op, texto) {
  const j = JSON.parse(texto)
  if (j && !Array.isArray(j) && j.error) return { data: null, error: j.error }
  if (op.tipo === 'select') return op.modo === 'maybe' ? (j.length <= 1 ? { data: j[0] ?? null, error: null } : { data: null, error: { code: 'PGRST116' } }) : { data: j, error: null }
  return { data: op.devuelve ? j : null, error: null }
}
export const AYUDA_SQL = `create schema if not exists ensayo;
create or replace function ensayo.ejecuta(q text) returns text language plpgsql security invoker as $f$
declare r text;
begin
  execute q into r;
  return r;
exception when others then
  return json_build_object('error', json_build_object('code', SQLSTATE, 'message', SQLERRM))::text;
end $f$;
grant usage on schema ensayo to authenticated, anon, service_role;
grant execute on function ensayo.ejecuta(text) to authenticated, anon, service_role;`

// un psql persistente como `rol` con el sub del JWT (una conexion por cliente, como un navegador)
export function psqlPersistente({ dir, puerto, db, usuario = 'apiprueba', rol = 'authenticated', sub }) {
  const BIN = '/opt/homebrew/opt/postgresql@17/bin'
  const h = spawn(path.join(BIN, 'psql'), ['-h', dir, '-p', String(puerto), '-U', usuario, '-X', '-q', '-tA', '-d', db], { env: { PATH: process.env.PATH, LC_ALL: 'en_US.UTF-8', LANG: 'en_US.UTF-8' } })
  let buf = '', err = '', n = 0
  const esperan = new Map()
  h.stdout.on('data', d => {
    buf += d
    let i
    while ((i = buf.indexOf('\n')) >= 0) {
      const linea = buf.slice(0, i); buf = buf.slice(i + 1)
      const m = /^@@FIN (\d+)$/.exec(linea)
      if (m) { const e = esperan.get(Number(m[1])); esperan.delete(Number(m[1])); e?.resolve(e.ultima) } else for (const e of esperan.values()) { e.ultima = linea; break }
    }
  })
  h.stderr.on('data', d => { err += d })
  h.stdin.write(`set role ${rol};\nselect set_config('request.jwt.claim.sub', ${L(sub ?? '')}, false) \\g /dev/null\n`)
  const pide = sql => new Promise((resolve, reject) => {
    const k = ++n; esperan.set(k, { resolve, reject, ultima: null })
    h.stdin.write(`select ensayo.ejecuta(${L(sql)});\n\\echo @@FIN ${k}\n`)
  })
  return { pide, cierra: () => { try { h.stdin.end() } catch {} ; try { h.kill() } catch {} }, err: () => err }
}

// un cliente supabase sobre un psql persistente; `real` cuenta las peticiones en vuelo hacia la base (para el reloj virtual)
export function clientePg(psql, { retraso = async () => {}, real = { n: 0 }, marca = null } = {}) {
  const log = []
  const ejecuta = async op => {
    await retraso('ida', op)
    real.n++
    let r
    try { r = forma(op, await psql.pide(sqlDe(op))) } finally { real.n-- }
    log.push({ op: copia(op), r: copia(r) })
    await retraso('vuelta', op, r)
    return r
  }
  return { supabase: cliente(ejecuta, marca), log }
}

// el montaje de PostgreSQL con la sim-010 (sin bloques: el contenido, no el ritual del contexto, que prueba pruebas/sim-010.mjs)
export async function montaPgSim010({ REPO, sesiones = [], alumnos = [] }) {
  const { montajeV1, conUidDelMontaje, deEnsayoV15 } = await import('./montaje-v1.mjs')
  const CCv = await import('./contexto-v15.mjs')
  const m = montajeV1()
  m.arranca()
  const db = 'gen10'
  m.base(db)
  const uno = q => m.uno(db, q)
  uno(`grant select on auth.users to pgx; grant usage on schema storage to pgx; grant select on all tables in schema storage to pgx;
    do $r$ begin if not exists (select 1 from pg_roles where rolname = 'apiprueba') then create role apiprueba login noinherit; end if; end $r$; grant authenticated, anon, service_role to apiprueba`)
  const err1 = r => (r.err || '').split('\n').find(l => /ERROR/.test(l)) ?? r.err
  const a4 = m.comoEjecutor(db, conUidDelMontaje(readFileSync(path.join(REPO, 'sql/sim-004b-contrato-v1.sql'), 'utf8')))
  if (!a4.ok) throw new Error('sim-004b: ' + err1(a4))
  for (const f of ['sql/sim-005-progreso-monotono.sql', 'sql/sim-006-tope-de-pasos.sql', 'sql/sim-007-cierre-v0-sin-v1.sql', 'sql/sim-008-v1-cerradas-y-mantenimiento.sql', 'sql/sim-009-avanzar-fase-v0.sql', 'sql/sim-010-rev-servidor.sql']) {
    const r = m.comoEjecutor(db, deEnsayoV15(readFileSync(path.join(REPO, f), 'utf8')))
    if (!r.ok) throw new Error(`${f}: ${err1(r)}`)
  }
  uno(AYUDA_SQL)   // la ayuda del ensayo (no es de la base de produccion): ensayo.ejecuta, INVOKER
  for (const a of alumnos) m.alumno(db, a)
  // una sesion de practica de la alumna, sin el tope de sesiones de su plan (el montaje crea muchas: los disparadores de usuario de
  // sim_sessions se apagan SOLO para ese INSERT de preparacion)
  const sesion = (id, user_id) => uno(`alter table public.sim_sessions disable trigger user; insert into public.sim_sessions (id, user_id, name, pair, timeframe, date_from, date_to, capital, balance, status) values (${L(id)}, ${L(user_id)}, 'Practica', 'EURUSD', 'H1', '2026-01-01', '2026-02-01', 10000, 10000, 'active'); alter table public.sim_sessions enable trigger user`)
  return { m, db, uno, sesion, conecta: sub => psqlPersistente({ dir: m.pg.dir, puerto: m.pg.puerto, db, sub }), cierra: () => m.cierra() }
}
