/**
 * V1C28 · LO QUE SE PIERDE AL RECARGAR (orden 1-344, punto 2: medirlo en cada caso). La pagina sale (pagehide o
 * visibilitychange oculta → alSalir) y MUERE: lo que no haya salido dentro de esa misma tarea (y sus microtareas) no sale
 * nunca; lo que ya estaba en vuelo llega (keepalive). Despues, lo confirmado en el servidor contra lo que se veia.
 *   A · Play a 60× (60 velas M1 por segundo) con los parametros de la pagina (confirmacion cada 2 s) y la latencia medida
 *       en dub1 (0,45 s por comando): cuatro recargas en momentos distintos. Lo perdido, en segundos de Play, ≤ 2 s en
 *       todas (decision de Ramon: «hasta ~2 s», con «Guardando…»)
 *   B · (informativo, sin oraculo) recargar justo despues de un Go to de 3 dias (mas de 2.400 min: dos tramos de
 *       segundo_plano) y de uno de 1 dia (un tramo): minutos de mercado perdidos
 * Banco de V1C25/V1C27 (montaje-v1 + sim-004b + sim-006 + sim-012, lib/servidor real).
 */
// orden 1-179 (a): el dia ancla del mercado de la prueba (crear exige las fechas dentro de lo publicado)
import { anclados } from '../mercado-ancla.mjs'
import { register } from 'node:module'
register('../espias-vela.mjs', import.meta.url)
const { titulo, ver, oraculo, fin, importa, fuente, asienta, escenario } = await import('../lib.mjs')
const { hayPostgres } = await import('../pg-ensayo.mjs')
const { montajeV1, L, conUidDelMontaje } = await import('../montaje-v1.mjs')
const { cerrojoEnMemoria } = await import('../cerrojo-falso.mjs')
const N = 1
const HOOK = await importa('components/useSesionV1.js').catch(() => null)
if (!HOOK?.default) { for (let i = 0; i < N; i++) oraculo('V1C28', `caso ${i}: sin components/useSesionV1.js no se puede`, false, 'no esta'); fin() }
const OR = await importa('lib/sim/v1/ordenes.js'), PA = await importa('lib/sim/v1/pantalla.js')
const PC = await import('../play-controlado.mjs')
const raf = PC.rafControlado()
const dormir = ms => new Promise(r => setTimeout(r, ms))
const hastaQue = async (f, ms) => { const t0 = Date.now(); while (!f() && Date.now() - t0 < ms) await dormir(20); return f() }

if (!hayPostgres()) { ver('PostgreSQL 17 local: NO hay', false); fin() }
const { banco, velasEnStorage } = await import('../banco-motor.mjs')
const P = await importa('lib/mercado/publicador-v1.mjs'), PV = await importa('lib/mercado/publica-v1.mjs')
const { minutoCerrado } = await importa('lib/mercado/calidad.mjs')
const CR = await importa('lib/servidor/crear.mjs'), TO = await importa('lib/servidor/tomar.mjs'), SO = await importa('lib/servidor/sobre.mjs')
const CO = await importa('lib/servidor/comando.mjs'), ES = await importa('lib/servidor/estado.mjs')
const VE = await importa('lib/servidor/velas.mjs')   // orden 1-179 (d): el grafico v1 pide sus velas al servidor
// orden 1-193 (P1, r4f): sim-006 en v15; aqui, sin sus bloques de contexto (como la herramienta en la rama)
const { deEnsayoV15: deEnsayo } = await import('../montaje-v1.mjs')
const S4B = conUidDelMontaje(fuente('sql/sim-004b-contrato-v1.sql')), S6 = deEnsayo(fuente('sql/sim-006-tope-de-pasos.sql'))
// ronda 1 de la 1-338 (montaje): el servidor del Play local es el de sim-012 (segundo_plano: 1 s entre dos, sin los 5 s de sim-006)
const S12 = deEnsayo(fuente('sql/sim-012-segundo-plano.sql'))

const u = k => `00000000-0000-4000-8000-${String(k).padStart(12, '0')}`
const U = iso => Date.parse(iso) / 1000
const M0 = U('2025-01-06T00:00:00Z'), m = k => M0 + 60 * k
const tx = x => JSON.stringify(x, (k, v) => (typeof v === 'bigint' ? `${v}n` : v))
const PX = { AUDCAD: 0.9, AUDUSD: 0.65, EURUSD: 1.1, GBPJPY: 190.5, GBPUSD: 1.3, NZDUSD: 0.6, USDCAD: 1.37, USDCHF: 0.88, USDJPY: 150.2 }
// EURUSD: 1,1 + 0,1 pip por minuto desde el lunes 00:00 (cada vela tiene su precio); vuelve a 1,1 cada 1.000 minutos
const precioEn = (par, t) => (par === 'EURUSD' ? Number((1.1 + (((t - M0) / 60) % 1000) * 0.00001).toFixed(5)) : PX[par])
function velasDe(par) { const o = []; for (let t = M0; t < U('2025-01-11T00:00:00Z'); t += 60) if (!minutoCerrado(t)) { const p = precioEn(par, t); o.push({ time: t, open: p, high: p, low: p, close: p, volume: 1 }) } return o }
function almacen() { const o = new Map(); return { o, async lee(r) { return o.has(r) ? Buffer.from(o.get(r)) : null }, async sube(r, b, { upsert = false } = {}) { if (!upsert && o.has(r)) return 'existe'; o.set(r, Buffer.from(b)); return 'ok' }, async borra(r) { o.delete(r) }, async lista() { return [] } } }
const mercado = almacen()
await PV.publica({ cerrojo: cerrojoEnMemoria(), almacen: mercado, planes: anclados(SO.PARES.map(par => P.planificaPar({ par, velas: velasDe(par), texto: '', anterior: null, diasAceptados: new Map() })), '2025-12-31'), dueno: 'mercado-v1-publica', ahora: '2026-10-14T09:00:00.000Z' })
const web = () => { const o = new Map(); return { getItem: k => (o.has(k) ? o.get(k) : null), setItem: (k, v) => o.set(k, String(v)), removeItem: k => o.delete(k) } }
const AL = u(1)
let nId = 97000
const nuevoId = () => u(++nId)
const cuenta = {}
const espia = (n, f) => (typeof f !== 'function' ? f : (...a) => { cuenta[n] = (cuenta[n] ?? 0) + 1; return f(...a) })
const espias = () => ({ ...cuenta, ...(globalThis.__espiasVela ?? {}) })
const cero = () => { for (const k of Object.keys(cuenta)) delete cuenta[k]; globalThis.__espiasVela = {} }
const sinCierres = () => { const e = espias(); return ['checkSLTP', 'checkLimitOrders', 'checkChallengeBreach', 'rutaComun', 'cierreEnVela'].every(k => !e[k]) }
escenario({})
velasEnStorage('EUR/USD', velasDe('EURUSD'), [2024], { tramoAbierto: true })

const pg = montajeV1()
try {
  pg.arranca()
  const d = 'x9'
  pg.base(d)
  const a4 = pg.comoEjecutor(d, S4B), a6 = pg.comoEjecutor(d, S6), a12 = pg.comoEjecutor(d, S12)
  ver('control: sim-004b, sim-006 y sim-012 aplicadas', a4.ok && a6.ok && a12.ok && pg.uno(d, 'select (public.sim_tope_segundo_plano())::text') === '2400', (a4.err + a6.err + a12.err).slice(0, 300))
  pg.alumno(d, AL)
  const uno = q => pg.uno(d, q)
  const leeSesion = async id => { const t = uno(`select row_to_json(s)::text from public.sim_sessions s where id = ${L(id)}`); return t ? JSON.parse(t) : null }
  const puertos = { almacen: mercado, rpc: pg.rpc(d), parDeId: pg.parDeId(d), leeSesion, ahora: () => Date.parse('2026-10-14T10:00:00Z') }
  const orden = { '/api/sim/crear': CR.ordenCrear, '/api/sim/tomar': TO.ordenTomar, '/api/sim/comando': CO.ordenComando, '/api/sim/estado': ES.ordenEstado, '/api/sim/velas': VE.ordenVelas }
  const llamadas = []
  // SIN RED: mientras caido, ninguna ruta contesta (como fetch sin conexion: lanza); al volver, todo como siempre
  let caido = false, fallos = 0
  let lentoMs = 0
  let muerta = false, perdidas = 0
  async function llama(ruta, { cuerpo }) {
    if (muerta) { perdidas++; return new Promise(() => {}) }   // la pagina ya no existe: nunca sale ni contesta
    if (caido) { fallos++; throw new TypeError('Failed to fetch') }
    if (lentoMs && ruta === '/api/sim/comando') await dormir(lentoMs)
    const r = await orden[ruta]({ actor: AL, cuerpo, puertos })
    llamadas.push({ tipo: cuerpo?.tipo ?? null, http: r.http, motivo: r.cuerpo?.motivo ?? null })
    if (r.http === 429 && r.cuerpo?.motivo === 'demasiados_avances') uno('update public.sim_alumnos set siguiente_avance_desde = null')
    return { http: r.http, cuerpo: r.cuerpo }
  }
  let ultimaCreacion = null, sesionWeb = null, ultimoSid = null
  const crea = async sid => (ultimaCreacion = await llama('/api/sim/crear', { cuerpo: { session_id: sid, command_id: nuevoId(), epoca: 1, name: 'S', pair: 'EUR/USD', timeframe: 'M1', date_from: '2025-01-06', date_to: '2025-12-31', capital: '100000', challenge_type: null } })).http === 201
  const cierraPestanas = () => uno("update public.sim_arrendamientos set hasta = now() - interval '1 minute'")
  let nS = 9100
  async function nueva() {
    const sid = u(++nS)
    const creada = await crea(sid)
    ver(`control: practica creada (${sid.slice(-4)})`, creada, tx(ultimaCreacion))
    if (!creada) fin()
    cierraPestanas()
    return sid
  }
  // la pagina de la sesion sid con SUS almacenes (localStorage y sessionStorage de la pestaña): recargar = otra pagina con
  // los mismos
  async function pagina(sid, almacenes) {
    process.env.NEXT_PUBLIC_SIM_V1_PANTALLA = 'encendido'
    const b = await banco({ sesion: await leeSesion(sid), userId: AL, espia, v1: { puertos: { llama, nuevoId, cadenciaMs: 2000, sinRespuestaMs: 30000, local: almacenes.local, almacenSesion: almacenes.sesion, plazoMs: 5000, leeTrades: async () => [], buscaHija: async () => null } } })
    for (let k = 0; k < 50 && !b.ps()?.ready; k++) { await asienta(20); await b.repinta() }
    b.arrancando = b.refs.v1Ref.current?.arranca()
    await b.arrancando
    await b.repinta()
    return b
  }

  const avisos = () => (globalThis.__simAvisos?.lista ?? []).map(a => a.texto)
  const vacia = () => { if (globalThis.__simAvisos) globalThis.__simAvisos.lista = [] }
  // el Play local a v velas/s hasta que la pantalla lo pare (G1) o pasen max velas; cortar: en la vela n se corta la red
  async function hastaG1(b, v, cortaEn) {
    const pv = b.refs.v1Ref.current, e = b.motor()
    e.speed = v
    const av = pv.avance({ engine: () => b.motor(), par: () => b.estado.activa })
    vacia()
    const r0 = av.play({ lote: 1 })
    let n = 0
    const t0 = Date.now()
    while (Date.now() - t0 < 15000 && e.isPlaying) {
      raf.frame(1000 / v * 1.0000001); await Promise.resolve()
      if (++n === cortaEn) caido = true
      await dormir(1000 / v)
    }
    return { av, pv, e, r0, n, ms: Date.now() - t0 }
  }
  // tras volver la red: fotogramas (por si se reanuda) mientras lo confirmado alcanza; devuelve si el Play volvio a sonar
  async function trasVolver(av, pv, e, ms = 30000) {
    caido = false
    const t0 = Date.now(); let sono = false, alcanzo = false
    while (Date.now() - t0 < ms) {
      if (pv.cursor() === e.currentTime) alcanzo = true
      if (e.isPlaying) { sono = true; break }
      raf.frame(50); await Promise.resolve(); await dormir(50)
    }
    return { sono, alcanzo, ms: Date.now() - t0 }
  }

  const AVZ = await importa('lib/sim/v1/avance.js')
  const cursorServidor = async sid => { const r = await ES.ordenEstado({ actor: AL, cuerpo: { session_id: sid }, puertos }); const c = AVZ.cursorDe(r.cuerpo); return c == null ? null : Number(typeof c === 'object' && c.$b ? c.$b : c) }
  // sale y muere: alSalir (lo de pagehide / visibilitychange) y, al acabar ESA tarea con sus microtareas, nada mas sale
  async function recarga(b) {
    const pv = b.refs.v1Ref.current, e = b.motor(), visto = e.currentTime
    // Astra: cierre abrupto, sin evento de salida
    await new Promise(r => setImmediate(r))
    muerta = true
    for (const a of avances) a.cierra?.()
    await dormir(3000)   // lo que estaba en vuelo (keepalive) llega
    return visto
  }
  const avances = []

  titulo('A · Play a 60×, cadencia 2 s, latencia 0,45 s: lo perdido al recargar ≤ 2 s de Play')
  const muestras = []
  // 4 recargas + 2 de B = 6 sesiones: el limite del plan basico
  for (const tras of [700, 1300, 2100, 2900]) {
    muerta = false
    const sid = await nueva()
    const b = await pagina(sid, { local: web(), sesion: web() })
    const pv = b.refs.v1Ref.current, e = b.motor()
    const av = pv.avance({ engine: () => b.motor(), par: () => b.estado.activa }); avances.push(av)
    await av.irA(m(2)); await av.alto()
    uno('update public.sim_alumnos set siguiente_avance_desde = null, segundo_plano_desde = null')
    lentoMs = 450
    e.speed = 60
    av.play({ lote: 1 })
    const t0 = Date.now()
    while (Date.now() - t0 < tras && e.isPlaying) { raf.frame(1000 / 60 * 1.0000001); await Promise.resolve(); await dormir(1000 / 60) }
    const visto = await recarga(b)
    const c = await cursorServidor(sid)
    const velas = (visto - (c ?? M0)) / 60
    muestras.push({ tras, visto: (visto - M0) / 60, confirmado: c == null ? null : (c - M0) / 60, perdidoVelas: velas, perdidoS: Math.round(velas / 60 * 100) / 100, perdidas })
    lentoMs = 0; perdidas = 0; avances.length = 0
  }
  console.log('    (informativo) A:', tx(muestras))
  ver('control A: en cada recarga el Play avanzo y algo se confirmo antes', muestras.every(x => x.visto > 2 && x.confirmado != null), tx(muestras))
  oraculo('V1C28', 'A · en las cuatro recargas, lo perdido ≤ 2 s de Play (a 60×: ≤ 120 velas M1)', muestras.every(x => x.perdidoS <= 2), tx(muestras))

  titulo('B · (informativo) recargar justo despues de un Go to')
  for (const dias of [1, 3]) {
    muerta = false
    const sid = await nueva()
    const b = await pagina(sid, { local: web(), sesion: web() })
    const pv = b.refs.v1Ref.current
    const av = pv.avance({ engine: () => b.motor(), par: () => b.estado.activa }); avances.push(av)
    await av.irA(m(2)); await av.alto()
    uno('update public.sim_alumnos set siguiente_avance_desde = null, segundo_plano_desde = null')
    lentoMs = 450
    const r = await av.irA(m(2 + dias * 1440))
    const visto = await recarga(b)
    const c = await cursorServidor(sid)
    console.log(`    (informativo) B · Go to de ${dias} dia(s) (${r?.conclusion}): visto ${(visto - M0) / 60} · confirmado ${c == null ? null : (c - M0) / 60} · perdido ${(visto - (c ?? M0)) / 60} min (reloj) · peticiones que no salieron ${perdidas}`)
    lentoMs = 0; perdidas = 0; avances.length = 0
  }
} finally { pg.cierra() }
fin()
