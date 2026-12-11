// lib/servidor/comando.mjs — EL COMANDO de una sesion v1 (etapa 3; diseño sim-004 b.1,
// b.2, e.1, e.3, S4-04; persistencia § 4, § 4.3.1, § 6; CTO 14-oct: spread_micro y la
// conversion del evento cierre, q.4 y q.5). Puro salvo los puertos.
//
// ordenComando({ actor, cuerpo, puertos: { rpc, almacen, leeSesion, parDeId, spreadMicro? } })
//   0. modificar: el par de su orden/posicion (parDeId: el evento que creo el id), para ajustar al tick (SIMMOTOR1-03);
//   1. la intencion, validada cerrada (422 carga_invalida);
//   2. la fila CONFIRMADA de la sesion (leeSesion, fuera de bloqueo);
//   3. el motor calcula FUERA de bloqueo sobre ESE estado, y solo si su version es
//      la version_esperada del cliente: el CAS de sim_comando garantiza entonces
//      que el estado no cambio entre la lectura y la confirmacion. Si no:
//        · version leida MAYOR que la esperada (o la sesion no es calculable: no
//          existe, es de otro, legado, lapida, no v1): NO se calcula; va a la RPC
//          un resultado neutro que nunca se puede escribir (la version ya no
//          vuelve atras) y la RPC decide: el recibo si existe (respuesta perdida),
//          o su rechazo (404, 410, 409 conflicto / comando_caducado, 426…);
//        · version leida MENOR que la esperada (un cliente que dice una version
//          que aun no existe): 409 conflicto aqui, sin RPC (si la version llegase a
//          la esperada mientras tanto, un resultado neutro SI se escribiria);
//        · version IGUAL a la esperada pero sin permiso (ORDEN 1-329, A3: la fila dice que el escritor caduco o es otra
//          pestaña): 409 sin_arrendamiento aqui, sin RPC; si la clave ya tiene recibo (hayRecibo), va a la RPC el neutro
//          con version_esperada −1, que no existe: la RPC devuelve el recibo (lo mira antes que la version) y, si no lo
//          hubiera, rechaza (comando_caducado / conflicto). El neutro nunca se puede escribir;
//   4. el resultado, en la forma que valida sim_comando (sim-003): eventos con
//      ordinal, tipo, t_mercado y datos; un trade por cierre con sus *_micro,
//      conversion y spread_micro; proyeccion; clase;
//   5. sim_comando (rpc.mjs: 40P01 → reintento con la misma clave).
// Sin mercado fijado legible: 503 mercado_no_disponible, sin RPC (falla cerrado).
import * as CA from '../motor/cartera.mjs'
import * as M from '../motor/motor.mjs'
import { avanzaReto, aplicaReto, causaTerminal } from '../motor/reto.mjs'
import { instrumento, aTicks, aCentesimas, precio as precioR, deTicks } from '../motor/instrumentos.mjs'
import { R, entre } from '../motor/racional.mjs'
import { usdAMicro, redondeaAlPar } from '../motor/dinero.mjs'
import { canonico, par as parDe } from './sobre.mjs'
import { manifiestosFijados, creaLector } from './mercado.mjs'
import { llamaRpc } from './rpc.mjs'
import { confirmadoHasta } from '../motor/fuente.mjs'
import { minutoCerrado } from '../mercado/calidad.mjs'
import { performance } from 'node:perf_hooks'
import { TOPE_AVANCE } from '../sim/v1/topes.mjs'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/
const no = en => ({ ok: false, http: 422, motivo: 'carga_invalida', en })
const TIPOS = ['abrir', 'modificar', 'cancelar', 'cerrar', 'avanzar', 'checkpoint']
const COMUNES = ['session_id', 'command_id', 'tipo', 'epoca', 'version_esperada', 'cliente_id', 'testigo']
const PROPIAS = { abrir: ['par', 'lado', 'orden', 'lotes', 'precio', 'sl', 'tp', 'cotizadoEn'], modificar: ['id', 'sl', 'tp', 'precio'], cancelar: ['id'], cerrar: ['id', 'lotes'], avanzar: ['hasta', 'motivo', 'par'], checkpoint: [] }
const AVANCES = ['avanzar', 'checkpoint']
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

// un decimal positivo en texto, canonico (sin ceros de mas): '1.10000' → '1.1'
const DECIMAL = /^(\d+)(?:\.(\d+))?$/
function decimal(x) {
  if (typeof x !== 'string') return null
  const m = DECIMAL.exec(x)
  if (!m) return null
  const e = m[1].replace(/^0+(?=\d)/, ''), f = (m[2] ?? '').replace(/0+$/, '')
  return f ? `${e}.${f}` : e
}
const hay = (c, k) => c[k] !== undefined
// un precio opcional (sl, tp): ausente, null (sin) o un decimal; con par, AJUSTADO a su rejilla (orden 1-119: al tick
// mas cercano, la mitad hacia arriba, como el motor): la intencion y su sobre llevan el precio ajustado
function precioOpcional(c, k, par) {
  if (!hay(c, k) || c[k] === null) return { ok: true, v: hay(c, k) ? null : undefined }
  let v = decimal(c[k])
  if (v == null) return { ok: false }
  if (par) { try { v = decimal(deTicks(par, aTicks(par, v))) } catch { return { ok: false } } }
  return { ok: true, v }
}

// SIMMOTOR1-03 (orden 1-137, opcion A del CTO): `modificar` ajusta al tick con el par de SU orden o posicion, y ese par
// sale del evento que CREO el id en sim_eventos (inmutable: orden_creada para una o…, fill para una p…), nunca del estado
// actual (mutable: la orden puede haberse llenado entre el intento y el reintento). El puerto parDeId lo lee; aqui, que
// evento crea cada id y que par dan sus filas.
export function creacionDeId(id) {
  if (typeof id !== 'string' || !/^[op][1-9]\d*$/.test(id)) return null
  return id[0] === 'o' ? { tipo: 'orden_creada', campo: 'orden' } : { tipo: 'fill', campo: 'posicion' }
}
// las filas (con su `datos`) del evento que creo el id → el par (sin barra), o null si no hay ninguna (el id no es de esa
// sesion y alumno: el motor lo rechazara). Dos filas o un par ilegible: error (el id es unico en su sesion)
export function parDeCreacion(filas) {
  if (!Array.isArray(filas)) throw new Error('parDeCreacion: no es una lista de filas')
  if (filas.length === 0) return null
  if (filas.length > 1) throw new Error('parDeCreacion: mas de un evento crea el mismo id')
  const p = parDe(filas[0]?.datos?.par)
  if (!p) throw new Error('parDeCreacion: el evento que crea el id no tiene un par valido')
  return p.par
}

// opciones.parModificar: el par de la orden o posicion que se modifica (de parDeId); sin el, el precio de modificar
// queda canonico sin ajustar (validacion previa, antes de saber el par)
export function validaComando(c, { parModificar = null } = {}) {
  if (!c || typeof c !== 'object' || Array.isArray(c)) return no('cuerpo')
  if (!TIPOS.includes(c.tipo)) return no('tipo')
  const permitidas = [...COMUNES, ...PROPIAS[c.tipo]]
  const extra = Object.keys(c).find(k => !permitidas.includes(k))
  if (extra !== undefined) return no(extra)
  if (!UUID.test(c.session_id ?? '')) return no('session_id')
  if (!UUID.test(c.command_id ?? '')) return no('command_id')
  if (!Number.isInteger(c.epoca)) return no('epoca')
  if (!Number.isInteger(c.version_esperada) || c.version_esperada < 0) return no('version_esperada')
  if (typeof c.cliente_id !== 'string' || c.cliente_id.length < 1 || c.cliente_id.length > 100) return no('cliente_id')
  if (typeof c.testigo !== 'string' || !/^[0-9a-f]{64}$/.test(c.testigo)) return no('testigo')
  const i = { session_id: c.session_id, command_id: c.command_id, tipo: c.tipo, epoca: c.epoca, version_esperada: c.version_esperada, cliente_id: c.cliente_id, testigo: c.testigo }
  const p = {}
  if (c.tipo === 'abrir') {
    const pp = parDe(c.par); if (!pp) return no('par')
    p.par = pp.par
    if (c.lado !== 'BUY' && c.lado !== 'SELL') return no('lado')
    p.lado = c.lado
    if (!['mercado', 'limit', 'stop'].includes(c.orden)) return no('orden')
    p.orden = c.orden
    const l = decimal(c.lotes); try { if (l == null) throw 0; aCentesimas(l) } catch { return no('lotes') }
    p.lotes = l
    if (c.orden === 'mercado') {
      if (hay(c, 'precio')) return no('precio')
      if (!Number.isInteger(c.cotizadoEn)) return no('cotizadoEn')
      p.cotizadoEn = c.cotizadoEn
    } else {
      if (hay(c, 'cotizadoEn')) return no('cotizadoEn')
      const x = precioOpcional(c, 'precio', p.par); if (!x.ok || x.v == null) return no('precio')
      p.precio = x.v
    }
    for (const k of ['sl', 'tp']) { const x = precioOpcional(c, k, p.par); if (!x.ok) return no(k); if (x.v !== undefined) p[k] = x.v }
  } else if (c.tipo === 'modificar') {
    if (typeof c.id !== 'string' || !/^[op][1-9]\d*$/.test(c.id)) return no('id')
    p.id = c.id
    if (!['sl', 'tp', 'precio'].some(k => hay(c, k))) return no('id')
    if (hay(c, 'precio') && c.id[0] !== 'o') return no('precio')
    for (const k of ['sl', 'tp', 'precio']) { const x = precioOpcional(c, k, parModificar); if (!x.ok || (k === 'precio' && x.v === null)) return no(k); if (x.v !== undefined) p[k] = x.v }
  } else if (c.tipo === 'cancelar') {
    if (typeof c.id !== 'string' || !/^o[1-9]\d*$/.test(c.id)) return no('id')
    p.id = c.id
  } else if (c.tipo === 'cerrar') {
    if (typeof c.id !== 'string' || !/^p[1-9]\d*$/.test(c.id)) return no('id')
    p.id = c.id
    if (hay(c, 'lotes')) { const l = decimal(c.lotes); try { if (l == null) throw 0; aCentesimas(l) } catch { return no('lotes') } p.lotes = l }
  } else if (c.tipo === 'avanzar') {
    if (!Number.isInteger(c.hasta) || c.hasta < 0) return no('hasta')
    if (!['paso', 'play', 'goto'].includes(c.motivo)) return no('motivo')
    p.hasta = c.hasta; p.motivo = c.motivo
    // orden 1-127 (g): el par del paso (el visible), opcional y solo en un paso: su siguiente vela con datos es el tope
    if (hay(c, 'par')) { const pp = c.motivo === 'paso' ? parDe(c.par) : null; if (!pp) return no('par'); p.par = pp.par }
  }
  return { ok: true, intencion: { ...i, carga: p } }
}
export const sobreComando = i => canonico({ tipo: i.tipo, payload: { session_id: i.session_id, ...i.carga } })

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
// el resultado que no se calcula: no se puede escribir (ver la cabecera)
// ORDEN 1-329 (A3): el escritor de la fila es esta pestaña y su permiso no ha caducado (hasta: la marca de tiempo de la base)
export function escritorVigente(escritor, clienteId, ahoraMs) {
  if (escritor == null || typeof escritor !== 'object' || escritor.cliente_id !== clienteId) return false
  const h = Date.parse(escritor.hasta)
  return Number.isFinite(h) && h > ahoraMs
}
const neutro = tipo => ({ resultado: 'rechazado', motivo: 'no_calculado', clase: AVANCES.includes(tipo) ? 'ultimo_avance' : 'economico', estado: {}, eventos: [], trades: [], proyeccion: {} })

// el motor sobre el estado confirmado → resultado (lanza un error propio con codigo si falta mercado)
export async function calcula({ fila, intencion, puertos }) {
  const est = CA.deserializa(JSON.stringify(fila.estado))
  const reto = est.esquema === 'reto@1'
  const cartera = reto ? est.motor : est
  const { tipo, carga } = intencion
  const comun = { tipo, comando: { tipo, ...carga }, antes: est, calculaSpread: puertos.spreadMicro ?? spreadMicro }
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
    const L = { ...LIMITES, ...(puertos.limites ?? {}) }
    // ORDENES 1-125 (f) y 1-127 (g): el tope de TAMAÑO (lib/sim/v1/topes.mjs). Un play, LOTE_PLAY_MAX minutos de mercado. Un
    // paso, UNA VELA CON DATOS: la siguiente del par del paso (el visible; sin el, la primera de cualquier par de la
    // sesion), salte el hueco o el festivo que salte, buscada dentro de un tramo de S4-08 (LIMITES). Mas lejos se corta
    // como un tramo (cortado); el recibo declara los minutos (resumen.minutos) y, en un paso, las velas con datos que
    // cruzo (resumen.velas: 0 o 1); sim-006 lo comprueba. Asi un Go to marcado «paso» llega a la siguiente vela y ahi para
    if (carga.motivo === 'play') L.minutos = Math.min(L.minutos, TOPE_AVANCE.play)
    const paresPaso = carga.motivo === 'paso' ? (carga.par ? [carga.par] : cartera.pares) : null
    if (paresPaso && carga.par && !cartera.pares.includes(carga.par)) return { rechazo: { http: 422, ok: false, motivo: 'carga_invalida', en: 'par' } }
    let bordes = bordesDe(base, carga.hasta, L)
    const manifiestos = await manifiestosFijados(puertos.almacen, cartera.versiones, cartera.pares)
    const fuentes = await creaLector({ almacen: puertos.almacen, cache: puertos.cache }).fuentes(manifiestos, { desde: cartera.reloj.cursor ?? desde, hasta: bordes.at(-1) })
    const velasEn = (par, hasta) => (hasta > base ? fuentes[par]?.tramo(base, hasta, { desde })?.velas ?? [] : [])
    if (paresPaso) {
      const sig = paresPaso.map(par => velasEn(par, bordes.at(-1))[0]?.time).filter(Number.isInteger)
      if (sig.length && Math.min(...sig) < carga.hasta) bordes = bordesDe(base, Math.min(...sig), L)
    }
    // paso = salto (§ 3.8): avanzar por trozos da lo mismo que de un tiron hasta donde se llega
    const reloj = puertos.reloj ?? (() => performance.now())
    const t0 = reloj()
    let actual = est, alcanzado = base, detencion = null
    const ev = []
    for (let k = 0; k < bordes.length; k++) {
      const r = reto ? avanzaReto(actual, bordes[k], fuentes) : CA.avanza(actual, bordes[k], fuentes, { desde })
      actual = reto ? r.reto : r.estado
      ev.push(...r.eventos)
      detencion = r.detencion
      alcanzado = reto ? actual.horizonte : confirmadoHasta(actual, detencion ? Math.min(bordes[k], detencion.frontera - 1) : bordes[k])
      if (detencion || (reto ? actual.estado !== 'en_curso' : actual.estado !== 'activo')) break
      if (k < bordes.length - 1 && reloj() - t0 > L.ms) break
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

export async function ordenComando({ actor, cuerpo, puertos }) {
  let v = validaComando(cuerpo)
  if (!v.ok) return { http: v.http, cuerpo: { ok: false, http: v.http, motivo: v.motivo, en: v.en } }
  // SIMMOTOR1-03 (orden 1-137): la intencion y el sobre de modificar llevan el precio AJUSTADO al tick del par de su
  // orden o posicion (el del evento que la creo), como abrir: el mismo que guarda el estado, y el mismo sobre en un
  // reintento con un texto equivalente ('1.410004' y '1.41') aunque la orden se haya llenado entre medias.
  // Sin el puerto, falla cerrado: nunca un sobre sin ajustar
  if (v.intencion.tipo === 'modificar') {
    if (typeof puertos.parDeId !== 'function') throw new Error('ordenComando: falta el puerto parDeId (modificar)')
    const parModificar = await puertos.parDeId({ session_id: v.intencion.session_id, user_id: actor, id: v.intencion.carga.id })
    if (parModificar != null) {
      v = validaComando(cuerpo, { parModificar })
      if (!v.ok) return { http: v.http, cuerpo: { ok: false, http: v.http, motivo: v.motivo, en: v.en } }
    }
  }
  const i = v.intencion
  const fila = await puertos.leeSesion(i.session_id)
  const calculable = !!fila && fila.user_id === actor && fila.motor_version === 1 && !fila.legado && fila.terminal == null && fila.estado && typeof fila.estado === 'object'
  let resultado = neutro(i.tipo), verEsperada = i.version_esperada
  if (calculable && Number(fila.version) < i.version_esperada) {
    return { http: 409, cuerpo: { ok: false, http: 409, motivo: 'conflicto', version: Number(fila.version) } }
  }
  if (calculable && Number(fila.version) === i.version_esperada) {
    // ORDEN 1-329 (FR-01, A3): el permiso de escritura, ANTES del calculo (que lee el mercado y puede tardar). La fila lleva
    // el escritor que escriben sim_tomar_escritor y cada comando confirmado ({ cliente_id, hasta }): si no es esta pestaña o
    // ya caduco, 409 sin_arrendamiento al momento, el mismo que daria la RPC, y el cliente vuelve a tomar el permiso y
    // reenvia la misma clave (A1). La comprobacion de verdad sigue en sim_comando (con el testigo).
    // Ronda 1: una clave YA CONFIRMADA que no subio la version (sim_comando solo la sube si cambia el estado: un checkpoint,
    // un comando que el motor rechazo, un avanzar sobre una sesion terminada) llega aqui con la version esperada; su
    // reintento tiene que traer su recibo (repetido), como antes, sin mirar el permiso. Por eso, antes del 409 se mira si
    // la clave tiene recibo (hayRecibo, una lectura solo en este camino): si lo tiene, sigue a la RPC con el resultado neutro
    // (la RPC devuelve el recibo ANTES de escribir nada). Sin la columna escritor o sin el puerto (dobles de prueba
    // antiguos), nada se adelanta: decide la RPC, como antes
    const adelanta = fila.escritor !== undefined && typeof puertos.hayRecibo === 'function'
    const sinPermiso = adelanta && !escritorVigente(fila.escritor, i.cliente_id, (puertos.ahora ?? Date.now)())
    if (sinPermiso && !(await puertos.hayRecibo({ session_id: i.session_id, command_id: i.command_id }))) {
      // ronda 4: adelantado: true marca ESTE 409 (el permiso caducado o de otro cliente_id segun la fila): solo ante el el
      // cliente vuelve a tomar (A1). El de la RPC (testigo pisado: una pestaña duplicada con el mismo cliente_id) no lo
      // lleva y sigue siendo usar_aqui, como en 2edafaf
      return { http: 409, cuerpo: { ok: false, http: 409, motivo: 'sin_arrendamiento', adelantado: true } }
    }
    // sin permiso pero con recibo: el neutro con version_esperada −1 (ronda 2: nunca escribible; la RPC devuelve el recibo
    // antes de mirar la version, y version_esperada no entra en el digest); con permiso, el calculo de siempre
    if (sinPermiso) verEsperada = -1
    else {
      try { resultado = await calcula({ fila, intencion: i, puertos }) } catch (e) {
        if (e?.propio && e.codigo) return { http: 503, cuerpo: { ok: false, http: 503, motivo: 'mercado_no_disponible', codigo: e.codigo } }
        throw e
      }
    }
    if (resultado.rechazo) { const { http, ...resto } = resultado.rechazo; return { http, cuerpo: { ok: false, http, ...resto } } }
  }
  const args = {
    p_actor: actor, p_session_id: i.session_id, p_command_id: i.command_id, p_tipo: i.tipo, p_sobre: sobreComando(i), p_epoca: i.epoca,
    p_version_esperada: verEsperada, p_cliente_id: i.cliente_id, p_testigo: i.testigo, p_resultado: resultado,
  }
  const bytes = Buffer.byteLength(JSON.stringify(args), 'utf8'), tope = puertos.limites?.bytes ?? LIMITES.bytes
  if (bytes > tope) return { http: 413, cuerpo: { ok: false, http: 413, motivo: 'resultado_demasiado_grande', bytes, maximo: tope } }
  const datos = await llamaRpc(puertos.rpc, 'sim_comando', args, puertos.rpcOpciones)
  // E3-01 (Astra 15-oct; CTO): hasta donde llego el avance (S4-08) sale SOLO del recibo que
  // confirmo la RPC, nuevo o repetido; nunca del calculo local (con el reloj, dos calculos de la
  // misma clave pueden cortar en sitios distintos y solo uno se confirma). Sin exito (409, 429…),
  // nada de progreso.
  const tr = datos.ok === true ? datos.recibo?.resumen : null
  const extra = tr?.alcanzado != null ? { alcanzado: tr.alcanzado, cortado: tr.cortado, ...(tr.paradas ? { paradas: tr.paradas } : {}) } : {}
  return { http: datos.http, cuerpo: { ...datos, ...extra } }
}
