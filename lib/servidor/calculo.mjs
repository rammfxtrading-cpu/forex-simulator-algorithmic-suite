// lib/servidor/calculo.mjs — EL CALCULO DE UN COMANDO v1, comun al servidor y al navegador (orden 1-334, bloque 2; G2 del
// diseño del Play local: «el navegador calcula con EL MISMO motor y LOS MISMOS trozos; manda el servidor»). Es el codigo
// que estaba en lib/servidor/comando.mjs (calcula, resultadoDe, los tramos de S4-08, las paradas, spread_micro), MOVIDO
// sin cambiar su calculo: comando.mjs lo importa (y reexporta lo que exportaba) y lib/sim/v1/motor-navegador.mjs (solo
// dentro del Worker) tambien. Puro: sin red, sin base, sin Node (el reloj, globalThis.performance; el mercado, las
// fuentes que le dan con fuentesDe).
import * as CA from '../motor/cartera.mjs'
import * as M from '../motor/motor.mjs'
import { avanzaReto, aplicaReto, causaTerminal } from '../motor/reto.mjs'
import { instrumento, aTicks, precio as precioR, deTicks } from '../motor/instrumentos.mjs'
import { R, entre } from '../motor/racional.mjs'
import { usdAMicro, redondeaAlPar } from '../motor/dinero.mjs'
import { par as parDe } from './sobre.mjs'
import { confirmadoHasta } from '../motor/fuente.mjs'
import { minutoCerrado } from '../mercado/calidad.mjs'
import { TOPE_AVANCE } from '../sim/v1/topes.mjs'

export const AVANCES = ['avanzar', 'checkpoint']
// S4-08 (CTO 14-oct, diseño q.10 f; calibracion en q.12): un avanzar llega hasta su hasta
// o se corta antes, en la frontera de un trozo de minutos de mercado, por lo primero que llegue:
//   ms:      el presupuesto de reloj (se mira entre trozos; un trozo nunca se parte)
//   minutos: el maximo de minutos de mercado por comando (calibrado con lo medido: q.12)
//   trozo:   los minutos de mercado de cada trozo
//   bytes:   la llamada a la RPC, en UTF-8, ≤ 4 MB (el cuerpo de Vercel Hobby): si no, 413
// Otros valores, solo por puertos.limites (pruebas y la medida).
export const LIMITES = Object.freeze({ minutos: 2400, ms: 6000, trozo: 60, bytes: 4 * 1048576 })
const D = d => Date.parse(d + 'T00:00:00Z') / 1000
// pieza 4 (etapa 2 del motor v1; orden 1-125 e): lo que la pantalla pinta en su vela exacta durante un lote del Play
// (la linea que se cierra, el saldo, el modal del reto). NO para la reproduccion
const SE_PINTAN = new Set(['fill', 'cierre', 'breach'])

// LA VENTANA DE LAS FUENTES de un avance de (desde, hasta]: los dias de [desde − 7 d, hasta + 7 d] (la fuente mira hasta una
// semana atras y adelante para los huecos interiores). La usa el lector del servidor (mercado.mjs creaLector.fuentes) y el
// navegador (motor-navegador.mjs): fuera de ella, la fuente no recibe trozo en ninguno de los dos
const ymdV = s => new Date(s * 1000).toISOString().slice(0, 10)
export function ventanaDeFuentes(desde, hasta) {
  return { ini: ymdV(Math.min(desde, hasta) - 7 * 86400), fin: ymdV(hasta + 7 * 86400) }
}

// ── spread_micro (CTO 14-oct): informativo, el coste del spread de ESA fila en µUSD.
// spread (ticks de la sesion, costes@1) × tamaño del tick × unidades cerradas, en la
// moneda cotizada; a USD con la MISMA tasa del evento cierre (conversion.valor; null
// = USD cotizado); un solo redondeo al final (dinero.mjs, al µ, mitades al par).
// Nunca entra en el neto, el saldo ni el drawdown: ya esta en los precios.
export function spreadMicro({ par, spreadTicks, lotesC, conversion }) {
  const { contrato, digitos } = instrumento(par)
  let q = R(BigInt(spreadTicks) * BigInt(lotesC) * contrato, 100n * 10n ** BigInt(digitos))
  if (conversion != null) q = entre(q, precioR(conversion.par, BigInt(conversion.valor)))
  const µ = usdAMicro(q)
  if (µ < 0n) throw new RangeError('spread_micro negativo')
  return µ
}

// ── el adaptador motor → sim_comando (S4-04) ───────────────────────────────────
const momento = en => en?.vela ?? en?.t
const iso = s => new Date(s * 1000).toISOString()
const dec = (x, escala) => {                                        // entero escalado → decimal canonico
  const s = (x < 0n ? -x : x).toString().padStart(escala + 1, '0')
  const e = s.slice(0, -escala), f = s.slice(-escala).replace(/0+$/, '')
  return (x < 0n ? '-' : '') + e + (f ? '.' + f : '')
}
export const microADecimal = µ => dec(µ, 6)
// pnl de las pantallas (numeric(10,2)): el neto en centimos, al par (dinero.mjs)
const centimos = µ => dec(redondeaAlPar(R(µ, 10_000n)), 2)
const datosDe = ({ tipo, ...resto }) => JSON.parse(M.serializa(resto))
// S4-04 (sim-004b): hueco_aceptado es tecnico con la retencion de los economicos (no lo sobrescribe ultimo_avance)
const ECONOMICOS = new Set(['orden_creada', 'orden_modificada', 'orden_cancelada', 'fill', 'cierre', 'posicion_modificada', 'reset_diario', 'breach', 'fase_superada', 'hueco_aceptado'])
export const claseDe = (tipo, eventos) => (AVANCES.includes(tipo) && !eventos.some(x => ECONOMICOS.has(x.tipo)) ? 'ultimo_avance' : 'economico')
const ticksOpc = (par, t) => (t == null ? null : deTicks(par, t))

// los trades de los cierres: la posicion de cada cierre sale del estado de partida y de
// los eventos de este mismo comando (fill, orden_creada/modificada, posicion_modificada)
function tradesDe({ antes, eventos, comando, spread_ticks, calculaSpread }) {
  const pos = new Map(antes.posiciones.map(p => [p.id, { par: p.par, lado: p.lado, entrada: p.entrada, sl: p.sl, tp: p.tp, abierta: momento(p.abierta_en) }]))
  const ord = new Map(antes.ordenes.map(o => [o.id, { sl: o.sl, tp: o.tp }]))
  const trades = []
  eventos.forEach((x, ordinal) => {
    if (x.tipo === 'orden_creada' || x.tipo === 'orden_modificada') ord.set(x.orden, { sl: x.sl, tp: x.tp })
    else if (x.tipo === 'posicion_modificada') Object.assign(pos.get(x.posicion), { sl: x.sl, tp: x.tp })
    else if (x.tipo === 'fill') {
      // AR3-01: un modificar que vuelve ejecutable una pendiente la llena con el SL/TP del
      // comando (si los trae; null los quita); el resto de fills de pendiente, con los de la orden
      const del = k => (comando[k] === undefined ? undefined : comando[k] === null ? null : aTicks(x.par, comando[k]))
      const base = x.orden ? ord.get(x.orden) : { sl: null, tp: null }
      const propio = !x.orden || (comando.tipo === 'modificar' && comando.id === x.orden)
      const o = propio ? { sl: del('sl') === undefined ? base?.sl ?? null : del('sl'), tp: del('tp') === undefined ? base?.tp ?? null : del('tp') } : base
      pos.set(x.posicion, { par: x.par, lado: x.lado, entrada: x.precio, sl: o?.sl ?? null, tp: o?.tp ?? null, abierta: momento(x.en) })
    } else if (x.tipo === 'cierre') {
      const p = pos.get(x.posicion)
      if (!p) throw new Error(`cierre de ${x.posicion} sin su posicion`)
      const neto = x.neto_µ
      trades.push({
        ordinal, pair: parDe(x.par).pair, side: x.lado, entry_price: deTicks(x.par, p.entrada), exit_price: deTicks(x.par, x.precio),
        sl_price: ticksOpc(x.par, p.sl), tp_price: ticksOpc(x.par, p.tp), lots: dec(x.lotes_c, 2), pnl: centimos(neto),
        result: neto > 0n ? 'WIN' : neto < 0n ? 'LOSS' : 'BREAKEVEN', opened_at: iso(p.abierta), closed_at: iso(momento(x.en)),
        bruto_micro: String(x.bruto_µ), neto_micro: String(neto), comision_micro: String(x.comision_µ),
        spread_micro: String(calculaSpread({ par: x.par, spreadTicks: spread_ticks[x.par], lotesC: x.lotes_c, conversion: x.conversion })),
        swap_micro: '0', conversion: x.conversion == null ? null : { ...x.conversion, valor: String(x.conversion.valor) },
        ambigua: !!x.ambigua, causa_ambiguedad: x.causa_ambiguedad ?? null,
      })
    }
  })
  return trades
}

export function resultadoDe({ tipo, comando, antes, despues, eventos, rechazado = null, causa = null, detencion = null, tramo = null, calculaSpread = spreadMicro }) {
  const motorAntes = antes.esquema === 'reto@1' ? antes.motor : antes
  const motorDespues = despues.esquema === 'reto@1' ? despues.motor : despues
  const ev = eventos.map((x, ordinal) => {
    const t = momento(x.en)
    if (!Number.isInteger(t)) throw new Error(`evento ${x.tipo} sin momento entero`)
    return { ordinal, tipo: x.tipo, t_mercado: t, datos: datosDe(x) }
  })
  const proyeccion = { balance: microADecimal(motorDespues.saldo_µ), ...(motorDespues.reloj.cursor != null ? { last_timestamp: motorDespues.reloj.cursor } : {}) }
  return {
    resultado: rechazado ? 'rechazado' : 'aceptado',
    ...(rechazado ? { motivo: rechazado } : {}),
    clase: claseDe(tipo, eventos),
    estado: JSON.parse(CA.serializa(despues)),
    eventos: ev,
    trades: tradesDe({ antes: motorAntes, eventos, comando, spread_ticks: motorAntes.costes.spread_ticks, calculaSpread }),
    proyeccion,
    // q.17.4: la detencion, tal cual. CTO 16-oct: un rechazo sesion_terminada lleva su causa (breach,
    // fase_superada u objetivo_alcanzado). sim_recibos guarda resultado, motivo y resumen: va en resumen
    resumen: { tipo, resultado: rechazado ? 'rechazado' : 'aceptado', motivo: rechazado, ...(causa ? { causa } : {}), eventos: ev.length, detencion: detencion ?? null, ...(tramo ?? {}) },
  }
}

// las fronteras de los trozos en (base, hasta]: cada `trozo` minutos de mercado, hasta `minutos`
// minutos de mercado en total; la ultima, hasta (si se llega). Minuto de mercado: el calendario
// de lib/mercado/calidad.mjs (minutoCerrado); un festivo cuenta como abierto (trozo mas corto).
export function bordesDe(base, hasta, { minutos, trozo }) {
  if (hasta <= base) return [hasta]
  const r = []
  let n = 0
  for (let x = Math.floor(base / 60) * 60 + 60; x <= hasta; x += 60) {
    if (minutoCerrado(x)) continue
    n++
    if (n === minutos) { r.push(x); return r }
    if (n % trozo === 0) r.push(x)
  }
  if (r.at(-1) !== hasta) r.push(hasta)
  return r
}
// los minutos de mercado en (base, hasta] (el calendario de bordesDe): lo que declara resumen.minutos (orden 1-125 f)
export function minutosDeMercado(base, hasta) {
  let n = 0
  for (let x = Math.floor(base / 60) * 60 + 60; x <= hasta; x += 60) if (!minutoCerrado(x)) n++
  return n
}
// ORDEN 1-127 (3): lo que la pantalla necesita para pintar cada parada en su vela, sin calcular nada: el fill dice que
// pendiente se lleno, en que posicion, a que precio y cuantos lotes; el cierre, que posicion y cuantos lotes; y cada una,
// el saldo del motor justo despues (saldo_µ, texto). El saldo se sigue con los mismos movimientos del motor (el fill
// cobra su comision; el cierre suma su bruto: lib/motor/cartera.mjs) y se COMPRUEBA contra el saldo final del motor: si
// no cuadra, ninguna parada lleva saldo (la pantalla espera al final del lote para el saldo; nunca una cifra inventada).
export function paradasDe(eventos, saldoAntes_µ, saldoDespues_µ) {
  let s = saldoAntes_µ
  const r = []
  for (const x of eventos) {
    if (x.tipo === 'fill') s -= x.comision_µ ?? 0n
    else if (x.tipo === 'cierre') s += x.bruto_µ ?? 0n
    if (!SE_PINTAN.has(x.tipo)) continue
    const p = { tipo: x.tipo, t: momento(x.en) }
    if (x.tipo === 'fill') Object.assign(p, { posicion: x.posicion, orden: x.orden ?? null, precio: x.par ? deTicks(x.par, x.precio) : null, lotes: dec(x.lotes_c, 2) })
    else if (x.tipo === 'cierre') Object.assign(p, { posicion: x.posicion, lotes: dec(x.lotes_c, 2) })
    p.saldo_µ = String(s)
    r.push(p)
  }
  if (s !== saldoDespues_µ) for (const p of r) delete p.saldo_µ
  return r
}

// el motor sobre el estado confirmado → resultado. fuentesDe({ versiones, pares, desde, hasta }) da las fuentes del motor de
// cada par (el servidor: manifiestosFijados + creaLector; el navegador: los trozos de /api/sim/trozos) y puede lanzar
export async function calculaCon({ fila, intencion, fuentesDe, limites = null, reloj = null, calculaSpread = null }) {
  const est = CA.deserializa(JSON.stringify(fila.estado))
  const reto = est.esquema === 'reto@1'
  const cartera = reto ? est.motor : est
  const { tipo, carga } = intencion
  const comun = { tipo, comando: { tipo, ...carga }, antes: est, calculaSpread: calculaSpread ?? spreadMicro }
  if (tipo === 'checkpoint') return resultadoDe({ ...comun, despues: est, eventos: [] })
  if (tipo === 'avanzar') {
    const desde = reto ? est.inicio : D(fila.date_from)
    // lo ya confirmado: el horizonte del reto, o el cursor (sin cursor, el minuto antes del inicio)
    const base = reto ? est.horizonte : (cartera.reloj.cursor ?? desde - 60)
    // E3R2-02 (Astra r2; CTO 16-oct): una sesion ya terminada se resuelve desde el estado guardado, ANTES de leer
    // manifiestos o trozos: el mercado no hace falta para decir un final ya decidido. El mismo resultado que el motor
    // (avanzaReto / CA.avanza no calculan sobre una terminada): detencion sesion_terminada, causa con causaTerminal y
    // el horizonte confirmado (reto: su horizonte; cartera: confirmadoHasta, su cursor). Sigue por la RPC/CAS
    if (reto ? est.estado !== 'en_curso' : cartera.estado !== 'activo') {
      const alcanzado = reto ? est.horizonte : confirmadoHasta(est, base)
      return resultadoDe({ ...comun, despues: est, eventos: [], detencion: { motivo: 'sesion_terminada' }, causa: causaTerminal(est), tramo: { alcanzado, cortado: alcanzado < carga.hasta, minutos: minutosDeMercado(base, alcanzado), ...(carga.motivo === 'paso' ? { velas: 0 } : {}) } })
    }
    // ORDEN 1-329 (FR-06): un avanzar con el hasta ANTES de lo ya confirmado es un error del cliente (en la vista previa, un
    // Play con el hasta en el contexto de 6 meses antes del inicio): 422 hasta_invalido, ANTES de leer el mercado. Antes se
    // contestaba «sin avance» tras leer ≈ 100 objetos de Storage. hasta = base es el avance nulo (no mueve nada), que sigue
    // valiendo: el cliente no lo manda, pero pruebas/sim-006.mjs lo usa de banco para el tope de la RPC
    if (carga.hasta < base) return { rechazo: { http: 422, ok: false, motivo: 'hasta_invalido', en: 'hasta', base } }
    const L = { ...LIMITES, ...(limites ?? {}) }
    // ORDENES 1-125 (f) y 1-127 (g): el tope de TAMAÑO (lib/sim/v1/topes.mjs). Un play, LOTE_PLAY_MAX minutos de mercado. Un
    // paso, UNA VELA CON DATOS: la siguiente del par del paso (el visible; sin el, la primera de cualquier par de la
    // sesion), salte el hueco o el festivo que salte, buscada dentro de un tramo de S4-08 (LIMITES). Mas lejos se corta
    // como un tramo (cortado); el recibo declara los minutos (resumen.minutos) y, en un paso, las velas con datos que
    // cruzo (resumen.velas: 0 o 1); sim-006 lo comprueba. Asi un Go to marcado «paso» llega a la siguiente vela y ahi para
    if (carga.motivo === 'play') L.minutos = Math.min(L.minutos, TOPE_AVANCE.play)
    // orden 1-335 (sim-012): segundo_plano, el suyo (hoy el mismo numero que un tramo del goto; se sube aparte)
    if (carga.motivo === 'segundo_plano') L.minutos = limites?.minutos ?? TOPE_AVANCE.segundo_plano
    const paresPaso = carga.motivo === 'paso' ? (carga.par ? [carga.par] : cartera.pares) : null
    if (paresPaso && carga.par && !cartera.pares.includes(carga.par)) return { rechazo: { http: 422, ok: false, motivo: 'carga_invalida', en: 'par' } }
    let bordes = bordesDe(base, carga.hasta, L)
    const fuentes = await fuentesDe({ versiones: cartera.versiones, pares: cartera.pares, desde: cartera.reloj.cursor ?? desde, hasta: bordes.at(-1) })
    const velasEn = (par, hasta) => (hasta > base ? fuentes[par]?.tramo(base, hasta, { desde })?.velas ?? [] : [])
    if (paresPaso) {
      const sig = paresPaso.map(par => velasEn(par, bordes.at(-1))[0]?.time).filter(Number.isInteger)
      if (sig.length && Math.min(...sig) < carga.hasta) bordes = bordesDe(base, Math.min(...sig), L)
    }
    // paso = salto (§ 3.8): avanzar por trozos da lo mismo que de un tiron hasta donde se llega
    const ahora = reloj ?? (() => globalThis.performance.now())
    const t0 = ahora()
    let actual = est, alcanzado = base, detencion = null
    const ev = []
    for (let k = 0; k < bordes.length; k++) {
      const r = reto ? avanzaReto(actual, bordes[k], fuentes) : CA.avanza(actual, bordes[k], fuentes, { desde })
      actual = reto ? r.reto : r.estado
      ev.push(...r.eventos)
      detencion = r.detencion
      alcanzado = reto ? actual.horizonte : confirmadoHasta(actual, detencion ? Math.min(bordes[k], detencion.frontera - 1) : bordes[k])
      if (detencion || (reto ? actual.estado !== 'en_curso' : actual.estado !== 'activo')) break
      if (k < bordes.length - 1 && ahora() - t0 > L.ms) break
    }
    // CTO 16-oct (respuesta 4): un avance sobre una sesion ya terminada (no calcula) lleva tambien la causa,
    // copiada del estado terminal guardado (el mismo, porque no cambia)
    const causa = detencion?.motivo === 'sesion_terminada' ? causaTerminal(actual) : null
    // PIEZA 4 (plan-etapa2.md; orden 1-125 e): un lote del Play se anima en el navegador y cada fill, cierre o breach se
    // PINTA en su vela exacta; la reproduccion no se para. El recibo dice en que minutos, paradas [{ tipo, t, … }] (cada
    // fill, cierre o breach, en orden; el nombre se queda), en todo avance (1-182) y solo si hay alguno
    // ORDEN 1-182 (PSIMM3-02): en TODO avance (paso, play y goto: el mismo camino), para que un avance confirmado sin
    // relectura pinte cada evento en su vela al recuperarse (antes, solo el play las traia y el Go to perdia el fill)
    const paradas = paradasDe(ev, cartera.saldo_µ, (reto ? actual.motor : actual).saldo_µ)
    const velas = paresPaso ? Math.max(0, ...paresPaso.map(par => velasEn(par, alcanzado).length)) : null
    return resultadoDe({ ...comun, despues: actual, eventos: ev, detencion, causa, tramo: { alcanzado, cortado: alcanzado < carga.hasta, minutos: minutosDeMercado(base, alcanzado), ...(velas != null ? { velas } : {}), ...(paradas.length ? { paradas } : {}) } })
  }
  const motor = { tipo, ...carga }
  const r = reto ? aplicaReto(est, motor) : CA.aplica(est, motor, {})
  const despues = reto ? r.reto : r.estado
  const rechazado = r.resultado === 'aceptado' ? null : r.resultado.rechazado
  return resultadoDe({ ...comun, despues, eventos: r.eventos, rechazado, causa: causaDe(r.resultado) })
}
// CTO 16-oct: el recibo de un comando rechazado por sesion terminada es { rechazado: 'sesion_terminada',
// motivo, causa }: motivo, el codigo (la columna motivo de sim_recibos); causa, el motivo original del
// final. Se COPIA del rechazo del motor, que la lee del estado terminal guardado (reto: breach o
// superada; practica: breach u objetivo); el servidor nunca la calcula. Sin ella, error: no se adivina.
const CAUSAS = new Set(['breach', 'fase_superada', 'objetivo_alcanzado'])
export function causaDe(resultado) {
  if (resultado === 'aceptado' || resultado.rechazado !== 'sesion_terminada') return null
  if (!CAUSAS.has(resultado.motivo)) throw new Error(`sesion_terminada sin causa valida: ${resultado.motivo}`)
  return resultado.motivo
}
