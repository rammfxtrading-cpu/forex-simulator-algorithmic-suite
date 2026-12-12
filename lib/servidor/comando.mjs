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
import { aTicks, aCentesimas, deTicks } from '../motor/instrumentos.mjs'
import { canonico, par as parDe } from './sobre.mjs'
import { manifiestosFijados, creaLector } from './mercado.mjs'
import { llamaRpc } from './rpc.mjs'
// orden 1-334 (bloque 2): el calculo vive en lib/servidor/calculo.mjs, comun con el navegador; aqui se reexporta lo que
// este modulo exportaba antes (pruebas y otros endpoints lo importan de aqui)
import { calculaCon, AVANCES, LIMITES } from './calculo.mjs'
export { LIMITES, spreadMicro, microADecimal, claseDe, resultadoDe, bordesDe, minutosDeMercado, paradasDe, causaDe } from './calculo.mjs'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/
const no = en => ({ ok: false, http: 422, motivo: 'carga_invalida', en })
const TIPOS = ['abrir', 'modificar', 'cancelar', 'cerrar', 'avanzar', 'checkpoint']
const COMUNES = ['session_id', 'command_id', 'tipo', 'epoca', 'version_esperada', 'cliente_id', 'testigo']
const PROPIAS = { abrir: ['par', 'lado', 'orden', 'lotes', 'precio', 'sl', 'tp', 'cotizadoEn'], modificar: ['id', 'sl', 'tp', 'precio'], cancelar: ['id'], cerrar: ['id', 'lotes'], avanzar: ['hasta', 'motivo', 'par'], checkpoint: [] }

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
    // orden 1-335 (sim-012): «segundo_plano», la confirmacion por detras del Play local (hasta LIMITES.minutos, como un tramo del
    // goto; la base le pone su tope de tamaño y su barrera de 1 s). Sin sim-012 aplicada, la base lo trata como un goto (5 s)
    if (!['paso', 'play', 'goto', 'segundo_plano'].includes(c.motivo)) return no('motivo')
    p.hasta = c.hasta; p.motivo = c.motivo
    // orden 1-127 (g): el par del paso (el visible), opcional y solo en un paso: su siguiente vela con datos es el tope
    if (hay(c, 'par')) { const pp = c.motivo === 'paso' ? parDe(c.par) : null; if (!pp) return no('par'); p.par = pp.par }
  }
  return { ok: true, intencion: { ...i, carga: p } }
}
export const sobreComando = i => canonico({ tipo: i.tipo, payload: { session_id: i.session_id, ...i.carga } })

// el resultado que no se calcula: no se puede escribir (ver la cabecera)
// ORDEN 1-329 (A3): el escritor de la fila es esta pestaña y su permiso no ha caducado (hasta: la marca de tiempo de la base)
export function escritorVigente(escritor, clienteId, ahoraMs) {
  if (escritor == null || typeof escritor !== 'object' || escritor.cliente_id !== clienteId) return false
  const h = Date.parse(escritor.hasta)
  return Number.isFinite(h) && h > ahoraMs
}
const neutro = tipo => ({ resultado: 'rechazado', motivo: 'no_calculado', clase: AVANCES.includes(tipo) ? 'ultimo_avance' : 'economico', estado: {}, eventos: [], trades: [], proyeccion: {} })

// el motor sobre el estado confirmado → resultado (lanza un error propio con codigo si falta mercado). El calculo es
// lib/servidor/calculo.mjs (calculaCon: el mismo que corre el navegador, orden 1-334); aqui, las fuentes del servidor
export async function calcula({ fila, intencion, puertos }) {
  return calculaCon({
    fila, intencion, limites: puertos.limites ?? null, reloj: puertos.reloj ?? null, calculaSpread: puertos.spreadMicro ?? null,
    fuentesDe: async ({ versiones, pares, desde, hasta }) => {
      const manifiestos = await manifiestosFijados(puertos.almacen, versiones, pares)
      return creaLector({ almacen: puertos.almacen, cache: puertos.cache }).fuentes(manifiestos, { desde, hasta })
    },
  })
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
