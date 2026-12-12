// EL HIJO DE motor-v1-real.mjs (orden 1-175): lib/servidor REAL + PostgreSQL desechable, en un proceso con sin-red.mjs y
// registro.mjs delante (como la tanda: el arnes de nodo no arranca sin ellos, y asi el servidor de la prueba no tiene red).
// Habla con el padre por IPC: { id, op: 'prepara'|'api'|'fila'|'cierra', ... } → { id, ok, valor | error }.
// orden 1-179 (a): el dia ancla del mercado de la prueba (crear exige las fechas dentro de lo publicado)
import { anclados } from '../mercado-ancla.mjs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import fs from 'node:fs'
const REPO = path.resolve(import.meta.dirname, '..', '..')
const USUARIO = 'aaaaaaaa-1111-4111-8111-111111111111', SESION = '5e5e5e5e-0000-4000-8000-000000000001'
const importa = p => import(pathToFileURL(path.join(REPO, p)).href)
// las velas de la pagina (sesion-comun.mjs velasDosSemanas, sin importar el arnes de Chrome)
function velasDosSemanas() {
  const fx = JSON.parse(fs.readFileSync(path.join(REPO, 'pruebas/fixtures/velas/eurusd-2026-03-02-semana.json'), 'utf8'))
  const s1 = fx.velas.map(([time, open, high, low, close]) => ({ time, open, high, low, close, volume: 1 }))
  return [...s1, ...s1.map(v => ({ ...v, time: v.time + 7 * 86400 }))]
}
const { montajeV1, L, conUidDelMontaje } = await import('../montaje-v1.mjs')
const { cerrojoEnMemoria } = await import('../cerrojo-falso.mjs')
const P = await importa('lib/mercado/publicador-v1.mjs'), PV = await importa('lib/mercado/publica-v1.mjs')
const SO = await importa('lib/servidor/sobre.mjs'), CR = await importa('lib/servidor/crear.mjs'), TO = await importa('lib/servidor/tomar.mjs')
const CO = await importa('lib/servidor/comando.mjs'), ES = await importa('lib/servidor/estado.mjs')
// orden 1-179 (d): el grafico v1 pide sus velas al servidor (en el codigo de antes, f54e987, no existe: la pagina no las pide)
const VE = await importa('lib/servidor/velas.mjs').catch(() => null)
const { minutoCerrado } = await importa('lib/mercado/calidad.mjs')
const fuente = p => fs.readFileSync(path.join(REPO, p), 'utf8')
// orden 1-193 (P1, r4f): sim-006 en v15; aqui, sin sus bloques de contexto (como la herramienta en la rama)
const { deEnsayoV15: deEnsayo } = await import('../montaje-v1.mjs')

// el mercado: EUR/USD con las velas de la pagina; el resto constante en los mismos minutos (sin los cerrados)
const eur = velasDosSemanas()
const PX = { AUDCAD: 0.9, AUDUSD: 0.65, GBPJPY: 190.5, GBPUSD: 1.3, NZDUSD: 0.6, USDCAD: 1.37, USDCHF: 0.88, USDJPY: 150.2 }
// orden 1-179 (ps04): con DESPLAZA_EURUSD (pips, argv del hijo) el mercado v1 de EURUSD va desplazado respecto a las velas de
// /api/candles del arnes: asi se ve de cual de las dos fuentes pinta el grafico. Por defecto 0 (ps01–ps03, cv01: igual que antes)
const DESPLAZA = Number(process.argv[2] ?? 0) / 1e4
const mueve = v => (DESPLAZA ? { ...v, open: Math.round((v.open + DESPLAZA) * 1e5) / 1e5, high: Math.round((v.high + DESPLAZA) * 1e5) / 1e5, low: Math.round((v.low + DESPLAZA) * 1e5) / 1e5, close: Math.round((v.close + DESPLAZA) * 1e5) / 1e5 } : v)
const velasDe = par => (par === 'EURUSD' ? eur.filter(v => !minutoCerrado(v.time)).map(mueve) : eur.filter(v => !minutoCerrado(v.time)).map(v => ({ time: v.time, open: PX[par], high: PX[par], low: PX[par], close: PX[par], volume: 1 })))
const o = new Map()
const almacen = { async lee(r) { return o.has(r) ? Buffer.from(o.get(r)) : null }, async sube(r, b, { upsert = false } = {}) { if (!upsert && o.has(r)) return 'existe'; o.set(r, Buffer.from(b)); return 'ok' }, async borra(r) { o.delete(r) }, async lista() { return [] } }
await PV.publica({ cerrojo: cerrojoEnMemoria(), almacen, planes: anclados(SO.PARES.map(par => P.planificaPar({ par, velas: velasDe(par), texto: '', anterior: null, diasAceptados: new Map() })), '2026-09-30'), dueno: 'mercado-v1-publica', ahora: '2026-10-14T09:00:00.000Z' })

const pg = montajeV1()
pg.arranca()
const d = 'navegador'
pg.base(d)
const a4 = pg.comoEjecutor(d, conUidDelMontaje(fuente('sql/sim-004b-contrato-v1.sql'))), a6 = pg.comoEjecutor(d, deEnsayo(fuente('sql/sim-006-tope-de-pasos.sql')))
if (!a4.ok || !a6.ok) { pg.cierra(); throw new Error('sim-004b/sim-006 no se aplicaron: ' + (a4.err + a6.err).slice(0, 300)) }
// orden 1-335 (O2): la sim-012 (el motivo segundo_plano del Play local), si esta en el arbol
if (fs.existsSync(path.join(REPO, 'sql/sim-012-segundo-plano.sql'))) {
  const a12 = pg.comoEjecutor(d, deEnsayo(fuente('sql/sim-012-segundo-plano.sql')))
  if (!a12.ok) { pg.cierra(); throw new Error('sim-012 no se aplico: ' + a12.err.slice(0, 300)) }
}
pg.alumno(d, USUARIO)
const uno = q => pg.uno(d, q)
const fila = async (id = SESION) => { const t = uno(`select row_to_json(s)::text from public.sim_sessions s where id = ${L(id)}`); return t ? JSON.parse(t) : null }
const puertos = { almacen, rpc: pg.rpc(d), parDeId: pg.parDeId(d), leeSesion: fila, ahora: () => Date.parse('2026-10-14T10:00:00Z') }
// orden 1-334 (bloque 1): los trozos del motor para el motor del navegador
const TZ = await importa('lib/servidor/trozos.mjs').catch(() => null)
const orden = { '/api/sim/tomar': TO.ordenTomar, '/api/sim/estado': ES.ordenEstado, '/api/sim/comando': CO.ordenComando, ...(VE ? { '/api/sim/velas': VE.ordenVelas } : {}), ...(TZ ? { '/api/sim/trozos': TZ.ordenTrozos } : {}) }
let n = 600000
const nuevoId = () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`

async function prepara({ hasta }) {
  const c = await CR.ordenCrear({ actor: USUARIO, cuerpo: { session_id: SESION, command_id: nuevoId(), epoca: 1, name: 'Practica', pair: 'EUR/USD', timeframe: 'M15', date_from: '2026-03-02', date_to: '2026-09-30', capital: '10000', challenge_type: null }, puertos })
  if (c.http !== 201) throw new Error('crear: ' + JSON.stringify(c).slice(0, 400))
  const t = await TO.ordenTomar({ actor: USUARIO, cuerpo: { session_id: SESION, command_id: nuevoId(), epoca: 1, cliente_id: 'preparacion', forzar: true }, puertos })
  for (let k = 0; k < 6; k++) {
    uno('update public.sim_alumnos set siguiente_avance_desde = null')
    const f = await fila()
    const cur = f.estado.reloj?.cursor ?? null
    if (cur != null && cur >= hasta) break
    const r = await CO.ordenComando({ actor: USUARIO, cuerpo: { session_id: SESION, command_id: nuevoId(), epoca: 1, cliente_id: 'preparacion', testigo: t.cuerpo.testigo, version_esperada: Number(f.version), tipo: 'avanzar', hasta, motivo: 'goto' }, puertos })
    if (r.http !== 200) throw new Error('avanzar: ' + JSON.stringify(r).slice(0, 400))
  }
  uno('update public.sim_alumnos set siguiente_avance_desde = null')
  // el escritor de la preparacion caduca: la pagina toma el suyo
  uno("update public.sim_arrendamientos set hasta = now() - interval '1 minute'")
  return fila()
}

// el gancho de app.mjs: /api/sim/* al servidor real; el resto, null (lo de siempre)
async function api({ ruta, cuerpo }) {
  const r = await orden[ruta]({ actor: USUARIO, cuerpo, puertos })
  if (r.http === 429 && r.cuerpo?.motivo === 'demasiados_avances') uno('update public.sim_alumnos set siguiente_avance_desde = null')
  return { http: r.http, cuerpo: r.cuerpo }
}
// una pagina nueva toma el escritor como al abrir: el de la pagina cerrada caduca
const caducaEscritor = () => { uno("update public.sim_arrendamientos set hasta = now() - interval '1 minute'"); return true }
// orden 1-179 (d): las velas que lee el MOTOR para la sesion (como comando.mjs: el manifiesto fijado en su estado, el lector
// y la fuente), en numeros (ticks / 10^digitos), para comparar con las del grafico de la pagina
const ME = await importa('lib/servidor/mercado.mjs'), CA = await importa('lib/motor/cartera.mjs'), FU = await importa('lib/motor/fuente.mjs'), IN = await importa('lib/motor/instrumentos.mjs')
async function velasMotor({ par = 'EURUSD', desde, hasta }) {
  const est = CA.deserializa(JSON.stringify((await fila()).estado)), car = est.esquema === 'reto@1' ? est.motor : est
  const m = (await ME.manifiestosFijados(almacen, car.versiones, [par]))[par]
  const fu = (await ME.creaLector({ almacen }).fuentes({ [par]: m }, { desde, hasta }))[par]
  const n = x => Number(IN.deTicks(par, x))
  return { fijado: FU.mercadoEfectivo(car.versiones, par), cursor: car.reloj.cursor, velas: fu.tramo(null, hasta, { desde }).velas.map(v => ({ time: v.time, open: n(v.open), high: n(v.high), low: n(v.low), close: n(v.close) })) }
}
// orden 1-197 (PSIMM8-01, el caso de Astra): una escritura de session_drawings que la pagina mando, con SUS cabeceras, en
// la base real como el alumno (authenticated, su uid, request.headers con su x-sim-cliente), con sim-005/007/008 aplicadas
// (la primera vez que se pide: las demas pruebas de Chrome no las ven). Responde como PostgREST: 200 con las filas o 400 con
// el error (P0001 de sim_v1_cerrada)
let conSim008 = false
const dibujoReal = ({ metodo, body, sid, pair, cab, rev = null }) => {
  if (!conSim008) {
    // orden 1-226 (r4m): y la sim-010 (la rev del servidor) si el codigo la trae
    for (const f of ['sql/sim-005-progreso-monotono.sql', 'sql/sim-007-cierre-v0-sin-v1.sql', 'sql/sim-008-v1-cerradas-y-mantenimiento.sql', 'sql/sim-010-rev-servidor.sql'].filter(f => fs.existsSync(path.join(REPO, f)))) {
      const r = pg.comoEjecutor(d, deEnsayo(fuente(f))); if (!r.ok) throw new Error(f + ': ' + r.err.slice(0, 300))
    }
    conSim008 = true
  }
  const cols = Object.keys(body)
  if (cols.some(x => !['session_id', 'user_id', 'pair', 'data', 'updated_at'].includes(x))) throw new Error('campo inesperado: ' + cols.join(','))
  // orden 1-226: con la sim-010, el filtro rev=eq.<n> del PATCH y la rev devuelta (como PostgREST con select=rev)
  const conRev = fs.existsSync(path.join(REPO, 'sql/sim-010-rev-servidor.sql'))
  const ret = conRev ? `json_build_object('session_id', session_id, 'rev', rev)::text` : 'session_id'
  const q = metodo === 'PATCH'
    ? `update public.session_drawings set ${cols.map(k => k + '=' + L(body[k])).join(',')} where session_id=${L(sid)} and pair=${L(pair)}${rev != null ? ` and rev=${L(rev)}` : ''} returning ${ret};`
    : `insert into public.session_drawings (${cols.join(',')}) values (${cols.map(k => L(body[k])).join(',')}) returning ${ret};`
  const r = pg.pg.psql(`begin;set local role authenticated;select set_config('request.jwt.claim.sub',${L(USUARIO)},true),set_config('request.headers',${L(JSON.stringify(cab == null ? {} : { 'x-sim-cliente': cab }))},true) \\g /dev/null
${q}
commit;`, d)
  return r.ok ? { estado: 200, cuerpo: r.out ? r.out.split('\n').filter(Boolean).map(x => (conRev ? JSON.parse(x) : { session_id: x })) : [] }
    : { estado: 400, cuerpo: { code: /ERROR:\s+23505|duplicate key/.test(r.err) ? '23505' : 'P0001', message: r.err.split('ERROR:')[1]?.split('CONTEXT:')[0]?.trim() || r.err } }
}
const leeDibujos = () => JSON.parse(uno("select coalesce(jsonb_agg(jsonb_build_object('session_id', session_id, 'pair', pair)), '[]'::jsonb) from public.session_drawings"))
const ops = { prepara, api, fila: () => fila(), caducaEscritor, velasMotor, dibujoReal, leeDibujos, cierra: () => { pg.cierra(); return true } }
process.on('message', async ({ id, op, arg }) => {
  try { const valor = await ops[op](arg); process.send({ id, ok: true, valor }); if (op === 'cierra') process.exit(0) }
  catch (e) { process.send({ id, ok: false, error: String(e?.stack ?? e) }) }
})
process.on('disconnect', () => { try { pg.cierra() } catch {} ; process.exit(0) })
// orden 1-183 (4): la carpeta de su PostgreSQL, para que el padre lo pare aunque este hijo muera sin poder hacerlo
process.send({ id: 0, ok: true, valor: 'listo', dir: pg.pg.dir })

