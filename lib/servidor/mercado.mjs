// lib/servidor/mercado.mjs — el lector del mercado v1 para los endpoints
// /api/sim/* (etapa 3; diseño sim-004 e.1, e.2 y q.1). Puro salvo el almacen
// que se le pasa (el puerto de lib/mercado/publica-v1.mjs: lee, y nada mas).
//
//   manifiestosVigentes(almacen, pares)   para CREAR: el puntero v1/actual.json
//       y el manifiesto vigente de cada par → { fijados: { PAR: 'PAR@v1.k:huella' },
//       manifiestos: { PAR: m } }. Sin puntero o sin algun par: error propio.
//   manifiestosFijados(almacen, versiones, pares)   para un COMANDO: los
//       manifiestos que fija el estado (la version efectiva registrada, o la
//       raiz: fuente.mercadoEfectivo), por su ruta y con su huella (A26).
//   creaLector({ almacen, cache }).fuentes(manifiestos, { desde, hasta })
//       las fuentes de lib/motor/fuente.mjs de cada par, con los trozos del
//       tramo leidos DE ANTEMANO (la fuente los pide de forma sincrona): los
//       dias del manifiesto en [desde − 7 d, hasta + 7 d] (la fuente mira hasta
//       una semana atras y adelante para los huecos interiores), con cache por
//       sha (un trozo con sha en el nombre no cambia nunca).
//   creaLector(…).trozos(par, dias)   (orden 1-179 (d)) los mismos trozos, para el
//       grafico de la sesion (velas.mjs): el grafico lee lo que lee el motor.
// FALLA CERRADO:
//   · sin mercado publicado, sin un par o con una identidad que no esta: error
//     propio con codigo (mercado_no_publicado, mercado_incompleto,
//     mercado_no_fijado, mercado_no_disponible); el endpoint no llama a la RPC;
//   · un trozo que no esta o que no es el del manifiesto: la FUENTE lo detiene
//     (trozo_no_disponible, trozo_alterado), y el motor no pasa de ese dia;
//   · un error del almacen al leer: error propio, con solo «clase codigo» de lo
//     ajeno (BF-02, lib/mercado/errores.mjs).
import * as MF from '../motor/manifiesto.mjs'
import { creaFuente, mercadoEfectivo } from '../motor/fuente.mjs'
import { leePuntero, leeManifiesto, rutaManifiesto, rutaTrozo, descomprime } from '../mercado/publica-v1.mjs'
import { errorPropio, texto } from '../mercado/errores.mjs'
import { ventanaDeFuentes } from './calculo.mjs'

export const PARES = Object.freeze(['AUDCAD', 'AUDUSD', 'EURUSD', 'GBPJPY', 'GBPUSD', 'NZDUSD', 'USDCAD', 'USDCHF', 'USDJPY'])
const DIA = 86400
const ymd = s => new Date(s * 1000).toISOString().slice(0, 10)
const conCodigo = (codigo, mensaje) => Object.assign(errorPropio(`${codigo}: ${mensaje}`), { codigo })
const FIJADO = /^([A-Z]{6})@(v1\.[1-9]\d*):([0-9a-f]{64})$/

// un error de la lectura (ya propio, de publica-v1) con codigo
async function lectura(codigo, f) {
  try { return await f() } catch (e) { throw conCodigo(codigo, e?.propio ? e.message : texto(e)) }
}

export async function manifiestosVigentes(almacen, pares = PARES) {
  const p = await lectura('mercado_no_disponible', () => leePuntero(almacen))
  if (!p) throw conCodigo('mercado_no_publicado', 'no hay puntero v1/actual.json en el bucket mercado')
  const sin = pares.filter(par => !p.pares[par])
  if (sin.length) throw conCodigo('mercado_incompleto', `el puntero no tiene ${sin.join(', ')}`)
  const manifiestos = {}, fijados = {}
  for (const par of pares) {
    const e = p.pares[par]
    manifiestos[par] = await lectura('mercado_no_disponible', () => leeManifiesto(almacen, e.ruta, e.huella))
    fijados[par] = MF.fija(manifiestos[par])
  }
  return { fijados, manifiestos }
}

// orden 1-179 (a): el RANGO PUBLICADO del mercado vigente para crear una sesion: del primer al ultimo dia que tienen
// TODOS los pares (la sesion fija los nueve y el motor convierte con ellos): el mayor de los primeros dias y el menor de
// los ultimos. → { primer_dia, ultimo_dia } | null (algun par sin dias, o sin dia comun)
export function rangoPublicado(manifiestos) {
  const ms = Object.values(manifiestos ?? {})
  if (!ms.length || ms.some(m => !m?.dias?.length)) return null
  const primer_dia = ms.map(m => m.dias[0].dia).sort().at(-1), ultimo_dia = ms.map(m => m.dias.at(-1).dia).sort()[0]
  return primer_dia <= ultimo_dia ? { primer_dia, ultimo_dia } : null
}

// ORDEN 1-329 (FR-02): las lecturas de un comando, A LA VEZ (antes, una detras de otra: ≈ 100 en serie, 37 s medidos en la
// vista previa, 0,37 s cada una). Hasta A_LA_VEZ en vuelo; se esperan TODAS y, si alguna fallo, se lanza el error de la
// PRIMERA en el orden de la lista: el mismo que daba la version en serie (que paraba en ella). Los resultados, en su orden
export const A_LA_VEZ = 8
// Ronda 1: al primer fallo no se lanza ninguna lectura mas (se esperan las que estan en vuelo): con Storage caido, el 503
// llega como en serie y no tras intentar todos los trozos. Como las tareas salen en orden, las de indice menor que la que
// fallo ya se lanzaron: el error es el mismo que en serie
export async function enOrden(tareas, aLaVez = A_LA_VEZ) {
  if (!Number.isInteger(aLaVez) || aLaVez < 1) throw new RangeError(`enOrden: aLaVez no valido: ${aLaVez}`)
  const out = new Array(tareas.length), fallos = new Array(tareas.length)
  let k = 0, roto = false
  const uno = async () => { while (!roto && k < tareas.length) { const j = k++; try { out[j] = await tareas[j]() } catch (e) { fallos[j] = { e }; roto = true } } }
  await Promise.all(Array.from({ length: Math.min(aLaVez, tareas.length) }, uno))
  const f = fallos.find(Boolean)
  if (f) throw f.e
  return out
}

export async function manifiestosFijados(almacen, versiones, pares) {
  const uno = async par => {
    const fijado = mercadoEfectivo(versiones, par)
    if (fijado == null) throw conCodigo('mercado_no_fijado', `el estado no fija mercado para ${par}`)
    const m = FIJADO.exec(fijado)
    if (!m || m[1] !== par) throw conCodigo('mercado_no_fijado', `identidad fijada de ${par} no valida`)
    const ruta = rutaManifiesto({ par, version: m[2], huella: m[3] })
    const mf = await lectura('mercado_no_disponible', () => leeManifiesto(almacen, ruta, m[3]))
    if (!MF.coincide(fijado, mf)) throw conCodigo('mercado_no_disponible', `${ruta} no es ${fijado}`)
    return mf
  }
  const lista = await enOrden(pares.map(par => () => uno(par)))
  const out = {}
  pares.forEach((par, i) => { out[par] = lista[i] })
  return out
}

// cache por sha con tope (sale el menos usado): Map conserva el orden de insercion
// AR3-02: un trozo descomprimido pesa decenas de KB; 300 caben en una funcion de Vercel
export const TOPE_CACHE = 300
export function creaCache(tope = TOPE_CACHE) {
  const m = new Map()
  return {
    toma(k) { if (!m.has(k)) return null; const v = m.get(k); m.delete(k); m.set(k, v); return v },
    pon(k, v) { m.delete(k); m.set(k, v); while (m.size > tope) m.delete(m.keys().next().value) },
    get tamano() { return m.size },
  }
}
const CACHE = creaCache()

export function creaLector({ almacen, cache = CACHE }) {
  async function trozo(par, d) {
    const k = d.sha256
    const ya = cache.toma(k)
    if (ya) return ya
    const ruta = rutaTrozo(par, d.dia, d.sha256)
    let b
    try { b = await almacen.lee(ruta) } catch (e) { throw conCodigo('mercado_no_disponible', `leer ${ruta}: ${e?.propio ? e.message : texto(e)}`) }
    if (b == null) return null                       // la fuente lo detiene (trozo_no_disponible)
    let crudo
    try { crudo = descomprime(b) } catch { return Buffer.alloc(0) }   // no es brotli: la fuente lo detiene (trozo_alterado)
    // solo se guarda en la cache lo que es el trozo del manifiesto
    try { MF.leeTrozo({ par, version: '', dias: [d] }, d.dia, crudo); cache.pon(k, crudo) } catch { /* alterado: no se guarda */ }
    return crudo
  }
  // → { PAR: fuente }
  async function fuentes(manifiestos, { desde, hasta }) {
    // orden 1-334: la ventana es la de calculo.mjs (la misma que usa el motor del navegador)
    const { ini, fin } = ventanaDeFuentes(desde, hasta)
    // ORDEN 1-329 (FR-02): todos los trozos de todos los pares, A LA VEZ (enOrden); las fuentes, como antes
    const pares = Object.entries(manifiestos)
    const pedidos = pares.flatMap(([par, m]) => m.dias.filter(d => d.dia >= ini && d.dia <= fin).map(d => ({ par, d })))
    const leidos = await enOrden(pedidos.map(({ par, d }) => () => trozo(par, d)))
    const out = {}
    for (const [par, m] of pares) {
      const buffers = new Map()
      pedidos.forEach((p, i) => { if (p.par === par) buffers.set(p.d.dia, leidos[i]) })
      out[par] = creaFuente({ manifiesto: m, fijado: MF.fija(m), leeTrozo: dia => buffers.get(dia) ?? null })
    }
    return out
  }
  // orden 1-179 (d): los trozos de unos dias del manifiesto, con ESTE mismo lector (ruta con el sha, misma cache), para el
  // grafico (velas.mjs). Hasta 6 lecturas a la vez. → [Buffer | null] en el orden de «dias»
  async function trozos(par, dias, { aLaVez = 6 } = {}) {
    const out = new Array(dias.length)
    let k = 0
    const uno = async () => { while (k < dias.length) { const j = k++; out[j] = await trozo(par, dias[j]) } }
    await Promise.all(Array.from({ length: Math.min(aLaVez, dias.length) }, uno))
    return out
  }
  return { fuentes, trozos }
}
