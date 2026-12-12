// lib/servidor/trozos.mjs — LOS TROZOS DEL MOTOR para el navegador (orden 1-334, bloque 1; diseño del Play local, § 4.5:
// diseno-play-local-1-333.md). El Play local calcula en el navegador con EL MISMO motor (lib/motor, en un Worker) y LOS
// MISMOS trozos que el servidor (G2): aqui salen tal cual los lee la fuente del motor en el comando. Puro salvo los puertos
// { almacen, leeSesion, cache? } (los de http.mjs). Solo lectura: ni RPC, ni base, ni SQL.
//
// GET /api/sim/trozos?session_id=…
//     { ok, fijados: { PAR: 'PAR@v1.k:huella' }, manifiestos: { PAR: manifiesto } }
//     los manifiestos que fija el ESTADO de la sesion para cada uno de sus pares (los nueve: A26), con manifiestosFijados,
//     la misma funcion que usa el comando antes de calcular. Un manifiesto con huella no cambia nunca: el cliente lo puede
//     guardar mientras la sesion fije esa identidad.
// GET /api/sim/trozos?session_id=…&desde=AAAA-MM-DD&hasta=AAAA-MM-DD   (≤ VENTANA_DIAS dias de calendario)
//     { ok, desde, hasta, trozos: { PAR: [{ dia, sha256, gz }] }, faltan: { PAR: [{ dia, motivo }] } }
//     gz: el trozo DESCOMPRIMIDO (los mismos bytes que la fuente del motor pasa a MF.leeTrozo: mercado.mjs creaLector, por su
//     ruta con el sha, la misma cache), en gzip y en base64. Medido con el mercado real (pruebas/medidas/trozos-peso.mjs,
//     9 pares, sep-2025): un dia laborable son ~330 KB descomprimidos y ~440 KB en base64 sin gzip; asi, ~155 KB; no se cuenta con
//     que la plataforma comprima la respuesta (sin medir), y el cuerpo de una funcion tiene tope. El navegador lo descomprime
//     (DecompressionStream 'gzip', estandar) y comprueba el sha256 con MF.leeTrozo sobre los bytes descomprimidos. Solo sale lo que MF.leeTrozo acepta contra el manifiesto fijado
//     (sha256 y coherencia); el navegador lo vuelve a comprobar con el mismo MF.leeTrozo. Un dia del manifiesto cuyo trozo
//     no esta o no es el suyo va a «faltan» (trozo_no_disponible / trozo_alterado): el motor del navegador se detiene ahi,
//     como el del servidor, CON EL MISMO MOTIVO: a un dia trozo_alterado le da un trozo VACIO (MF.leeTrozo lo rechaza como
//     alterado, igual que el comando con un trozo ilegible) y a uno trozo_no_disponible, ninguno. Los dias con mercado SIN trozo en el manifiesto no se listan: la fuente los resuelve con el
//     manifiesto (cobertura → no_valorable), igual en los dos lados.
// Acceso como /api/sim/velas y /api/sim/estado: de otro alumno 404, borrada 410, no v1 409 no_es_v1. Sin los manifiestos
// fijados legibles: 503 mercado_no_disponible (con su codigo).
import * as CA from '../motor/cartera.mjs'
import * as MF from '../motor/manifiesto.mjs'
import { gzipSync } from 'zlib'
import { manifiestosFijados, creaLector } from './mercado.mjs'

// la ventana de la fuente del comando es [cursor − 7 d, hasta + 7 d] (mercado.mjs fuentes): 15 dias la cubren de una vez
export const VENTANA_DIAS = 15
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/
const DIA = 86400
const ymd = s => new Date(s * 1000).toISOString().slice(0, 10)
const esDia = d => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d) && ymd(Date.parse(d + 'T00:00:00Z') / 1000) === d
const D = d => Date.parse(d + 'T00:00:00Z') / 1000
const no = (http, motivo, extra = {}) => ({ http, cuerpo: { ok: false, http, motivo, ...extra } })

export function validaTrozos(c) {
  const mal = en => ({ ok: false, http: 422, motivo: 'carga_invalida', en })
  if (!c || typeof c !== 'object' || Array.isArray(c)) return mal('cuerpo')
  const extra = Object.keys(c).find(k => !['session_id', 'desde', 'hasta'].includes(k))
  if (extra !== undefined) return mal(extra)
  if (!UUID.test(c.session_id ?? '')) return mal('session_id')
  if ((c.desde === undefined) !== (c.hasta === undefined)) return mal(c.desde === undefined ? 'desde' : 'hasta')
  if (c.desde !== undefined) {
    if (!esDia(c.desde)) return mal('desde')
    if (!esDia(c.hasta) || c.hasta < c.desde || (D(c.hasta) - D(c.desde)) / DIA >= VENTANA_DIAS) return mal('hasta')
  }
  return { ok: true, intencion: { session_id: c.session_id, desde: c.desde ?? null, hasta: c.hasta ?? null } }
}

// los pares y las versiones que fija el estado de la sesion → { pares, versiones } | { rechazo }
function carteraDe(fila) {
  let est
  try { est = CA.deserializa(JSON.stringify(fila.estado)) } catch { return { rechazo: no(409, 'no_es_v1') } }
  const cartera = est?.esquema === 'reto@1' ? est.motor : est
  if (!Array.isArray(cartera?.pares) || !cartera.pares.length) return { rechazo: no(409, 'no_es_v1') }
  return { pares: cartera.pares, versiones: cartera.versiones }
}

// { PAR: [{ dia, sha256, buffer }] } → { PAR: [{ dia, sha256, gz }] } (gzip del trozo descomprimido, en base64): el formato
// de entrega. Nivel 9: se hace una vez por trozo y peticion (decenas de KB), y es lo que viaja
export function cuerpoDeTrozos(porPar) {
  return Object.fromEntries(Object.entries(porPar).map(([par, lista]) => [par, lista.map(t => ({ dia: t.dia, sha256: t.sha256, gz: gzipSync(Buffer.from(t.buffer), { level: 9 }).toString('base64') }))]))
}

// los trozos de los dias del manifiesto en [desde, hasta], leidos y comprobados como los lee la fuente del motor
export async function trozosDeVentana({ manifiestos, desde, hasta, almacen, cache }) {
  const lector = creaLector({ almacen, ...(cache ? { cache } : {}) })
  const trozos = {}, faltan = {}
  for (const [par, m] of Object.entries(manifiestos)) {
    const enVentana = m.dias.filter(d => d.dia >= desde && d.dia <= hasta)
    const leidos = await lector.trozos(par, enVentana)
    trozos[par] = []; faltan[par] = []
    enVentana.forEach((d, k) => {
      const b = leidos[k]
      if (b == null) { faltan[par].push({ dia: d.dia, motivo: 'trozo_no_disponible' }); return }
      try { MF.leeTrozo(m, d.dia, b) } catch { faltan[par].push({ dia: d.dia, motivo: 'trozo_alterado' }); return }
      trozos[par].push({ dia: d.dia, sha256: d.sha256, buffer: b })
    })
  }
  return { trozos, faltan }
}

export async function ordenTrozos({ actor, cuerpo, puertos }) {
  const v = validaTrozos(cuerpo)
  if (!v.ok) return no(v.http, v.motivo, { en: v.en })
  const i = v.intencion
  const fila = await puertos.leeSesion(i.session_id)
  if (!fila) return no(410, 'sesion_borrada')
  if (fila.user_id !== actor) return no(404, 'sesion_no_encontrada')
  if (fila.terminal === 'borrada') return no(410, 'sesion_borrada')
  if (fila.motor_version !== 1) return no(409, 'no_es_v1')
  const c = carteraDe(fila)
  if (c.rechazo) return c.rechazo
  let manifiestos
  try { manifiestos = await manifiestosFijados(puertos.almacen, c.versiones, c.pares) } catch (e) {
    if (e?.propio && e.codigo) return no(503, 'mercado_no_disponible', { codigo: e.codigo })
    throw e
  }
  const fijados = Object.fromEntries(c.pares.map(par => [par, MF.fija(manifiestos[par])]))
  if (i.desde === null) return { http: 200, cuerpo: { ok: true, http: 200, fijados, manifiestos } }
  let w
  try { w = await trozosDeVentana({ manifiestos, desde: i.desde, hasta: i.hasta, almacen: puertos.almacen, cache: puertos.cache }) } catch (e) {
    if (e?.propio && e.codigo) return no(503, 'mercado_no_disponible', { codigo: e.codigo })
    throw e
  }
  return { http: 200, cuerpo: { ok: true, http: 200, desde: i.desde, hasta: i.hasta, trozos: cuerpoDeTrozos(w.trozos), faltan: w.faltan } }
}
