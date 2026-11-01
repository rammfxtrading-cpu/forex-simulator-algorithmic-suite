/**
 * sim-007 · sim_cierre_v0 RECHAZA LAS SESIONES v1 · ENSAYO EN POSTGRESQL 17 LOCAL (orden 1-193, P7, del CTO)
 *
 * Apagar la pantalla v1 = sim_servicio.mantenimiento = true + bandera apagada; las sesiones v1 quedan cerradas a escritura
 * y nunca se escriben por la pantalla de hoy. Aqui, la parte de la base: el cierre de hoy (sim_cierre_v0) con una sesion
 * motor_version = 1. Montaje: produccion segun s04 + sim-002/003/004a + sim-004b (pruebas/montaje-v1.mjs), aplicada por el
 * ejecutor de s06. La canonica v15 con la HUELLA del montaje (como sim-005.mjs). Datos INVENTADOS.
 *   0 tal cual: PARA (S007-HUECO); la vuelta tal cual, V007-HUECO; con otra huella, S007-CC
 *   1 antes (ROJO PREVIO): un cierre de la pantalla de hoy sobre una sesion v1 SE GUARDA (trade y saldo)
 *   2 aplicar: «FIN | sim-007 aplicada…»; mismo dueño, ACL y atributos; cuerpo = el de hoy + la comprobacion; huella exacta
 *   3 despues: el cierre sobre la sesion v1 → «sim_cierre_v0: sesion v1: …» y NADA guardado; sobre una v0, igual que hoy
 *   4 reejecutar: el mismo informe, nada cambia
 *   5 otro cuerpo: PARA (S007-01) sin tocar nada
 *   6 vuelta atras: el cuerpo de hoy, la huella de partida; el cierre v1 vuelve a pasar; reejecutarla no cambia nada
 *   7 encadenada con sim-005 y sim-006 (el orden del corte): se aplica igual
 * ⚠️ No prueba el editor de Supabase ni PostgREST de verdad.
 */
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { titulo, ver, oraculo, fin, REPO } from './lib.mjs'
import { hayPostgres } from './pg-ensayo.mjs'
import { montajeV1, L, conUidDelMontaje } from './montaje-v1.mjs'
import { migracion, vuelta, VIEJO, NUEVO, SHA_VIEJO, CAMBIO } from './genera-sim-007.mjs'
import * as CCv from './contexto-v15.mjs'
const CC = CCv.CC
const sha = t => createHash('sha256').update(t, 'utf8').digest('hex')
titulo('los .sql son los que genera pruebas/genera-sim-007.mjs; la canonica v15')
for (const [f, t] of [['sql/sim-007-cierre-v0-sin-v1.sql', migracion], ['sql/sim-007-vuelta-atras.sql', vuelta]])
  oraculo('S7', `${f}: identico al generado`, (() => { try { return readFileSync(path.join(REPO, f), 'utf8') === t } catch { return false } })())
{
  const c7 = CC.comprueba(migracion), cv = CC.comprueba(vuelta)
  oraculo('S7', 'dos bloques v15 tal cual y ORIGEN antes de su unica escritura, en la sim-007 y en su vuelta; los tres ⟦HUECO s-contexto v15⟧',
    c7.ok && c7.n === 2 && c7.origenes === 1 && cv.ok && cv.n === 2 && cv.origenes === 1 && CCv.conHuecos(migracion) && CCv.conHuecos(vuelta), JSON.stringify([c7, cv]))
  oraculo('S7', 'el cuerpo de partida es el aplicado (sha256 3f116e57…) y el nuevo es ese MAS la comprobacion, nada mas', sha(VIEJO) === SHA_VIEJO && NUEVO.replace(CAMBIO, '') === VIEJO && NUEVO.split(CAMBIO).length === 2)
}
if (!hayPostgres()) { ver('PostgreSQL 17 local: NO hay, la prueba no se ha ejecutado', false); fin() }
const S7 = readFileSync(path.join(REPO, 'sql/sim-007-cierre-v0-sin-v1.sql'), 'utf8')
const V7 = readFileSync(path.join(REPO, 'sql/sim-007-vuelta-atras.sql'), 'utf8')
const S4B = conUidDelMontaje(readFileSync(path.join(REPO, 'sql/sim-004b-contrato-v1.sql'), 'utf8'))
const u = k => `00000000-0000-4000-8000-${String(k).padStart(12, '0')}`
const A = u(1), S0 = u(101), S1 = u(102)
const m = montajeV1()
const err1 = r => (r.err || '').split('\n').find(l => /ERROR/.test(l)) ?? r.err
const SP = 'set search_path = pg_catalog, pg_temp;\n'
const mideT = (q, db) => { const r = m.comoEjecutor(db, SP + q); if (!r.ok) throw new Error('medir la huella: ' + r.err.slice(0, 300)); return r.out }
const huella = d => CCv.huella(mideT, d)
const H = {}
let REF = null
const mideH = d => { const partida = huella(d); H[d] = { partida, destino: REF ? CCv.trasladaDestino(partida, REF) : null }; return H[d] }
const copia = (de, db) => { const r = m.pg.psql(`create database ${db} template ${de}`, 'postgres'); if (!r.ok) throw new Error(`copia ${db}: ${r.err}`); return db }
const S7de = d => CCv.rellena(S7, H[d]), V7de = d => CCv.rellena(V7, CCv.cruzada(H[d]))
// el cuerpo, por su sha256 (psql recorta los saltos de linea del principio y del final)
const shaCuerpo = d => m.uno(d, `select encode(sha256(convert_to(prosrc, 'UTF8')), 'hex') from pg_proc where oid = 'public.sim_cierre_v0(uuid,numeric,bigint,jsonb)'::regprocedure`)
const cuerpo = d => { const h = shaCuerpo(d); return h === sha(VIEJO) ? VIEJO : h === sha(NUEVO) ? NUEVO : h }
const ficha = d => m.uno(d, `select p.proowner::regrole || '|' || coalesce(p.proacl::text, '-') || '|' || p.prosecdef || '|' || p.provolatile::text || '|' || array_to_string(p.proconfig, ',') from pg_proc p where oid = 'public.sim_cierre_v0(uuid,numeric,bigint,jsonb)'::regprocedure`)
try {
  m.arranca()
  const P0 = 'p7o'
  m.base(P0)
  m.uno(P0, 'grant select on auth.users to pgx; grant usage on schema storage to pgx; grant select on all tables in schema storage to pgx')
  const a4 = m.comoEjecutor(P0, S4B)
  ver('control: sim-004b aplicada en el montaje (como en produccion)', a4.ok, err1(a4))
  const d = copia(P0, 'p7'), dd = copia(P0, 'p7d'), d5 = copia(P0, 'p7x'), dc = copia(P0, 'p7c')
  m.alumno(d, A)
  // una sesion v0 (como las de hoy) y una v1 (como las que crea /api/sim/crear: creada_por_rpc, con estado y mercado)
  m.uno(d, `insert into public.sim_sessions (id, user_id, name, pair, timeframe, date_from, date_to, capital, balance, last_timestamp) values (${L(S0)}, ${L(A)}, 'v0', 'EURUSD', 'H1', '2026-01-01', '2026-07-01', 10000, 10000, 2000)`)
  m.uno(d, `alter table public.sim_sessions disable trigger user; insert into public.sim_sessions (id, user_id, name, pair, timeframe, date_from, date_to, capital, balance, last_timestamp, motor_version, creada_por_rpc, estado, mercado, epoca, version)
    values (${L(S1)}, ${L(A)}, 'v1', 'EURUSD', 'H1', '2026-01-01', '2026-07-01', 10000, 10000, 2000, 1, true, '{}'::jsonb, '{}'::jsonb, 1, 1); alter table public.sim_sessions enable trigger user`)
  ver('control: hay una sesion v0 y una v1 del alumno', m.uno(d, `select string_agg(motor_version::text, ',' order by motor_version) from public.sim_sessions where user_id = ${L(A)}`) === '0,1')
  let k = 500
  const firmado = `begin; set local role authenticated; select set_config('request.jwt.claims', ${L(JSON.stringify({ role: 'authenticated', sub: A }))}, true), set_config('request.jwt.claim.sub', ${L(A)}, true), set_config('request.headers', ${L(JSON.stringify({ 'x-sim-cliente': 'etapa1-1' }))}, true) \\g /dev/null\n`
  // el cierre de la pantalla de hoy (lib/sim/cierre.js): una llamada a sim_cierre_v0 como el alumno
  const cierra = (sid, saldo) => {
    const t = JSON.stringify({ id: u(k++), user_id: A, pair: 'EURUSD', side: 'BUY', lots: '1.00', entry_price: '1.10000', exit_price: '1.10100', pnl: '1.00', result: 'WIN', opened_at: '2026-01-05T10:00:00Z', closed_at: '2026-01-05T11:00:00Z' })
    return m.pg.psql(`${firmado}select public.sim_cierre_v0(${L(sid)}, ${saldo}, 3000, ${L(t)}::jsonb); commit;`, d)
  }
  const estado = sid => m.uno(d, `select (select count(*) from public.sim_trades where session_id = ${L(sid)}) || '/' || balance::text from public.sim_sessions where id = ${L(sid)}`)

  // la huella: partida aqui; destino en otra copia con la migracion SIN bloques (como la herramienta en la rama)
  const partidaRef = huella(dd)
  const rd = m.comoEjecutor(dd, CCv.sinBloques(S7))
  if (!rd.ok) throw new Error('destino sin bloques: ' + err1(rd))
  REF = { partida: partidaRef, destino: huella(dd) }
  mideH(d); mideH(dc)
  const cambia = CCv.cambiaEntre(REF.partida, REF.destino)
  console.log(`  cambia (montaje): ${JSON.stringify(cambia)}`)
  oraculo('S7', 'en el montaje, la sim-007 cambia SOLO sim_cierre_v0', JSON.stringify(cambia) === JSON.stringify(['fn:public.sim_cierre_v0(uuid,numeric,bigint,jsonb)']), JSON.stringify(cambia))
  const ficha0 = ficha(d)

  titulo('0 · tal cual (con el hueco): PARA y nada cambia')
  const r0 = m.comoEjecutor(d, S7)
  oraculo('S7', 'tal cual: ERROR S007-HUECO y el cuerpo de hoy', !r0.ok && /S007-HUECO: CC_PARTIDA, CC_DESTINO y CC_CAMBIA sin medir/.test(r0.err) && cuerpo(d) === VIEJO, r0.ok ? 'se aplico' : err1(r0))
  const v0 = m.comoEjecutor(d, V7)
  oraculo('S7', 'la vuelta atras tal cual: ERROR V007-HUECO', !v0.ok && /V007-HUECO: /.test(v0.err) && cuerpo(d) === VIEJO, v0.ok ? 'se aplico' : err1(v0))
  {
    const mala = { partida: { ...H[d].partida, 'rel:public.no_existe': '0'.repeat(32) }, destino: { ...H[d].destino, 'rel:public.no_existe': '0'.repeat(32) } }
    const rc = m.comoEjecutor(d, CCv.rellena(S7, mala))
    ver('control: con una huella que no es la de la base, ERROR S007-CC (OTRA en: rel:public.no_existe) y el cuerpo de hoy', !rc.ok && /S007-CC: el contexto no es el esperado: .*OTRA en: rel:public\.no_existe/.test(rc.err) && cuerpo(d) === VIEJO, rc.ok ? 'se aplico' : err1(rc))
  }

  titulo('1 · antes de sim-007 (el riesgo de apagar, § 5 del plan): el cierre de hoy escribe en una sesion v1')
  const r1 = cierra(S1, 10001)
  ver('ROJO PREVIO: sin sim-007, un cierre de la pantalla de hoy sobre la sesion v1 se guarda (1 trade, saldo 10001)', r1.ok && estado(S1) === '1/10001', r1.ok ? estado(S1) : err1(r1))

  titulo('2 · aplicar')
  const r2 = m.comoEjecutor(d, S7de(d))
  oraculo('S7', 'se aplica y la ultima fila dice «FIN | sim-007 aplicada…»', r2.ok && /FIN\|sim-007 aplicada/.test(r2.out.split('\n').at(-1).replace(/ \| /, '|')), r2.ok ? r2.out.split('\n').join(' / ') : err1(r2))
  oraculo('S7', 'el cuerpo es el nuevo; dueño, ACL, INVOKER, VOLATILE y search_path vacio, los de antes', cuerpo(d) === NUEVO && ficha(d) === ficha0, ficha(d))
  oraculo('S7', 'la base queda EXACTAMENTE en la huella de destino', CCv.cambiaEntre(huella(d), H[d].destino).length === 0, CCv.cambiaEntre(huella(d), H[d].destino).join(', '))

  titulo('3 · despues: la sesion v1, cerrada a escritura por el cierre de hoy; la v0, como siempre')
  const r3 = cierra(S1, 10002)
  oraculo('S7', 'el cierre sobre la sesion v1: ERROR «sim_cierre_v0: sesion v1: … es del simulador nuevo …» y nada guardado (sigue 1 trade, saldo 10001)',
    !r3.ok && /sim_cierre_v0: sesion v1: la sesion .* es del simulador nuevo y no se cierra por aqui; no se ha guardado nada/.test(r3.err) && estado(S1) === '1/10001', r3.ok ? 'se guardo: ' + estado(S1) : err1(r3) + ' · ' + estado(S1))
  const r4 = cierra(S0, 10003)
  oraculo('S7', 'el cierre sobre una sesion v0: se guarda como hoy (1 trade, saldo 10003)', r4.ok && estado(S0) === '1/10003', r4.ok ? estado(S0) : err1(r4))

  titulo('4 · reejecutar')
  const r5 = m.comoEjecutor(d, S7de(d))
  oraculo('S7', 'reejecutar: el mismo informe y nada cambia', r5.ok && r5.out === r2.out && cuerpo(d) === NUEVO && CCv.cambiaEntre(huella(d), H[d].destino).length === 0, r5.ok ? '' : err1(r5))

  titulo('5 · otro cuerpo: PARA')
  m.comoEjecutor(dc, `create or replace function public.sim_cierre_v0(p_session_id uuid, p_balance numeric, p_last_timestamp bigint, p_trade jsonb) returns uuid language plpgsql volatile security invoker set search_path = '' as $$ begin return null; end $$`)
  const r6 = m.comoEjecutor(dc, S7de(dc))
  oraculo('S7', 'sim_cierre_v0 con otro cuerpo: ERROR S007-01 y no se toca', !r6.ok && /S007-01: sim_cierre_v0 no tiene ni el cuerpo de hoy/.test(r6.err) && ![VIEJO, NUEVO].includes(cuerpo(dc)), r6.ok ? 'se aplico' : err1(r6))

  titulo('6 · vuelta atras')
  const v1 = m.comoEjecutor(d, V7de(d))
  oraculo('S7', 'vuelta atras: «FIN | sim-007 deshecha…», el cuerpo de hoy y la base EXACTAMENTE en la huella de partida',
    v1.ok && /sim-007 deshecha/.test(v1.out) && cuerpo(d) === VIEJO && ficha(d) === ficha0 && CCv.cambiaEntre(huella(d), H[d].partida).length === 0, v1.ok ? v1.out.split('\n').at(-1) : err1(v1))
  const r7 = cierra(S1, 10004)
  oraculo('S7', 'tras la vuelta atras, el cierre de hoy vuelve a escribir en la sesion v1 (lo de antes)', r7.ok && estado(S1) === '2/10004', r7.ok ? estado(S1) : err1(r7))
  const v2 = m.comoEjecutor(d, V7de(d))
  oraculo('S7', 'reejecutar la vuelta atras: no cambia nada', v2.ok && cuerpo(d) === VIEJO, v2.ok ? '' : err1(v2))

  titulo('7 · en el orden del corte: sim-005 → sim-006 → sim-007')
  const s5 = m.comoEjecutor(d5, CCv.sinBloques(readFileSync(path.join(REPO, 'sql/sim-005-progreso-monotono.sql'), 'utf8')))
  const s6 = m.comoEjecutor(d5, CCv.sinBloques(readFileSync(path.join(REPO, 'sql/sim-006-tope-de-pasos.sql'), 'utf8')))
  ver('control: sim-005 y sim-006 puestas (sin bloques)', s5.ok && s6.ok, err1(s5) || err1(s6))
  const p5 = huella(d5), H5 = { partida: p5, destino: CCv.trasladaDestino(p5, REF) }
  const r8 = m.comoEjecutor(d5, CCv.rellena(S7, H5))
  oraculo('S7', 'con sim-005 y sim-006 puestas, la sim-007 entera se aplica (su huella, medida en ese punto) y cambia lo mismo', r8.ok && cuerpo(d5) === NUEVO && CCv.cambiaEntre(huella(d5), H5.destino).length === 0, r8.ok ? '' : err1(r8))
} finally { m.cierra() }
fin()
