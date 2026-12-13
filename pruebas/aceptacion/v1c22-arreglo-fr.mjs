/**
 * V1C22 · EL ARREGLO FR (orden 1-329 del CTO; diseño revisiones-suite/2026-10-31-corte-simulador/diseno-fr-1-328.md). El PARA
 * del paso 13 de la Fase R (11-dic): el primer Play de la sesion «v1 prueba» en la vista previa dio 409 sin_arrendamiento
 * tras 37 s, con un hasta de 12-oct-2025 (1760302920) en una sesion que empieza el 9-abr-2026. Escrita para salir en ROJO
 * contra 2edafaf (lo que servia la vista previa) y en verde con el arreglo.
 *   A · P3, FR-06: una sesion NUEVA (cursor null) con el contexto cargado (velas de antes del inicio, como velas.js): el
 *       primer Play y el primer Step piden un hasta DESPUES del inicio (inicio − 60 es la base, como el servidor), y la
 *       animacion no recorre el contexto. El servidor, ante un avanzar que no pasa de la base: 422 hasta_invalido sin leer
 *       nada de Storage (antes: «sin avance» tras leer el mercado)
 *   B · P1, FR-01: la pestaña quieta mas de 60 s (el permiso caducado en la base) y luego Play: el servidor contesta 409
 *       sin_arrendamiento SIN leer Storage (A3), el cliente vuelve a tomar el permiso sin forzar y reenvia la MISMA clave
 *       (A1): el Play llega. Con otra pestaña viva escribiendo, no se le quita: usar_aqui, como siempre
 *   C · P2, FR-02: las lecturas de un comando en frio van A LA VEZ (mas de una en vuelo, nunca mas de A_LA_VEZ), con la
 *       latencia medida en la vista previa (0,37 s por lectura), y el resultado es el mismo que con latencia cero; un fallo
 *       se lanza en el orden de la lista (el mismo error que en serie)
 * Contra el servidor REAL (lib/servidor) y sim_comando en PostgreSQL desechable (montaje-v1 + sim-004b + sim-006), como
 * v1c04. Lo doble: el transporte y el almacen (con contador de lecturas y latencia a la carta). Datos inventados.
 */
import { anclados } from '../mercado-ancla.mjs'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { titulo, ver, oraculo, fin, importa, REPO } from '../lib.mjs'
import { hayPostgres } from '../pg-ensayo.mjs'
import { montajeV1, L, conUidDelMontaje } from '../montaje-v1.mjs'
import { cerrojoEnMemoria } from '../cerrojo-falso.mjs'
const AV = await importa('lib/sim/v1/avance.js').catch(() => null)
const CO = await importa('lib/servidor/comando.mjs').catch(() => null)
const N = 19
if (!AV?.creaAvance || !CO?.ordenComando) { for (let i = 0; i < N; i++) oraculo('V1C22', `caso ${i}: sin lib/sim/v1/avance.js ni lib/servidor/comando.mjs no se puede`, false, 'no esta'); fin() }
if (!hayPostgres()) { ver('PostgreSQL 17 local: NO hay', false); fin() }
const C = await importa('lib/sim/v1/cliente.js')
const P = await importa('lib/mercado/publicador-v1.mjs'), PV = await importa('lib/mercado/publica-v1.mjs')
const { minutoCerrado } = await importa('lib/mercado/calidad.mjs')
const CR = await importa('lib/servidor/crear.mjs'), TO = await importa('lib/servidor/tomar.mjs'), SO = await importa('lib/servidor/sobre.mjs')
const ES = await importa('lib/servidor/estado.mjs'), ME = await importa('lib/servidor/mercado.mjs')
const lee = p => readFileSync(path.join(REPO, p), 'utf8')
const { deEnsayoV15: deEnsayo } = await import('../montaje-v1.mjs')
const S4B = conUidDelMontaje(lee('sql/sim-004b-contrato-v1.sql')), S6 = deEnsayo(lee('sql/sim-006-tope-de-pasos.sql'))
// ronda 1 de la 1-338 (montaje): el servidor del Play local es el de sim-012 (segundo_plano), aplicada tras sim-006
const S12 = deEnsayo(lee('sql/sim-012-segundo-plano.sql'))

const u = k => `00000000-0000-4000-8000-${String(k).padStart(12, '0')}`
const U = iso => Date.parse(iso) / 1000
const M0 = U('2025-01-06T00:00:00Z'), m = k => M0 + 60 * k
const tx = x => JSON.stringify(x, (k, v) => (typeof v === 'bigint' ? `${v}n` : v))
const PX = { AUDCAD: 0.9, AUDUSD: 0.65, EURUSD: 1.1, GBPJPY: 190.5, GBPUSD: 1.3, NZDUSD: 0.6, USDCAD: 1.37, USDCHF: 0.88, USDJPY: 150.2 }
const precioEn = (par, t) => (par === 'EURUSD' && t >= m(10) && t < m(20) ? 1.09 : PX[par])
function velasDe(par) { const o = []; for (let t = M0; t < U('2025-01-11T00:00:00Z'); t += 60) if (!minutoCerrado(t)) { const p = precioEn(par, t); o.push({ time: t, open: p, high: p, low: p, close: p, volume: 1 }) } return o }
function almacenBase() { const o = new Map(); return { o, async lee(r) { return o.has(r) ? Buffer.from(o.get(r)) : null }, async sube(r, b, { upsert = false } = {}) { if (!upsert && o.has(r)) return 'existe'; o.set(r, Buffer.from(b)); return 'ok' }, async borra(r) { o.delete(r) }, async lista() { return [] } } }
const mercado = almacenBase()
await PV.publica({ cerrojo: cerrojoEnMemoria(), almacen: mercado, planes: anclados(SO.PARES.map(par => P.planificaPar({ par, velas: velasDe(par), texto: '', anterior: null, diasAceptados: new Map() })), '2025-12-31'), dueno: 'mercado-v1-publica', ahora: '2026-10-14T09:00:00.000Z' })
// el almacen del mercado con contador: lecturas, en vuelo (y su maximo) y latencia por lectura (ms, o una funcion)
function contado({ lat = 0 } = {}) {
  const c = { lecturas: 0, enVuelo: 0, maxEnVuelo: 0 }
  return Object.assign(c, {
    async lee(r) {
      c.lecturas++; c.enVuelo++; c.maxEnVuelo = Math.max(c.maxEnVuelo, c.enVuelo)
      try { const ms = typeof lat === 'function' ? lat() : lat; if (ms) await new Promise(res => setTimeout(res, ms)); return await mercado.lee(r) } finally { c.enVuelo-- }
    },
    sube: (...a) => mercado.sube(...a), borra: (...a) => mercado.borra(...a), lista: (...a) => mercado.lista(...a),
  })
}
// las velas M1 del par visible, como las tiene cargadas la pantalla: el CONTEXTO (los dias laborables de antes del inicio,
// como velas.js carga 6 meses antes) y la sesion
const CONTEXTO = []
for (let t = U('2024-12-30T00:00:00Z'); t < U('2025-01-04T00:00:00Z'); t += 60) if (!minutoCerrado(t)) CONTEXTO.push(t)
const SESION = velasDe('EURUSD').map(v => v.time)
const TIEMPOS = [...CONTEXTO, ...SESION]
const web = (de = null) => { const o = new Map(de?._o ?? []); return { _o: o, getItem: k => (o.has(k) ? o.get(k) : null), setItem: (k, v) => o.set(k, String(v)), removeItem: k => o.delete(k) } }
const AL = u(1)
let nId = 170000

const pg = montajeV1()
try {
  pg.arranca()
  // una base con sim-004b y sim-006 y una sesion de practica (desde el 6-ene-2025, M0). Cada pestaña: su cliente y su avance.
  // El comando ve el reloj REAL (puertos.ahora): el permiso caduca en la base con su reloj
  async function base(d, sid, { lat = 0 } = {}) {
    pg.base(d)
    const a4 = pg.comoEjecutor(d, S4B), a6 = ((r6, r12) => ({ ok: r6.ok && r12.ok, err: r6.err + r12.err }))(pg.comoEjecutor(d, S6), pg.comoEjecutor(d, S12))
    ver(`control (${d}): sim-004b y sim-006 aplicadas`, a4.ok && a6.ok, (a4.err + a6.err).slice(0, 200))
    pg.alumno(d, AL)
    const almacen = contado({ lat })
    const leeSesion = async id => { const t = pg.uno(d, `select row_to_json(s)::text from public.sim_sessions s where id = ${L(id)}`); return t ? JSON.parse(t) : null }
    // hayRecibo: como el puerto real (lib/servidor/http.mjs), contra la base
    const hayRecibo = async ({ session_id, command_id }) => pg.uno(d, `select count(*)::text from public.sim_recibos where session_id = ${L(session_id)} and command_id = ${L(command_id)}`) !== '0'
    const puertos = { almacen, cache: ME.creaCache(), rpc: pg.rpc(d), parDeId: pg.parDeId(d), leeSesion, hayRecibo, ahora: () => Date.now() }
    const pCrear = { ...puertos, ahora: () => Date.parse('2026-10-14T10:00:00Z') }
    const orden = { '/api/sim/tomar': TO.ordenTomar, '/api/sim/comando': CO.ordenComando, '/api/sim/estado': ES.ordenEstado }
    const vistos = [], fallos = [], fallosToma = []
    // tope de la prueba: contra 2edafaf el primer Play de una sesion nueva no acaba (cada lote se confirma sin mover el cursor y
    // el Play pide otro); pasados 40 comandos, el transporte falla (incierto) y el caso sale en rojo en vez de colgarse
    async function llama(ruta, { cuerpo }) {
      if (ruta === '/api/sim/comando' && vistos.filter(v => v.ruta === ruta).length >= 40) { vistos.push({ ruta, tope: true }); throw new Error('tope de la prueba: 40 comandos') }
      const l0 = almacen.lecturas, t0 = Date.now()
      // una toma que no llega (red, plazo): sin respuesta
      if (ruta === '/api/sim/tomar' && fallosToma.length) { fallosToma.shift(); vistos.push({ ruta, http: null, perdida: true }); throw new Error('red: la toma no llego') }
      // una respuesta perdida tras llegar al servidor (el comando se confirma; el cliente no se entera)
      if (ruta === '/api/sim/comando' && fallos.length && fallos[0].pierde === 'despues') { fallos.shift(); const p = await orden[ruta]({ actor: AL, cuerpo, puertos }); vistos.push({ ruta, command_id: cuerpo.command_id, cliente_id: cuerpo.cliente_id, tipo: cuerpo.tipo, http: p.http, perdida: true }); throw new Error('red: la respuesta se perdio') }
      const r = await orden[ruta]({ actor: AL, cuerpo, puertos })
      vistos.push({ ruta, command_id: cuerpo?.command_id, cliente_id: cuerpo?.cliente_id, tipo: cuerpo?.tipo, motivo: cuerpo?.motivo ?? null, hasta: cuerpo?.hasta ?? null, http: r.http, motivo_r: r.cuerpo?.motivo ?? null, repetido: r.cuerpo?.repetido === true, lecturas: almacen.lecturas - l0, ms: Date.now() - t0 })
      if (r.http === 429 && r.cuerpo?.motivo === 'demasiados_avances') pg.uno(d, 'update public.sim_alumnos set siguiente_avance_desde = null')
      return { http: r.http, cuerpo: r.cuerpo }
    }
    ver(`control (${d}): sesion creada`, (await CR.ordenCrear({ actor: AL, cuerpo: { session_id: sid, command_id: u(++nId), epoca: 1, name: 'S', pair: 'EUR/USD', timeframe: 'M1', date_from: '2025-01-06', date_to: '2025-12-31', capital: '100000', challenge_type: null }, puertos: pCrear })).http === 201)
    const uno = q => pg.uno(d, q)
    // duplicaDe: una pestaña DUPLICADA de otra (Chrome copia su sessionStorage: el mismo cliente_id y el testigo de entonces)
    async function pestana({ sinToma = false, duplicaDe = null } = {}) {
      if (sinToma) fallosToma.push(1)
      const almSesion = web(duplicaDe?.almSesion ?? null)
      const c = C.creaCliente({ sessionId: sid, usuario: AL, epoca: 1, llama, local: web(), sesion: almSesion, nuevoId: () => u(++nId), plazoMs: 30000, espera429Ms: 5 })
      const t = await c.toma(); await c.leeEstado()
      const animadas = []
      const av = AV.creaAvance({ cliente: c, tiempos: () => TIEMPOS, inicio: () => M0, alAnimar: async velas => { animadas.push(...velas) } })
      return { c, av, animadas, toma: t, almSesion }
    }
    // la pestaña quieta mas de 60 s: el permiso de la sesion, caducado en la base (la tabla y el sobre de la fila)
    const caduca = () => uno(`update public.sim_arrendamientos set hasta = clock_timestamp() - interval '1 second' where session_id = ${L(sid)};
      update public.sim_sessions set escritor = jsonb_set(escritor, '{hasta}', to_jsonb(clock_timestamp() - interval '1 second')) where id = ${L(sid)}`)
    return { almacen, vistos, fallos, fallosToma, uno, pestana, caduca, leeSesion: () => leeSesion(sid), puertos }
  }
  const cursorDe = e => e?.estado?.reloj?.cursor ?? null
  const min = x => (x == null ? null : (x - M0) / 60)

  titulo('A · P3 (FR-06): sesion nueva con su contexto cargado')
  const sA = await base('p17a', u(1701)), pA = await sA.pestana()
  ver('control: sesion nueva, sin cursor (version 0), y las velas cargadas empiezan ANTES del inicio (contexto)', cursorDe(pA.c.estado) === null && pA.c.estado.version === 0 && TIEMPOS[0] < M0 && TIEMPOS.includes(M0))
  const nA = sA.vistos.length
  const rA = await pA.av.play({ lote: 3, hasta: m(5) })
  const avA = sA.vistos.slice(nA).filter(v => v.ruta === '/api/sim/comando')
  oraculo('V1C22', 'A · el primer Play (lote 3) de una sesion nueva pide el hasta de la 3.ª vela DESDE el inicio (minuto 2), nunca del contexto',
    avA[0]?.hasta === m(2) && avA.every(v => v.hasta > M0 - 60), tx({ comandos: avA.length, primeros: avA.slice(0, 3).map(v => ({ hasta: v.hasta, min: min(v.hasta), http: v.http, motivo: v.motivo_r, tope: v.tope === true })) }))
  oraculo('V1C22', 'A · y llega: el cursor confirmado en el minuto 5, con cada avance en 200', rA.conclusion === 'llegado' && cursorDe(pA.c.estado) === m(5) && avA.length > 0 && avA.every(v => v.http === 200), tx({ c: rA.conclusion, cursor: min(cursorDe(pA.c.estado)), https: avA.map(v => v.http) }))
  oraculo('V1C22', 'A · la animacion no recorre el contexto: anima los minutos 0 a 5 de la sesion, una vez cada uno', tx(pA.animadas) === tx(SESION.filter(t => t <= m(5))), tx({ n: pA.animadas.length, primera: min(pA.animadas[0]), ultima: min(pA.animadas.at(-1)) }))
  const sA2 = await base('p17a2', u(1702)), pA2 = await sA2.pestana()
  const nA2 = sA2.vistos.length
  const rA2 = await pA2.av.paso()
  const avA2 = sA2.vistos.slice(nA2).filter(v => v.ruta === '/api/sim/comando')
  oraculo('V1C22', 'A · el primer Step de una sesion nueva avanza a la PRIMERA vela de la sesion (minuto 0), no a la del contexto', rA2.conclusion === 'confirmado' && avA2[0]?.hasta === M0 && cursorDe(pA2.c.estado) === M0, tx({ c: rA2.conclusion, hasta: avA2.map(v => min(v.hasta)), cursor: min(cursorDe(pA2.c.estado)) }))
  // el servidor: un avanzar con el hasta en el contexto (lo que mando la vista previa), directo por el cliente
  const sA3 = await base('p17a3', u(1703)), pA3 = await sA3.pestana()
  const l3 = sA3.almacen.lecturas
  const rA3 = await pA3.c.envia('avanzar', { hasta: TIEMPOS[2], motivo: 'play' })
  const vA3 = sA3.vistos.at(-1)
  oraculo('V1C22', 'A · el servidor, ante un avanzar con el hasta antes del inicio (el del contexto): 422 hasta_invalido, sin leer NADA de Storage',
    vA3.http === 422 && vA3.motivo_r === 'hasta_invalido' && sA3.almacen.lecturas === l3 && rA3.conclusion === 'invalido' && (await sA3.leeSesion()).version === 0, tx({ http: vA3.http, motivo: vA3.motivo_r, lecturas: sA3.almacen.lecturas - l3, c: rA3.conclusion }))

  titulo('B · P1 (FR-01): la pestaña quieta mas de 60 s y luego Play')
  const sB = await base('p17b', u(1711)), pB = await sB.pestana()
  ver('control: la pestaña tomo el permiso y la sesion va por el minuto 2', pB.toma.ok && (await pB.av.irA(m(2))).conclusion === 'llegado' && cursorDe(pB.c.estado) === m(2))
  sB.uno('update public.sim_alumnos set siguiente_avance_desde = null')
  sB.caduca()
  ver('control: el permiso de la sesion esta caducado en la base', sB.uno(`select (hasta < clock_timestamp())::text from public.sim_arrendamientos where session_id = ${L(u(1711))}`) === 'true')
  const nB = sB.vistos.length
  const rB = await pB.av.play({ lote: 3, hasta: m(5) })
  const vB = sB.vistos.slice(nB)
  const iB = vB.findIndex(v => v.ruta === '/api/sim/comando')
  const v409 = vB[iB]
  oraculo('V1C22', 'B · el primer comando tras la espera: 409 sin_arrendamiento SIN leer Storage (A3: el permiso se mira antes del calculo)', v409?.http === 409 && v409.motivo_r === 'sin_arrendamiento' && v409.lecturas === 0, tx(v409 && { http: v409.http, motivo: v409.motivo_r, lecturas: v409.lecturas }))
  const tras = vB.slice(iB + 1)
  oraculo('V1C22', 'B · el cliente vuelve a tomar el permiso SIN forzar y reenvia la MISMA clave, que se confirma (A1)',
    tras[0]?.ruta === '/api/sim/tomar' && tras[0].http === 200 && tras[1]?.ruta === '/api/sim/comando' && tras[1].command_id === v409?.command_id && tras[1].http === 200,
    tx(tras.slice(0, 3).map(v => ({ ruta: v.ruta, http: v.http, motivo: v.motivo_r, misma: v.command_id === v409?.command_id }))))
  oraculo('V1C22', 'B · y el Play llega al minuto 5 (sin usar_aqui ni aviso)', rB.conclusion === 'llegado' && cursorDe(pB.c.estado) === m(5), tx({ c: rB.conclusion, cursor: min(cursorDe(pB.c.estado)) }))
  // otra pestaña viva: la primera la tenia, caduco, la segunda la tomo (sin forzar) y escribe. La primera no se la quita
  const sB2 = await base('p17b2', u(1712)), p1 = await sB2.pestana()
  await p1.av.irA(m(2)); sB2.uno('update public.sim_alumnos set siguiente_avance_desde = null')
  sB2.caduca()
  const p2 = await sB2.pestana()
  ver('control: la segunda pestaña tomo el permiso caducado sin forzar', p2.toma.ok && p1.c.clienteId !== p2.c.clienteId)
  const r1 = await p1.av.play({ lote: 3, hasta: m(5) })
  const escritor = sB2.uno(`select cliente_id from public.sim_arrendamientos where session_id = ${L(u(1712))}`)
  oraculo('V1C22', 'B · con otra pestaña viva escribiendo, la primera NO le quita el permiso: usar_aqui, y el escritor sigue siendo la segunda',
    r1.conclusion === 'usar_aqui' && escritor === p2.c.clienteId && cursorDe(p1.c.estado) === m(2), tx({ c: r1.conclusion, escritorEsLaSegunda: escritor === p2.c.clienteId }))

  // ronda 1: una clave YA CONFIRMADA que no subio la version (un checkpoint: no cambia el estado) y cuya respuesta se perdio;
  // la pestaña queda quieta y otra toma el permiso. Su reintento trae su RECIBO (repetido), como antes del arreglo: el 409
  // adelantado no lo tapa ni hace falta volver a tomar el permiso
  const sB3 = await base('p17b3', u(1713)), q1 = await sB3.pestana()
  await q1.av.irA(m(2)); sB3.uno('update public.sim_alumnos set siguiente_avance_desde = null')
  const v3 = (await sB3.leeSesion()).version
  sB3.fallos.push({ pierde: 'despues' })
  const k1 = await q1.c.envia('checkpoint', {})
  const kid = sB3.vistos.at(-1).command_id
  ver('control: el checkpoint se confirmo en la base (recibo) sin subir la version, y su respuesta se perdio (incierto, en la cola)',
    k1.conclusion === 'incierto' && sB3.uno(`select count(*)::text from public.sim_recibos where command_id = ${L(kid)}`) === '1' && (await sB3.leeSesion()).version === v3 && q1.c.pendientes().length === 1,
    tx({ c: k1.conclusion, http: sB3.vistos.at(-1).http, cola: q1.c.pendientes().length }))
  sB3.caduca()
  const q2 = await sB3.pestana()
  ver('control: otra pestaña tomo el permiso caducado', q2.toma.ok)
  const nB3 = sB3.vistos.length
  const rec = await q1.c.recupera()
  const vB3 = sB3.vistos.slice(nB3)
  const h3 = rec.hechas?.[0]
  oraculo('V1C22', 'B · el reintento de una clave ya confirmada que no subio la version trae su recibo (repetido, confirmado), sin 409, sin volver a tomar el permiso y sin quitarselo a la otra pestaña',
    h3?.conclusion === 'confirmado' && h3.repetido === true && vB3.every(v => v.http !== 409 && v.ruta !== '/api/sim/tomar') && sB3.uno(`select cliente_id from public.sim_arrendamientos where session_id = ${L(u(1713))}`) === q2.c.clienteId && q1.c.pendientes().length === 0,
    tx({ c: h3?.conclusion, repetido: h3?.repetido, vistos: vB3.map(v => `${v.ruta} ${v.http}${v.motivo_r ? ' ' + v.motivo_r : ''}`) }))

  // ronda 2: con la pestaña quieta y el acceso revocado, la respuesta es la del acceso (403 sin_acceso, la cola vaciada), no
  // «abierta en otra pestaña»: el 409 adelantado llega antes de que la RPC mire el acceso, y la toma lo dice
  const sB4 = await base('p17b4', u(1714)), w1 = await sB4.pestana()
  await w1.av.irA(m(2)); sB4.uno('update public.sim_alumnos set siguiente_avance_desde = null')
  sB4.caduca()
  sB4.uno(`update public.profiles set simulador_activo = false where id = ${L(AL)}`)
  const rB4 = await w1.av.play({ lote: 3, hasta: m(5) })
  oraculo('V1C22', 'B · pestaña quieta y acceso revocado: sin_acceso (403) y la cola vacia, nunca usar_aqui',
    rB4.conclusion === 'sin_acceso' && rB4.http === 403 && w1.c.pendientes().length === 0 && cursorDe(w1.c.estado) === m(2), tx({ c: rB4.conclusion, http: rB4.http, cola: w1.c.pendientes().length }))

  // ronda 3: la toma al abrir falla (sin respuesta): la pestaña no tiene testigo; el primer Play la toma (sin forzar) y llega,
  // en vez de quedarse en usar_aqui hasta recargar (fallo anterior al arreglo)
  const sB5 = await base('p17b5', u(1715)), y1 = await sB5.pestana({ sinToma: true })
  ver('control: la toma al abrir no llego y la pestaña no tiene testigo', y1.toma.ok === false && !y1.c.testigo())
  const rB5 = await y1.av.play({ lote: 3, hasta: m(3) })
  oraculo('V1C22', 'B · sin testigo (la toma al abrir fallo), el primer Play toma el permiso sin forzar y llega', rB5.conclusion === 'llegado' && cursorDe(y1.c.estado) === m(3) && !!y1.c.testigo(), tx({ c: rB5.conclusion, motivo: rB5.motivo ?? null, cursor: min(cursorDe(y1.c.estado)) }))
  // ronda 3: la pestaña quieta, y la toma de A1 sin respuesta: la orden se queda en la cola como incierta (no usar_aqui)
  const sB6 = await base('p17b6', u(1716)), z1 = await sB6.pestana()
  await z1.av.irA(m(2)); sB6.uno('update public.sim_alumnos set siguiente_avance_desde = null')
  sB6.caduca(); sB6.fallosToma.push(1)
  const rB6 = await z1.av.play({ lote: 3, hasta: m(5) })
  oraculo('V1C22', 'B · pestaña quieta y la toma de A1 sin respuesta: incierto, con la orden en la cola (no usar_aqui)', rB6.conclusion === 'incierto' && z1.c.pendientes().length === 1, tx({ c: rB6.conclusion, cola: z1.c.pendientes().length }))
  const rB6b = await z1.av.play({ lote: 3, hasta: m(5) })
  oraculo('V1C22', 'B · y el siguiente Play reenvia esa orden (toma y misma clave) y llega al minuto 5', rB6b.conclusion === 'llegado' && cursorDe(z1.c.estado) === m(5) && z1.c.pendientes().length === 0, tx({ c: rB6b.conclusion, cursor: min(cursorDe(z1.c.estado)) }))

  // ronda 4: una pestaña DUPLICADA (mismo cliente_id, sessionStorage copiado) toma el permiso al abrirse; la original, con el
  // permiso vigente en la fila, recibe de la RPC el 409 sin_arrendamiento (testigo pisado), que NO es el adelantado: usar_aqui
  // como en 2edafaf, sin volver a tomar; las dos no se quitan el permiso en cada orden
  const sB7 = await base('p17b7', u(1717)), o1 = await sB7.pestana()
  await o1.av.irA(m(2)); sB7.uno('update public.sim_alumnos set siguiente_avance_desde = null')
  const o2 = await sB7.pestana({ duplicaDe: o1 })
  ver('control: la duplicada comparte cliente_id y tomo el permiso (testigo nuevo)', o2.toma.ok && o2.c.clienteId === o1.c.clienteId && o2.c.testigo() !== o1.c.testigo())
  const nB7 = sB7.vistos.length
  const rB7 = await o1.av.play({ lote: 3, hasta: m(5) })
  const vB7 = sB7.vistos.slice(nB7)
  const rB7b = await o2.av.play({ lote: 3, hasta: m(5) })
  oraculo('V1C22', 'B · pestaña duplicada: la original recibe usar_aqui sin volver a tomar el permiso, y la duplicada sigue escribiendo (llega al minuto 5)',
    rB7.conclusion === 'usar_aqui' && vB7.every(v => v.ruta !== '/api/sim/tomar') && rB7b.conclusion === 'llegado' && cursorDe(o2.c.estado) === m(5),
    tx({ original: rB7.conclusion, vistos: vB7.map(v => `${v.ruta} ${v.http}`), duplicada: rB7b.conclusion }))

  titulo('C · P2 (FR-02): las lecturas de un comando en frio, a la vez')
  const LAT = 370
  const sC = await base('p17c', u(1721), { lat: LAT }), pC = await sC.pestana()
  const lC = sC.almacen.lecturas
  const t0 = Date.now()
  const rC = await pC.c.envia('avanzar', { hasta: m(30), motivo: 'goto' })
  const ms = Date.now() - t0, nLect = sC.almacen.lecturas - lC
  const tope = ME.A_LA_VEZ ?? 1
  oraculo('V1C22', `C · en frio, con ${LAT} ms por lectura: mas de una lectura en vuelo y nunca mas de A_LA_VEZ (${ME.A_LA_VEZ})`, rC.conclusion === 'confirmado' && sC.almacen.maxEnVuelo > 1 && Number.isInteger(ME.A_LA_VEZ) && sC.almacen.maxEnVuelo <= ME.A_LA_VEZ, tx({ c: rC.conclusion, maxEnVuelo: sC.almacen.maxEnVuelo, lecturas: nLect }))
  // lo que tardan las rondas de lecturas a la vez (9 manifiestos; luego los trozos), mas 2 s para la base y el calculo (maquina cargada)
  const cota = (Math.ceil(9 / tope) + Math.ceil(Math.max(0, nLect - 9) / tope)) * LAT + 2000
  oraculo('V1C22', `C · y tarda lo de las rondas a la vez, no lo de la serie (${nLect} × ${LAT} ms): ≤ ${cota} ms`, rC.conclusion === 'confirmado' && ms <= cota && ms < nLect * LAT / 2, tx({ ms, serie: nLect * LAT, cota }))
  const sC0 = await base('p17c0', u(1722), { lat: () => Math.floor(Math.random() * 15) }), pC0 = await sC0.pestana()
  await pC0.c.envia('avanzar', { hasta: m(30), motivo: 'goto' })
  const fC = await sC.leeSesion(), fC0 = await sC0.leeSesion()
  oraculo('V1C22', 'C · el mismo estado guardado con latencia fija que con lecturas que acaban en cualquier orden', tx(fC.estado) === tx(fC0.estado) && cursorDe({ estado: fC.estado }) === m(30), tx({ cursor: min(cursorDe({ estado: fC.estado })), iguales: tx(fC.estado) === tx(fC0.estado) }))
  let err = null
  const tareas = [async () => 'a', async () => { await new Promise(r => setTimeout(r, 40)); throw new Error('segunda') }, async () => { throw new Error('tercera') }]
  try { await ME.enOrden(tareas, 3) } catch (e) { err = e?.message }
  const bien = typeof ME.enOrden === 'function' ? await ME.enOrden([async () => 1, async () => { await new Promise(r => setTimeout(r, 20)); return 2 }, async () => 3], 3) : null
  let lanzadas = 0
  const corta = Array.from({ length: 20 }, (_, i) => async () => { lanzadas++; if (i === 1) throw new Error('cae'); await new Promise(r => setTimeout(r, 10)); return i })
  let e2 = null; try { if (typeof ME.enOrden === 'function') await ME.enOrden(corta, 2) } catch (e) { e2 = e?.message }
  ver('(ronda 1) tras el primer fallo no se lanzan lecturas nuevas (de 20, con 2 a la vez, como mucho 3)', typeof ME.enOrden !== 'function' || (e2 === 'cae' && lanzadas <= 3), tx({ e2, lanzadas }))
  oraculo('V1C22', 'C · un fallo se lanza en el ORDEN de la lista (el de la segunda, aunque la tercera falle antes), como en serie; y los resultados, en su orden', err === 'segunda' && tx(bien) === tx([1, 2, 3]), tx({ err, bien }))
} finally { pg.cierra() }
fin()
