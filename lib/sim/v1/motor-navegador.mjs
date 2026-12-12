// EL MOTOR EN EL NAVEGADOR (orden 1-334, bloque 2; diseño del Play local § 4.1–4.5, G2: diseno-play-local-1-333.md).
// El mismo calculo que el comando del servidor (lib/servidor/calculo.mjs: calculaCon, la funcion que llama
// lib/servidor/comando.mjs) con LAS MISMAS fuentes (lib/motor/fuente.mjs creaFuente) sobre LOS MISMOS trozos
// (GET /api/sim/trozos, lib/servidor/trozos.mjs), comprobados aqui otra vez con el mismo MF.leeTrozo. Manda el servidor:
// esto es el estado PROVISIONAL que pinta la pantalla mientras el servidor confirma por detras.
// SOLO lo importa el Worker (lib/sim/v1/motor.worker.js): la web no importa el motor fuera de el (CTO 1-334; lo
// comprueba pruebas/web-sin-motor.mjs). Sin React, sin red (los trozos se los dan) y sin reloj salvo el del calculo.
//
//   const m = creaMotorNavegador({ fijados, manifiestos })     lo de GET /api/sim/trozos?session_id
//   await m.anade({ trozos, faltan })                          una ventana de GET /api/sim/trozos (gzip+base64 → bytes)
//   m.faltanDias({ desde, hasta })                             los dias del manifiesto que la fuente leera para avanzar
//                                                              de `desde` a `hasta` y que aun no estan: [{ dia }] (vacio:
//                                                              se puede calcular)
//   await m.calcula({ fila, intencion })                       { fila: { estado, date_from }, intencion: { tipo, carga } }
//                                                              → lo mismo que calcula() del comando (el resultado que se
//                                                              manda a sim_comando, o { rechazo }), o { faltan: [...] }
//                                                              si la ventana no esta (NUNCA se calcula con un trozo que
//                                                              falta: daria trozo_no_disponible donde el servidor no), o
//                                                              { otraVersion: PAR } si el estado fija otro mercado
import * as MF from '../../motor/manifiesto.mjs'
import { creaFuente, mercadoEfectivo } from '../../motor/fuente.mjs'
import { calculaCon, ventanaDeFuentes } from '../../servidor/calculo.mjs'

const DIA = 86400
const ymd = s => new Date(s * 1000).toISOString().slice(0, 10)
const VACIO = new Uint8Array(0)

// base64 → bytes (atob en el navegador y en Node ≥ 16)
function deBase64(b64) {
  const s = atob(b64), out = new Uint8Array(s.length)
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i)
  return out
}
// gzip → bytes, con DecompressionStream (estandar en el navegador, en un Worker y en Node ≥ 18)
async function gunzip(bytes) {
  const ds = new DecompressionStream('gzip')
  const r = new Response(new Blob([bytes]).stream().pipeThrough(ds))
  return new Uint8Array(await r.arrayBuffer())
}

export function creaMotorNavegador({ fijados, manifiestos }) {
  const pares = Object.keys(fijados)
  for (const par of pares) if (!manifiestos?.[par] || MF.fija(manifiestos[par]) !== fijados[par]) throw new RangeError(`manifiesto de ${par}: no es el fijado ${fijados[par]}`)
  // par → dia → bytes del trozo (descomprimido), o VACIO si el servidor lo dio por alterado (MF.leeTrozo lo rechaza como
  // alterado, igual que el comando con un trozo ilegible), o null si no estaba (trozo_no_disponible)
  const leidos = Object.fromEntries(pares.map(par => [par, new Map()]))

  async function anade({ trozos = {}, faltan = {} }) {
    for (const par of pares) {
      for (const t of trozos[par] ?? []) {
        const b = await gunzip(deBase64(t.gz))
        // la misma comprobacion que la fuente: sha256 del manifiesto y coherencia (si no, se guarda VACIO: alterado)
        try { MF.leeTrozo(manifiestos[par], t.dia, b); leidos[par].set(t.dia, b) } catch { leidos[par].set(t.dia, VACIO) }
      }
      for (const f of faltan[par] ?? []) leidos[par].set(f.dia, f.motivo === 'trozo_alterado' ? VACIO : null)
    }
  }

  // los dias del manifiesto de cada par en la ventana que leera la fuente (la misma que el comando: ventanaDeFuentes)
  function faltanDias({ desde, hasta }) {
    const { ini, fin } = ventanaDeFuentes(desde, hasta)
    const out = new Set()
    for (const par of pares) for (const d of manifiestos[par].dias) if (d.dia >= ini && d.dia <= fin && !leidos[par].has(d.dia)) out.add(d.dia)
    return [...out].sort().map(dia => ({ dia }))
  }

  // las fuentes del comando para (desde, hasta): el servidor (mercado.mjs creaLector.fuentes) solo da bytes a los dias de su
  // ventana; fuera, la fuente recibe null. Aqui IGUAL: un dia cargado fuera de la ventana no se le da a la fuente (si no, el
  // navegador leeria un dia que el servidor no lee y podrian divergir). Y la version fijada tiene que ser la misma
  const fuentesDe = async ({ versiones, desde, hasta }) => {
    for (const par of pares) if (mercadoEfectivo(versiones, par) !== fijados[par]) { const e = new Error(`otra version de mercado para ${par}`); e.otraVersion = par; throw e }
    const falta = faltanDias({ desde, hasta })
    if (falta.length) { const e = new Error('faltan trozos'); e.faltan = falta; throw e }
    const { ini, fin } = ventanaDeFuentes(desde, hasta)
    return Object.fromEntries(pares.map(par => [par, creaFuente({ manifiesto: manifiestos[par], fijado: fijados[par], leeTrozo: dia => (dia >= ini && dia <= fin && leidos[par].has(dia) ? leidos[par].get(dia) : null) })]))
  }

  async function calcula({ fila, intencion, limites = null, reloj = null }) {
    try { return await calculaCon({ fila, intencion, fuentesDe, limites, reloj }) } catch (e) {
      if (e?.faltan) return { faltan: e.faltan }
      if (e?.otraVersion) return { otraVersion: e.otraVersion }
      throw e
    }
  }

  return { anade, faltanDias, calcula, get pares() { return pares }, dias: par => [...(leidos[par]?.keys() ?? [])].sort() }
}
export { ymd, DIA }
