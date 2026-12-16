// LA PANTALLA V1 SIN REACT (etapa 2 del motor, pieza 6; ordenes 1-125 y 1-127 del CTO). Une el cliente de comandos
// (cliente.js), la vista (vista.js), el reto (hud.js) y el avance (avance.js) con lo que la pagina de hoy ya pinta:
// pairState (las posiciones, pendientes y trades de cada par), el saldo y el estado del reto. components/useSesionV1.js
// la monta.
// SIMMOTOR1-01 (Astra): nada se cierra, se llena ni se quema en el navegador: checkSLTP, checkLimitOrders, rutaComun y
// cierreEnVela no corren (las guardas estan en los hooks). Lo que se pinta sale del estado CONFIRMADO del servidor, con
// dos excepciones de la orden 1-127, que solo PINTAN lo que el servidor ya dijo o lo que acaba de hacer el alumno:
//   · OPTIMISTA (1): la accion del alumno (abrir, la limit, el tirador, el parcial, el cierre, cancelar) se pinta al
//     instante, encima de lo confirmado, mientras su comando esta en vuelo; al resolverse se quita y queda lo confirmado.
//     Un rechazo vuelve asi a lo confirmado, con «El simulador ha rechazado la operación.». Nunca SL/TP, fills ni breach.
//     Un id provisional (v1-N) se cambia por el del servidor antes de mandar un comando que lo use.
//   · EL PLAY POR VELAS (3): mientras la animacion va por detras del cursor confirmado, la base pintada es la de antes del
//     tramo, y cada parada del recibo (fill, cierre, breach, con sus datos y el saldo del motor: lib/servidor/comando.mjs
//     paradasDe) se aplica en SU vela; al alcanzar el cursor, lo confirmado.
//   arranca()          toma el escritor y lee el estado; con 503 apagado (o solo lectura), solo lectura con aviso:
//                      nunca vuelve al calculo local
//   vuelca()           de lo pintado (confirmado o el punto de la animacion) a pairState, el saldo y el reto
//   envia({tipo,carga}, extra)  una orden del alumno; extra: lo que el servidor no sabe aun para pintarla (la entrada que
//                      enseña el modal y la hora: { entry, openTime, createdTime })
//   avance({ engine, espera, par })  Step, Play y Go to (avance.js) sobre las velas del par visible; el Play anima a su ritmo
//                      (espera); el Step y el Go to, sin esperas (como hoy)
//   pasaFase()         /api/sim/avanzar-fase; la hija (si la hay) para navegar a ella
import { creaCliente } from './cliente'
import { vistaDe, delPar } from './vista'
import { estadoRetoV1 } from './hud'
import { creaAvance, cursorDe, inicioDe, LOTE_PLAY } from './avance'
import { cargaVelasV1 } from './velas'
import { creaMotorLocal } from './motor-local'

// ORDEN 1-127 (2): los avisos nuevos, cortos (mantenimiento es el texto de hoy)
export const MENSAJE = Object.freeze({
  apagado: 'El simulador está en pausa: sesión en solo lectura.',
  solo_lectura: 'Sesión en solo lectura.',
  usar_aqui: 'Esta sesión está abierta en otra pestaña.',
  mantenimiento: 'Las operaciones están en pausa: el simulador no acepta operaciones ahora.',
  rechazado: 'El simulador ha rechazado la operación.',
  incierto: 'No se ha podido confirmar la operación.',
  avance: 'No se ha podido confirmar el avance.',
  // PSIMM1-01 (orden 1-175 del CTO): el texto que pide el CTO
  desincronizado: 'Hay una operación confirmada que no se ha podido mostrar: recarga.',
  // ORDEN 1-335, addenda 13-dic 09:55: los textos de Ramon, LITERALES (D1, G1 y el indicador de la addenda 18:35)
  divergencia: 'Hemos vuelto al último punto guardado. Pulsa Play para continuar.',
  sin_confirmar: 'Sin conexión. El Play se reanuda cuando vuelva.',
  guardando: 'Guardando…',
  // orden 1-344 (3): una orden de antes de recargar aun en la cola. Texto de Ramón, 13-dic 19:20 (orden 1-346)
  cola_pendiente: 'Se está guardando una orden que hiciste antes de recargar. Espera a que aparezca.',
  // ORDEN 1-354 (H3, PLAYLOCAL1): el hueco permanente de datos (no_valorable). Texto de Ramón, 15-dic (orden 1-359)
  frontera: 'Faltan datos del mercado a partir de aquí: no se puede avanzar ni operar más allá.',
  // ORDEN 1-354 (H7, PLAYLOCAL1): un avance de antes de recargar movio la vela al resolverse antes de una orden nueva.
  // Texto de Ramón, 15-dic (orden 1-359)
  reconfirmar: 'El precio ha cambiado. Revisa la orden y confírmala de nuevo.',
})
const RECHAZOS = new Set(['rechazado', 'conflicto', 'caducado', 'invalido'])
export const avisoDe = r => (r?.motivo === 'apagado' ? MENSAJE.apagado
  // ORDEN 1-354 (H1): la orden no salio porque lo confirmado no llego a la vela que se ve (frontera: el hueco permanente, H3)
  : r?.conclusion === 'no_alcanzado' ? (r.motivo === 'frontera' ? MENSAJE.frontera : MENSAJE.avance)
  : r?.conclusion === 'reconfirmar' ? MENSAJE.reconfirmar
  : ['solo_lectura', 'usar_aqui', 'mantenimiento', 'incierto', 'desincronizado'].includes(r?.conclusion) ? MENSAJE[r.conclusion]
    : RECHAZOS.has(r?.conclusion) ? MENSAJE.rechazado : null)

const conBarra = par => (par.includes('/') ? par : `${par.slice(0, 3)}/${par.slice(3)}`)
const digitos = pair => (pair.endsWith('JPY') ? 3 : 5)
const pipsEntre = (a, b, pair) => (a == null || b == null ? null : Math.round(Math.abs(a - b) * 10 ** digitos(pair)) / 10)
const num = x => (x == null ? null : Number(x))
const lotesN = x => Math.round(Number(x) * 100) / 100
const µaUsd = t => { const v = BigInt(t), neg = v < 0n, a = neg ? -v : v; return Number(`${neg ? '-' : ''}${a / 1000000n}.${(a % 1000000n).toString().padStart(6, '0')}`) }
const r6 = x => Math.round(x * 1e6) / 1e6
// orden 1-335 (bloque 4): una fila de sim_trades del provisional (lib/servidor/calculo.mjs tradesDe, la misma que guardara el
// servidor) como la pinta la pagina (components/useSesionV1.js deFila), con un id provisional hasta que se confirme
const filaProvisional = (t, k) => ({ id: `v1-t${k}`, provisional: true, pair: t.pair, side: t.side, entry: Number(t.entry_price), exit: Number(t.exit_price),
  lots: Number(t.lots), sl: t.sl_price == null ? null : Number(t.sl_price), tp: t.tp_price == null ? null : Number(t.tp_price), rr: null, rrReal: null,
  pnl: Number(t.pnl), result: t.result, reason: '—', comision: t.comision_micro != null ? Number(t.comision_micro) / 1e6 : null,
  openTime: t.opened_at ? Math.floor(Date.parse(t.opened_at) / 1000) : null, closeTime: t.closed_at ? Math.floor(Date.parse(t.closed_at) / 1000) : null })
const duerme = ms => new Promise(r => setTimeout(r, ms))
// R2-6 (orden 1-176): las esperas entre reintentos del cancelar de una pendiente cuyo dibujo se borro (la ultima se repite)
export const ESPERAS_CANCELAR = Object.freeze([1000, 2000, 5000])
// lo que para los reintentos: la sesion ya no admite ordenes de esta pestaña
const FINALES_CANCELAR = new Set(['solo_lectura', 'usar_aqui', 'borrada', 'actualizar', 'sin_acceso'])

// (3) las paradas de una vela sobre la vista pintada: el fill quita su pendiente y abre su posicion (con el SL/TP de la
// pendiente, el precio y los lotes del recibo); el cierre quita (o reduce) su posicion; el saldo, el del motor tras ellas
export function aplicaParadas(v, eventos) {
  let posiciones = v.posiciones.map(p => ({ ...p })), ordenes = v.ordenes.map(o => ({ ...o })), saldo = v.saldo
  for (const e of eventos ?? []) {
    if (e.tipo === 'fill') {
      const o = ordenes.find(x => x.id === e.orden)
      if (o) {
        ordenes = ordenes.filter(x => x !== o)
        // orden 1-134: el precio del fill del motor tal cual (BUY al ask, SELL al bid), como la posicion confirmada
        const entry = e.precio != null ? Number(e.precio) : o.entry
        posiciones.push({ id: e.posicion, pair: o.pair, side: o.side.split('_')[0], entry, sl: o.sl, tp: o.tp, lots: e.lotes != null ? Number(e.lotes) : o.lots,
          slPips: pipsEntre(entry, o.sl, o.pair), tpPips: pipsEntre(entry, o.tp, o.pair), openTime: e.t, initialSlPips: pipsEntre(entry, o.sl, o.pair), flotante: null })
      }
    } else if (e.tipo === 'cierre') {
      const p = posiciones.find(x => x.id === e.posicion)
      if (p) {
        const quedan = lotesN(p.lots - Number(e.lotes ?? p.lots))
        posiciones = quedan > 0 ? posiciones.map(x => (x === p ? { ...p, lots: quedan } : x)) : posiciones.filter(x => x !== p)
      }
    }
    if (e.saldo_µ != null) saldo = µaUsd(e.saldo_µ)
  }
  return { ...v, posiciones, ordenes, saldo }
}

// (4) las lineas de las pendientes en el grafico, como confirmLimitOrder de hoy (useTradingActions.js): entrada, SL y TP
// con createPriceLine y la etiqueta en el eje, los mismos colores, estilos y titulos. Sincroniza las que pinta la pantalla
// v1 (cr.lineasV1: clave → firma) con las pendientes del par: crea, mueve (quita y crea) y quita.
const ESTILO = { _entry: ['rgba(180,180,180,0.5)', 0], _sl: ['rgba(239,83,80,0.4)', 2], _tp: ['rgba(30,144,255,0.4)', 2] }
export function lineasDeOrdenes(cr, ordenes) {
  if (!cr?.series) return
  cr.priceLines ??= {}
  const firmas = (cr.lineasV1 ??= {})
  const quiero = {}
  for (const o of ordenes ?? []) {
    quiero[o.id + '_entry'] = { price: o.entry, title: `${String(o.side).startsWith('BUY') ? 'B' : 'S'}.LIM ${o.lots}L` }
    if (o.sl != null) quiero[o.id + '_sl'] = { price: o.sl, title: 'SL' }
    if (o.tp != null) quiero[o.id + '_tp'] = { price: o.tp, title: 'TP' }
  }
  const firma = q => `${q.price}|${q.title}`
  for (const k of Object.keys(firmas)) {
    if (quiero[k] && firmas[k] === firma(quiero[k])) continue
    try { cr.series.removePriceLine(cr.priceLines[k]) } catch {}
    delete cr.priceLines[k]; delete firmas[k]
  }
  for (const [k, q] of Object.entries(quiero)) {
    if (k in firmas) continue
    const [color, lineStyle] = ESTILO[k.slice(k.lastIndexOf('_'))]
    try { cr.priceLines[k] = cr.series.createPriceLine({ price: q.price, color, lineWidth: 1, lineStyle, axisLabelVisible: true, title: q.title }); firmas[k] = firma(q) } catch {}
  }
}

export function creaPantallaV1({ sessionId, sesion, usuario, llama, local = null, almacenSesion = null, nuevoId, pairState,
  alSaldo = () => {}, alCambio = () => {}, alReto = () => {}, avisa = () => {}, leeTrades = async () => [], buscaHija = async () => null, plazoMs = null, esperasRelectura = null,
  esperasCancelar = ESPERAS_CANCELAR,
  // ORDEN 1-360 (PLAYLOCAL2-01, ronda interna B1): el par que se ve (la pagina): su motor es lo VISIBLE aunque aun no se haya
  // creado ningun avance (recargar y pulsar Buy sin Play, Step ni Go to)
  parVisible = () => null,
  // ORDEN 1-335 (bloque 4): el Play local. creaWorker: el Worker del motor (el del navegador por defecto; las pruebas, uno en
  // proceso con lib/sim/v1/motor-ops.mjs); reloj, cadenciaMs (la confirmacion por detras, cada 2 s), provMs (el provisional,
  // cada ~100 ms) y sinRespuestaMs (G1: el ultimo recurso, 30 s sin que el servidor confirme). Addenda 18:35: alGuardando
  // (el indicador «guardando…» cambio: la pagina repinta y lee pantalla.guardando) y guardandoMs (10 s)
  creaWorker = null, reloj = () => Date.now(), cadenciaMs = 2000, provMs = 100, sinRespuestaMs = 30000,
  alGuardando = () => {}, guardandoMs = 10000,
  // addenda 13-dic 09:55 (G1 se reanuda solo): quitaAviso(texto) quita de la pantalla el aviso de G1 al reanudar o cancelar
  quitaAviso = () => {} }) {
  // PSIMM1-02: el cliente correlaciona cada abrir con SU id (alCrear); PSIMM1-01: alSincronizar, al tener por fin lo
  // confirmado (lo retenido deja de pintarse encima: ya esta en el estado)
  const cliente = creaCliente({ sessionId, usuario, epoca: sesion?.epoca ?? 1, llama, local, sesion: almacenSesion, nuevoId, plazoMs,
    // ORDEN 1-360 (PLAYLOCAL2-02): cerrada la pantalla, el cliente no reintenta
    vigente: () => !cerrada,
    ...(esperasRelectura ? { esperasRelectura } : {}), alCrear: (...a) => alCrear(...a), alSincronizar: () => alSincronizar(),
    // ORDEN 1-182: toda relectura fallida (una respuesta que no es una cartera completa y verificada) avisa: la pantalla
    // queda desincronizada (ordenes, Step, Play y Go to bloqueados) hasta una lectura verificada
    alFallo: motivo => marca({ conclusion: 'desincronizado', motivo: `lectura_fallida:${motivo}` }) })
  let trades = [], hija = null, soloLectura = false, aviso = null, reto = null
  // ORDEN 1-354 (H4): la pantalla cerrada (la pagina salio o cambio de sesion): nada vuelve a pintar, enviar ni confirmar
  let cerrada = false
  // (y ningun aviso: el de una respuesta tardia de esta sesion no sale en la pagina siguiente)
  const avisaFuera = avisa
  avisa = (...a) => { if (!cerrada) avisaFuera(...a) }
  const quitaFuera = quitaAviso
  quitaAviso = (...a) => { if (!cerrada) quitaFuera(...a) }
  // orden 1-129 B1: el status de la fila (como hoy, el reconocimiento del reto quemado lo deja en failed_dd_*)
  let statusFila = sesion?.status ?? null
  // orden 1-129 B3: las pendientes que dibujan lineas de precio (las de confirmLimitOrder, como hoy; no las del OrderModal)
  const conLineas = new Set()
  // opt: las acciones del alumno en vuelo (optimistas); mapa: id provisional → id del servidor; creadores: el abrir de
  // cada id provisional; inter: lo pintado mientras la animacion va por detras del cursor ({ v, t }); pintada: la ultima
  // base pintada (sin lo optimista)
  let opt = [], nOp = 0, inter = null, pintada = null
  // ORDEN 1-335 (bloque 4): el PROVISIONAL del Play local: { estado, t (su minuto), version (la confirmada de la que sale), v (la
  // vista) }. Lo calcula el Worker con el mismo motor y los mismos trozos (G2); manda lo confirmado (D1)
  let prov = null
  // addenda 18:35: el indicador «guardando…» encendido (lo lee la pagina: pantalla.guardando)
  let guardando = false
  // ORDEN 1-354 (H3): LA FRONTERA del hueco permanente ({ t, version } o null) y (H5) la confirmacion suspendida sin permiso
  // para escribir (otra pestaña, solo lectura, borrada…) hasta una accion del alumno. De la pantalla: valen para todo avance
  // generacion: sube con cada rearme; una confirmacion lanzada antes (vieja) no declara frontera ni para el Play (2a ronda)
  let frontera = null, suspendida = false, generacion = 0
  const ml = creaMotorLocal({ llama, sessionId, ...(creaWorker ? { creaWorker } : {}) })
  const mapa = new Map(), creadores = new Map()
  // orden 1-136: el dibujo de posicion del que nacio cada pendiente (id provisional o del servidor → id del dibujo), en
  // memoria: borrar el dibujo la cancela (useTradingActions.cancelaOrdenesDeDibujos)
  const dibujos = new Map()
  const conDibujo = o => (dibujos.has(o.id) ? { ...o, dibujo: dibujos.get(o.id) } : { ...o })
  const marca = r => { if (cerrada) return; const a = avisoDe(r); if (a) { aviso = a; avisa(a) } if (r?.conclusion === 'solo_lectura' || r?.motivo === 'apagado') soloLectura = true; if (r?.conclusion === 'desincronizado') desincronizada = true }
  // PSIMM1-01 en el Play local: la pantalla DECLARADA desincronizada (una relectura fallida, con su aviso: marca). No es
  // cliente.desincronizado, que tambien es true un momento en cada relectura normal (cliente.js sincroniza); se limpia al
  // reconciliar (alSincronizar)
  let desincronizada = false
  // PSIMM1-02: las aperturas en vuelo (id provisional); el dibujo y las lineas pasan al id del servidor cuando se
  // correlaciona (alCrear), en cuanto el abrir deja de estar en vuelo. Sin id (rechazo, nada creado), se sueltan
  const enVuelo = new Set()
  function traslada(local) {
    const id = mapa.get(local) ?? null
    if (conLineas.delete(local) && id) conLineas.add(id)
    if (dibujos.has(local)) { const dj = dibujos.get(local); dibujos.delete(local); if (id) { dibujos.set(id, dj); if (borrados.has(dj)) limpia() } }
  }
  // R2-6 (orden 1-176, opcion a): nunca una orden viva sin dibujo. Los dibujos borrados se recuerdan; toda pendiente
  // CONFIRMADA cuyo dibujo se borro se cancela en el servidor: la que ya estaba, la que se confirma despues (su apertura
  // estaba incierta o en vuelo) y la que tuvo un cancelar fallido (se reintenta: ESPERAS_CANCELAR). Se para con la
  // pantalla desincronizada (el aviso de reconciliar bloquea; al reconciliar sigue) o si la sesion ya no admite ordenes
  const borrados = new Set(), cancelando = new Set()
  let limpiando = null, otraVez = false, intentos = 0
  function cancelaDeDibujo(id) {
    cancelando.add(id)
    return envia({ tipo: 'cancelar', carga: { id } }).finally(() => cancelando.delete(id))
  }
  function porCancelar() {
    const enCurso = new Set([...cancelando].map(i => mapa.get(i) ?? i))
    const s = cliente.estado, c = s?.estado?.esquema === 'reto@1' ? s.estado.motor : s?.estado
    return (c?.ordenes ?? []).map(o => o.id).filter(id => dibujos.has(id) && borrados.has(dibujos.get(id)) && !enCurso.has(id))
  }
  function limpia() {
    if (limpiando) { otraVez = true; return limpiando }
    limpiando = limpiaYa().catch(() => {}).finally(() => { limpiando = null; if (otraVez) { otraVez = false; limpia() } })
    return limpiando
  }
  async function limpiaYa() {
    for (;;) {
      if (cerrada || cliente.desincronizado || soloLectura || !porCancelar().length) return
      // lo pendiente de la cola primero (un cancelar o un abrir inciertos se resuelven con su clave)
      await cliente.recupera()
      const ids = porCancelar()
      if (!ids.length) return
      let fallo = false
      for (const id of ids) {
        const r = await cancelaDeDibujo(id)
        if (r.conclusion === 'confirmado') continue
        // ORDEN 1-354 (ronda interna): cerrada (la pagina salio) o no_alcanzado (la frontera: lo reintenta la siguiente
        // accion del alumno) tampoco se reintentan en bucle
        if (r.conclusion === 'desincronizado' || r.conclusion === 'cerrada' || r.conclusion === 'no_alcanzado' || r.conclusion === 'reconfirmar' || FINALES_CANCELAR.has(r.conclusion)) return
        fallo = true
      }
      if (fallo) await duerme(esperasCancelar[Math.min(intentos++, esperasCancelar.length - 1)])
      else intentos = 0
    }
  }
  // borrar dibujos (useTradingActions.cancelaOrdenesDeDibujos): las pendientes pintadas de esos dibujos se cancelan ya
  // (optimista, como 1-136; la provisional espera a su abrir); lo demas (inciertas, fallos), limpia() en segundo plano
  async function borraDibujos(ids) {
    const quita = new Set(ids ?? [])
    if (!quita.size) return []
    for (const d of quita) borrados.add(d)
    const van = []
    for (const ps of Object.values(pairState.current)) for (const o of ps?.orders ?? []) if (o.dibujo != null && quita.has(o.dibujo) && !cancelando.has(o.id)) van.push(cancelaDeDibujo(o.id))
    const r = await Promise.all(van)
    limpia()
    return r
  }
  function alCrear(local, id) {
    if (id) mapa.set(local, id)
    if (!enVuelo.has(local) && !retenidas.some(o => o.id === local)) traslada(local)
  }
  // PSIMM1-01: lo confirmado que no se ha podido mostrar se sigue pintando (optimista) hasta reconciliar
  let retenidas = []
  function alSincronizar() {
    desincronizada = false
    const ya = retenidas
    retenidas = []
    opt = opt.filter(o => !ya.includes(o))
    for (const o of ya) traslada(o.id)
    // ORDEN 1-182 (medido en v1c19): un Step, Play o Go to bloqueado deja fijada la base de la animacion (inter); si al
    // reconciliar no hay nada que animar (el cursor confirmado no pasa de esa base), se pinta lo confirmado. Si lo hay (un
    // avance confirmado sin relectura), se queda: los Steps de la recuperacion lo animan con sus paradas
    const c = cursorDe(cliente.estado)
    if (inter && c != null && inter.t != null && c <= inter.t) inter = null
    releeTrades().then(vuelca, vuelca)
    limpia()
  }

  // una accion optimista sobre pairState; devuelve lo que mueve el saldo (solo el cierre total: el flotante que el
  // servidor ya valoro de esa posicion)
  function aplicaOp(op, v = null) {
    const { tipo, carga } = op.cmd, x = op.extra ?? {}
    const P = pairState.current
    const de = par => (P[par] ??= { engine: null, ready: false, positions: [], trades: [], orders: [] })
    if (tipo === 'abrir') {
      const pair = conBarra(carga.par), sl = num(carga.sl), tp = num(carga.tp), lots = lotesN(carga.lotes)
      if (carga.orden === 'mercado') {
        // orden 1-134: la entrada que cobrara el motor, del lado que toca de la cotizacion confirmada (BUY al ask, SELL
        // al bid); sin cotizacion, la del modal
        const q = v?.cotizaciones?.[pair], entry = q ? (carga.lado === 'BUY' ? q.ask : q.bid) : x.entry == null ? null : Number(x.entry)
        if (entry == null) return 0
        const ps = de(pair)
        ps.positions = [...(ps.positions ?? []), { id: op.id, pair, side: carga.lado, entry, sl, tp, lots, slPips: pipsEntre(entry, sl, pair), tpPips: pipsEntre(entry, tp, pair),
          openTime: x.openTime ?? null, initialSlPips: pipsEntre(entry, sl, pair), flotante: null }]
      } else {
        const entry = Number(carga.precio), ps = de(pair)
        ps.orders = [...(ps.orders ?? []), { id: op.id, pair, side: `${carga.lado}_${carga.orden === 'stop' ? 'STOP' : 'LIMIT'}`, entry, sl, tp, lots,
          slPips: pipsEntre(entry, sl, pair), tpPips: pipsEntre(entry, tp, pair), createdTime: x.createdTime ?? x.openTime ?? null, ...(x.dibujo ? { dibujo: x.dibujo } : {}) }]
      }
      return 0
    }
    const ids = [carga.id, mapa.get(carga.id)].filter(Boolean)
    for (const ps of Object.values(P)) {
      const pos = ps?.positions?.find(p => ids.includes(p.id)), ord = pos ? null : ps?.orders?.find(o => ids.includes(o.id))
      if (!pos && !ord) continue
      if (tipo === 'modificar') {
        const n = { ...(pos ?? ord) }
        if ('precio' in carga && ord) n.entry = Number(carga.precio)
        for (const k of ['sl', 'tp']) if (k in carga) n[k] = num(carga[k])
        n.slPips = pipsEntre(n.entry, n.sl, n.pair); n.tpPips = pipsEntre(n.entry, n.tp, n.pair)
        if (pos) ps.positions = ps.positions.map(p => (p === pos ? n : p))
        else ps.orders = ps.orders.map(o => (o === ord ? n : o))
      } else if (tipo === 'cancelar' && ord) ps.orders = ps.orders.filter(o => o !== ord)
      else if (tipo === 'cerrar' && pos) {
        // orden 1-129 B2: la fila del trade, al instante, como closePosition/closePartial de hoy (el trade en memoria antes
        // de guardar): la hora que manda la pagina (extra.closeTime; si no, el cursor), la salida del motor (abajo, orden
        // 1-134) y el pnl que el SERVIDOR ya valoro (el flotante; proporcional en un parcial). Nada se calcula aqui
        const parcial = carga.lotes != null, l = parcial ? lotesN(carga.lotes) : pos.lots
        const pnl = Number.isFinite(pos.flotante) ? r6(pos.flotante * (parcial ? l / pos.lots : 1)) : null
        // orden 1-134: la salida, del lado que toca de la cotizacion confirmada (BUY al bid, SELL al ask), como la del motor
        const q = v?.cotizaciones?.[pos.pair], salida = q ? (pos.side === 'BUY' ? q.bid : q.ask) : x.exit ?? null
        const fila = { ...pos, id: op.id, lots: l, exit: salida, closeTime: x.closeTime ?? v?.cursor ?? null,
          pnl, result: pnl == null ? null : pnl > 0 ? 'WIN' : pnl < 0 ? 'LOSS' : 'BREAKEVEN', reason: parcial ? 'PARTIAL' : (x.reason ?? 'MANUAL'), optimista: true }
        ps.trades = [...(ps.trades ?? []), fila]
        if (parcial) {
          const quedan = lotesN(pos.lots - Number(carga.lotes))
          ps.positions = quedan > 0 ? ps.positions.map(p => (p === pos ? { ...pos, lots: quedan } : p)) : ps.positions.filter(p => p !== pos)
          return 0
        }
        ps.positions = ps.positions.filter(p => p !== pos)
        return Number.isFinite(pos.flotante) ? pos.flotante : 0
      }
      return 0
    }
    return 0
  }

  // pinta una vista (la confirmada o la de la animacion, hasta la vela t) y, encima, lo optimista. extra: las filas de los
  // cierres PROVISIONALES (orden 1-335: las del Worker, aun sin confirmar), despues de las confirmadas
  function pinta(v, t = null, extra = [], { provisional = false } = {}) {
    pintada = v
    // orden 1-134: la fila del trade tal como la guarda el motor (entrada y salida con su spread)
    const tr = (t == null ? trades : trades.filter(x => x.closeTime == null || x.closeTime <= t)).concat(extra)
    const pares = new Set([...Object.keys(pairState.current), ...v.posiciones.map(p => p.pair), ...v.ordenes.map(o => o.pair)])
    for (const par of pares) {
      const ps = pairState.current[par] ??= { engine: null, ready: false, positions: [], trades: [], orders: [] }
      const d = delPar(v, par)
      ps.positions = d.posiciones.map(p => ({ ...p }))
      ps.orders = d.ordenes.map(conDibujo)
      ps.trades = tr.filter(x => x.pair === par)
    }
    let delta = 0
    for (const op of opt) delta += aplicaOp(op, v) || 0
    alSaldo(v.saldo == null ? null : r6(v.saldo + delta))
    const s = cliente.estado
    // orden 1-344 (B2 → (a)): el modal del reto (suspendido o fase superada) solo con lo que diga el servidor. Un provisional
    // que ya es el final del reto no lo cuenta: el reto sale de lo CONFIRMADO hasta que el servidor confirme ese final
    const vr = provisional && v.reto && v.reto.estado !== 'en_curso' ? (confirmada() ?? v) : v
    reto = vr.reto ? estadoRetoV1({ vista: vr, sesion, trades: tr, pasada: hija != null || (vr.reto.estado === 'superada' && s?.terminal != null), statusFila }) : null
    if (reto) alReto(reto)
    alCambio(v)
    return v
  }
  // ORDEN 1-354 (H1): lo confirmado llego a la vela t
  const alcanzo = t => { const c = cursorDe(cliente.estado); return c != null && c >= t }
  const confirmada = () => (cliente.estado ? vistaDe(cliente.estado, { pendientes: cliente.pendientes() }) : null)
  function vuelca() {
    if (cerrada) return null
    if (inter) return pinta(inter.v, inter.t)
    // el provisional, solo si va por delante de lo confirmado y sale de ESTA version confirmada
    const c = cursorDe(cliente.estado)
    if (prov && prov.version === cliente.estado?.version && (c == null || prov.t > c)) return pinta(prov.v, prov.t, prov.trades, { provisional: true })
    const v = confirmada()
    return v ? pinta(v) : null
  }
  const releeTrades = async () => { try { trades = (await leeTrades()) ?? trades } catch {} }

  // una sola vez (la pagina y la carga de velas la esperan)
  let arrancada = null
  const arranca = () => (arrancada ??= arrancaYa())
  async function arrancaYa() {
    const t = await cliente.toma()
    if (cerrada) return null
    if (!t.ok) marca({ conclusion: t.http === 409 ? 'usar_aqui' : t.http === 503 ? 'mantenimiento' : 'incierto', motivo: t.motivo })
    const e = await cliente.leeEstado()
    if (e && e.http !== 200) marca({ conclusion: e.http === 409 ? 'solo_lectura' : e.http === 503 ? 'mantenimiento' : 'incierto', motivo: e.cuerpo?.motivo })
    // PSIMM2-01 / 1-182 (la recarga / abrir la pagina): un 200 que no es una cartera verificada no es una sesion vacia: ya
    // avisa la relectura fallida (alFallo) y la pantalla queda desincronizada
    try { hija = await buscaHija() } catch {}
    await releeTrades()
    // ORDEN 1-344 (3): ordenes de antes de recargar aun en la cola: se reenvian YA (en segundo plano); hasta que se resuelvan
    // (confirmadas o rechazadas) el alumno no lanza otra (envia: cola_pendiente) y, al resolverse, se pintan
    if (cerrada) return null
    for (const e of cliente.pendientes()) (e.tipo !== 'avanzar' ? heredadas : avancesHeredados).add(e.command_id)
    if (ordenEnCola()) resuelveCola()
    // ORDEN 1-335 (pagehide): al cerrar o recargar, se intenta confirmar lo visible (mejor esfuerzo: el navegador puede no
    // esperar; lo que no llegue se pierde, como mucho lo de la ultima cadencia, ~2 s de Play: decision de Ramon, § 7)
    // ORDEN 1-344 (2): tambien al ocultarse (visibilitychange: el movil puede no dar pagehide). Si ya hay una confirmacion en
    // vuelo, esa cubre lo visible hasta su minuto (sale con keepalive: sobrevive al cierre); otra en paralelo no puede ir (la
    // version esperada es la que deje la que esta en vuelo). Lo que se pierde: lo visible desde que salio (medido: V1C28)
    // ORDEN 1-354 (H4): con referencia, para quitarlos al cerrar (y no si la pantalla ya se cerro mientras arrancaba)
    if (cerrada) return null
    if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') window.addEventListener('pagehide', alSalir)
    if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') document.addEventListener('visibilitychange', alOcultar)
    return vuelca()
  }
  function alSalir() { const a = avanceActivo; if (!cerrada && a?.adelantado?.()) a.confirmaHasta(a.visible()).catch(() => {}) }
  function alOcultar() { if (typeof document !== 'undefined' && document.visibilityState === 'hidden') alSalir() }
  // ORDEN 1-354 (H4): EL CIERRE DE LA PANTALLA, completo e idempotente: el avance (sus relojes), los listeners, el Worker y
  // las respuestas tardias (cerrada: vuelca, envia y los ticks no hacen nada). Lo llama la limpieza de useSesionV1
  function cierra() {
    if (cerrada) return
    cerrada = true
    try { avanceActivo?.cierra?.() } catch {}
    avanceActivo = null
    if (typeof window !== 'undefined' && typeof window.removeEventListener === 'function') window.removeEventListener('pagehide', alSalir)
    if (typeof document !== 'undefined' && typeof document.removeEventListener === 'function') document.removeEventListener('visibilitychange', alOcultar)
    try { ml.cierra() } catch {}
  }

  // el avance de la pagina (el ultimo creado con avance()): la autopausa de las ordenes lo para (orden 1-135)
  let avanceActivo = null
  // ORDEN 1-344 (3): una orden en la cola sin resolver (incierta: no se sabe si llego). Antes, la siguiente orden la reenviaba
  // delante de ella y, si el alumno no la veia (tras recargar no se pinta lo de la cola) y volvia a pulsar, quedaban DOS
  // SOLO las heredadas: las que ya estaban en la cola al arrancar (de antes de recargar). Las de esta pagina en vuelo no
  // bloquean (una orden sobre una apertura aun en vuelo, borrar su dibujo…: V1C12, OD01)
  const heredadas = new Set()
  const ordenEnCola = () => heredadas.size > 0 && cliente.pendientes().some(e => heredadas.has(e.command_id))
  // ORDEN 1-354 (H7): un AVANCE de antes de recargar aun en la cola. Saldria delante de la orden nueva (la serie del cliente)
  // y la moveria de vela en silencio. Antes de una orden (y de cotizar su modal) se resuelve; si la vela cambio, la orden
  // no sale y se pide volver a confirmarla, ya con la vela nueva a la vista
  // ORDEN 1-360 (PLAYLOCAL2-01): lo VISIBLE por detras de lo confirmado, a nivel de PANTALLA (con o sin avance creado): el
  // motor del par que se ve. Solo si ese par TIENE alguna vela entre lo visible y lo confirmado (M1: un par con hueco se queda
  // en su ultima vela <= cursor, y eso no es ir por detras)
  const motorVisible = () => { const p = parVisible?.(); return (p ? pairState?.current?.[p]?.engine : null) ?? avanceActivo?.motor?.() ?? null }
  function atrasadoP() {
    const e = motorVisible(), c = cursorDe(cliente.estado), v = e?.currentTime
    if (v == null || c == null || v >= c) return false
    return (e.candles ?? []).some(k => k.time > v && k.time <= c)
  }
  // y llevar la grafica a lo confirmado: con avance, el suyo (para el Play, sin provisional); sin el, el motor visible
  function aLoConfirmadoP() {
    if (cerrada) return
    if (avanceActivo) { avanceActivo.aLoConfirmado(); return }
    const e = motorVisible(), c = cursorDe(cliente.estado)
    if (e && c != null) { try { if (e.isPlaying) e.pause() } catch {} e.seekToTime(c) }
    prov = null
    vuelca()
  }
  const avancesHeredados = new Set()
  const avanceEnCola = () => avancesHeredados.size > 0 && cliente.pendientes().some(e => avancesHeredados.has(e.command_id))
  async function sinAvanceHeredado() {
    if (!avanceEnCola()) return null
    const antes = cursorDe(cliente.estado)
    await resuelveCola()
    if (cerrada) return { conclusion: 'cerrada' }
    // ORDEN 1-360 (PLAYLOCAL2-01): antes de dejar reconfirmar, la grafica (y con ella la cotizacion) se lleva a la vela
    // confirmada nueva: el alumno ve la vela en la que entraria la orden
    // (B2: confirmado sin relectura: primero se reconcilia, para comparar con lo que de verdad quedo)
    if (cliente.desincronizado) await cliente.reconcilia().catch(() => false)
    if (cerrada) return { conclusion: 'cerrada' }
    if (cursorDe(cliente.estado) !== antes) { aLoConfirmadoP(); return { conclusion: 'reconfirmar', motivo: 'avance_heredado' } }
    return avanceEnCola() ? { conclusion: 'no_alcanzado', motivo: 'avance' } : null
  }
  let colaEnCurso = null
  function resuelveCola() {
    colaEnCurso ??= cliente.recupera().catch(() => null).then(async () => { await releeTrades(); vuelca() })
      .finally(() => { colaEnCurso = null; if (!ordenEnCola()) { try { quitaAviso(MENSAJE.cola_pendiente) } catch {} } })
    return colaEnCurso
  }
  async function envia({ tipo, carga }, extra = {}) {
    if (cerrada) return { conclusion: 'cerrada' }
    if (soloLectura) { avisa(aviso ?? MENSAJE.solo_lectura); return { conclusion: 'solo_lectura' } }
    if (ordenEnCola()) { avisa(MENSAJE.cola_pendiente); resuelveCola(); return { conclusion: 'cola_pendiente' } }
    // (solo si lo hay: sin avance heredado, envia sigue sin esperas hasta pintar, V1C12)
    if (avanceEnCola()) { const r = await sinAvanceHeredado(); if (r) { marca(r); return r } }
    // addenda 13-dic 09:55: cualquier orden del alumno cancela la reanudacion de G1
    avanceActivo?.cancelaReanudar?.()
    // PSIMM1-01: sin reconciliar con el servidor no se opera (ni se pinta la orden): se vuelve a leer y, si no, el aviso
    if (cliente.desincronizado && !(await cliente.reconcilia())) { const r = { conclusion: 'desincronizado', motivo: 'sin_reconciliar' }; marca(r); return r }
    // ORDEN 1-360 (PLAYLOCAL2-01): tampoco sale con lo visible POR DETRAS de lo confirmado (la otra direccion de G3): se lleva
    // la grafica a lo confirmado y se pide reconfirmar. Despues de reconciliar (B2: la relectura puede mover el cursor)
    if (atrasadoP()) { aLoConfirmadoP(); const r = { conclusion: 'reconfirmar', motivo: 'atrasado' }; marca(r); return r }
    // ORDEN 1-135: una orden (Buy, Sell, la limit) con el Play en marcha: primero se pausa el Play solo, la grafica se
    // coloca en lo confirmado y la orden entra en ESA vela, la visible: su cotizacion (cotizadoEn) y su hora son las del
    // cursor confirmado, no las de cuando se pulso
    // ORDEN 1-334 (bloque 3, G3): con el Play y el Step locales, lo visible puede ir por delante de lo confirmado aunque
    // el Play no suene (un Step): tambien entonces la orden espera a que lo confirmado llegue a la vela que se ve
    // ORDEN 1-354 (H1, G3): la VELA OBJETIVO es la que se ve al pulsar. Ninguna orden sale (ni se pinta su apertura en otra
    // vela) si lo confirmado no ha llegado a ella: nada de usar en silencio una vela anterior
    const objetivo = avanceActivo?.adelantado() ? avanceActivo.visible() : null
    const frontera = avanceActivo?.frontera ?? null
    if (objetivo != null && frontera != null && objetivo > frontera) { const r = { conclusion: 'no_alcanzado', motivo: 'frontera' }; marca(r); return r }
    if (tipo === 'abrir' && (avanceActivo?.reproduciendo || avanceActivo?.adelantado())) {
      await avanceActivo.alto()
      if (objetivo != null && !alcanzo(objetivo)) { const r = { conclusion: 'no_alcanzado', motivo: avanceActivo?.frontera != null ? 'frontera' : 'avance' }; marca(r); return r }
      const c = cursorDe(cliente.estado)
      if (c != null) {
        if ('cotizadoEn' in carga) carga = { ...carga, cotizadoEn: c }
        extra = { ...extra, ...('openTime' in extra ? { openTime: c } : {}), ...('createdTime' in extra ? { createdTime: c } : {}) }
      }
    }
    // ORDEN 1-136 (la regla de la 1-135): cerrar, mover un tirador o cancelar con el Play en marcha a 15× o mas (un lote de
    // mas de una vela: lo confirmado puede ir por delante de lo que se ve) primero pausa; la grafica se coloca en lo
    // confirmado y el comando se aplica en esa vela, la que se ve. A 1× y 5× (lote de 1 vela), como hasta ahora
    if (['cerrar', 'modificar', 'cancelar'].includes(tipo) && avanceActivo?.reproduciendo && avanceActivo.lote > 1) {
      await avanceActivo.alto()
      // ORDEN 1-354 (H1, ronda interna): como la apertura, sin llegar a la vela que se ve no se pinta ni se manda nada
      if (objetivo != null && !alcanzo(objetivo)) { const r = { conclusion: 'no_alcanzado', motivo: avanceActivo?.frontera != null ? 'frontera' : 'avance' }; marca(r); return r }
      const c = cursorDe(cliente.estado)
      if (c != null && 'closeTime' in extra) extra = { ...extra, closeTime: c }
    }
    // ORDEN 1-334 (bloque 3, G3): el minuto VISIBLE al pulsar. Si lo confirmado va por detras (el Play local sigue a 1× o 5×,
    // o hubo Steps locales), antes de mandar el comando se confirma hasta ese minuto: la orden entra en la vela que se vio.
    // Se pinta ya (optimista); solo el envio espera
    const tVisto = objetivo
    const op = { id: `v1-${++nOp}`, cmd: { tipo, carga: { ...carga } }, extra }
    if (tipo === 'abrir' && extra.dibujo) dibujos.set(op.id, extra.dibujo)
    opt.push(op)
    vuelca()
    const corre = async () => {
      if (tVisto != null) {
        await avanceActivo?.confirmaHasta(tVisto)
        // ORDEN 1-354 (H1): cerrar, modificar, cancelar (y la apertura si algo la movio) solo en la vela que se vio
        if (!alcanzo(tVisto)) return { conclusion: 'no_alcanzado', motivo: avanceActivo?.frontera != null ? 'frontera' : 'avance' }
      }
      if (cerrada) return { conclusion: 'cerrada' }
      const id = op.cmd.carga.id
      // un id provisional: se espera a su abrir y se manda con el del servidor (si no llego, no hay nada que mandar)
      if (typeof id === 'string' && id.startsWith('v1-')) {
        await creadores.get(id)?.catch(() => {})
        if (!mapa.has(id)) return cliente.desincronizado ? { conclusion: 'desincronizado', motivo: 'sin_reconciliar' } : { conclusion: 'rechazado', motivo: 'sin_confirmar' }
        op.cmd.carga = { ...op.cmd.carga, id: mapa.get(id) }
      }
      // PSIMM1-02: el abrir lleva su id provisional; el cliente lo correlaciona en la serie (alCrear)
      return cliente.envia(tipo, op.cmd.carga, tipo === 'abrir' ? { local: op.id } : undefined)
    }
    if (extra.lineas) conLineas.add(op.id)
    if (tipo === 'abrir') enVuelo.add(op.id)
    const prom = corre()
    if (tipo === 'abrir') creadores.set(op.id, prom)
    let r
    try { r = await prom } finally {
      enVuelo.delete(op.id)
      // PSIMM1-01: confirmada por el servidor y sin poder mostrarse: se queda pintada hasta reconciliar
      if (r?.conclusion === 'desincronizado' && r.confirmado === true && cliente.desincronizado) retenidas.push(op)
      else {
        opt = opt.filter(o => o !== op)
        // PSIMM1-02: correlacionada, su dibujo y sus lineas pasan al id del servidor; un abrir incierto (sigue en la cola)
        // los conserva hasta que se resuelva (alCrear); si no, se sueltan
        // ronda 4 (orden 1-329): un incierto SIN command_id no dejo nada en la cola (la toma sin testigo no llego): se suelta
        if (tipo !== 'abrir' || mapa.has(op.id) || r?.conclusion !== 'incierto' || !r.command_id) traslada(op.id)
      }
    }
    marca(r)
    // una orden confirmada ocurre en el cursor confirmado: lo pintado pasa a ser lo confirmado
    if (r.conclusion === 'confirmado') inter = null
    await releeTrades()
    vuelca()
    return r
  }

  function avance({ engine, espera = async () => {}, par = () => null }) {
    // el Play anima a su ritmo; el Step y el Go to, sin esperas (el Go to pinta al llegar, como hoy)
    let modo = null
    // ORDEN 1-354 (H3): LA FRONTERA. Un no_valorable (un dia sin trozo o con hueco de algun par de la cartera) es permanente
    // con estos datos: { t: hasta donde se confirmo, version }. Mientras siga (la misma version confirmada), no se reintenta
    // por detras, «Guardando…» se apaga y ninguna orden pasa de ella. Se rearma con una accion del alumno (Play, Step, Go to)
    // (frontera y suspendida son de la PANTALLA, no de este avance: la pagina crea otro avance en cada montaje del motor)
    let cerrado = false
    const rearma = () => { frontera = null; suspendida = false; generacion++ }
    const esFrontera = r => r?.conclusion === 'sin_avance' && r?.recibo?.resumen?.detencion?.motivo === 'no_valorable'
    // lo que dejo una confirmacion: la frontera, la suspension o nada
    function anotaConfirmacion(r, g = generacion) {
      if (cerrada || cerrado || g !== generacion) return
      if (esFrontera(r)) {
        const nueva = frontera == null
        frontera = { t: cursorDe(cliente.estado), version: cliente.estado?.version ?? null }
        if (guardando) { guardando = false; try { alGuardando(false) } catch {} }
        if (nueva) { aviso = MENSAJE.frontera; avisa(MENSAJE.frontera) }
        // ORDEN 1-357 (D2): el Play se para en la frontera, como lo paraba G1: nada de animar sin guardar
        paraSolo()
      } else if (FINALES_CANCELAR.has(r?.conclusion)) suspendida = true
    }
    const fronteraViva = () => (frontera && frontera.version === (cliente.estado?.version ?? null) ? frontera : (frontera = null))
    // ORDEN 1-135: al pausar, lo ya confirmado se enseña de golpe (la vela del cursor), sin animarlo; la espera en curso se
    // corta. Con el lote de 1 vela (1× y 5×) no queda nada por animar: la pausa es exacta
    let corta = null
    const quieto = () => modo === 'play' && !av.reproduciendo
    const esperaCortable = () => {
      if (quieto()) return
      const p = espera()
      if (!p) return
      return Promise.race([p, new Promise(r => { corta = r })]).finally(() => { corta = null })
    }
    // antes de que el servidor confirme un tramo nuevo, lo pintado se queda como base hasta que la animacion lo alcance. ORDEN
    // 1-335: SOLO en los avances que el servidor anima (el Play y el Go to por lotes de antes): la confirmacion por detras del
    // Play local (confirma, segundo_plano) no fija nada; si fijase, lo pintado se quedaria quieto
    const fija = () => { if (!['play', 'paso', 'goto'].includes(modo)) return; if (!inter && pintada) inter = { v: pintada, t: cursorDe(cliente.estado) } }
    const cli = {
      get estado() { return cliente.estado },
      leeEstado: (...a) => cliente.leeEstado(...a),
      // ORDEN 1-360 (PLAYLOCAL2-02): el cierre corta la serie: ni recuperar ni un tramo nuevo despues de cerrar (lo ya
      // enviado puede terminar)
      recupera: async () => { if (cerrado || cerrada) return { resuelto: false, hechas: [] }; fija(); return cliente.recupera() },
      envia: async (tipo, carga) => {
        // ORDEN 1-354 (H3): una confirmacion por detras que ya estaba en la serie cuando aparecio la frontera no sale: con la
        // misma version confirmada, pasar de la frontera no se puede (el servidor contestaria lo mismo)
        if (cerrado || cerrada) return { conclusion: 'cerrada' }
        const fr = fronteraViva()
        if (tipo === 'avanzar' && carga?.motivo === 'segundo_plano' && fr && carga.hasta > fr.t) return { conclusion: 'sin_avance', motivo: 'frontera' }
        fija(); return cliente.envia(tipo, carga)
      },
    }
    const av = creaAvance({
      cliente: cli,
      par,
      // ORDEN 1-329 (FR-06): la base de una sesion sin cursor, el minuto antes de su inicio (como el servidor)
      inicio: () => inicioDe(sesion),
      tiempos: () => engine()?.candles?.map(c => c.time) ?? [],
      alAnimar: async ts => {
        if (cerrado || cerrada) return
        const e = engine(); if (!e || !ts.length) return
        // ORDEN 1-334 (bloque 3): lo confirmado NUNCA lleva la grafica hacia atras. La confirmacion por detras del Play local
        // llega como mucho a lo que ya se ve (no mueve nada) y un Go to va hacia delante. No depende de `modo` (compartido:
        // una confirmacion encolada no puede cambiar el de un Go to en curso)
        if (modo === 'goto' || modo === 'confirma' || quieto()) { if (e.currentTime == null || ts.at(-1) > e.currentTime) e.seekToTime(ts.at(-1)); return }
        for (let i = 0; i < ts.length; i++) {
          const e2 = engine(); if (!e2) return
          if (quieto()) { e2.seekToTime(ts.at(-1)); return }
          e2.seekToTime(ts[i])
          if (modo === 'play') await esperaCortable()
        }
      },
      alParada: async ({ t, eventos }) => {
        await releeTrades()
        if (inter) inter = { v: aplicaParadas(inter.v, eventos), t }
        vuelca()
      },
      alMostrado: async visto => {
        const c = cursorDe(cliente.estado)
        if (inter && c != null && visto != null && visto >= c) { inter = null; vuelca() }
      },
      // D1 (orden 1-335): cada avance segundo_plano confirmado se recalcula con el motor local desde el estado de ANTES (solo
      // si la version subio en uno: ningun otro comando en medio) y se compara byte a byte; si no coincide, manda el servidor
      alConfirmado: ({ antes, despues, alcanzado }) => {
        // G1 (orden 1-335): el servidor contesta (cualquier avance confirmado cuenta)
        desdeOk = reloj()
        if (!antes?.estado || !despues?.estado || Number(despues.version) !== Number(antes.version) + 1 || alcanzado == null) return
        ml.compara({ fila: { estado: antes.estado, date_from: sesion?.date_from }, hasta: alcanzado, estado: despues.estado })
          .then(r => { if (!cerrado && !cerrada && r?.igual === false) diverge({ alcanzado, version: despues.version }) }, () => {})
      },
    })
    // PSIMM1-01: un avance que no puede seguir por lo confirmado sin mostrar (desincronizado) avisa
    const con = (m, f) => async (...a) => { modo = m; try { const r = await f(...a); if (r?.conclusion === 'desincronizado') marca(r); return r } finally { if (modo === m) modo = null } }
    // orden 1-136: el lote del Play en marcha (la autopausa de cerrar, tiradores y cancelar mira si es de mas de una vela)
    let lote = null
    // ORDEN 1-334 (bloque 3; FR-07, diseño del Play local § 4.1): EL PLAY Y EL STEP SON LOCALES. El Play es el bucle de v0
    // (lib/replayEngine.js play: requestAnimationFrame, speed velas M1 por segundo) sobre las velas que la pagina ya tiene
    // (las del mercado v1 del par visible: orden 1-179 d); no espera a ninguna respuesta. La pausa lo para en el mismo
    // fotograma (engine.pause). El Step es una vela local (engine.nextCandle(1): la siguiente vela con datos del par visible,
    // la misma que pide el paso al servidor). El engine en modo v1 no calcula nada (onTick: SIMMOTOR1-01): lo economico lo
    // confirma el servidor POR DETRAS con un avanzar goto hasta el minuto visible (confirma): al pausar y antes de una
    // orden. El envio periodico mientras suena, el provisional del Worker, G1 y la divergencia: bloque 4
    const local = () => engine()
    // el Play se para SOLO (G1, D1, desincronizado): pausa y la pagina lo sabe (engine.onPausa: el boton vuelve a «Play»)
    // (y si G1 esperaba para reanudar, ya no: D1, desincronizado y el final mandan)
    const paraSolo = () => { const e = local(), sonaba = !!e?.isPlaying || !!g1; if (e?.isPlaying) e.pause(); cancelaG1(); if (sonaba) { try { e?.onPausa?.() } catch {} } }
    // G1 SE REANUDA SOLO (addenda 13-dic 09:55, decision 5 de Ramon: «Sin conexión. El Play se reanuda cuando vuelva.»). La
    // pausa de G1 deja el Play EN ESPERA (g1): la pagina sigue en «reproduciendo» (el boton dice Pausa), y cuando el servidor
    // vuelve a contestar y lo confirmado alcanza lo visible, el Play sigue solo a la velocidad que tenia (el motor la guarda)
    // y el aviso se quita. La espera la cancela el alumno: Pausa, Play, Step, Go to o cualquier orden (y D1, desincronizado o
    // el final de la sesion); al cancelarla tambien se quita el aviso, que ya no seria verdad
    let g1 = null
    function cancelaG1() { if (!g1) return; g1 = null; try { quitaAviso(MENSAJE.sin_confirmar) } catch {} }
    function reanudaG1() {
      if (!g1) return
      const e = local()
      if (!e || e.ocupado || desincronizada || terminal(cliente.estado?.estado)) { paraSolo(); return }
      cancelaG1()
      if (e.isPlaying || av.reproduciendo) return
      e.frontera = null
      e.play()
      if (!e.isPlaying) { try { e.onPausa?.() } catch {} }
    }
    // PSIMM1-01 (orden 1-175), tambien en el Play local: con lo confirmado sin poder mostrarse, ni Play ni Step ni Go to
    // siguen; antes se intenta reconciliar (una lectura verificada) y, si no se puede, desincronizado
    const SIN_RECONCILIAR = { conclusion: 'desincronizado', motivo: 'sin_reconciliar' }
    // un avance que no se pudo confirmar (la confirmacion por detras de Step, Play y Go to, o la de la pausa): «No se ha
    // podido confirmar el avance.» (el aviso de antes de Step, Play y Go to, orden 1-127 (2)); desincronizado, el suyo
    // ronda 3 de la 1-338: lo que deja a esta pestaña sin poder escribir (otra pestaña con la sesion, solo lectura, borrada,
    // sin acceso, actualizar) tambien se dice: antes se callaba y el Play local seguia sin confirmar hasta un G1 falso
    const avisaAvance = r => { if (r?.conclusion === 'incierto') { aviso = MENSAJE.avance; avisa(MENSAJE.avance) } else if (r?.conclusion === 'desincronizado' || FINALES_CANCELAR.has(r?.conclusion)) marca(r) }
    // EL FINAL DE LA SESION en el Play local (breach u objetivo/fase del reto; la cartera que deja de estar activa): el Play
    // se para EN la vela del final, como en produccion (v0: el breach lo detecta el onTick de esa vela y useChallengeFlow
    // pausa). Lo dice el provisional (el mismo motor; alcanzado = la vela en que se detuvo) o, sin el, lo confirmado
    const terminal = est => (est?.esquema === 'reto@1' ? est.estado !== 'en_curso' : est?.estado != null && est.estado !== 'activo')
    const paraEnElFinal = t => { const e = local(); paraSolo(); if (e && t != null && e.currentTime != null && e.currentTime > t) e.seekToTime(t) }
    const reconciliado = async () => !desincronizada || (!!(await cliente.reconcilia().catch(() => false)) && !cliente.desincronizado)
    const play = (o = {}) => {
      cancelaG1()
      rearma()
      const e = local()
      // desincronizado: una promesa (reconciliar y, si se puede, arrancar); la pagina sigue al motor al resolverse
      if (desincronizada) return reconciliado().then(ok => (ok ? play(o) : SIN_RECONCILIAR))
      if (!e || e.ocupado || e.isPlaying || av.reproduciendo) return { conclusion: 'sin_avance' }
      // la sesion ya termino (lo confirmado): el Play no arranca (la pagina congela el replay: challengeLocked)
      if (terminal(cliente.estado?.estado)) return { conclusion: 'terminada' }
      lote = o.lote ?? LOTE_PLAY
      e.frontera = null
      e.play()
      return { conclusion: e.isPlaying ? 'reproduciendo' : 'fin_de_datos' }
    }
    // la confirmacion hasta lo visible (ORDEN 1-335: segundo_plano, sim-012; sin mover la grafica); en serie con los demas
    // avances del servidor. desdeOk: la ultima vez que el servidor CONFIRMO un avance (o lo alcanzo, o no habia nada que
    // confirmar). G1 es el ultimo recurso «cuando el servidor no contesta» (CTO 1-335), no «cuando va por detras»
    let desdeOk = reloj()
    const confirma = con('confirma', async t => { const g = generacion; const r = await av.confirma(t); if (r?.conclusion === 'llegado') desdeOk = reloj(); anotaConfirmacion(r, g); return r })
    // lo visible va por delante de lo confirmado (sin cursor: una sesion nueva, cualquier minuto visible lo esta)
    const adelantado = () => { const e = local(), c = cursorDe(cliente.estado); return !!e && e.currentTime != null && (c == null || e.currentTime > c) }
    // ORDEN 1-360 (PLAYLOCAL2-01): lo visible por DETRAS de lo confirmado (un avance heredado que se resolvio)
    const atrasado = () => { const e = local(), c = cursorDe(cliente.estado); return !!e && e.currentTime != null && c != null && e.currentTime < c }
    // y llevar la grafica a lo confirmado, parada y sin provisional (como D1, sin su aviso)
    function aLoConfirmado() {
      if (cerrado || cerrada) return
      const e = local()
      paraSolo()
      const c = cursorDe(cliente.estado)
      if (e && c != null) e.seekToTime(c)
      prov = null
      vuelca()
    }
    const confirmaHasta = t => { const c = cursorDe(cliente.estado); return t != null && (c == null || t > c) ? confirma(t) : Promise.resolve({ conclusion: 'llegado' }) }
    const hastaLoVisible = () => (adelantado() ? confirma(local().currentTime) : Promise.resolve({ conclusion: 'llegado' }))
    const pausa = () => {
      const e = local()
      const sonaba = !!e?.isPlaying || !!g1
      cancelaG1()
      e?.pause(); av.pausa(); corta?.()
      // al pausar, se confirma lo visible por detras (no se espera: la pausa es inmediata)
      if (sonaba) hastaLoVisible().then(avisaAvance, () => {})
      return sonaba
    }
    const paso = async () => {
      cancelaG1()
      rearma()
      const e = local()
      if (!e || e.isPlaying || e.ocupado) return { conclusion: 'sin_avance' }
      if (!(await reconciliado())) return SIN_RECONCILIAR
      const antes = e.currentTime
      e.nextCandle(1)
      tickProv()
      return { conclusion: e.currentTime !== antes ? 'confirmado' : 'fin_de_datos', local: true }
    }
    // ORDEN 1-335: el Go to, LOCAL como el Play: la grafica salta (seekToTime, un solo repintado, como el Go to de antes al
    // llegar) y el servidor confirma por detras (en tramos de 2.400 minutos, 1 s entre dos). Nunca hacia atras
    const irA = async hasta => {
      cancelaG1()
      rearma()
      const e = local()
      if (!e || e.ocupado || hasta == null) return { conclusion: 'sin_avance' }
      if (e.currentTime != null && hasta <= e.currentTime) return { conclusion: 'llegado' }
      if (!(await reconciliado())) return SIN_RECONCILIAR
      e.seekToTime(hasta)
      tickProv()
      // orden 1-345: «Guardando…» en cuanto el salto deja lo confirmado por detras (sin los guardandoMs de la pausa)
      tickGuardando({ salto: true })
      return { conclusion: 'llegado', local: true }
    }

    // D1: el servidor no confirmo lo que calculo el motor local. Manda el servidor: el Play se para, la grafica vuelve a lo
    // confirmado y se avisa (el texto de Ramon, addenda 13-dic 09:55); el log lleva lo minimo para buscarlo
    function diverge({ alcanzado, version }) {
      const e = local()
      paraSolo()
      const c = cursorDe(cliente.estado)
      if (e && c != null) e.seekToTime(c)
      prov = null
      try { console.warn('[sim] divergencia', JSON.stringify({ sesion: sessionId, alcanzado, version })) } catch {}
      avisa(MENSAJE.divergencia)
      vuelca()
    }
    // EL PROVISIONAL (cada provMs): del ultimo provisional (si sale de esta version confirmada) o de lo confirmado, hasta lo
    // visible. Uno a la vez (motor-local junta lo pedido mientras tanto)
    let provEnVuelo = false
    async function tickProv() {
      if (cerrado || cerrada) return
      const e = local()
      if (!adelantado()) { if (prov) { prov = null; vuelca() } return }
      if (provEnVuelo) return
      const t = e.currentTime, version = cliente.estado?.version
      if (prov && prov.version === version && prov.t === t) return
      const desdeProv = !!(prov && prov.version === version && prov.t < t)
      const base = desdeProv ? prov.estado : cliente.estado?.estado
      const previas = desdeProv ? prov.filas ?? [] : []
      if (!base) return
      provEnVuelo = true
      try {
        const r = await ml.provisional({ fila: { estado: base, date_from: sesion?.date_from }, hasta: t })
        if (r?.estado && cliente.estado?.version === version) {
          // las filas de los cierres provisionales se acumulan con el provisional (cada tramo trae las suyas)
          const filas = previas.concat(r.trades ?? [])
          prov = { estado: r.estado, t: r.resumen?.alcanzado ?? t, version, filas, trades: filas.map(filaProvisional), v: vistaDe({ ...cliente.estado, estado: r.estado, valoracion: r.valoracion }, { pendientes: cliente.pendientes() }) }
          // orden 1-344 (B2 → (a)): el final en el provisional para el Play y se confirma YA hasta lo visible; el modal lo
          // abre lo confirmado (vuelca tras la confirmacion), nunca el provisional
          if (terminal(r.estado)) { paraEnElFinal(prov.t); hastaLoVisible().then(x => { avisaAvance(x); vuelca() }, () => {}) }
          vuelca()
        }
      } catch {} finally { provEnVuelo = false }
    }
    // LA CONFIRMACION POR DETRAS (cada cadenciaMs): hasta lo visible, si va por delante. G1, el ULTIMO RECURSO: con el Play
    // sonando, lo visible por delante y sinRespuestaMs sin NINGUN avance confirmado (el servidor no contesta), el Play se
    // pausa y se avisa
    // (orden 1-338) en la espera de G1 el unico aviso es el de G1: un avance incierto no se avisa (fuera de G1, como siempre)
    let confirmando = false
    async function tickConfirma() {
      if (cerrado || cerrada) return
      const e = local()
      if (!adelantado()) { desdeOk = reloj(); reanudaG1(); return }
      // ORDEN 1-354 (H3, H5): en la frontera o sin permiso no se espera respuesta: no es G1 (no es «sin conexión»)
      if (fronteraViva() || suspendida) { desdeOk = reloj(); return }
      if (e?.isPlaying && reloj() - desdeOk > sinRespuestaMs) { e.pause(); g1 = { desde: reloj() }; avisa(MENSAJE.sin_confirmar); desdeOk = reloj() }
      if (confirmando || cliente.desincronizado) return
      confirmando = true
      try { const r = await confirmaHasta(e.currentTime); if (!(g1 && r?.conclusion === 'incierto')) avisaAvance(r); if (desincronizada || FINALES_CANCELAR.has(r?.conclusion)) paraSolo(); else if (!adelantado()) reanudaG1() } catch {} finally { confirmando = false }
    }
    // EL INDICADOR «GUARDANDO…» (addenda 18:35 de la 1-335). «Lo confirmado va X s por detras»: el tiempo de reloj desde que
    // lo VISIBLE paso por el cursor confirmado (las muestras { r: reloj, t: minuto visible } de cada provMs; la primera por
    // delante del cursor dice cuando). Con el Play en PAUSA, lo visible por delante y ese retraso > guardandoMs, se enciende;
    // y sigue encendido hasta que lo confirmado alcanza lo visible (o el Play vuelve a sonar). La orden, provisional como
    // siempre (envia: G3 y lo optimista)
    let muestras = []
    // orden 1-345: salto (un Go to que acaba de dejar lo confirmado por detras) lo enciende sin esperar; sigue encendido
    // hasta alcanzar, como siempre
    function tickGuardando({ salto = false } = {}) {
      if (cerrado || cerrada) return
      // PSIMM1-01: una relectura fallida (de un avance o de una orden) para el Play local
      if (desincronizada && (local()?.isPlaying || g1)) paraSolo()
      // sin provisional (sin Worker o aun sin el), el final lo dice lo confirmado
      if (local()?.isPlaying && terminal(cliente.estado?.estado)) paraEnElFinal(cursorDe(cliente.estado))
      const e = local(), t = e?.currentTime ?? null, c = cursorDe(cliente.estado)
      if (t != null) {
        if (muestras.length && t < muestras.at(-1).t) muestras = []
        if (!muestras.length || muestras.at(-1).t !== t) muestras.push({ r: reloj(), t })
      }
      let k = 0
      while (k < muestras.length && c != null && muestras[k].t <= c) k++
      if (k) muestras = muestras.slice(k)
      const retraso = adelantado() && muestras.length ? reloj() - muestras[0].r : 0
      // ORDEN 1-354 (H3): en la frontera no se esta guardando nada (no se puede): sin «Guardando…»
      const quiere = !e?.isPlaying && !g1 && !fronteraViva() && !suspendida && adelantado() && (guardando || salto || retraso > guardandoMs)
      if (quiere !== guardando) { guardando = quiere; try { alGuardando(guardando) } catch {} }
    }
    avanceActivo?.cierra?.()
    const relojes = [setInterval(() => { tickGuardando(); tickProv() }, provMs), setInterval(() => { tickConfirma() }, cadenciaMs)]
    for (const r of relojes) r?.unref?.()
    ml.inicia()
    const objeto = {
      paso, irA, play,
      cierra: () => { if (cerrado) return; cerrado = true; for (const r of relojes) clearInterval(r); cancelaG1(); if (guardando) { guardando = false; try { alGuardando(false) } catch {} } },
      // ORDEN 1-354 (H3): hasta donde se puede confirmar con estos datos (null: sin frontera)
      get frontera() { return fronteraViva()?.t ?? null },
      get lote() { return lote },
      pausa,
      // orden 1-135: pausa y, antes de la orden, lo confirmado llega a la vela que se ve (la orden entra en ESA vela)
      alto: async () => { pausa(); await hastaLoVisible(); await av.trasLaSerie() },
      // G1 en espera de reanudar cuenta como reproduciendo: la pagina sigue con el boton en Pausa (y pulsarla la cancela)
      get reproduciendo() { return !!local()?.isPlaying || av.reproduciendo || !!g1 },
      get esperaReanudar() { return !!g1 },
      cancelaReanudar: () => cancelaG1(),
      adelantado, atrasado, aLoConfirmado, motor: () => local(), confirmaHasta, visible: () => local()?.currentTime ?? null,
      // el minuto del provisional pintado (de esta version confirmada), o null: lo miran las pruebas
      get provisional() { return prov && prov.version === cliente.estado?.version ? prov.t : null },
      get mostrado() { return local()?.currentTime ?? av.mostrado },
    }
    avanceActivo = objeto
    return objeto
  }

  // ORDEN 1-136 (la regla de la 1-135): pulsar Buy o Sell (abrir el modal) con el Play en marcha lo pausa YA, y el modal
  // enseña el precio al que de verdad se abre: el ask para Buy y el bid para Sell de la cotizacion confirmada (la del motor,
  // con su spread), la de la vela que se ve. Sin cotizacion, null (el modal se queda con la suya)
  // ORDEN 1-357 (D1, 2a ronda): el bloqueo es de CADA llamada (la promesa que devolvio), no de la pantalla: dos aperturas
  // solapadas no leen la una el de la otra
  const bloqueadas = new WeakSet()
  function preparaOrden(lado, par) {
    let bloq = false
    const pr = preparaOrdenYa(lado, par, () => { bloq = true }).then(x => { if (bloq) bloqueadas.add(pr); return x })
    return pr
  }
  async function preparaOrdenYa(lado, par, alBloquear) {
    // ORDEN 1-354 (H7): antes de cotizar, el avance heredado; si movio la vela, sin modal: el alumno ve el aviso y la vela nueva
    if (avanceEnCola()) { const r = await sinAvanceHeredado(); if (r) { alBloquear(); marca(r); return null } }
    // (B2: sin reconciliar no se cotiza: el precio seria el de una version vieja)
    if (cliente.desincronizado && !(await cliente.reconcilia().catch(() => false))) { alBloquear(); marca({ conclusion: 'desincronizado', motivo: 'sin_reconciliar' }); return null }
    if (atrasadoP()) { aLoConfirmadoP(); alBloquear(); marca({ conclusion: 'reconfirmar', motivo: 'atrasado' }); return null }
    // orden 1-334 (bloque 3): tambien tras Steps locales (lo visible por delante de lo confirmado), la cotizacion es la de la vela que se ve
    const objetivo = avanceActivo?.adelantado() ? avanceActivo.visible() : null
    if (avanceActivo?.reproduciendo || avanceActivo?.adelantado()) await avanceActivo.alto()
    // ORDEN 1-354 (H1): sin llegar a la vela que se ve, no hay cotizacion confirmada de ESA vela: se avisa y no se cotiza
    // con la anterior (el envio la bloquea igual: envia)
    // ORDEN 1-357 (D1): y el modal NO se abre (la pagina mira pantalla.bloqueada(su promesa)): un modal con un precio que no se puede
    // ejecutar es lo que Astra pidio quitar. El aviso, el que toque (avance pasajero o la frontera)
    if (objetivo != null && !alcanzo(objetivo)) { alBloquear(); marca({ conclusion: 'no_alcanzado', motivo: avanceActivo?.frontera != null ? 'frontera' : 'avance' }); return null }
    const q = confirmada()?.cotizaciones?.[conBarra(par)]
    return q ? (lado === 'BUY' ? q.ask : q.bid) : null
  }

  async function pasaFase() {
    if (cerrada) return { conclusion: 'cerrada' }   // ORDEN 1-363
    if (soloLectura) return { conclusion: 'solo_lectura' }
    const ultima = (reto?.evaluation?.phase ?? 1) >= (reto?.config?.phases ?? 1)
    const hijaId = ultima ? null : nuevoId()
    const r = await cliente.pasaFase({ hijaId })
    marca(r)
    if (r.conclusion === 'confirmado') hija = hijaId ?? 'completado'
    await releeTrades()
    vuelca()
    return { ...r, hija: r.conclusion === 'confirmado' ? hijaId : null }
  }

  return {
    cliente, arranca, vuelca, envia, avance, pasaFase, preparaOrden, borraDibujos, cierra,
    get cerrada() { return cerrada },
    estadoReto: () => reto,
    // ORDEN 1-344 (2): lo que hace la pagina al cerrarse u ocultarse (pagehide / visibilitychange); las pruebas lo llaman
    alSalir,
    // orden 1-129 B3: ¿dibuja lineas de precio esta pendiente? (solo las de confirmLimitOrder, como hoy)
    conLineas: id => conLineas.has(id),
    // orden 1-129 B1: el servidor marco la fila (el reto quemado reconocido); el reto lo enseña ya cerrado
    marcaFila: status => { statusFila = status ?? statusFila; vuelca() },
    cursor: () => cursorDe(cliente.estado),
    // orden 1-179 (d): las velas del grafico, del mercado v1 que fija esta sesion (el mismo que valora el motor)
    velas: ({ pair, dateFrom, dateTo }) => cargaVelasV1({ llama, sessionId, pair, dateFrom, dateTo }),
    get soloLectura() { return soloLectura },
    // ORDEN 1-357 (D1): ese preparaOrden (su promesa) no pudo llegar a la vela que se ve: la pagina no abre el modal
    bloqueada: pr => bloqueadas.has(pr),
    get aviso() { return aviso },
    get hija() { return hija },
    // addenda 18:35: el texto del indicador «guardando…» mientras esta encendido; si no, null
    get guardando() { return guardando ? MENSAJE.guardando : null },
  }
}

// el transporte del navegador: fetch con el token de Supabase (como ChallengeSetupModal); el GET lleva el cuerpo en la query
export function llamaConFetch(supabase) {
  // ORDEN 1-329 (FR-05): senal, la del cliente (lib/sim/v1/cliente.js, pide): al vencer el plazo de 12 s aborta el fetch
  // ORDEN 1-364 (PLAYLOCAL4-01): vigente, la de la pantalla (desde cliente.pide). Una ESCRITURA (todo lo que no es GET:
  // comando, tomar, avanzar-fase) la consulta DESPUES de getSession e inmediatamente antes de fetch, sin ninguna espera
  // entre las dos: cerrada la pantalla, no hay fetch y se devuelve { emitida: false } (nunca salio: distinto de «pudo
  // llegar al servidor»). Las lecturas (GET) no cambian. El pagehide (alSalir) corre antes de cierra(): sigue saliendo
  return async (ruta, { metodo = 'POST', cuerpo = {}, senal = undefined, vigente = null } = {}) => {
    const { data } = await supabase.auth.getSession()
    if (metodo !== 'GET' && vigente && !vigente()) return { http: null, cuerpo: null, emitida: false }
    const token = data?.session?.access_token
    const cabeceras = { Authorization: `Bearer ${token}` }
    const r = metodo === 'GET'
      ? await fetch(`${ruta}?${new URLSearchParams(cuerpo)}`, { method: 'GET', headers: cabeceras, signal: senal })
      // keepalive (orden 1-335, pagehide): el ultimo comando sale aunque la pagina se cierre (cuerpos pequeños: < 64 KB)
      : await fetch(ruta, { method: metodo, headers: { ...cabeceras, 'Content-Type': 'application/json' }, body: JSON.stringify(cuerpo), signal: senal, keepalive: true })
    let c = null
    try { c = await r.json() } catch {}
    return { http: r.status, cuerpo: c }
  }
}
