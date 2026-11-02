/**
 * sim-008 · LAS SESIONES v1 CERRADAS A LA ESCRITURA DIRECTA EN MANTENIMIENTO (H8) Y EL INTERRUPTOR (H6) · orden 1-194
 * PostgreSQL 17 desechable: montaje-v1 + sim-004b (lo de produccion), la canonica v15 con la huella del montaje. Datos inventados.
 * La «PESTAÑA VIEJA»: un cliente que escribe DIRECTAMENTE por PostgREST (rol authenticated, con su JWT y la cabecera
 * x-sim-cliente de hoy), exactamente las escrituras medidas en el cliente v0 (1-194 H8):
 *   usePairData.js:50 UPDATE sim_sessions (last_timestamp, timeframe) · _SessionInner.js:741/1911 UPDATE sim_sessions (timeframe)
 *   _SessionInner.js:432/439 UPDATE/INSERT session_drawings · ChartConfigPanel.js:54 UPSERT session_chart_config
 *   dashboard.js:186 DELETE sim_sessions · (cierre.js:75 RPC sim_cierre_v0: sim-007)
 * Se conecta con un rol de login NO dueño (como authenticator de PostgREST) y hace SET ROLE authenticated.
 *   0 tal cual: S008-HUECO; con otra huella, S008-CC
 *   1 ROJO PREVIO: sin sim-008, la pestaña vieja escribe en una sesion v1 aunque haya mantenimiento
 *   2 aplicar: FIN; huella exacta
 *   3 sim_mantenimiento: un alumno no admin, NO; un admin, si (idempotente: la segunda vez «cambiado» false y la hora igual);
 *     el dueño (el editor), si; anon y service_role no tienen EXECUTE
 *   4 con mantenimiento = true: las cinco escrituras de la pestaña vieja sobre la sesion v1 → «sim_v1_cerrada: …» y la base
 *     IGUAL; sobre la sesion v0, pasan; el dueño (cascadas, servidor) pasa
 *   5 con mantenimiento = false (encendido): la sesion v1 vuelve a admitir sus escrituras (los dibujos de la pantalla v1)
 *   6 reejecutar; otra definicion (S008-01); vuelta atras (huella de partida; la pestaña vieja vuelve a poder) y reejecutarla
 */
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { writeFileSync } from 'node:fs'
import { titulo, ver, oraculo, fin, REPO } from './lib.mjs'
import { hayPostgres, BIN } from './pg-ensayo.mjs'
import { montajeV1, L, conUidDelMontaje } from './montaje-v1.mjs'
import { migracion, vuelta } from './genera-sim-008.mjs'
import * as CCv from './contexto-v15.mjs'
const CC = CCv.CC
titulo('los .sql son los que genera pruebas/genera-sim-008.mjs; la canonica v15')
for (const [f, t] of [['sql/sim-008-v1-cerradas-y-mantenimiento.sql', migracion], ['sql/sim-008-vuelta-atras.sql', vuelta]])
  oraculo('S8', `${f}: identico al generado`, (() => { try { return readFileSync(path.join(REPO, f), 'utf8') === t } catch { return false } })())
{
  const c8 = CC.comprueba(migracion), cv = CC.comprueba(vuelta)
  oraculo('S8', 'dos bloques v15 tal cual y ORIGEN antes de cada escritura (9 y 6); los tres ⟦HUECO s-contexto v15⟧', c8.ok && c8.n === 2 && c8.origenes === 9 && cv.ok && cv.n === 2 && cv.origenes === 6 && CCv.conHuecos(migracion) && CCv.conHuecos(vuelta), JSON.stringify([c8, cv]))
}
if (!hayPostgres()) { ver('PostgreSQL 17 local: NO hay', false); fin() }
const S8 = readFileSync(path.join(REPO, 'sql/sim-008-v1-cerradas-y-mantenimiento.sql'), 'utf8')
const V8 = readFileSync(path.join(REPO, 'sql/sim-008-vuelta-atras.sql'), 'utf8')
const S4B = conUidDelMontaje(readFileSync(path.join(REPO, 'sql/sim-004b-contrato-v1.sql'), 'utf8'))
const u = k => `00000000-0000-4000-8000-${String(k).padStart(12, '0')}`
const A = u(1), ADM = u(2), S0 = u(101), S1 = u(102)
const m = montajeV1()
const err1 = r => (r.err || '').split('\n').find(l => /ERROR/.test(l)) ?? r.err
const SP = 'set search_path = pg_catalog, pg_temp;\n'
const mideT = (q, db) => { const r = m.comoEjecutor(db, SP + q); if (!r.ok) throw new Error('medir la huella: ' + r.err.slice(0, 300)); return r.out }
const huella = d => CCv.huella(mideT, d)
const copia = (de, db) => { const r = m.pg.psql(`create database ${db} template ${de}`, 'postgres'); if (!r.ok) throw new Error(`copia ${db}: ${r.err}`); return db }
// como PostgREST: un rol de LOGIN que no es el dueño (apiprueba, miembro de authenticated) y SET ROLE authenticated con el JWT
const comoApi = (db, sub, q, rol = 'authenticated') => {
  const f = path.join(m.pg.dir, 'api.sql')
  writeFileSync(f, `begin; set local role ${rol}; select set_config('request.jwt.claims', ${L(JSON.stringify({ role: rol, sub }))}, true), set_config('request.jwt.claim.sub', ${L(sub)}, true), set_config('request.headers', ${L(JSON.stringify({ 'x-sim-cliente': 'etapa1-1' }))}, true) \\g /dev/null\n${q}\ncommit;`)
  const r = spawnSync(path.join(BIN, 'psql'), ['-h', m.pg.dir, '-p', m.pg.puerto, '-U', 'apiprueba', '-X', '-q', '-tA', '-v', 'ON_ERROR_STOP=1', '-d', db, '-f', f], { encoding: 'utf8', env: { PATH: process.env.PATH, LC_ALL: 'en_US.UTF-8' } })
  return { ok: r.status === 0, out: (r.stdout || '').trim(), err: (r.stderr || '').trim() }
}
// la foto de lo que la pestaña vieja podria cambiar en las dos sesiones
const foto = d => m.uno(d, `select string_agg(x, ' | ' order by x) from (
  select 's ' || id || ' ' || coalesce(last_timestamp::text, '-') || ' ' || coalesce(timeframe, '-') x from public.sim_sessions
  union all select 'd ' || session_id || ' ' || pair || ' ' || coalesce(data::text, '-') from public.session_drawings
  union all select 'c ' || session_id || ' ' || coalesce(config::text, '-') from public.session_chart_config) z`)
const mant = d => m.uno(d, 'select mantenimiento || \' \' || cambiado_en from public.sim_servicio')
const ponMant = (d, v) => m.uno(d, `update public.sim_servicio set mantenimiento = ${v}`)
// las cinco escrituras directas del cliente v0 (1-194 H8), sobre una sesion
const ESCRITURAS = sid => [
  ['usePairData.js:50 UPDATE sim_sessions (progreso y marco)', `update public.sim_sessions set last_timestamp = 9000, timeframe = 'M5' where id = ${L(sid)} returning 1;`],
  ['_SessionInner.js:741/1911 UPDATE sim_sessions (marco)', `update public.sim_sessions set timeframe = 'M15' where id = ${L(sid)} returning 1;`],
  ['_SessionInner.js:439 INSERT session_drawings', `insert into public.session_drawings (user_id, session_id, pair, data) values (${L(A)}, ${L(sid)}, 'GBPUSD', '{"x":1}') returning 1;`],
  ['_SessionInner.js:432 UPDATE session_drawings', `update public.session_drawings set data = '{"x":2}' where session_id = ${L(sid)} and pair = 'EURUSD' returning 1;`],
  ['ChartConfigPanel.js:54 UPSERT session_chart_config', `insert into public.session_chart_config (user_id, session_id, config) values (${L(A)}, ${L(sid)}, '{"y":1}') returning 1;`],
  ['dashboard.js:186 DELETE sim_sessions', `delete from public.sim_sessions where id = ${L(sid)} returning 1;`],
]
try {
  m.arranca()
  const P0 = 'p8o'
  m.base(P0)
  m.uno(P0, `grant select on auth.users to pgx; grant usage on schema storage to pgx; grant select on all tables in schema storage to pgx;
    do $r$ begin if not exists (select 1 from pg_roles where rolname = 'apiprueba') then create role apiprueba login noinherit; end if; end $r$; grant authenticated, anon, service_role to apiprueba`)
  const a4 = m.comoEjecutor(P0, S4B)
  ver('control: sim-004b aplicada en el montaje', a4.ok, err1(a4))
  const d = copia(P0, 'p8'), dd = copia(P0, 'p8d'), dc = copia(P0, 'p8c'), dr = copia(P0, 'p8r')
  for (const db of [d, dr]) {
    m.alumno(db, A); m.alumno(db, ADM); m.uno(db, `update public.profiles set rol_global = 'admin' where id = ${L(ADM)}`)
    m.uno(db, `insert into public.sim_sessions (id, user_id, name, pair, timeframe, date_from, date_to, capital, balance, last_timestamp) values (${L(S0)}, ${L(A)}, 'v0', 'EURUSD', 'H1', '2026-01-01', '2026-07-01', 10000, 10000, 2000)`)
    m.uno(db, `alter table public.sim_sessions disable trigger user; insert into public.sim_sessions (id, user_id, name, pair, timeframe, date_from, date_to, capital, balance, last_timestamp, motor_version, creada_por_rpc, estado, mercado, epoca, version)
      values (${L(S1)}, ${L(A)}, 'v1', 'EURUSD', 'H1', '2026-01-01', '2026-07-01', 10000, 10000, 2000, 1, true, '{}'::jsonb, '{}'::jsonb, 1, 1); alter table public.sim_sessions enable trigger user;
      insert into public.session_drawings (user_id, session_id, pair, data) values (${L(A)}, ${L(S0)}, 'EURUSD', '{}'), (${L(A)}, ${L(S1)}, 'EURUSD', '{}')`)
  }
  ver('control: el alumno tiene una sesion v0 y una v1, con dibujos', m.uno(d, `select string_agg(motor_version::text, ',' order by motor_version) from public.sim_sessions`) === '0,1')

  // la huella: partida aqui; destino en otra copia con la migracion sin bloques
  const partidaRef = huella(dd)
  const rd = m.comoEjecutor(dd, CCv.sinBloques(S8))
  if (!rd.ok) throw new Error('destino sin bloques: ' + err1(rd))
  const REF = { partida: partidaRef, destino: huella(dd) }
  const H = {}
  for (const db of [d, dc]) { const p = huella(db); H[db] = { partida: p, destino: CCv.trasladaDestino(p, REF) } }
  const cambia = CCv.cambiaEntre(REF.partida, REF.destino)
  console.log(`  cambia (montaje): ${JSON.stringify(cambia)}`)
  oraculo('S8', 'en el montaje, la sim-008 cambia SOLO sus dos funciones, las cuatro tablas de los disparadores y «dependencias»',
    JSON.stringify(cambia) === JSON.stringify(['dependencias', 'fn:public.sim_mantenimiento(boolean)', 'fn:public.sim_v1_cerrada()', 'rel:public.session_chart_config', 'rel:public.session_drawings', 'rel:public.sim_sessions', 'rel:public.sim_trades']), JSON.stringify(cambia))

  titulo('0 · tal cual y con otra huella: PARA')
  const r0 = m.comoEjecutor(d, S8)
  oraculo('S8', 'tal cual: ERROR S008-HUECO', !r0.ok && /S008-HUECO: /.test(r0.err), err1(r0))
  const mala = { partida: { ...H[d].partida, 'rel:public.no_existe': '0'.repeat(32) }, destino: { ...H[d].destino, 'rel:public.no_existe': '0'.repeat(32) } }
  const rc = m.comoEjecutor(d, CCv.rellena(S8, mala))
  ver('control: con una huella que no es la de la base, S008-CC', !rc.ok && /S008-CC: .*OTRA en: rel:public\.no_existe/.test(rc.err), err1(rc))

  titulo('1 · ROJO PREVIO: sin sim-008, la pestaña vieja escribe en la sesion v1 aunque haya mantenimiento')
  ponMant(dr, true)
  const f0 = foto(dr)
  const previas = ESCRITURAS(S1).slice(0, 5).map(([que, q]) => [que, comoApi(dr, A, q)])
  ver('ROJO PREVIO: sin sim-008, con mantenimiento, las escrituras de la pestaña vieja sobre la sesion v1 PASAN y cambian la base', previas.every(([, r]) => r.ok) && foto(dr) !== f0, previas.filter(([, r]) => !r.ok).map(([q, r]) => q + ': ' + err1(r)).join(' · '))

  titulo('2 · aplicar')
  const r2 = m.comoEjecutor(d, CCv.rellena(S8, H[d]))
  oraculo('S8', 'se aplica: «FIN | sim-008 aplicada…»', r2.ok && /FIN\|sim-008 aplicada/.test(r2.out.split('\n').at(-1).replace(/ \| /, '|')), r2.ok ? r2.out.split('\n').join(' / ') : err1(r2))
  oraculo('S8', 'la base queda EXACTAMENTE en la huella de destino', CCv.cambiaEntre(huella(d), H[d].destino).length === 0, CCv.cambiaEntre(huella(d), H[d].destino).join(', '))

  titulo('3 · sim_mantenimiento: solo admin (o el dueño), idempotente')
  const m0 = mant(d)
  const na = comoApi(d, A, 'select public.sim_mantenimiento(true);')
  oraculo('S8', 'un alumno NO admin: «sim_mantenimiento: solo un admin…» y nada cambia', !na.ok && /sim_mantenimiento: solo un admin/.test(na.err) && mant(d) === m0, err1(na))
  const an = comoApi(d, A, 'select public.sim_mantenimiento(true);', 'anon')
  const sr = comoApi(d, A, 'select public.sim_mantenimiento(true);', 'service_role')
  oraculo('S8', 'anon y service_role: sin EXECUTE (permission denied) y nada cambia', !an.ok && /permission denied/.test(an.err) && !sr.ok && /permission denied/.test(sr.err) && mant(d) === m0, err1(an) + ' · ' + err1(sr))
  const ad1 = comoApi(d, ADM, 'select public.sim_mantenimiento(true);')
  const t1 = mant(d)
  const ad2 = comoApi(d, ADM, 'select public.sim_mantenimiento(true);')
  oraculo('S8', 'un admin: lo pone (cambiado true); la segunda vez, cambiado false y la MISMA hora (idempotente)',
    ad1.ok && JSON.parse(ad1.out).cambiado === true && JSON.parse(ad1.out).mantenimiento === true && t1.startsWith('true ') && ad2.ok && JSON.parse(ad2.out).cambiado === false && mant(d) === t1, ad1.out + ' · ' + ad2.out)
  const ed = m.comoEjecutor(d, 'select public.sim_mantenimiento(false);')
  const ed2 = m.comoEjecutor(d, 'select public.sim_mantenimiento(true);')
  oraculo('S8', 'el dueño (como el editor SQL): false y otra vez true', ed.ok && JSON.parse(ed.out).mantenimiento === false && ed2.ok && JSON.parse(ed2.out).mantenimiento === true && mant(d).startsWith('true '), err1(ed) || err1(ed2))

  titulo('4 · mantenimiento = true: la pestaña vieja NO toca la sesion v1; la v0, como siempre')
  const f1 = foto(d)
  for (const [que, q] of ESCRITURAS(S1)) {
    const r = comoApi(d, A, q)
    oraculo('S8', `v1 · ${que}: «sim_v1_cerrada: … cerrada a escritura (mantenimiento)» y la base igual`, !r.ok && new RegExp(`sim_v1_cerrada: la sesion ${S1} es del simulador nuevo`).test(r.err) && / y esta cerrada a escritura \(mantenimiento\): no se ha cambiado nada/.test(r.err) && foto(d) === f1, r.ok ? 'PASO' : err1(r))
  }
  const v0 = ESCRITURAS(S0).slice(0, 5).map(([que, q]) => [que, comoApi(d, A, q)])
  oraculo('S8', 'v0 · las mismas escrituras sobre la sesion v0 pasan (la pantalla de hoy, en mantenimiento, decide en el cliente)', v0.every(([, r]) => r.ok) && foto(d) !== f1, v0.filter(([, r]) => !r.ok).map(([q, r]) => q + ': ' + err1(r)).join(' · '))
  const own = m.comoEjecutor(d, `update public.sim_sessions set timeframe = 'H4' where id = ${L(S1)} returning 1;`)
  oraculo('S8', 'el dueño (el servidor, las cascadas) no es la pestaña: pasa', own.ok && m.uno(d, `select timeframe from public.sim_sessions where id = ${L(S1)}`) === 'H4', err1(own))

  titulo('5 · mantenimiento = false (encendido): la sesion v1 vuelve a admitir sus escrituras directas')
  m.comoEjecutor(d, 'select public.sim_mantenimiento(false);')
  const enc = comoApi(d, A, `update public.session_drawings set data = '{"v1":true}' where session_id = ${L(S1)} and pair = 'EURUSD' returning 1;`)
  const dEnc = m.uno(d, `select data::text from public.session_drawings where session_id = ${L(S1)} and pair = 'EURUSD'`)
  oraculo('S8', 'v1 encendido: un dibujo de la sesion v1 se guarda', enc.ok && /"v1": ?true/.test(dEnc), enc.ok ? dEnc : err1(enc))
  m.comoEjecutor(d, 'select public.sim_mantenimiento(true);')

  titulo('6 · reejecutar, otra definicion, vuelta atras')
  const r6 = m.comoEjecutor(d, CCv.rellena(S8, H[d]))
  oraculo('S8', 'reejecutar: el mismo informe y nada cambia', r6.ok && r6.out === r2.out && CCv.cambiaEntre(huella(d), H[d].destino).length === 0, err1(r6))
  m.comoEjecutor(dc, `create function public.sim_v1_cerrada() returns trigger language plpgsql as 'begin return new; end'`)
  const r7 = m.comoEjecutor(dc, CCv.rellena(S8, H[dc]))
  oraculo('S8', 'una sim_v1_cerrada que no es la suya: ERROR S008-01 y no se toca', !r7.ok && /S008-01: ni partida ni destino/.test(r7.err), err1(r7))
  const v0r = m.comoEjecutor(d, V8)
  oraculo('S8', 'la vuelta tal cual: V008-HUECO', !v0r.ok && /V008-HUECO: /.test(v0r.err), err1(v0r))
  const v1r = m.comoEjecutor(d, CCv.rellena(V8, CCv.cruzada(H[d])))
  oraculo('S8', 'vuelta atras: «FIN | sim-008 deshecha…» y la base EXACTAMENTE en la huella de partida', v1r.ok && /sim-008 deshecha/.test(v1r.out) && CCv.cambiaEntre(huella(d), H[d].partida).length === 0, v1r.ok ? CCv.cambiaEntre(huella(d), H[d].partida).join(', ') : err1(v1r))
  const tras = comoApi(d, A, ESCRITURAS(S1)[1][1])
  oraculo('S8', 'tras la vuelta, la pestaña vieja vuelve a poder escribir en la v1 (lo de antes)', tras.ok, err1(tras))
  const v2r = m.comoEjecutor(d, CCv.rellena(V8, CCv.cruzada(H[d])))
  oraculo('S8', 'reejecutar la vuelta atras: no cambia nada', v2r.ok, err1(v2r))
} finally { m.cierra() }
fin()
