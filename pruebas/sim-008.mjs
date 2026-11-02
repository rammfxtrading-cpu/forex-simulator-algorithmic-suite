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
 *   5 ORDEN 1-195 (H8, r4h), con mantenimiento = false (la bandera ENCENDIDA):
 *     5a PESTAÑA VIEJA: las seis escrituras con la cabecera de hoy (etapa1-<n>), sin cabecera o con una que no es la de la
 *        pantalla v1, sobre la sesion v1 → «sim_v1_cerrada: … no viene de su pantalla …» y la base IGUAL (contra r4g: ROJO,
 *        alli pasan con la bandera encendida)
 *     5b PANTALLA V1 SANA: las escrituras directas de la pantalla v1 (dibujos, marco, configuracion, borrar) con SU cabecera
 *        (lib/sim/version.js CABECERA_PANTALLA_V1, la constante que manda el cliente) pasan y cambian la base; el borrado
 *        arrastra sus dibujos (cascada). Y la sesion v0 con la cabecera de hoy, como siempre
 *     5c con mantenimiento = true, ni la pantalla v1 escribe (cerrada)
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
import { importa } from './lib.mjs'
const CC = CCv.CC
// las cabeceras de VERDAD del cliente: la global (pestaña vieja y pantalla de hoy) y la de la pantalla v1 (orden 1-195)
const VER = await importa('lib/sim/version.js')
const VIEJA = VER.CABECERA_CLIENTE, PANTALLA_V1 = VER.CABECERA_PANTALLA_V1 ?? null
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
const A = u(1), ADM = u(2), S0 = u(101), S1 = u(102), S2 = u(103)
const m = montajeV1()
const err1 = r => (r.err || '').split('\n').find(l => /ERROR/.test(l)) ?? r.err
const SP = 'set search_path = pg_catalog, pg_temp;\n'
const mideT = (q, db) => { const r = m.comoEjecutor(db, SP + q); if (!r.ok) throw new Error('medir la huella: ' + r.err.slice(0, 300)); return r.out }
const huella = d => CCv.huella(mideT, d)
const copia = (de, db) => { const r = m.pg.psql(`create database ${db} template ${de}`, 'postgres'); if (!r.ok) throw new Error(`copia ${db}: ${r.err}`); return db }
// como PostgREST: un rol de LOGIN que no es el dueño (apiprueba, miembro de authenticated) y SET ROLE authenticated con el JWT
// cab: el valor de x-sim-cliente (por defecto, la global de hoy: la pestaña vieja o la pantalla v0); null, sin cabecera
const comoApi = (db, sub, q, rol = 'authenticated', cab = VIEJA) => {
  const f = path.join(m.pg.dir, 'api.sql')
  writeFileSync(f, `begin; set local role ${rol}; select set_config('request.jwt.claims', ${L(JSON.stringify({ role: rol, sub }))}, true), set_config('request.jwt.claim.sub', ${L(sub)}, true), set_config('request.headers', ${L(JSON.stringify(cab == null ? {} : { 'x-sim-cliente': cab }))}, true) \\g /dev/null\n${q}\ncommit;`)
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
      values (${L(S1)}, ${L(A)}, 'v1', 'EURUSD', 'H1', '2026-01-01', '2026-07-01', 10000, 10000, 2000, 1, true, '{}'::jsonb, '{}'::jsonb, 1, 1),
             (${L(S2)}, ${L(A)}, 'v1b', 'EURUSD', 'H1', '2026-01-01', '2026-07-01', 10000, 10000, 2000, 1, true, '{}'::jsonb, '{}'::jsonb, 1, 1); alter table public.sim_sessions enable trigger user;
      insert into public.session_drawings (user_id, session_id, pair, data) values (${L(A)}, ${L(S0)}, 'EURUSD', '{}'), (${L(A)}, ${L(S1)}, 'EURUSD', '{}'), (${L(A)}, ${L(S2)}, 'EURUSD', '{}')`)
  }
  ver('control: el alumno tiene una sesion v0 y dos v1, con dibujos', m.uno(d, `select string_agg(motor_version::text, ',' order by motor_version) from public.sim_sessions`) === '0,1,1')
  ver('control: las cabeceras del cliente (lib/sim/version.js): la global etapa1-<n> y la de la pantalla v1 v1/<n>', /^etapa1-\d+$/.test(VIEJA) && /^v1\/\d+$/.test(PANTALLA_V1 ?? ''), `${VIEJA} · ${PANTALLA_V1}`)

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
  const f4b = foto(d)
  const pv = ESCRITURAS(S1).map(([que, q]) => [que, comoApi(d, A, q, 'authenticated', PANTALLA_V1)])
  oraculo('S8', 'v1 · con mantenimiento, TAMPOCO la pantalla v1 (con su cabecera): «… cerrada a escritura (mantenimiento)» y la base igual',
    pv.every(([, r]) => !r.ok && / y esta cerrada a escritura \(mantenimiento\)/.test(r.err)) && foto(d) === f4b && m.uno(d, `select count(*) from public.sim_sessions where id = ${L(S1)}`) === '1', pv.filter(([, r]) => r.ok || !/mantenimiento/.test(r.err)).map(([q, r]) => q + ': ' + (r.ok ? 'PASO' : err1(r))).join(' · '))
  const own = m.comoEjecutor(d, `update public.sim_sessions set timeframe = 'H4' where id = ${L(S1)} returning 1;`)
  oraculo('S8', 'el dueño (el servidor, las cascadas) no es la pestaña: pasa', own.ok && m.uno(d, `select timeframe from public.sim_sessions where id = ${L(S1)}`) === 'H4', err1(own))

  titulo('5a · ORDEN 1-195 · la bandera ENCENDIDA (mantenimiento = false): la PESTAÑA VIEJA no toca la sesion v1')
  m.comoEjecutor(d, 'select public.sim_mantenimiento(false);')
  ver('control: mantenimiento = false', mant(d).startsWith('false '))
  const f5 = foto(d)
  const SIN_PANTALLA = new RegExp(`sim_v1_cerrada: la sesion ${S1} es del simulador nuevo y esta escritura no viene de su pantalla`)
  for (const [que, q] of ESCRITURAS(S1)) {
    const r = comoApi(d, A, q)
    oraculo('S8', `pestaña vieja (x-sim-cliente ${VIEJA}), bandera encendida · ${que}: «sim_v1_cerrada: … no viene de su pantalla …» y la base igual`, !r.ok && SIN_PANTALLA.test(r.err) && foto(d) === f5, r.ok ? 'PASO' : err1(r))
  }
  const otras = [[null, 'sin cabecera'], ['', 'cabecera vacia'], ['v1/', 'v1/ sin version'], ['v1/1x', 'v1/1x'], ['V1/1', 'V1/1 (mayuscula)'], [`etapa1-1 v1/1`, 'etapa1-1 v1/1']]
    .map(([cab, que]) => [que, comoApi(d, A, ESCRITURAS(S1)[2][1], 'authenticated', cab)])
  oraculo('S8', 'pestaña vieja · sin cabecera, vacia o con una que no es exactamente v1/<entero>: tambien rechazada y la base igual',
    otras.every(([, r]) => !r.ok && SIN_PANTALLA.test(r.err)) && foto(d) === f5, otras.filter(([, r]) => r.ok || !SIN_PANTALLA.test(r.err)).map(([q, r]) => q + ': ' + (r.ok ? 'PASO' : err1(r))).join(' · '))
  const f5an = foto(d), an5 = comoApi(d, A, ESCRITURAS(S1)[1][1], 'anon')
  ver('control: anon no cambia la base', foto(d) === f5an, an5.ok ? 'ok' : err1(an5))

  titulo('5b · ORDEN 1-195 · la PANTALLA V1 SANA (su cabecera) sigue escribiendo; la v0, como siempre')
  const SANA = [
    ['_SessionInner.js:432 UPDATE session_drawings (dibujos)', `update public.session_drawings set data = '{"v1":true}' where session_id = ${L(S1)} and pair = 'EURUSD' returning 1;`,
      `select data::text from public.session_drawings where session_id = ${L(S1)} and pair = 'EURUSD'`, x => /"v1": ?true/.test(x)],
    ['_SessionInner.js:439 INSERT session_drawings (dibujos de otro par)', `insert into public.session_drawings (user_id, session_id, pair, data) values (${L(A)}, ${L(S1)}, 'GBPUSD', '{"v1":2}') returning 1;`,
      `select data::text from public.session_drawings where session_id = ${L(S1)} and pair = 'GBPUSD'`, x => /"v1": ?2/.test(x)],
    ['_SessionInner.js:741/1911 UPDATE sim_sessions (marco)', `update public.sim_sessions set timeframe = 'M30' where id = ${L(S1)} returning 1;`,
      `select timeframe from public.sim_sessions where id = ${L(S1)}`, x => x === 'M30'],
    ['ChartConfigPanel.js:54 UPSERT session_chart_config', `insert into public.session_chart_config (user_id, session_id, config) values (${L(A)}, ${L(S1)}, '{"v1":3}') on conflict (session_id) do update set config = excluded.config returning 1;`,
      `select config::text from public.session_chart_config where session_id = ${L(S1)}`, x => /"v1": ?3/.test(x)],
    ['ChartConfigPanel.js:54 UPSERT session_chart_config (otra vez: el conflicto)', `insert into public.session_chart_config (user_id, session_id, config) values (${L(A)}, ${L(S1)}, '{"v1":4}') on conflict (session_id) do update set config = excluded.config returning 1;`,
      `select config::text from public.session_chart_config where session_id = ${L(S1)}`, x => /"v1": ?4/.test(x)],
  ]
  for (const [que, q, lee, ok] of SANA) {
    const r = comoApi(d, A, q, 'authenticated', PANTALLA_V1)
    const v = r.ok ? m.uno(d, lee) : null
    oraculo('S8', `pantalla v1 (x-sim-cliente ${PANTALLA_V1}) · ${que}: se guarda`, r.ok && r.out === '1' && ok(v ?? ''), r.ok ? v : err1(r))
  }
  const borra = comoApi(d, A, `delete from public.sim_sessions where id = ${L(S2)} returning 1;`, 'authenticated', PANTALLA_V1)
  oraculo('S8', 'pantalla v1 · dashboard.js:186 DELETE sim_sessions de una sesion v1 (bandera encendida): se borra, y sus dibujos con ella (cascada)',
    borra.ok && borra.out === '1' && m.uno(d, `select count(*) from public.sim_sessions where id = ${L(S2)}`) === '0' && m.uno(d, `select count(*) from public.session_drawings where session_id = ${L(S2)}`) === '0', borra.ok ? borra.out : err1(borra))
  // (los INSERT de la seccion 4 ya crearon esas filas de la v0: aqui, sus UPDATE)
  const v0b = [0, 1, 3].map(i => ESCRITURAS(S0)[i]).map(([que, q]) => [que, comoApi(d, A, q)])
  oraculo('S8', 'v0 · con la bandera encendida, la sesion v0 con la cabecera de hoy escribe como siempre (progreso, marco, dibujos)', v0b.every(([, r]) => r.ok), v0b.filter(([, r]) => !r.ok).map(([q, r]) => q + ': ' + err1(r)).join(' · '))

  titulo('5c · y vuelta al mantenimiento: ni la pantalla v1 escribe')
  m.comoEjecutor(d, 'select public.sim_mantenimiento(true);')
  const f5c = foto(d)
  const pv5 = comoApi(d, A, SANA[0][1].replace('"v1":true', '"v1":false'), 'authenticated', PANTALLA_V1)
  oraculo('S8', 'mantenimiento = true otra vez: la pantalla v1 con su cabecera → «… cerrada a escritura (mantenimiento)» y la base igual', !pv5.ok && /cerrada a escritura \(mantenimiento\)/.test(pv5.err) && foto(d) === f5c, pv5.ok ? 'PASO' : err1(pv5))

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
