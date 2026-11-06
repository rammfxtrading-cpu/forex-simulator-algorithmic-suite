/**
 * sim-009 · EL PASE DE FASE DE UN RETO v0 EN UNA TRANSACCION (sim_avanzar_fase_v0) · orden 1-205 (D07 / PSIMM11-03)
 * PostgreSQL 17 desechable: montaje-v1 + sim-004b (lo de produccion) + sim-005 → 006 → 007 → 008 (sin sus bloques, como la
 * herramienta en la rama: el orden del corte), y la sim-009 ENTERA con la canonica v15 y la huella del montaje. Datos inventados.
 * La API llama a la funcion con supabaseAdmin: aqui, un rol de LOGIN que no es el dueño (como authenticator de PostgREST) con
 * SET ROLE service_role; y authenticated/anon para los permisos.
 *   0 tal cual: S009-HUECO; con otra huella, S009-CC
 *   1 ROJO PREVIO: sin sim-009 la funcion no existe (la API de hoy no puede pasar de fase por ella)
 *   2 aplicar: FIN; huella exacta; la ficha (SECURITY DEFINER, search_path vacio, EXECUTE solo service_role)
 *   3 permisos: authenticated y anon NO pueden ejecutarla (y nada cambia); service_role si
 *   4 camino normal: madre passed_phase (saldo y hora nuevos) y UNA hija con lo que arma la API
 *   5 CAS que no casa (rev_saldo, saldo) → saldo_cambiado y NADA cambia; cerrada sin hija → cerrada; status NULL = activa
 *   6 respuesta perdida + reintento → ya_avanzada, la MISMA hija; con la madre ya pasada y un CAS que no casa, tampoco crea otra
 *   7 dos llamadas a la vez (dos conexiones) → la segunda espera a la primera y devuelve la misma hija: UNA hija
 *   8 la fila de la hija: lista cerrada de claves, colgada de la madre y de su alumna; una sesion v1: error y nada cambia
 *   9 mutantes (en copias): sin el CAS, el oraculo 5 lo ve; sin el FOR UPDATE, el oraculo 7 lo ve (dos hijas)
 *  10 reejecutar; otra definicion (S009-01); vuelta atras (huella de partida, la funcion fuera) y reejecutarla
 */
import { readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { spawn, spawnSync } from 'node:child_process'
import { titulo, ver, oraculo, fin, REPO } from './lib.mjs'
import { hayPostgres, BIN } from './pg-ensayo.mjs'
import { montajeV1, L, conUidDelMontaje, deEnsayoV15 } from './montaje-v1.mjs'
import { migracion, vuelta, CUERPO, FIRMA, FICHEROS } from './genera-sim-009.mjs'
import * as CCv from './contexto-v15.mjs'
const CC = CCv.CC
titulo('los .sql son los que genera pruebas/genera-sim-009.mjs; la canonica v15')
for (const [f, t] of [[FICHEROS.migracion, migracion], [FICHEROS.vuelta, vuelta]])
  oraculo('S9', `${f}: identico al generado`, (() => { try { return readFileSync(path.join(REPO, f), 'utf8') === t } catch { return false } })())
{
  const c9 = CC.comprueba(migracion), cv = CC.comprueba(vuelta)
  oraculo('S9', 'dos bloques v15 tal cual y ORIGEN antes de cada escritura (3 y 1); los tres ⟦HUECO s-contexto v15⟧', c9.ok && c9.n === 2 && c9.origenes === 3 && cv.ok && cv.n === 2 && cv.origenes === 1 && CCv.conHuecos(migracion) && CCv.conHuecos(vuelta), JSON.stringify([c9, cv]))
}
if (!hayPostgres()) { ver('PostgreSQL 17 local: NO hay', false); fin() }
const lee = f => { try { return readFileSync(path.join(REPO, f), 'utf8') } catch { return null } }
const S9 = lee(FICHEROS.migracion), V9 = lee(FICHEROS.vuelta)
// sin los .sql (el codigo de antes de la orden 1-205), no hay migracion que ensayar: rojo y fuera
if (!oraculo('S9', 'la sim-009 y su vuelta estan en sql/', S9 != null && V9 != null, `${FICHEROS.migracion}: ${S9 != null} · ${FICHEROS.vuelta}: ${V9 != null}`)) fin()
const S4B = conUidDelMontaje(readFileSync(path.join(REPO, 'sql/sim-004b-contrato-v1.sql'), 'utf8'))
const ANTES = ['sql/sim-005-progreso-monotono.sql', 'sql/sim-006-tope-de-pasos.sql', 'sql/sim-007-cierre-v0-sin-v1.sql', 'sql/sim-008-v1-cerradas-y-mantenimiento.sql']
const u = k => `00000000-0000-4000-8000-${String(k).padStart(12, '0')}`
const A = u(1), B = u(2)
const M = { normal: u(101), cas: u(102), cerrada: u(103), nula: u(104), carrera: u(105), claves: u(106), v1: u(107), mutcas: u(108), mutlock: u(109), perm: u(110), nula2: u(111) }
const m = montajeV1()
const err1 = r => (r.err || '').split('\n').find(l => /ERROR/.test(l)) ?? r.err
const SP = 'set search_path = pg_catalog, pg_temp;\n'
const mideT = (q, db) => { const r = m.comoEjecutor(db, SP + q); if (!r.ok) throw new Error('medir la huella: ' + r.err.slice(0, 300)); return r.out }
const huella = d => CCv.huella(mideT, d)
const copia = (de, db) => { const r = m.pg.psql(`create database ${db} template ${de}`, 'postgres'); if (!r.ok) throw new Error(`copia ${db}: ${r.err}`); return db }
// como PostgREST: el rol de LOGIN apiprueba (no dueño) y SET ROLE <rol>
const ARGS_PSQL = db => ['-h', m.pg.dir, '-p', m.pg.puerto, '-U', 'apiprueba', '-X', '-q', '-tA', '-v', 'ON_ERROR_STOP=1', '-d', db]
const ENV = { PATH: process.env.PATH, LC_ALL: 'en_US.UTF-8', LANG: 'en_US.UTF-8' }
let nf = 0
const fichero = (rol, q) => { const f = path.join(m.pg.dir, `api${++nf}.sql`); writeFileSync(f, `begin; set local role ${rol};\n${q}\ncommit;`); return f }
const comoApi = (db, q, rol = 'service_role') => {
  const r = spawnSync(path.join(BIN, 'psql'), [...ARGS_PSQL(db), '-f', fichero(rol, q)], { encoding: 'utf8', env: ENV })
  return { ok: r.status === 0, out: (r.stdout || '').trim(), err: (r.stderr || '').trim() }
}
const comoApiAsync = (db, q, rol = 'service_role') => new Promise(res => {
  const h = spawn(path.join(BIN, 'psql'), [...ARGS_PSQL(db), '-f', fichero(rol, q)], { env: ENV })
  let out = '', err = ''; h.stdout.on('data', d => { out += d }); h.stderr.on('data', d => { err += d })
  h.on('exit', c => res({ ok: c === 0, out: out.trim(), err: err.trim(), fin: Date.now() }))
})
// la hija tal cual la arma advance.js (nextPayload)
const hija = (madre, extra = {}) => ({ user_id: A, name: 'Reto · Fase 2', pair: 'EURUSD', timeframe: 'H1', date_from: '2026-01-01', date_to: '2026-07-01', capital: 100000, balance: 100000,
  status: 'active', challenge_type: '2F', challenge_phase: 2, challenge_parent_id: madre, last_timestamp: 3000, ...extra })
const llamada = (madre, { rev = 0, leido = '110000', nuevo = 110000, ts = 3000, h = hija(madre) } = {}) =>
  `select public.sim_avanzar_fase_v0(${L(madre)}::uuid, ${rev}::bigint, ${L(leido)}::numeric, ${nuevo}::numeric, ${ts}::bigint, ${L(JSON.stringify(h))}::jsonb)::text;`
const avanza = (db, madre, o, rol) => { const r = comoApi(db, llamada(madre, o), rol); return { ...r, j: r.ok ? JSON.parse(r.out.split('\n').at(-1)) : null } }
// la foto de una madre y sus hijas
const foto = (d, madre) => m.uno(d, `select coalesce(string_agg(x, ' | ' order by x), '-') from (
  select 'm ' || coalesce(status, 'NULL') || ' ' || balance::text || ' ' || coalesce(last_timestamp::text, '-') || ' rev ' || rev_saldo x from public.sim_sessions where id = ${L(madre)}
  union all select 'h ' || id || ' ' || status || ' fase ' || challenge_phase || ' ' || balance::text || ' ' || last_timestamp from public.sim_sessions where challenge_parent_id = ${L(madre)}) z`)
const hijas = (d, madre) => Number(m.uno(d, `select count(*) from public.sim_sessions where challenge_parent_id = ${L(madre)}`))
const madreEn = (d, madre, campos = 'status') => m.uno(d, `select ${campos} from public.sim_sessions where id = ${L(madre)}`)
// una madre: reto 2F en fase 1, saldo 110000 (rev_saldo 0 lo pone el disparador)
const ponMadre = (d, id, { status = 'active', motor = 0 } = {}) => m.uno(d, motor === 1
  ? `alter table public.sim_sessions disable trigger user; insert into public.sim_sessions (id, user_id, name, pair, timeframe, date_from, date_to, capital, balance, status, challenge_type, challenge_phase, last_timestamp, motor_version, creada_por_rpc, estado, mercado, epoca, version)
       values (${L(id)}, ${L(A)}, 'Reto v1', 'EURUSD', 'H1', '2026-01-01', '2026-07-01', 100000, 110000, 'active', '2F', 1, 2000, 1, true, '{}'::jsonb, '{}'::jsonb, 1, 1); alter table public.sim_sessions enable trigger user`
  : `insert into public.sim_sessions (id, user_id, name, pair, timeframe, date_from, date_to, capital, balance, status, challenge_type, challenge_phase, last_timestamp)
       values (${L(id)}, ${L(A)}, 'Reto', 'EURUSD', 'H1', '2026-01-01', '2026-07-01', 100000, 110000, ${status == null ? 'NULL' : L(status)}, '2F', 1, 2000)`)
// el cuerpo con un cambio (para los mutantes), instalado con la misma firma y atributos
const instala = (d, cuerpo) => m.comoEjecutor(d, `create or replace function ${FIRMA.replace(/\(.*$/, '')}(p_session_id uuid, p_rev_saldo bigint, p_balance_leido numeric, p_balance numeric, p_last_timestamp bigint, p_hija jsonb)
  returns jsonb language plpgsql volatile security definer set search_path = '' as $mut$${cuerpo}$mut$;`)
try {
  m.arranca()
  const P0 = 'p9o'
  m.base(P0)
  m.uno(P0, `grant select on auth.users to pgx; grant usage on schema storage to pgx; grant select on all tables in schema storage to pgx;
    do $r$ begin if not exists (select 1 from pg_roles where rolname = 'apiprueba') then create role apiprueba login noinherit; end if; end $r$; grant authenticated, anon, service_role to apiprueba`)
  const a4 = m.comoEjecutor(P0, S4B)
  ver('control: sim-004b aplicada en el montaje', a4.ok, err1(a4))
  for (const f of ANTES) {
    const r = m.comoEjecutor(P0, deEnsayoV15(readFileSync(path.join(REPO, f), 'utf8')))
    ver(`control: ${path.basename(f)} aplicada (sin bloques; el orden del corte 005 → 006 → 007 → 008)`, r.ok, err1(r))
  }
  ver('control: lo de sim-005..008 esta (progreso monotono, tope de pasos, sim_v1_cerrada, sim_mantenimiento)',
    m.uno(P0, `select count(*) from pg_proc where proname in ('sim_sessions_progreso_monotono', 'sim_v1_cerrada', 'sim_mantenimiento') and pronamespace = 'public'::regnamespace`) === '3'
    && m.uno(P0, `select count(*) from pg_attribute where attrelid = 'public.sim_alumnos'::regclass and attname = 'pasos_en_ventana'`) === '1')
  m.alumno(P0, A, { plan: 'extra' }); m.alumno(P0, B)   // 'extra': 12 sesiones raiz (las madres de prueba son 10)
  for (const [k, id] of Object.entries(M)) ponMadre(P0, id, { status: k === 'cerrada' ? 'failed_dd_total' : k === 'nula' ? null : 'active', motor: k === 'v1' ? 1 : 0 })
  ver('control: las madres de prueba, en fase 1, con saldo 110000 y rev_saldo 0', m.uno(P0, `select count(*) from public.sim_sessions where balance = 110000 and rev_saldo = 0 and challenge_phase = 1`) === String(Object.keys(M).length))
  const d = copia(P0, 'p9'), dd = copia(P0, 'p9d'), dc = copia(P0, 'p9c'), dr = copia(P0, 'p9r'), dm = copia(P0, 'p9m')

  // la huella: partida aqui; destino en otra copia con la migracion sin bloques
  const partidaRef = huella(dd)
  const rd = m.comoEjecutor(dd, CCv.sinBloques(S9))
  if (!rd.ok) throw new Error('destino sin bloques: ' + err1(rd))
  const REF = { partida: partidaRef, destino: huella(dd) }
  const H = {}
  for (const db of [d, dc, dm]) { const p = huella(db); H[db] = { partida: p, destino: CCv.trasladaDestino(p, REF) } }
  const cambia = CCv.cambiaEntre(REF.partida, REF.destino)
  console.log(`  cambia (montaje): ${JSON.stringify(cambia)}`)
  oraculo('S9', 'en el montaje, la sim-009 cambia SOLO su funcion (y «dependencias», si el catalogo la cuenta)',
    cambia.includes(`fn:${FIRMA}`) && cambia.every(k => k === `fn:${FIRMA}` || k === 'dependencias'), JSON.stringify(cambia))

  titulo('0 · tal cual y con otra huella: PARA')
  const r0 = m.comoEjecutor(d, S9)
  oraculo('S9', 'tal cual: ERROR S009-HUECO', !r0.ok && /S009-HUECO: /.test(r0.err), err1(r0))
  const mala = { partida: { ...H[d].partida, 'rel:public.no_existe': '0'.repeat(32) }, destino: { ...H[d].destino, 'rel:public.no_existe': '0'.repeat(32) } }
  const rc = m.comoEjecutor(d, CCv.rellena(S9, mala))
  ver('control: con una huella que no es la de la base, S009-CC', !rc.ok && /S009-CC: .*OTRA en: rel:public\.no_existe/.test(rc.err), err1(rc))

  titulo('1 · ROJO PREVIO: sin sim-009 no hay transaccion de la base para el pase de fase')
  const p1 = avanza(dr, M.normal)
  ver('ROJO PREVIO: sin sim-009, sim_avanzar_fase_v0 no existe (el pase de fase de hoy son dos escrituras sueltas)', !p1.ok && /function public\.sim_avanzar_fase_v0.* does not exist/.test(p1.err), err1(p1))

  titulo('2 · aplicar')
  const r2 = m.comoEjecutor(d, CCv.rellena(S9, H[d]))
  oraculo('S9', 'se aplica: «FIN | sim-009 aplicada…»', r2.ok && /FIN\|sim-009 aplicada/.test(r2.out.split('\n').at(-1).replace(/ \| /, '|')), r2.ok ? r2.out.split('\n').join(' / ') : err1(r2))
  oraculo('S9', 'la base queda EXACTAMENTE en la huella de destino', CCv.cambiaEntre(huella(d), H[d].destino).length === 0, CCv.cambiaEntre(huella(d), H[d].destino).join(', '))
  const ficha = m.uno(d, `select concat_ws('|', p.proowner::regrole::text, p.prosecdef::text, p.provolatile::text, array_to_string(p.proconfig, ','), array_to_string(p.proargnames, ','), (p.prosrc = ${L(CUERPO)})::text,
      has_function_privilege('anon', p.oid, 'EXECUTE')::text || has_function_privilege('authenticated', p.oid, 'EXECUTE')::text || has_function_privilege('service_role', p.oid, 'EXECUTE')::text || has_function_privilege('public', p.oid, 'EXECUTE')::text)
    from pg_proc p where p.oid = ${L(FIRMA)}::regprocedure`)
  oraculo('S9', 'la ficha: dueño el ejecutor, SECURITY DEFINER, VOLATILE, search_path vacio, sus argumentos, su cuerpo; EXECUTE solo service_role (ni anon, ni authenticated, ni PUBLIC)',
    ficha === 'pgx|true|v|search_path=""|p_session_id,p_rev_saldo,p_balance_leido,p_balance,p_last_timestamp,p_hija|true|falsefalsetruefalse', ficha)

  titulo('3 · permisos: authenticated y anon no; service_role si')
  const f3 = foto(d, M.perm)
  const au = avanza(d, M.perm, {}, 'authenticated'), an = avanza(d, M.perm, {}, 'anon')
  oraculo('S9', 'authenticated y anon: «permission denied» y nada cambia', !au.ok && /permission denied for function sim_avanzar_fase_v0/.test(au.err) && !an.ok && /permission denied for function sim_avanzar_fase_v0/.test(an.err) && foto(d, M.perm) === f3, err1(au) + ' · ' + err1(an))
  const sr = avanza(d, M.perm)
  oraculo('S9', 'service_role (la API con supabaseAdmin): la ejecuta', sr.ok && sr.j?.resultado === 'avanzada', sr.ok ? sr.out : err1(sr))

  titulo('4 · camino normal')
  const r4 = avanza(d, M.normal, { nuevo: 110250.5, ts: 3000 })
  const h4 = r4.j?.next_session
  oraculo('S9', '«avanzada»: la madre passed_phase con el saldo y la hora nuevos; UNA hija en fase 2, activa, con el capital, colgada de la madre, de la alumna, nacida en la hora del cierre',
    r4.ok && r4.j.resultado === 'avanzada' && madreEn(d, M.normal, `status || ' ' || balance::text || ' ' || last_timestamp`) === 'passed_phase 110250.5 3000' && hijas(d, M.normal) === 1
    && h4?.challenge_parent_id === M.normal && h4?.user_id === A && h4?.challenge_phase === 2 && h4?.status === 'active' && Number(h4?.balance) === 100000 && Number(h4?.capital) === 100000
    && h4?.last_timestamp === 3000 && h4?.name === 'Reto · Fase 2' && h4?.date_from === '2026-01-01' && h4?.motor_version === 0
    && m.uno(d, `select id from public.sim_sessions where challenge_parent_id = ${L(M.normal)}`) === h4?.id,
    r4.ok ? `${foto(d, M.normal)}` : err1(r4))
  oraculo('S9', 'la respuesta trae la madre tal cual quedo (session) para la API', r4.j?.session?.id === M.normal && r4.j?.session?.status === 'passed_phase' && Number(r4.j?.session?.balance) === 110250.5, JSON.stringify(r4.j?.session && { st: r4.j.session.status, b: r4.j.session.balance }))

  titulo('5 · el CAS: si no casa, nada cambia')
  const f5 = foto(d, M.cas)
  const c1 = avanza(d, M.cas, { rev: 1 }), c2 = avanza(d, M.cas, { leido: '110001' })
  oraculo('S9', 'rev_saldo distinto del leido: «saldo_cambiado» y NADA cambia (madre active, su saldo, sin hija)', c1.ok && c1.j.resultado === 'saldo_cambiado' && foto(d, M.cas) === f5, c1.ok ? c1.out : err1(c1))
  oraculo('S9', 'saldo distinto del leido: «saldo_cambiado» y NADA cambia', c2.ok && c2.j.resultado === 'saldo_cambiado' && foto(d, M.cas) === f5, c2.ok ? c2.out : err1(c2))
  m.uno(d, `update public.sim_sessions set balance = 110000.00 where id = ${L(M.cas)}`)
  const c3 = avanza(d, M.cas, { rev: 0, leido: '110000.00' })
  ver('control: un UPDATE que deja el mismo numero (110000.00) no mueve el contador; el CAS compara numeric (110000.00 = 110000) y pasa', c3.ok && c3.j.resultado === 'avanzada' && hijas(d, M.cas) === 1, c3.ok ? c3.out : err1(c3))
  const f5c = foto(d, M.cerrada), c4 = avanza(d, M.cerrada)
  oraculo('S9', 'madre cerrada (failed_dd_total) sin hija: «cerrada» con su estado y nada cambia', c4.ok && c4.j.resultado === 'cerrada' && c4.j.status === 'failed_dd_total' && foto(d, M.cerrada) === f5c, c4.ok ? c4.out : err1(c4))
  const c5 = avanza(d, M.nula)
  oraculo('S9', 'status NULL = activa (como el CAS de hoy): «avanzada» y una hija', c5.ok && c5.j.resultado === 'avanzada' && madreEn(d, M.nula) === 'passed_phase' && hijas(d, M.nula) === 1, c5.ok ? c5.out : err1(c5))
  const c6 = avanza(d, u(999))
  oraculo('S9', 'una sesion que no existe: «no_existe» y nada cambia', c6.ok && c6.j.resultado === 'no_existe', c6.ok ? c6.out : err1(c6))

  titulo('6 · respuesta perdida + reintento: la misma hija')
  const f6 = foto(d, M.normal)
  const r6 = avanza(d, M.normal, { nuevo: 110250.5, ts: 3000 })
  oraculo('S9', 'el reintento con los mismos argumentos: «ya_avanzada», la MISMA hija y nada cambia', r6.ok && r6.j.resultado === 'ya_avanzada' && r6.j.next_session?.id === h4?.id && r6.j.session?.status === 'passed_phase' && foto(d, M.normal) === f6 && hijas(d, M.normal) === 1, r6.ok ? r6.out.slice(0, 200) : err1(r6))
  const r6b = avanza(d, M.normal, { rev: 7, leido: '1', nuevo: 1, ts: 9999 })
  oraculo('S9', 'con la madre ya pasada y un CAS que no casa (otro saldo, otro contador, otra hora): «ya_avanzada», la misma hija, no crea otra ni toca la madre', r6b.ok && r6b.j.resultado === 'ya_avanzada' && r6b.j.next_session?.id === h4?.id && foto(d, M.normal) === f6, r6b.ok ? r6b.out.slice(0, 200) : err1(r6b))

  titulo('7 · dos llamadas a la vez (dos conexiones): una sola hija')
  // la primera retiene la transaccion 1,5 s despues de escribir; la segunda sale 0,4 s despues y tiene que esperar al FOR UPDATE
  const carrera = async db => {
    const t0 = Date.now()
    const pa = comoApiAsync(db, `${llamada(M.carrera)}\nselect pg_sleep(1.5) \\g /dev/null`)
    await new Promise(r => setTimeout(r, 400))
    const t1 = Date.now(), b = await comoApiAsync(db, llamada(M.carrera)), a = await pa
    const j = x => { try { return JSON.parse(x.out.split('\n').filter(Boolean).at(0)) } catch { return null } }
    return { a, b, ja: j(a), jb: j(b), espera: b.fin - t1, total: Date.now() - t0 }
  }
  const x7 = await carrera(d)
  oraculo('S9', 'la segunda espera a la primera (≥ 0,8 s); la primera «avanzada», la segunda «ya_avanzada» con la MISMA hija; UNA hija y la madre passed_phase',
    x7.a.ok && x7.b.ok && x7.espera >= 800 && x7.ja?.resultado === 'avanzada' && x7.jb?.resultado === 'ya_avanzada' && x7.ja?.next_session?.id && x7.ja.next_session.id === x7.jb?.next_session?.id
    && hijas(d, M.carrera) === 1 && madreEn(d, M.carrera) === 'passed_phase', `espera ${x7.espera} ms · ${x7.ja?.resultado}/${x7.jb?.resultado} · ${hijas(d, M.carrera)} hija(s) · ${err1(x7.a) || ''}${err1(x7.b) || ''}`)
  ver('control: ninguna de las dos murio por interbloqueo', !/deadlock detected/.test(x7.a.err + x7.b.err))

  titulo('8 · la fila de la hija: lista cerrada; una sesion v1, no')
  const f8 = foto(d, M.claves)
  const k1 = avanza(d, M.claves, { h: { ...hija(M.claves), motor_version: 1 } })
  const { name: _n, ...sinNombre } = hija(M.claves)
  const k2 = avanza(d, M.claves, { h: sinNombre })
  const k3 = avanza(d, M.claves, { h: hija(M.normal) })
  const k4 = avanza(d, M.claves, { h: hija(M.claves, { user_id: B }) })
  const k5 = avanza(d, M.claves, { h: [] })
  oraculo('S9', 'una clave de mas (motor_version) o de menos (name): «sim_avanzar_fase_v0: … no trae exactamente sus claves» y nada cambia',
    !k1.ok && /sim_avanzar_fase_v0: la fila de la fase siguiente no trae exactamente sus claves/.test(k1.err) && !k2.ok && /no trae exactamente sus claves/.test(k2.err) && foto(d, M.claves) === f8, err1(k1) + ' · ' + err1(k2))
  oraculo('S9', 'una hija colgada de OTRA madre o de OTRA alumna: «… no cuelga de la sesion … o no es de su alumna» y nada cambia',
    !k3.ok && /no cuelga de la sesion .* o no es de su alumna/.test(k3.err) && !k4.ok && /no cuelga de la sesion/.test(k4.err) && foto(d, M.claves) === f8, err1(k3) + ' · ' + err1(k4))
  oraculo('S9', 'p_hija que no es un objeto: error y nada cambia', !k5.ok && /sim_avanzar_fase_v0: faltan la sesion o la fila/.test(k5.err) && foto(d, M.claves) === f8, err1(k5))
  const f8v = foto(d, M.v1), k6 = avanza(d, M.v1, { h: hija(M.v1) })
  oraculo('S9', 'una sesion v1 (motor_version 1): «… no es un reto del simulador de hoy» y nada cambia', !k6.ok && /no es un reto del simulador de hoy/.test(k6.err) && foto(d, M.v1) === f8v, err1(k6))

  titulo('8b · orden 1-226 (la defensa que sugiere Astra en PSIMM12b): un INSERT que no deja fila')
  // un disparador INVENTADO (no esta en el esquema) BEFORE INSERT que devuelve NULL para la hija de esta madre: sin la defensa,
  // la funcion devolvia «avanzada» con la hija nula y la madre passed_phase sin hija (lo que vio Astra)
  m.comoEjecutor(d, `create function public.ensayo_traga_hija() returns trigger language plpgsql as $t$ begin if new.challenge_parent_id = ${L(M.nula2)}::uuid then return null; end if; return new; end $t$;
    create trigger ensayo_traga_hija before insert on public.sim_sessions for each row execute function public.ensayo_traga_hija();`)
  const f8b = foto(d, M.nula2), k8b = avanza(d, M.nula2)
  oraculo('S9', 'con un INSERT que no deja fila: «sim_avanzar_fase_v0: la fase siguiente no se ha creado…» y NADA cambia (la madre sigue activa, sin hija)',
    !k8b.ok && /la fase siguiente no se ha creado/.test(k8b.err) && foto(d, M.nula2) === f8b && hijas(d, M.nula2) === 0 && madreEn(d, M.nula2) === 'active', k8b.ok ? k8b.out.slice(0, 200) : err1(k8b))
  m.comoEjecutor(d, `drop trigger ensayo_traga_hija on public.sim_sessions; drop function public.ensayo_traga_hija();`)
  const k8c = avanza(d, M.nula2)
  ver('control: sin el disparador inventado, la misma madre avanza con UNA hija', k8c.ok && k8c.j?.resultado === 'avanzada' && hijas(d, M.nula2) === 1, k8c.ok ? k8c.out.slice(0, 120) : err1(k8c))

  titulo('9 · mutantes (en una copia): cada oraculo ve su fallo')
  const am = m.comoEjecutor(dm, CCv.rellena(S9, H[dm]))
  ver('control: sim-009 aplicada en la copia de los mutantes', am.ok, err1(am))
  const SIN_CAS = /\n  IF v_madre\.rev_saldo IS DISTINCT FROM p_rev_saldo OR v_madre\.balance IS DISTINCT FROM p_balance_leido THEN\n    RETURN [^\n]*\n  END IF;\n/
  const SIN_LOCK = /\n  SELECT \* INTO v_madre FROM public\.sim_sessions s WHERE s\.id = p_session_id FOR UPDATE;\n/
  ver('control: las lineas que quitan los mutantes estan en el cuerpo', SIN_CAS.test(CUERPO) && SIN_LOCK.test(CUERPO))
  const i1 = instala(dm, CUERPO.replace(SIN_CAS, '\n'))
  const mc = avanza(dm, M.mutcas, { rev: 1 })
  ver('MUTANTE sin el CAS: el oraculo del CAS lo ve (con un contador que no casa, avanza y nace una hija)', i1.ok && mc.ok && mc.j.resultado === 'avanzada' && hijas(dm, M.mutcas) === 1, i1.ok ? (mc.ok ? mc.out.slice(0, 120) : err1(mc)) : err1(i1))
  const i2 = instala(dm, CUERPO.replace(SIN_LOCK, '\n  SELECT * INTO v_madre FROM public.sim_sessions s WHERE s.id = p_session_id;\n'))
  const x9 = await (async () => { const s = M.carrera; M.carrera = M.mutlock; try { return await carrera(dm) } finally { M.carrera = s } })()
  ver('MUTANTE sin el FOR UPDATE: el oraculo de la carrera lo ve (las dos «avanzada», DOS hijas)', i2.ok && x9.ja?.resultado === 'avanzada' && x9.jb?.resultado === 'avanzada' && hijas(dm, M.mutlock) === 2,
    `${i2.ok ? '' : err1(i2)} ${x9.ja?.resultado}/${x9.jb?.resultado} · ${hijas(dm, M.mutlock)} hija(s) · ${err1(x9.a) || ''}${err1(x9.b) || ''}`)

  const SIN_DEFENSA = /\n  -- orden 1-226 \(defensa[^\n]*\n[^\n]*\n  IF NOT FOUND OR v_hija\.id IS NULL THEN\n[^\n]*\n  END IF;\n/
  ver('control: la defensa (orden 1-226) esta en el cuerpo', SIN_DEFENSA.test(CUERPO))
  const i3 = instala(dm, CUERPO.replace(SIN_DEFENSA, '\n'))
  m.comoEjecutor(dm, `create function public.ensayo_traga_hija() returns trigger language plpgsql as $t$ begin if new.challenge_parent_id = ${L(M.nula2)}::uuid then return null; end if; return new; end $t$;
    create trigger ensayo_traga_hija before insert on public.sim_sessions for each row execute function public.ensayo_traga_hija();`)
  const m3 = avanza(dm, M.nula2)
  ver('MUTANTE sin la defensa: el oraculo 8b lo ve (con el INSERT que no deja fila, «avanzada», la madre passed_phase y NINGUNA hija)', i3.ok && m3.ok && m3.j?.resultado === 'avanzada' && hijas(dm, M.nula2) === 0 && madreEn(dm, M.nula2) === 'passed_phase', i3.ok ? (m3.ok ? m3.out.slice(0, 120) : err1(m3)) : err1(i3))

  titulo('10 · reejecutar, otra definicion, vuelta atras')
  const r10 = m.comoEjecutor(d, CCv.rellena(S9, H[d]))
  oraculo('S9', 'reejecutar: el mismo informe y nada cambia', r10.ok && r10.out === r2.out && CCv.cambiaEntre(huella(d), H[d].destino).length === 0, err1(r10))
  m.comoEjecutor(dc, `create function ${FIRMA.replace(/\(.*$/, '')}(p_session_id uuid, p_rev_saldo bigint, p_balance_leido numeric, p_balance numeric, p_last_timestamp bigint, p_hija jsonb) returns jsonb language sql as 'select null::jsonb'`)
  const r11 = m.comoEjecutor(dc, CCv.rellena(S9, H[dc]))
  oraculo('S9', 'una sim_avanzar_fase_v0 que no es la suya: ERROR S009-01 y no se toca', !r11.ok && /S009-01: ni partida ni destino/.test(r11.err) && m.uno(dc, `select prosrc from pg_proc where oid = ${L(FIRMA)}::regprocedure`) === 'select null::jsonb', err1(r11))
  const v0r = m.comoEjecutor(d, V9)
  oraculo('S9', 'la vuelta tal cual: V009-HUECO', !v0r.ok && /V009-HUECO: /.test(v0r.err), err1(v0r))
  const filas0 = m.uno(d, 'select count(*) from public.sim_sessions')
  const v1r = m.comoEjecutor(d, CCv.rellena(V9, CCv.cruzada(H[d])))
  oraculo('S9', 'vuelta atras: «FIN | sim-009 deshecha…», la funcion fuera y la base EXACTAMENTE en la huella de partida (el catalogo como antes); las filas, como esten',
    v1r.ok && /sim-009 deshecha/.test(v1r.out) && m.uno(d, `select count(*) from pg_proc where proname = 'sim_avanzar_fase_v0'`) === '0' && CCv.cambiaEntre(huella(d), H[d].partida).length === 0 && m.uno(d, 'select count(*) from public.sim_sessions') === filas0,
    v1r.ok ? CCv.cambiaEntre(huella(d), H[d].partida).join(', ') : err1(v1r))
  const tras = avanza(d, M.claves)
  oraculo('S9', 'tras la vuelta, la funcion ya no existe (lo de antes)', !tras.ok && /does not exist/.test(tras.err), err1(tras))
  const v2r = m.comoEjecutor(d, CCv.rellena(V9, CCv.cruzada(H[d])))
  oraculo('S9', 'reejecutar la vuelta atras: no cambia nada', v2r.ok && CCv.cambiaEntre(huella(d), H[d].partida).length === 0, err1(v2r))
  const r12 = m.comoEjecutor(d, CCv.rellena(S9, H[d]))
  oraculo('S9', 'y volver a aplicarla tras la vuelta: el mismo informe y la huella de destino', r12.ok && r12.out === r2.out && CCv.cambiaEntre(huella(d), H[d].destino).length === 0, err1(r12))
} finally { m.cierra() }
fin()
