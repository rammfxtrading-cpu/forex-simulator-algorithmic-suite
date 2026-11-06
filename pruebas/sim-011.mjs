/**
 * sim-011 · EL SIMULADOR ANTERIOR EN SOLO LECTURA · orden 1-233 (D-13, D-14, D-15)
 * PostgreSQL 17 desechable (pruebas/pg-ensayo.mjs, como la sim-009/010): montaje-v1 + sim-004b (lo de produccion) + sim-005 → 010
 * (sin sus bloques, el orden del corte) y la sim-011 ENTERA con la canonica v15 y la huella del montaje. Datos inventados.
 * El cliente escribe como PostgREST (SET ROLE authenticated, el sub del JWT y su cabecera x-sim-cliente); la API, como service_role.
 *   0 los .sql generados; tal cual: S011-HUECO; con otra huella, S011-CC
 *   1 ROJO PREVIO (la base de bfa7bf6: 005 → 010, sin la 011): una sesion v0 marcada legado se escribe y se avanza (progreso,
 *     marco, dibujos, configuracion, cierre, pase de fase v0, status por la API) y nace una v0 nueva; y el cupo cuenta las
 *     legado (6 legado → una v1 nueva no entra)
 *   2 aplicar: FIN; huella exacta; todas las v0 marcadas, con su foto; la ficha
 *   3 despues, como el cliente, la API y las RPC: todo eso se rechaza («sim_legado_cerrada: … solo lectura …») y nada cambia;
 *     la v1 sigue escribiendo; el cupo ya no cuenta las legado (y sigue contando las v1: control); BORRAR sigue: el alumno
 *     (sim_borrar_legacy por /api/sim/borrar, y el DELETE directo), el wipe del admin (tabla a tabla y sim_borrar_alumno) y el
 *     borrado de una madre con su hija (SET NULL)
 *   4 mutantes (en copias): sin el disparador en session_drawings, el oraculo de los dibujos lo ve; con el cupo de hoy, el del cupo
 *   5 reejecutar; otra definicion (S011-01); vuelta atras (huella de partida; desmarcadas las vivas; la lapida se queda; la v0
 *     vuelve a escribirse), reejecutarla y volver a aplicar
 */
import { readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { titulo, ver, oraculo, fin, REPO, importa } from './lib.mjs'
import { hayPostgres, BIN } from './pg-ensayo.mjs'
import { montajeV1, L, conUidDelMontaje, deEnsayoV15 } from './montaje-v1.mjs'
import { migracion, vuelta, FICHEROS, FIRMA, FIRMA_CUPO, CERRADA, CUPO_NUEVO, CUPO_VIEJO } from './genera-sim-011.mjs'
import * as CCv from './contexto-v15.mjs'
const CC = CCv.CC
const VER = await importa('lib/sim/version.js')
const VIEJA = VER.CABECERA_CLIENTE, PANTALLA_V1 = VER.CABECERA_PANTALLA_V1
titulo('los .sql son los que genera pruebas/genera-sim-011.mjs; la canonica v15')
for (const [f, t] of [[FICHEROS.migracion, migracion], [FICHEROS.vuelta, vuelta]])
  oraculo('S11', `${f}: identico al generado`, (() => { try { return readFileSync(path.join(REPO, f), 'utf8') === t } catch { return false } })())
{
  const c = CC.comprueba(migracion), v = CC.comprueba(vuelta)
  oraculo('S11', 'dos bloques v15 tal cual y ORIGEN antes de cada escritura (9 y 8); los tres ⟦HUECO s-contexto v15⟧', c.ok && c.n === 2 && c.origenes === 9 && v.ok && v.n === 2 && v.origenes === 8 && CCv.conHuecos(migracion) && CCv.conHuecos(vuelta), JSON.stringify([c, v]))
}
if (!hayPostgres()) { ver('PostgreSQL 17 local: NO hay', false); fin() }
const S11 = readFileSync(path.join(REPO, FICHEROS.migracion), 'utf8'), V11 = readFileSync(path.join(REPO, FICHEROS.vuelta), 'utf8')
const S4B = conUidDelMontaje(readFileSync(path.join(REPO, 'sql/sim-004b-contrato-v1.sql'), 'utf8'))
const ANTES = ['sql/sim-005-progreso-monotono.sql', 'sql/sim-006-tope-de-pasos.sql', 'sql/sim-007-cierre-v0-sin-v1.sql', 'sql/sim-008-v1-cerradas-y-mantenimiento.sql',
  'sql/sim-009-avanzar-fase-v0.sql', 'sql/sim-010-rev-servidor.sql']
const u = k => `00000000-0000-4000-8000-${String(k).padStart(12, '0')}`
const A = u(1), B = u(2), C = u(3)
const S0 = u(101), MADRE = u(102), S1 = u(103), S2 = u(104), HIJA = u(105), SB = u(106), SC = u(107), LP = u(108), D = u(4), MD = u(109), HD = u(110)
const m = montajeV1()
const err1 = r => (r.err || '').split('\n').find(l => /ERROR/.test(l)) ?? r.err
const SP = 'set search_path = pg_catalog, pg_temp;\n'
const mideT = (q, db) => { const r = m.comoEjecutor(db, SP + q); if (!r.ok) throw new Error('medir la huella: ' + r.err.slice(0, 300)); return r.out }
const huella = d => CCv.huella(mideT, d)
const copia = (de, db) => { const r = m.pg.psql(`create database ${db} template ${de}`, 'postgres'); if (!r.ok) throw new Error(`copia ${db}: ${r.err}`); return db }
// como PostgREST (apiprueba, no dueño): SET ROLE <rol>, el JWT y la cabecera x-sim-cliente (la global de hoy por defecto)
let nf = 0
const comoApi = (db, q, { rol = 'authenticated', sub = A, cab = VIEJA } = {}) => {
  const f = path.join(m.pg.dir, `api${++nf}.sql`)
  writeFileSync(f, `begin; set local role ${rol}; select set_config('request.jwt.claims', ${L(JSON.stringify({ role: rol, sub }))}, true), set_config('request.jwt.claim.sub', ${L(sub)}, true), set_config('request.headers', ${L(JSON.stringify(cab == null ? {} : { 'x-sim-cliente': cab }))}, true) \\g /dev/null\n${q}\ncommit;`)
  const r = spawnSync(path.join(BIN, 'psql'), ['-h', m.pg.dir, '-p', m.pg.puerto, '-U', 'apiprueba', '-X', '-q', '-tA', '-v', 'ON_ERROR_STOP=1', '-d', db, '-f', f], { encoding: 'utf8', env: { PATH: process.env.PATH, LC_ALL: 'en_US.UTF-8' } })
  return { ok: r.status === 0, out: (r.stdout || '').trim(), err: (r.stderr || '').trim() }
}
const api = (db, q) => comoApi(db, q, { rol: 'service_role', sub: '', cab: null })
const CERRADA_RE = /sim_legado_cerrada: /
// la foto de todo lo de las sesiones v0 del alumno A (lo que una escritura podria cambiar)
const foto = d => m.uno(d, `select coalesce(string_agg(x, ' | ' order by x), '-') from (
  select 's ' || id || ' ' || coalesce(status, '-') || ' ' || balance::text || ' ' || coalesce(last_timestamp::text, '-') || ' ' || timeframe || ' ' || legado || ' ' || coalesce(terminal, '-') x from public.sim_sessions where motor_version = 0
  union all select 't ' || session_id || ' ' || id from public.sim_trades
  union all select 'd ' || session_id || ' ' || pair || ' ' || coalesce(data::text, '-') from public.session_drawings
  union all select 'c ' || session_id || ' ' || coalesce(config::text, '-') from public.session_chart_config) z`)
const trade = k => JSON.stringify({ id: u(900 + k), user_id: A, pair: 'EURUSD', side: 'BUY', lots: '1.00', entry_price: '1.10000', exit_price: '1.10100', pnl: '1.00', result: 'WIN', opened_at: '2026-01-05T10:00:00Z', closed_at: '2026-01-05T11:00:00Z' })
const hija = madre => ({ user_id: A, name: 'Reto · Fase 2', pair: 'EURUSD', timeframe: 'H1', date_from: '2026-01-01', date_to: '2026-07-01', capital: 100000, balance: 100000,
  status: 'active', challenge_type: '2F', challenge_phase: 2, challenge_parent_id: madre, last_timestamp: 3000 })
const pase = madre => `select public.sim_avanzar_fase_v0(${L(madre)}::uuid, 0::bigint, '110000'::numeric, 110000::numeric, 3000::bigint, ${L(JSON.stringify(hija(madre)))}::jsonb)::text;`
// una sesion v1 como la crea /api/sim/crear (creada_por_rpc, estado y mercado), insertada como el dueño (pasa el cupo)
const v1 = (id, user = A, padre = null) => `insert into public.sim_sessions (id, user_id, name, pair, timeframe, date_from, date_to, capital, balance, last_timestamp, motor_version, creada_por_rpc, estado, mercado, epoca, version, challenge_parent_id)
  values (${L(id)}, ${L(user)}, 'v1', 'EURUSD', 'H1', '2026-01-01', '2026-07-01', 10000, 10000, 2000, 1, true, '{}'::jsonb, '{}'::jsonb, 1, 1, ${L(padre)})`
const v0 = (id, user = A, extra = '') => `insert into public.sim_sessions (id, user_id, name, pair, timeframe, date_from, date_to, capital, balance, last_timestamp${extra ? ', challenge_type, challenge_phase' : ''})
  values (${L(id)}, ${L(user)}, 'v0', 'EURUSD', 'H1', '2026-01-01', '2026-07-01', ${extra ? "100000, 110000, 2000, '2F', 1" : '10000, 10000, 2000'})`
// las escrituras que el r4n ya no pide para una sesion «Simulador anterior», como las haria una pestaña vieja o la API
const ESCRITURAS = sid => [
  ['cliente · progreso (usePairData UPDATE last_timestamp)', () => [`update public.sim_sessions set last_timestamp = 9000 where id = ${L(sid)} returning 1;`, {}]],
  ['cliente · marco (_SessionInner UPDATE timeframe)', () => [`update public.sim_sessions set timeframe = 'M15' where id = ${L(sid)} returning 1;`, {}]],
  ['cliente · dibujos (INSERT session_drawings)', () => [`insert into public.session_drawings (user_id, session_id, pair, data) values (${L(A)}, ${L(sid)}, 'GBPUSD', '{"x":1}') returning 1;`, {}]],
  ['cliente · dibujos (UPDATE session_drawings)', () => [`update public.session_drawings set data = '{"x":2}' where session_id = ${L(sid)} and pair = 'EURUSD' returning 1;`, {}]],
  ['cliente · configuracion (UPDATE session_chart_config)', () => [`update public.session_chart_config set config = '{"y":2}' where session_id = ${L(sid)} returning 1;`, {}]],
  ['cliente · borrar un trade (DELETE sim_trades)', () => [`delete from public.sim_trades where session_id = ${L(sid)} returning 1;`, {}]],
  ['cliente · RPC sim_cierre_v0 (lib/sim/cierre.js)', () => [`select public.sim_cierre_v0(${L(sid)}, 10001, 3000, ${L(trade(1))}::jsonb);`, {}]],
  ['API · status del reto (challenge/advance, service_role)', () => [`update public.sim_sessions set status = 'failed_dd_total' where id = ${L(sid)} returning 1;`, { rol: 'service_role', sub: '', cab: null }]],
]
try {
  m.arranca()
  const P0 = 'p11o'
  m.base(P0)
  m.uno(P0, `grant select on auth.users to pgx; grant usage on schema storage to pgx; grant select on all tables in schema storage to pgx;
    do $r$ begin if not exists (select 1 from pg_roles where rolname = 'apiprueba') then create role apiprueba login noinherit; end if; end $r$; grant authenticated, anon, service_role to apiprueba`)
  const a4 = m.comoEjecutor(P0, S4B)
  ver('control: sim-004b aplicada en el montaje', a4.ok, err1(a4))
  for (const f of ANTES) {
    const r = m.comoEjecutor(P0, deEnsayoV15(readFileSync(path.join(REPO, f), 'utf8')))
    ver(`control: ${path.basename(f)} aplicada (sin bloques; el orden del corte 005 → 010)`, r.ok, err1(r))
  }
  m.alumno(P0, A); m.alumno(P0, B); m.alumno(P0, C); m.alumno(P0, D)
  // el rol que borra en auth.users (como el Hub), ANTES de medir las huellas (es catalogo: global y rel:auth.users)
  m.uno(P0, `do $r$ begin if not exists (select 1 from pg_roles where rolname = 'auth_admin_prueba') then create role auth_admin_prueba; end if; end $r$; grant usage on schema auth to auth_admin_prueba; grant select, delete on auth.users to auth_admin_prueba; grant auth_admin_prueba to apiprueba`)
  // A: una v0 con un trade, dibujos y configuracion; una madre v0 de reto superada en saldo; una v1; otra v0 para borrarla directa
  m.uno(P0, `${v0(S0)}; ${v0(MADRE, A, 'reto')}; ${v0(S2)}; ${v0(SB, B)}; ${v0(SC, C)}`)
  m.uno(P0, v1(S1))
  // REV1233-02: una lapida v0 de ANTES (borrada por sim_borrar_legacy) no se marca; y D: una madre v0 con su hija, con trades,
  // dibujos y configuracion, para el borrado desde auth.users (REV1233-05)
  m.uno(P0, `${v0(LP)}; select public.sim_borrar_legacy(${L(A)}, ${L(LP)}); ${v0(MD, D, 'reto')}`)
  m.uno(P0, `insert into public.sim_sessions (id, user_id, name, pair, timeframe, date_from, date_to, capital, balance, challenge_type, challenge_phase, challenge_parent_id)
      values (${L(HD)}, ${L(D)}, 'Fase 2', 'EURUSD', 'H1', '2026-01-01', '2026-07-01', 100000, 100000, '2F', 2, ${L(MD)});
    insert into public.sim_trades (id, session_id, user_id, pair, side, lots, entry_price, exit_price, pnl, result, opened_at, closed_at)
      values (${L(u(803))}, ${L(HD)}, ${L(D)}, 'EURUSD', 'BUY', 1, 1.1, 1.101, 1, 'WIN', '2026-01-05T10:00:00Z', '2026-01-05T11:00:00Z');
    insert into public.session_drawings (session_id, user_id, pair, data) values (${L(MD)}, ${L(D)}, 'EURUSD', '{}');
    insert into public.session_chart_config (session_id, user_id, config) values (${L(HD)}, ${L(D)}, '{}')`)
  m.uno(P0, `insert into public.sim_trades (id, session_id, user_id, pair, side, lots, entry_price, exit_price, pnl, result, opened_at, closed_at)
      values (${L(u(801))}, ${L(S0)}, ${L(A)}, 'EURUSD', 'BUY', 1, 1.1, 1.101, 1, 'WIN', '2026-01-05T10:00:00Z', '2026-01-05T11:00:00Z'),
             (${L(u(802))}, ${L(SB)}, ${L(B)}, 'EURUSD', 'BUY', 1, 1.1, 1.101, 1, 'WIN', '2026-01-05T10:00:00Z', '2026-01-05T11:00:00Z');
    insert into public.session_drawings (session_id, user_id, pair, data) values (${L(S0)}, ${L(A)}, 'EURUSD', '{"v":"[]"}'), (${L(S1)}, ${L(A)}, 'EURUSD', '{"v":"[]"}'), (${L(SB)}, ${L(B)}, 'EURUSD', '{"v":"[]"}');
    insert into public.session_chart_config (session_id, user_id, config) values (${L(S0)}, ${L(A)}, '{"y":1}'), (${L(SB)}, ${L(B)}, '{"y":1}')`)
  ver('control: A tiene 3 v0 vivas (una, madre de reto), 1 lapida v0 y 1 v1; B y C, una v0; D, madre e hija v0; con trades, dibujos y configuracion', m.uno(P0, `select string_agg(motor_version::text || coalesce(terminal, ''), ',' order by motor_version, terminal nulls first) from public.sim_sessions where user_id = ${L(A)}`) === '0,0,0,0borrada,1')
  const d = copia(P0, 'p11'), dd = copia(P0, 'p11d'), dc = copia(P0, 'p11c'), dr = copia(P0, 'p11r'), dm1 = copia(P0, 'p11m1'), dm2 = copia(P0, 'p11m2')
  const partidaRef = huella(dd)
  const rd = m.comoEjecutor(dd, CCv.sinBloques(S11))
  if (!rd.ok) throw new Error('destino sin bloques: ' + err1(rd))
  const REF = { partida: partidaRef, destino: huella(dd) }
  const H = {}
  for (const db of [d, dc, dm1, dm2]) { const p = huella(db); H[db] = { partida: p, destino: CCv.trasladaDestino(p, REF) } }
  const cambia = CCv.cambiaEntre(REF.partida, REF.destino)
  console.log(`  cambia (montaje): ${JSON.stringify(cambia)}`)
  const propias = k => k === 'dependencias' || k === `fn:${FIRMA}` || k === `fn:${FIRMA_CUPO}` || ['sim_sessions', 'sim_trades', 'session_drawings', 'session_chart_config'].some(t => k === `rel:public.${t}`)
  oraculo('S11', 'en el montaje, la sim-011 cambia SOLO su funcion, el cupo, las cuatro tablas (su disparador) y, si el catalogo lo cuenta, «dependencias»',
    cambia.includes(`fn:${FIRMA}`) && cambia.includes(`fn:${FIRMA_CUPO}`) && ['sim_sessions', 'sim_trades', 'session_drawings', 'session_chart_config'].every(t => cambia.includes(`rel:public.${t}`)) && cambia.every(propias), JSON.stringify(cambia))

  titulo('0 · tal cual y con otra huella: PARA')
  const r0 = m.comoEjecutor(d, S11)
  oraculo('S11', 'tal cual: ERROR S011-HUECO y nada marcado', !r0.ok && /S011-HUECO: /.test(r0.err) && m.uno(d, 'select count(*) from public.sim_sessions where legado') === '0', err1(r0))
  const mala = { partida: { ...H[d].partida, 'rel:public.no_existe': '0'.repeat(32) }, destino: { ...H[d].destino, 'rel:public.no_existe': '0'.repeat(32) } }
  const rc = m.comoEjecutor(d, CCv.rellena(S11, mala))
  ver('control: con una huella que no es la de la base, S011-CC', !rc.ok && /S011-CC: .*OTRA en: rel:public\.no_existe/.test(rc.err), err1(rc))

  titulo('1 · ROJO PREVIO (la base de bfa7bf6): una sesion «Simulador anterior» se escribe y se avanza; el cupo la cuenta')
  m.uno(dr, `update public.sim_sessions set legado = true where motor_version = 0`)
  for (const [que, q] of ESCRITURAS(S0)) { const [sql, o] = q(); const r = comoApi(dr, sql, o); ver(`ROJO PREVIO · ${que}: PASA`, r.ok, r.ok ? r.out : err1(r)) }
  { const r = api(dr, pase(MADRE)); ver('ROJO PREVIO · API · pase de fase v0 (sim_avanzar_fase_v0) de una madre legado: PASA y nace la hija', r.ok && /"avanzada"/.test(r.out) && m.uno(dr, `select count(*) from public.sim_sessions where challenge_parent_id = ${L(MADRE)}`) === '1', r.ok ? r.out.slice(0, 120) : err1(r)) }
  { const r = comoApi(dr, `${v0(u(301))} returning 1;`); ver('ROJO PREVIO · cliente · una sesion v0 nueva (dashboard): PASA', r.ok, err1(r)) }
  m.uno(dr, `delete from public.sim_sessions where id = ${L(u(301))}`)
  // el cupo: 6 raices legado de C (1 + 5) → una v1 nueva no entra (el disparador cuenta todas las raices)
  m.uno(dr, `${[1, 2, 3, 4, 5].map(k => v0(u(310 + k), C)).join(';')}; update public.sim_sessions set legado = true where motor_version = 0 and not legado`)
  { const r = m.pg.psql(v1(u(320), C), dr); ver('ROJO PREVIO · cupo · con 6 sesiones legado, una v1 nueva: «Limite de sesiones alcanzado»', !r.ok && /Limite de sesiones alcanzado/.test(r.err), err1(r)) }

  titulo('2 · aplicar')
  const f0 = foto(d)
  const r2 = m.comoEjecutor(d, CCv.rellena(S11, H[d]))
  oraculo('S11', 'se aplica: «FIN | sim-011 aplicada…»', r2.ok && /FIN\|sim-011 aplicada/.test(r2.out.split('\n').at(-1).replace(/ \| /, '|')), r2.ok ? r2.out.split('\n').join(' / ') : err1(r2))
  oraculo('S11', 'la base queda EXACTAMENTE en la huella de destino', CCv.cambiaEntre(huella(d), H[d].destino).length === 0, CCv.cambiaEntre(huella(d), H[d].destino).join(', '))
  oraculo('S11', 'el informe: «v0 vivas sin marca de legado: 0 · legado marcadas por sim-011: 7 · legado en total: 7 · v1: 1» (la lapida de antes, sin marcar)', /v0 vivas sin marca de legado: 0 · legado marcadas por sim-011: 7 · legado en total: 7 · v1: 1/.test(r2.out) && m.uno(d, `select legado from public.sim_sessions where id = ${L(LP)}`) === 'f', r2.out)
  oraculo('S11', 'la foto de cada una: origen sim-011, el saldo como texto exacto, last_timestamp y n_trades',
    m.uno(d, `select legado_snapshot::text from public.sim_sessions where id = ${L(S0)}`) === '{"saldo": "10000", "origen": "sim-011", "n_trades": 1, "last_timestamp": 2000}', m.uno(d, `select legado_snapshot::text from public.sim_sessions where id = ${L(S0)}`))
  oraculo('S11', 'el marcado no cambia nada mas de las v0 (la foto, salvo la marca de las vivas)', foto(d) === f0.split(' | ').map(x => / borrada$/.test(x) ? x : x.replace(' false ', ' true ')).join(' | '), foto(d))
  const ficha = m.uno(d, `select string_agg(x, ' | ' order by x) from (
      select 'fn ' || p.prosecdef || ' ' || p.provolatile::text || ' ' || array_to_string(p.proconfig, ',') || ' ' || (p.prosrc = ${L(CERRADA)}) || ' auth=' || has_function_privilege('authenticated', p.oid, 'EXECUTE') || ' anon=' || has_function_privilege('anon', p.oid, 'EXECUTE') || ' sr=' || has_function_privilege('service_role', p.oid, 'EXECUTE') x
        from pg_proc p where p.oid = ${L(FIRMA)}::regprocedure
      union all select 'cupo ' || p.prosecdef || ' ' || array_to_string(p.proconfig, ',') || ' ' || (p.prosrc = ${L(CUPO_NUEVO)}) from pg_proc p where p.oid = ${L(FIRMA_CUPO)}::regprocedure
      union all select 'trg ' || tgrelid::regclass || ' ' || tgtype::text || ' ' || tgenabled::text from pg_trigger where tgname = 'sim_legado_cerrada') z`)
  oraculo('S11', 'la ficha: la funcion INVOKER, VOLATILE, search_path vacio, su cuerpo, sin EXECUTE para nadie; el cupo DEFINER, search_path=public, el cuerpo nuevo; un disparador BEFORE INSERT/UPDATE/DELETE ROW activo en cada tabla',
    ficha === 'cupo true search_path=public true | fn false v search_path="" true auth=false anon=false sr=false | trg session_chart_config 31 O | trg session_drawings 31 O | trg sim_sessions 31 O | trg sim_trades 31 O', ficha)

  titulo('3 · despues: la sesion «Simulador anterior» no se escribe ni se avanza')
  for (const [que, q] of ESCRITURAS(S0)) {
    const antes = foto(d); const [sql, o] = q(); const r = comoApi(d, sql, o)
    oraculo('S11', `${que}: «sim_legado_cerrada: … solo lectura …» y nada cambia`, !r.ok && CERRADA_RE.test(r.err) && foto(d) === antes, r.ok ? 'PASO' : err1(r))
  }
  {
    const antes = foto(d); const r = api(d, pase(MADRE))
    oraculo('S11', 'API · pase de fase v0 (sim_avanzar_fase_v0) de una madre legado: rechazado y sin hija', !r.ok && CERRADA_RE.test(r.err) && foto(d) === antes && m.uno(d, `select count(*) from public.sim_sessions where challenge_parent_id = ${L(MADRE)}`) === '0', r.ok ? r.out : err1(r))
  }
  for (const [que, q, o] of [['cliente · una sesion v0 nueva (dashboard)', `${v0(u(301))} returning 1;`, {}], ['API · una sesion v0 nueva (challenge/create, service_role)', `${v0(u(302), A, 'reto')} returning 1;`, { rol: 'service_role', sub: '', cab: null }]]) {
    const r = comoApi(d, q, o)
    oraculo('S11', `${que}: «… el Simulador anterior esta retirado …»`, !r.ok && /sim_legado_cerrada: el Simulador anterior esta retirado/.test(r.err), r.ok ? 'PASO' : err1(r))
  }
  { const r = m.pg.psql(`update public.sim_sessions set legado = false where id = ${L(S0)}`, d); oraculo('S11', 'la marca no la quita nadie (tampoco el dueño): «… no se cambia …»', !r.ok && /no se cambia/.test(r.err), r.ok ? 'PASO' : err1(r)) }
  // la v1 sigue como siempre (con su cabecera); sim_comando ya rechazaba la legado (409 solo_lectura, sim-004b/006: sus pruebas)
  { const r = comoApi(d, `update public.sim_sessions set timeframe = 'M5' where id = ${L(S1)} returning 1; update public.session_drawings set data = '{"v":"[1]"}' where session_id = ${L(S1)} returning 1;`, { cab: PANTALLA_V1 })
    oraculo('S11', 'control: la sesion v1 sigue escribiendo (marco y dibujos, con la cabecera de su pantalla)', r.ok && r.out === '1\n1', r.ok ? r.out : err1(r)) }
  // el cupo: las 5 legado de C (1 + 4 mas) ya no cuentan → una v1 nueva entra; y 6 v1 de C → la siguiente no (control positivo)
  m.pg.psql(`alter table public.sim_sessions disable trigger sim_legado_cerrada; ${[1, 2, 3, 4, 5].map(k => v0(u(310 + k), C)).join(';')}; update public.sim_sessions set legado = true, legado_snapshot = '{"origen":"prueba"}' where motor_version = 0 and not legado; alter table public.sim_sessions enable trigger sim_legado_cerrada`, d)
  ver('control: C tiene 6 raices legado', m.uno(d, `select count(*) from public.sim_sessions where user_id = ${L(C)} and legado and challenge_parent_id is null`) === '6')
  { const r = m.pg.psql(v1(u(320), C), d); oraculo('S11', 'cupo · con 6 sesiones legado, una v1 nueva SI entra (no cuentan)', r.ok, err1(r)) }
  m.uno(d, [1, 2, 3, 4, 5].map(k => v1(u(320 + k), C)).join(';'))
  { const r = m.pg.psql(v1(u(330), C), d); oraculo('S11', 'cupo · control: con 6 v1, la siguiente no entra («Limite de sesiones alcanzado»)', !r.ok && /Limite de sesiones alcanzado/.test(r.err), err1(r)) }
  m.uno(d, `update public.sim_sessions set terminal = 'borrada', estado = null, mercado = null where id = ${L(u(325))}`)
  { const r = m.pg.psql(v1(u(331), C), d); oraculo('S11', 'cupo · una lapida v1 tampoco cuenta (como sim_crear_sesion)', r.ok, err1(r)) }

  titulo('3a · REV1233-01: el servidor tampoco cambia una sesion «Simulador anterior» viva')
  { const antes = foto(d); const r = api(d, `update public.sim_sessions set terminal = 'borrada', balance = 999 where id = ${L(S0)} returning 1;`)
    oraculo('S11', 'service_role · una «lapida» con otro saldo (balance 999): rechazada y nada cambia', !r.ok && CERRADA_RE.test(r.err) && foto(d) === antes, r.ok ? 'PASO' : err1(r)) }
  { const r = api(d, `update public.sim_sessions set terminal = 'borrada', name = 'otro' where id = ${L(S0)} returning 1;`)
    oraculo('S11', 'service_role · una «lapida» que cambia otra columna (name): rechazada', !r.ok && CERRADA_RE.test(r.err), r.ok ? 'PASO' : err1(r)) }
  { const r = api(d, `update public.sim_sessions set challenge_parent_id = null where id = ${L(HD)} returning 1;`)
    oraculo('S11', 'service_role · quitar la madre a una hija legado (SET NULL fuera de un borrado): rechazado', !r.ok && CERRADA_RE.test(r.err), r.ok ? 'PASO' : err1(r)) }
  { const r = api(d, `update public.sim_sessions set rev_saldo = rev_saldo + 1 where id = ${L(S0)} returning 1;`)
    oraculo('S11', 'service_role · el +1 de rev_saldo fuera de un disparador: rechazado', !r.ok && CERRADA_RE.test(r.err), r.ok ? 'PASO' : err1(r)) }
  { const r = comoApi(d, `delete from auth.users where id = ${L(D)} returning 1;`, { rol: 'auth_admin_prueba', sub: '', cab: null })
    oraculo('S11', 'borrar el usuario D desde auth.users (un rol que no es el dueño, como el Hub): madre e hija legado, trades, dibujos y configuracion, fuera',
      r.ok && m.uno(d, `select (select count(*) from public.sim_sessions where user_id = ${L(D)}) || '/' || (select count(*) from public.sim_trades where user_id = ${L(D)}) || '/' || (select count(*) from public.session_drawings where user_id = ${L(D)}) || '/' || (select count(*) from public.session_chart_config where user_id = ${L(D)})`) === '0/0/0/0', r.ok ? r.out : err1(r)) }
  { const r = comoApi(d, `insert into public.sim_trades (id, session_id, user_id, pair, side, lots, entry_price, exit_price, pnl, result, opened_at, closed_at) values (${L(u(804))}, ${L(S1)}, ${L(A)}, 'EURUSD', 'BUY', 1, 1.1, 1.101, 1, 'WIN', '2026-01-05T10:00:00Z', '2026-01-05T11:00:00Z') returning 1; insert into public.session_chart_config (session_id, user_id, config) values (${L(S1)}, ${L(A)}, '{}') returning 1;`, { cab: PANTALLA_V1 })
    oraculo('S11', 'control: la base no le cierra a la v1 los trades ni la configuracion (el disparador de la 011 no la mira)', r.ok && r.out === '1\n1', r.ok ? r.out : err1(r)) }

  titulo('3b · borrar sigue funcionando')
  { const r = api(d, `select public.sim_borrar_legacy(${L(A)}, ${L(S0)})::text;`)
    oraculo('S11', 'el alumno borra su sesion «Simulador anterior» (/api/sim/borrar → sim_borrar_legacy): lapida, sin trades ni dibujos',
      r.ok && /"ok": true/.test(r.out) && m.uno(d, `select terminal || ' ' || legado || ' ' || (select count(*) from public.sim_trades where session_id = ${L(S0)}) || ' ' || (select count(*) from public.session_drawings where session_id = ${L(S0)}) from public.sim_sessions where id = ${L(S0)}`) === 'borrada true 0 0', r.ok ? r.out : err1(r)) }
  { const r = comoApi(d, `delete from public.session_chart_config where session_id = ${L(S0)} returning 1;`)
    oraculo('S11', 'y lo que quede de una lapida el alumno lo puede borrar', r.ok, err1(r)) }
  { const r = comoApi(d, `delete from public.sim_sessions where id = ${L(S2)} returning 1;`)
    oraculo('S11', 'el DELETE directo del alumno de su sesion legado (dashboard de hoy): borrada', r.ok && r.out === '1' && m.uno(d, `select count(*) from public.sim_sessions where id = ${L(S2)}`) === '0', r.ok ? r.out : err1(r)) }
  { const r = api(d, `delete from public.sim_trades where user_id = ${L(B)}; delete from public.session_drawings where user_id = ${L(B)}; delete from public.session_chart_config where user_id = ${L(B)}; delete from public.sim_sessions where user_id = ${L(B)} returning 1;`)
    oraculo('S11', 'el wipe del admin (wipe-simulador.js: tabla a tabla, service_role) borra la legado de B', r.ok && m.uno(d, `select count(*) from public.sim_sessions where user_id = ${L(B)}`) === '0' && m.uno(d, `select count(*) from public.sim_trades where user_id = ${L(B)}`) === '0', err1(r)) }
  { m.pg.psql(`alter table public.sim_sessions disable trigger sim_legado_cerrada; insert into public.sim_sessions (id, user_id, name, pair, timeframe, date_from, date_to, capital, balance, challenge_type, challenge_phase, challenge_parent_id, legado, legado_snapshot)
      values (${L(HIJA)}, ${L(A)}, 'Fase 2', 'EURUSD', 'H1', '2026-01-01', '2026-07-01', 100000, 100000, '2F', 2, ${L(MADRE)}, true, '{"origen":"prueba"}'); alter table public.sim_sessions enable trigger sim_legado_cerrada`, d)
    const r = m.comoEjecutor(d, `delete from public.sim_sessions where id = '${MADRE}'`)
    oraculo('S11', 'borrar una madre legado con su hija (hub, cascada SET NULL de la hija): se borra y la hija queda sin madre', r.ok && m.uno(d, `select coalesce(challenge_parent_id::text, 'null') from public.sim_sessions where id = ${L(HIJA)}`) === 'null', err1(r)) }
  // REV1233-R2-02: la hija primero y despues la madre (sim_borrar_legacy vuelve a lapidar la hija, que ya es lapida)
  { m.pg.psql(`alter table public.sim_sessions disable trigger sim_legado_cerrada; ${v0(u(350), A, 'reto')}; insert into public.sim_sessions (id, user_id, name, pair, timeframe, date_from, date_to, capital, balance, challenge_type, challenge_phase, challenge_parent_id, legado, legado_snapshot, last_timestamp)
      values (${L(u(351))}, ${L(A)}, 'Fase 2', 'EURUSD', 'H1', '2026-01-01', '2026-07-01', 100000, 100000, '2F', 2, ${L(u(350))}, true, '{"origen":"sim-011"}', 2000); update public.sim_sessions set legado = true, legado_snapshot = '{"origen":"sim-011"}' where id = ${L(u(350))}; alter table public.sim_sessions enable trigger sim_legado_cerrada`, d)
    const h = api(d, `select public.sim_borrar_legacy(${L(A)}, ${L(u(351))})::text;`), r = api(d, `select public.sim_borrar_legacy(${L(A)}, ${L(u(350))})::text;`)
    oraculo('S11', 'borrar la Fase 2 legado (con progreso) y despues su madre (sim_borrar_legacy dos veces): las dos, lapida',
      h.ok && r.ok && /"ok": true/.test(r.out) && m.uno(d, `select string_agg(terminal, ',' order by id) from public.sim_sessions where id in (${L(u(350))}, ${L(u(351))})`) === 'borrada,borrada', h.ok ? (r.ok ? r.out : err1(r)) : err1(h)) }
  { const r = api(d, `select public.sim_borrar_alumno(${L(C)})::text;`)
    oraculo('S11', 'sim_borrar_alumno (el wipe por RPC) borra legado y v1 de C', r.ok && m.uno(d, `select count(*) from public.sim_sessions where user_id = ${L(C)}`) === '0', r.ok ? r.out.slice(0, 160) : err1(r)) }

  titulo('4 · mutantes (en copias): cada oraculo ve su fallo')
  for (const db of [dm1, dm2]) { const r = m.comoEjecutor(db, CCv.rellena(S11, H[db])); ver(`control: sim-011 aplicada en ${db}`, r.ok, err1(r)) }
  m.comoEjecutor(dm1, `drop trigger sim_legado_cerrada on public.session_drawings`)
  { const r = comoApi(dm1, ESCRITURAS(S0)[3][1]()[0]); ver('MUTANTE sin el disparador en session_drawings: el oraculo de los dibujos lo ve (PASA)', r.ok && r.out === '1', r.ok ? r.out : err1(r)) }
  { const ancho = CERRADA.replace("IF pg_catalog.pg_trigger_depth() OPERATOR(pg_catalog.>) 1\n           AND (pg_catalog.to_jsonb(NEW)", "IF (pg_catalog.to_jsonb(NEW)")
    ver('control: el mutante de lista blanca cambia el cuerpo', ancho !== CERRADA)
    m.comoEjecutor(dm1, `create or replace function public.sim_legado_cerrada() returns trigger language plpgsql volatile security invoker set search_path = '' as $mut$${ancho}$mut$`)
    const r = api(dm1, `update public.sim_sessions set challenge_parent_id = null where id = ${L(HD)} returning 1;`)
    ver('MUTANTE con la lista blanca del servidor sin «dentro de otro disparador»: el oraculo del SET NULL lo ve (PASA)', r.ok && r.out === '1', r.ok ? r.out : err1(r)) }
  m.comoEjecutor(dm2, `create or replace function public.enforce_sim_session_limit() returns trigger language plpgsql volatile security definer set search_path = public as $mut$${CUPO_VIEJO}$mut$`)
  m.pg.psql(`alter table public.sim_sessions disable trigger sim_legado_cerrada; ${[1, 2, 3, 4, 5].map(k => v0(u(310 + k), C)).join(';')}; update public.sim_sessions set legado = true where motor_version = 0 and not legado; alter table public.sim_sessions enable trigger sim_legado_cerrada`, dm2)
  { const r = m.pg.psql(v1(u(320), C), dm2); ver('MUTANTE con el cupo de hoy: el oraculo del cupo lo ve (6 legado → no entra)', !r.ok && /Limite de sesiones alcanzado/.test(r.err), err1(r)) }

  titulo('5 · reejecutar, otra definicion, vuelta atras')
  const r6 = m.comoEjecutor(d, CCv.rellena(S11, H[d]))
  oraculo('S11', 'reejecutar: «ya aplicada», el FIN y la huella de destino', r6.ok && /FIN\|sim-011 aplicada/.test(r6.out.split('\n').at(-1).replace(/ \| /, '|')) && CCv.cambiaEntre(huella(d), H[d].destino).length === 0, err1(r6))
  m.comoEjecutor(dc, `create function public.sim_legado_cerrada() returns trigger language plpgsql as $$ begin return new; end $$`)
  const r7 = m.comoEjecutor(dc, CCv.rellena(S11, H[dc]))
  oraculo('S11', 'una sim_legado_cerrada que no es la suya: ERROR S011-01 y no se marca nada', !r7.ok && /S011-01: ni partida ni destino/.test(r7.err) && m.uno(dc, 'select count(*) from public.sim_sessions where legado') === '0', err1(r7))
  const v0r = m.comoEjecutor(d, V11)
  oraculo('S11', 'la vuelta tal cual: V011-HUECO', !v0r.ok && /V011-HUECO: /.test(v0r.err), err1(v0r))
  // en d quedan: S0 (lapida legado), SB/C borradas, HIJA legado de prueba; marcadas por la 011 y vivas: ninguna mas → ponemos una
  m.pg.psql(`alter table public.sim_sessions disable trigger sim_legado_cerrada; ${v0(u(340))}; update public.sim_sessions set legado = true, legado_snapshot = '{"origen":"sim-011"}' where id = ${L(u(340))}; alter table public.sim_sessions enable trigger sim_legado_cerrada`, d)
  const v1r = m.comoEjecutor(d, CCv.rellena(V11, CCv.cruzada(H[d])))
  oraculo('S11', 'vuelta atras: «FIN | sim-011 deshecha…», sin disparadores ni funcion, el cupo de hoy, la huella de partida; desmarcada la viva; la lapida y la de otra marca, como estaban',
    v1r.ok && /sim-011 deshecha/.test(v1r.out) && m.uno(d, `select count(*) from pg_trigger where tgname = 'sim_legado_cerrada'`) === '0' && CCv.cambiaEntre(huella(d), H[d].partida).length === 0
    && m.uno(d, `select string_agg(id || ' ' || legado, ',' order by id) from public.sim_sessions where id in (${L(S0)}, ${L(HIJA)}, ${L(u(340))})`) === `${S0} true,${HIJA} true,${u(340)} false`,
    v1r.ok ? CCv.cambiaEntre(huella(d), H[d].partida).join(', ') + ' · ' + v1r.out.split('\n').join(' / ') : err1(v1r))
  { const r = comoApi(d, `update public.sim_sessions set last_timestamp = 9000 where id = ${L(u(340))} returning 1;`); oraculo('S11', 'tras la vuelta, la v0 desmarcada vuelve a escribirse (como hoy)', r.ok && r.out === '1', err1(r)) }
  const v2r = m.comoEjecutor(d, CCv.rellena(V11, CCv.cruzada(H[d])))
  oraculo('S11', 'reejecutar la vuelta atras: no cambia nada', v2r.ok && CCv.cambiaEntre(huella(d), H[d].partida).length === 0, err1(v2r))
  const r8 = m.comoEjecutor(d, CCv.rellena(S11, H[d]))
  oraculo('S11', 'y volver a aplicarla tras la vuelta: FIN, la huella de destino y la v0 otra vez marcada', r8.ok && /FIN\|sim-011 aplicada/.test(r8.out.split('\n').at(-1).replace(/ \| /, '|')) && CCv.cambiaEntre(huella(d), H[d].destino).length === 0 && m.uno(d, `select legado from public.sim_sessions where id = ${L(u(340))}`) === 't', err1(r8))
  // REV1233-R2-01: el wipe por RPC de un alumno con lapidas v0 (A: la de antes de la 011, LP, y las de ahora)
  { const r = api(d, `select public.sim_borrar_alumno(${L(A)})::text;`)
    oraculo('S11', 'sim_borrar_alumno de un alumno con lapidas v0 (de antes y de despues de la 011): todo fuera', r.ok && m.uno(d, `select count(*) from public.sim_sessions where user_id = ${L(A)}`) === '0', r.ok ? r.out.slice(0, 120) : err1(r)) }
} finally { m.cierra() }
fin()
