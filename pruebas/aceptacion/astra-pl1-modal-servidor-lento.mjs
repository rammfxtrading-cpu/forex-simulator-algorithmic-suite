/**
 * V1C26 · D1 DE EXTREMO A EXTREMO (orden 1-338, ronda 4): el provisional del Play local y lo confirmado no coinciden.
 *   A · el Worker ve un SL que el servidor no ve (un Worker en proceso ENVUELTO que sube el SL de la posicion en la entrada de
 *       provisional y compara: el «redondeo»; el motor del Worker y el del servidor son los reales). Play pasado el SL del
 *       Worker (control: lo pintado es el provisional: sin la posicion, con un trade provisional) y SIGUE sonando; la
 *       confirmacion por detras (cada 200 ms) confirma SIN el SL → D1: el aviso LITERAL «Hemos vuelto al último punto
 *       guardado. Pulsa Play para continuar.» UNA vez, el Play se para SOLO, lo visible en el cursor confirmado, sin
 *       provisional, y la pantalla = el servidor (la posicion con su SL, ningun trade).
 *       Rojo previo: el Worker envuelto que NO muta compara (D1 no ve la divergencia): el aviso y la parada en rojo; el
 *       tercero (pantalla = servidor) es el estado final, que tambien cuadra sin D1 (no discrimina: va como comprobacion)
 *   B · (1-344, B2 → (a)) el modal del reto solo con lo que diga el servidor: reto 2F, BUY 6 lotes en la vela 5, el precio baja
 *       en la 10 (breach diario). Sin confirmacion por detras (cadenciaMs lejos), el provisional ve el breach y el Play se
 *       para; en NINGUNA vela se ve el modal de fallo con el cursor confirmado antes del breach; y al final el modal SI esta
 *       (el servidor lo confirmo: el cursor en el breach). Rojo previo: el codigo de antes abre el modal con el provisional
 *   C · control negativo y B3 (ronda 4): el mismo mercado con el Worker SIN envolver y la confirmacion por detras cada 200 ms,
 *       el SL REAL en la vela 10: ningun aviso de D1, y despues de que una confirmacion por detras pase la vela del SL (sin
 *       pausar), la lista de trades de la pantalla tiene el cierre (no desaparece al recalcular el provisional)
 * Banco de V1C05 (montaje-v1 + sim-004b + sim-006 + sim-012, lib/servidor real, Worker en proceso con /api/sim/trozos).
 * Mercado: EURUSD 1,1 hasta el minuto 10 del 6-ene-2025; 1,09 del 10 al 19; 1,1 desde el 20.
 */
// orden 1-179 (a): el dia ancla del mercado de la prueba (crear exige las fechas dentro de lo publicado)
import { anclados } from '../mercado-ancla.mjs'
import { register } from 'node:module'
register('../espias-vela.mjs', import.meta.url)
const { titulo, ver, oraculo, fin, importa, fuente, asienta, escenario } = await import('../lib.mjs')
const { hayPostgres } = await import('../pg-ensayo.mjs')
const { montajeV1, L, conUidDelMontaje } = await import('../montaje-v1.mjs')
const { cerrojoEnMemoria } = await import('../cerrojo-falso.mjs')
const N = 7
const HOOK = await importa('components/useSesionV1.js').catch(() => null), CRV = await importa('lib/sim/v1/crear.js').catch(() => null)
if (!HOOK?.default || !CRV?.creaSesionV1) { for (let i = 0; i < N; i++) oraculo('V1C26', `caso ${i}: sin components/useSesionV1.js ni lib/sim/v1/crear.js no se puede`, false, 'no esta'); fin() }
if (!hayPostgres()) { ver('PostgreSQL 17 local: NO hay', false); fin() }
const { banco, velasEnStorage } = await import('../banco-motor.mjs')
const { router } = await import('../next-falso.mjs')
const OR = await importa('lib/sim/v1/ordenes.js'), VI = await importa('lib/sim/v1/vista.js'), BA = await importa('lib/sim/v1/bandera.js')
const P = await importa('lib/mercado/publicador-v1.mjs'), PV = await importa('lib/mercado/publica-v1.mjs')
const { minutoCerrado } = await importa('lib/mercado/calidad.mjs')
const CR = await importa('lib/servidor/crear.mjs'), TO = await importa('lib/servidor/tomar.mjs'), SO = await importa('lib/servidor/sobre.mjs')
const CO = await importa('lib/servidor/comando.mjs'), ES = await importa('lib/servidor/estado.mjs'), FA = await importa('lib/servidor/fase.mjs')
const VE = await importa('lib/servidor/velas.mjs')   // orden 1-179 (d): el grafico v1 pide sus velas al servidor
// ORDEN 1-335 (bloque 4; FR-07): el Play, el Step y el Go to de v1 son LOCALES (el motor de la pagina; fotogramas
// controlados, pruebas/play-controlado.mjs) y lo economico al instante es el PROVISIONAL del Worker (en proceso, con
// /api/sim/trozos: el mismo motor y los mismos trozos); el servidor confirma por detras (segundo_plano) y al pausar o antes
// de una orden (alto). Cada Play se pausa en su vela y se confirma; «llegado»: lo visible y lo confirmado en ella;
// «terminada»: el Play se paro solo en el final de la sesion (el breach) y lo confirmado es ese final
const TZ = await importa('lib/servidor/trozos.mjs')
const PAN = await importa('lib/sim/v1/pantalla.js')
const SD = await importa('lib/sessionData.js')
const PC = await import('../play-controlado.mjs')
await PC.cargaOps()
const raf = PC.rafControlado()
const terminadaEn = pv => { const e = pv.cliente.estado?.estado; return !!e && (e.esquema === 'reto@1' ? e.estado !== 'en_curso' : e.estado !== 'activo') }
async function playHasta(av, pv, engine, t, cadaVela = () => PC.provisionalAlDia(av, engine)) {
  const r0 = av.play({ lote: 10 })
  await raf.hasta(engine, t, { cadaVela })
  const solo = !engine.isPlaying
  await av.alto()
  const c = pv.cursor()
  return { conclusion: r0.conclusion !== 'reproduciendo' ? r0.conclusion : solo && terminadaEn(pv) ? 'terminada' : engine.currentTime === t && c === t ? 'llegado' : 'pausado' }
}
const CA = await importa('lib/motor/cartera.mjs')
// orden 1-193 (P1, r4f): sim-006 en v15; aqui, sin sus bloques de contexto (como la herramienta en la rama)
const { deEnsayoV15: deEnsayo } = await import('../montaje-v1.mjs')
const S4B = conUidDelMontaje(fuente('sql/sim-004b-contrato-v1.sql')), S6 = deEnsayo(fuente('sql/sim-006-tope-de-pasos.sql'))
// ronda 1 de la 1-338 (montaje): el servidor del Play local es el de sim-012 (segundo_plano), aplicada tras sim-006
const S12 = deEnsayo(fuente('sql/sim-012-segundo-plano.sql'))

const u = k => `00000000-0000-4000-8000-${String(k).padStart(12, '0')}`
const U = iso => Date.parse(iso) / 1000
const M0 = U('2025-01-06T00:00:00Z'), m = k => M0 + 60 * k
const tx = x => JSON.stringify(x, (k, v) => (typeof v === 'bigint' ? `${v}n` : v))
const PX = { AUDCAD: 0.9, AUDUSD: 0.65, EURUSD: 1.1, GBPJPY: 190.5, GBPUSD: 1.3, NZDUSD: 0.6, USDCAD: 1.37, USDCHF: 0.88, USDJPY: 150.2 }
// orden 1-127 (g): EURUSD sin velas del minuto 100 al 109 (un hueco de 10 minutos, menor que el maximo de 15)
const huecoI = (par, t) => par === 'EURUSD' && t >= m(100) && t < m(110)
const precioEn = (par, t) => (par === 'EURUSD' && t >= m(10) && t < m(20) ? 1.09 : PX[par])
function velasDe(par) { const o = []; for (let t = M0; t < U('2025-01-11T00:00:00Z'); t += 60) if (!minutoCerrado(t) && !huecoI(par, t)) { const p = precioEn(par, t); o.push({ time: t, open: p, high: p, low: p, close: p, volume: 1 }) } return o }
function almacen() { const o = new Map(); return { o, async lee(r) { return o.has(r) ? Buffer.from(o.get(r)) : null }, async sube(r, b, { upsert = false } = {}) { if (!upsert && o.has(r)) return 'existe'; o.set(r, Buffer.from(b)); return 'ok' }, async borra(r) { o.delete(r) }, async lista() { return [] } } }
const mercado = almacen()
await PV.publica({ cerrojo: cerrojoEnMemoria(), almacen: mercado, planes: anclados(SO.PARES.map(par => P.planificaPar({ par, velas: velasDe(par), texto: '', anterior: null, diasAceptados: new Map() })), '2025-12-31'), dueno: 'mercado-v1-publica', ahora: '2026-10-14T09:00:00.000Z' })
const web = () => { const o = new Map(); return { getItem: k => (o.has(k) ? o.get(k) : null), setItem: (k, v) => o.set(k, String(v)), removeItem: k => o.delete(k) } }
const AL = u(1)
let nId = 50000
const nuevoId = () => u(++nId)
// los espias: las refs puente del banco y las dos funciones de la regla de la vela
const cuenta = {}
const espia = (n, f) => (typeof f !== 'function' ? f : (...a) => { cuenta[n] = (cuenta[n] ?? 0) + 1; return f(...a) })
const espias = () => ({ ...cuenta, ...(globalThis.__espiasVela ?? {}) })
const cero = () => { for (const k of Object.keys(cuenta)) delete cuenta[k]; globalThis.__espiasVela = {} }
const sinCierres = () => { const e = espias(); return ['checkSLTP', 'checkLimitOrders', 'checkChallengeBreach', 'rutaComun', 'cierreEnVela'].every(k => !e[k]) }
// la pagina pide las velas del par visible a /api/candles (Storage doble), como siempre
escenario({})
velasEnStorage('EUR/USD', velasDe('EURUSD'), [2024], { tramoAbierto: true })
const pg = montajeV1()
try {
  pg.arranca()
  async function base(d) {
    pg.base(d)
    const a4 = pg.comoEjecutor(d, S4B), a6 = ((r6, r12) => ({ ok: r6.ok && r12.ok, err: r6.err + r12.err }))(pg.comoEjecutor(d, S6), pg.comoEjecutor(d, S12))
    ver(`control (${d}): sim-004b y sim-006 aplicadas`, a4.ok && a6.ok, (a4.err + a6.err).slice(0, 200))
    pg.alumno(d, AL)
    const uno = q => pg.uno(d, q)
    const leeSesion = async id => { const t = uno(`select row_to_json(s)::text from public.sim_sessions s where id = ${L(id)}`); return t ? JSON.parse(t) : null }
    const puertos = { almacen: mercado, rpc: pg.rpc(d), parDeId: pg.parDeId(d), leeSesion, ahora: () => Date.parse('2026-10-14T10:00:00Z') }
    const orden = { '/api/sim/mercado': CR.ordenMercado, '/api/sim/crear': CR.ordenCrear, '/api/sim/tomar': TO.ordenTomar, '/api/sim/comando': CO.ordenComando, '/api/sim/estado': ES.ordenEstado, '/api/sim/velas': VE.ordenVelas, '/api/sim/avanzar-fase': FA.ordenFase, '/api/sim/trozos': TZ.ordenTrozos }
    const llamadas = []
    async function llama(ruta, { cuerpo }) {
      const r = await orden[ruta]({ actor: AL, cuerpo, puertos })
      llamadas.push({ ruta, tipo: cuerpo?.tipo ?? null, http: r.http, motivo: cuerpo?.motivo ?? null, par: cuerpo?.par ?? null, hasta: cuerpo?.hasta ?? null })
      if (r.http === 429 && r.cuerpo?.motivo === 'demasiados_avances') uno('update public.sim_alumnos set siguiente_avance_desde = null')
      return { http: r.http, cuerpo: r.cuerpo }
    }
    const trades = sid => JSON.parse(uno(`select coalesce(json_agg(json_build_object('id', id, 'pair', pair, 'side', side, 'entry_price', entry_price, 'exit_price', exit_price, 'lots', lots, 'pnl', pnl, 'result', result, 'closed_at', closed_at) order by closed_at, id), '[]')::text from public.sim_trades where session_id = ${L(sid)}`))
    const filasTrades = sid => JSON.parse(uno(`select coalesce(json_agg(t order by closed_at, id), '[]')::text from (select id, pair, side, entry_price, exit_price, lots, sl_price, tp_price, rr, pnl, result, opened_at, closed_at from public.sim_trades where session_id = ${L(sid)}) t`))
    const puertosPagina = sid => ({ llama, nuevoId, local: web(), almacenSesion: web(), plazoMs: 3000, creaWorker: PC.workerEnProceso, provMs: 5,
      // las filas como las lee la pagina (useSesionV1: tradesDeSesion + deFila, con closeTime y openTime); sin deFila (codigo
      // de antes), la forma de entonces
      leeTrades: async () => (HOOK.deFila ? filasTrades(sid).map(HOOK.deFila) : trades(sid).map(t => ({ id: t.id, pair: t.pair, side: t.side, entry: t.entry_price, exit: t.exit_price, lots: t.lots, pnl: t.pnl, result: t.result }))),
      buscaHija: async () => uno(`select id from public.sim_sessions where challenge_parent_id = ${L(sid)} limit 1`) || null })
    const servidor = async sid => VI.vistaDe((await ES.ordenEstado({ actor: AL, cuerpo: { session_id: sid }, puertos })).cuerpo)
    return { d, uno, llama, llamadas, leeSesion, puertos, trades, puertosPagina, servidor }
  }
  // la pagina con la pantalla v1 (si la bandera esta encendida); espera a que el par visible tenga velas
  async function pagina(B, sid, cambia = {}) {
    const fila = await B.leeSesion(sid)
    cero()
    // como la pagina al cambiar de sesion (_SessionInner: clearCurrentTime): el reloj maestro de la sesion de antes no vale
    // aqui (con el Play local, lo visible por delante de lo confirmado se confirma por detras)
    SD.clearCurrentTime()
    const b = await banco({ sesion: fila, userId: AL, v1: { puertos: { ...B.puertosPagina(sid), ...cambia } }, espia })
    for (let k = 0; k < 50 && !b.ps()?.ready; k++) { await asienta(20); await b.repinta() }
    await b.refs.v1Ref.current?.arranca()
    await b.repinta()
    return b
  }
  // el par visible, como _SessionInner (avanceV1: par:()=>activePairRef.current)
  const avance = b => b.refs.v1Ref.current.avance({ engine: () => b.motor(), par: () => b.estado.activa })
  const igualServidor = async (B, sid, b) => {
    const v = VI.delPar(await B.servidor(sid), 'EUR/USD'), ps = b.ps()
    const pos = x => x.map(p => [p.id, p.side, p.entry, p.sl, p.tp, p.lots]), ord = x => x.map(o => [o.id, o.side, o.entry, o.sl, o.tp, o.lots])
    return { ok: tx(pos(ps.positions)) === tx(pos(v.posiciones)) && tx(ord(ps.orders ?? [])) === tx(ord(v.ordenes)) && b.estado.saldo === v.saldo, pantalla: { pos: pos(ps.positions), ord: ord(ps.orders ?? []), saldo: b.estado.saldo }, servidor: { pos: pos(v.posiciones), ord: ord(v.ordenes), saldo: v.saldo } }
  }
  const AV = await importa('lib/sim/avisos.js')
  const creaPractica = async (B, sid, name) => (await B.llama('/api/sim/crear', { cuerpo: { session_id: sid, command_id: nuevoId(), epoca: 1, name, pair: 'EUR/USD', timeframe: 'H1', date_from: '2025-01-06', date_to: '2025-12-31', capital: '100000', challenge_type: null } })).http === 201
  const cierraPestanas = B => B.uno("update public.sim_arrendamientos set hasta = now() - interval '1 minute'")
  const asentado = async b => { await b.refs.v1Ref.current.cliente.recupera(); await asienta(60); await b.repinta() }
  const dormir = ms => new Promise(r => setTimeout(r, ms))
  const hastaQue = async (f, ms) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await f()) return true; await dormir(10) } return false }
  // el texto de Ramon, ESCRITO AQUI (no PAN.MENSAJE: si el codigo cambia el texto, esta prueba lo ve)
  const D1 = 'Hemos vuelto al último punto guardado. Pulsa Play para continuar.'
  // cada aviso NUEVO (el ultimo de la lista cambia de id)
  function cuentaAvisos() {
    const nuevos = []; let ultimoId = null
    const oye = lista => { const x = lista.at(-1); if (x && x.id !== ultimoId) { ultimoId = x.id; nuevos.push(x.texto) } }
    globalThis.__simAvisos.oyentes.add(oye)
    return { nuevos, fin: () => globalThis.__simAvisos.oyentes.delete(oye) }
  }
  // EL WORKER ENVUELTO: sube el SL de cada posicion `ticks` en la ENTRADA de provisional y compara (el motor es el real). El
  // servidor no lo ve: diverge
  let mutados = 0
  const masTicks = (sl, k) => (sl == null ? sl : typeof sl === 'object' && typeof sl.$b === 'string' ? { $b: String(BigInt(sl.$b) + BigInt(k)) } : typeof sl === 'string' ? String(BigInt(sl) + BigInt(k)) : typeof sl === 'bigint' ? sl + BigInt(k) : sl + k)
  const subeSL = (estado, k) => { const e = JSON.parse(JSON.stringify(estado, (_, v) => (typeof v === 'bigint' ? { $b: String(v) } : v))); let n = 0; for (const p of e?.posiciones ?? []) if (p.sl != null) { p.sl = masTicks(p.sl, k); n++ } return { e, n } }
  const workerMutado = () => {
    const w = PC.workerEnProceso(), post = w.postMessage.bind(w)
    w.postMessage = msg => {
      if ((msg?.op === 'provisional' || msg?.op === 'compara') && msg.fila?.estado) { const { e, n } = subeSL(msg.fila.estado, 1000); if (n) mutados++; msg = { ...msg, fila: { ...msg.fila, estado: e } } }
      post(msg)
    }
    return w
  }
  // una practica con una BUY a 1,1 en la vela 2 y su SL; la barrera del Go to y de la orden, fuera (el alumno no pulsa Play en
  // el mismo segundo)
  async function conCompra(B, sid, name, sl, cambia) {
    ver(`control: practica creada (${name})`, await creaPractica(B, sid, name))
    cierraPestanas(B)
    const b = await pagina(B, sid, cambia)
    const pv = b.refs.v1Ref.current, av = avance(b)
    await av.irA(m(2)); await av.alto()
    await pv.envia(OR.comandoAbrir({ pair: 'EUR/USD', side: 'BUY', lots: 1, sl, cursor: pv.cursor() }), { entry: 1.1, openTime: m(2) })
    await asentado(b)
    B.uno('update public.sim_alumnos set siguiente_avance_desde = null, segundo_plano_desde = null')
    ver(`control (${name}): la compra confirmada en la pantalla`, b.ps().positions.length === 1 && b.ps().trades.length === 0, tx({ pos: b.ps().positions.length, tr: b.ps().trades.length }))
    return { b, pv, av, e: b.motor() }
  }

  process.env.NEXT_PUBLIC_SIM_V1_PANTALLA = 'encendido'
  const B1 = await base('d1')

  titulo('A · D1: el Worker ve un SL que el servidor no ve (lo descubre la confirmacion por detras, con el Play sonando)')
  {
    // el SL de verdad en 1,085 (el mercado no baja de 1,09: el servidor no lo toca); el Worker lo ve en 1,095 (vela 10)
    const SA = u(7001)
    const { b, pv, av, e } = await conCompra(B1, SA, 'A', 1.085, { cadenciaMs: 200, creaWorker: workerMutado })
    const c = cuentaAvisos()
    try {
      const r0 = av.play({ lote: 10 })
      await raf.hasta(e, m(12), { cadaVela: () => PC.provisionalAlDia(av, e) })
      await b.repinta()
      const ps1 = b.ps(), antes = { r0: r0?.conclusion, sonando: e.isPlaying, pos: ps1.positions.length, tr: ps1.trades.length, prov: av.provisional != null, mutados }
      ver('control A: con el Play sonando se pinta el provisional del Worker envuelto (sin la posicion, un trade)', antes.sonando && antes.pos === 0 && antes.tr === 1 && antes.prov && mutados > 0, tx(antes))
      // el Play sigue (fotogramas de una vela) hasta que algo lo pare o la vela 200; lo mas lejos que se llego
      let maxVisto = e.currentTime
      const t0 = Date.now()
      while (Date.now() - t0 < 8000 && e.isPlaying && e.currentTime < m(200)) {
        raf.frame(1000 / (e.speed || 1) * 1.0000001); await Promise.resolve(); await dormir(5)
        if (e.currentTime > maxVisto) maxVisto = e.currentTime
      }
      await hastaQue(() => c.nuevos.includes(D1), 3000)
      await asienta(100); await b.repinta()
      const ps2 = b.ps(), ig = await igualServidor(B1, SA, b)
      const datos = { antes, avisos: c.nuevos, sonando: e.isPlaying, maxVisto: (maxVisto - M0) / 60, visible: (e.currentTime - M0) / 60, cursor: (pv.cursor() - M0) / 60, prov: av.provisional, pos: ps2.positions.map(p => [p.side, p.entry, p.sl]), tr: ps2.trades.length, ig }
      console.log('    (informativo) A:', tx(datos))
      oraculo('V1C26', 'A · D1: el aviso literal «Hemos vuelto al último punto guardado. Pulsa Play para continuar.», UNA vez', c.nuevos.filter(t => t === D1).length === 1, tx(c.nuevos))
      // (lo visible puede no haber pasado del cursor: la confirmacion por detras puede alcanzarlo antes de la vela siguiente;
      // maxVisto es informativo)
      oraculo('V1C26', 'A · D1: el Play SE PARA SOLO (sin pausa del alumno) y lo visible queda en el cursor confirmado, sin provisional', !e.isPlaying && e.currentTime === pv.cursor() && av.provisional === null, tx(datos))
      oraculo('V1C26', 'A · D1: la pantalla = el servidor (la compra con su SL de 1,085 abierta, ningun trade)', ig.ok && ps2.positions.length === 1 && ps2.positions[0].sl === 1.085 && ps2.trades.length === 0, tx(datos))
    } finally { c.fin(); av.pausa(); av.cierra?.() }
  }

  titulo('B · el modal del reto solo con lo que diga el servidor (1-344: B2 → (a))')
  {
    const SB = u(7002)
    ver('control: reto 2F creado (B)', (await B1.llama('/api/sim/crear', { cuerpo: { session_id: SB, command_id: nuevoId(), epoca: 1, name: 'B', pair: 'EUR/USD', timeframe: 'H1', date_from: '2025-01-06', date_to: '2025-12-31', capital: '100000', challenge_type: '2F' } })).http === 201)
    cierraPestanas(B1)
    const b = await pagina(B1, SB, { cadenciaMs: 600000, llama: async (ruta, args) => { if (args.cuerpo?.tipo === 'avanzar') await dormir(800); return B1.llama(ruta, args) } })
    const pv = b.refs.v1Ref.current, av = avance(b), e = b.motor()
    await av.irA(m(5)); await av.alto()
    await pv.envia(OR.comandoAbrir({ pair: 'EUR/USD', side: 'BUY', lots: 6, cursor: pv.cursor() }), { entry: 1.1, openTime: m(5) })
    await asentado(b)
    B1.uno('update public.sim_alumnos set siguiente_avance_desde = null, segundo_plano_desde = null')
    const fotos = []
    const foto = async () => { await PC.provisionalAlDia(av, e); await b.repinta(); fotos.push({ v: (e.currentTime - M0) / 60, c: (pv.cursor() - M0) / 60, modal: b.caja.valor.reto.challengeModal ?? null }) }
    const r0 = av.play({ lote: 10 })
    await raf.hasta(e, m(30), { cadaVela: foto })
    // el Play se paro solo en el final provisional; lo que pase despues (la confirmacion) se mira unos instantes
    for (let i = 0; i < 40; i++) { await foto(); await dormir(25) }
    const t0 = Date.now(); while (Date.now() - t0 < 3000 && b.caja.valor.reto.challengeModal == null) { await asienta(40); await b.repinta() }
    await foto()
    // la vela del breach la fija el mercado de la prueba (1,09 desde la 10); el servidor, si confirma, lo guarda ahi
    const tB = 10
    const enBase = Number(B1.uno(`select count(*) from public.sim_trades where session_id = ${L(SB)}`))
    const antes = fotos.filter(f => f.modal === 'failed' && f.c < tB)
    ver('ASTRA control: hay muestras del final provisional antes de confirmarse', fotos.some(f => f.v === tB && f.c < tB), tx(fotos.filter(f => f.v === tB && f.c < tB).slice(0,4)))
    const ultima = fotos.at(-1)
    const datos = { r0: r0?.conclusion, tB, enBase, sonando: e.isPlaying, primeraConModal: fotos.find(f => f.modal === 'failed') ?? null, antes: antes.slice(0, 3), ultima, n: fotos.length }
    console.log('    (informativo) B:', tx(datos))
    ver('control B: el Play se paro solo en la vela del breach (el provisional lo vio)', !e.isPlaying && fotos.some(f => f.v === tB), tx(datos))
    oraculo('V1C26', 'B · en ninguna vela el modal de fallo con lo confirmado aun antes del breach (no se enseña un «suspendido» que el servidor no ha dicho)', antes.length === 0, tx(datos))
    oraculo('V1C26', 'B · al final el modal de fallo SI esta, con el cursor confirmado en el breach y el cierre en la base (lo dijo el servidor)', ultima?.modal === 'failed' && ultima.c >= tB && enBase >= 1, tx(datos))
    av.cierra?.()
  }

  titulo('C · sin divergencia (control negativo) y el cierre confirmado por detras se queda en la lista (ronda 4, B3)')
  {
    // el SL de verdad en 1,095: el servidor y el Worker lo ven en la vela 10
    const SC = u(7003)
    const { b, pv, av, e } = await conCompra(B1, SC, 'C', 1.095, { cadenciaMs: 200 })
    const c = cuentaAvisos()
    try {
      const r0 = av.play({ lote: 10 })
      await raf.hasta(e, m(15), { cadaVela: () => PC.provisionalAlDia(av, e) })
      // SIN pausar: la confirmacion por detras pasa la vela del SL
      const paso = await hastaQue(() => pv.cursor() != null && pv.cursor() >= m(10), 8000)
      await PC.provisionalAlDia(av, e); await asienta(100); await b.repinta()
      const ps = b.ps(), base = B1.trades(SC)
      const datos = { r0: r0?.conclusion, paso, sonando: e.isPlaying, cursor: (pv.cursor() - M0) / 60, visible: (e.currentTime - M0) / 60, pos: ps.positions.length, tr: ps.trades.map(t => [t.id, t.provisional ?? false]), base: base.length, avisos: c.nuevos }
      console.log('    (informativo) C:', tx(datos))
      ver('control C: la confirmacion por detras paso la vela del SL y el servidor tiene el cierre', paso && base.length === 1, tx(datos))
      oraculo('V1C26', 'C · sin divergencia no hay aviso de D1', !c.nuevos.includes(D1), tx(c.nuevos))
      oraculo('V1C26', 'C · tras la confirmacion por detras que pasa el SL, la lista de trades tiene el cierre (1) y nada abierto', ps.trades.length === 1 && ps.positions.length === 0, tx(datos))
    } finally { c.fin(); av.pausa(); av.cierra?.() }
  }
} finally { pg.cierra() }
fin()
