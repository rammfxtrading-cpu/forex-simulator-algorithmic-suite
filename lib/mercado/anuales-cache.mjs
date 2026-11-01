// lib/mercado/anuales-cache.mjs — los anuales de forex-data para el MERCADO DIARIO V1 (orden 1-193, P3, del CTO): el
// publicador del mercado v1 lee, en Actions, los mismos ficheros anuales que acaba de poner al dia el diario v0, por la
// MISMA cache de Actions (lib/mercado/cache-anual.mjs, MERCADO_CACHE) y dentro del MISMO tope de descarga de la ejecucion
// (MERCADO_TOPE_BYTES, CTO 9-oct: lo que no han gastado los nueve pares). Puro salvo los puertos:
//   info(par, anio)                 → la de infoVigente (lib/mercado/ficheros.mjs)
//   baja(ruta, { tope, sha256 })    → la de leerRuta(…, { crudo: true, tope, sha256 }): descarga ATADA a esa info()
//   cache                           → creaCache(MERCADO_CACHE, …): lee(par, anio, info) / guarda(par, anio, …)
//   presupuesto                     → { queda: bytes } (compartido por los nueve pares; se descuenta lo descargado)
// Cada año: con copia valida en la cache (misma firma que info() y su sha256), 0 bytes; si no, se descarga SOLO si cabe en
// lo que queda del tope, con el sha256 de los metadatos, y se guarda en la cache (el dia siguiente, 0 bytes). Si no cabe o
// algo falla: lanza un error PROPIO (el publicador no publica nada ese dia y el diario lo dice: codigo 3).
import { decodifica } from './ficheros.mjs'
import { errorPropio } from './errores.mjs'

export async function velasConCache({ par, anios, info, baja, cache, presupuesto }) {
  let velas = []
  const lineas = []
  let bytes = 0
  for (const anio of anios) {
    const i = await info(par, anio)
    if (i.estado === 'no-existe') { lineas.push(`${par} ${anio}: no existe`); continue }
    if (i.estado !== 'ok') throw errorPropio(`${par} ${anio}: info() no se pudo leer (${i.motivo})`)
    const c = cache.lee(par, anio, i)
    if (c.crudo) {
      const d = decodifica(c.crudo, i.ruta)
      if (d.estado === 'ok') { velas = velas.concat(d.velas); lineas.push(`${par} ${anio}: cache valida (misma huella que ${i.ruta}), 0 bytes`); continue }
    }
    const porque = c.crudo ? 'copia ilegible' : c.motivo
    if (i.size == null) throw errorPropio(`${par} ${anio}: ${porque} y info() sin tamaño: no se descarga`)
    if (i.size > presupuesto.queda) throw errorPropio(`${par} ${anio}: ${porque} y ${i.ruta} (${i.size} bytes) no cabe en lo que queda del tope de descarga (${presupuesto.queda} bytes)`)
    const sha = i.metadata?.sha256 ?? null
    const x = await baja(i.ruta, { tope: { max: i.size, etag: i.etag, size: i.size }, sha256: sha })
    const gastado = Number.isFinite(x.bytes) ? x.bytes : i.size
    presupuesto.queda = Math.max(0, presupuesto.queda - gastado); bytes += gastado
    if (x.estado !== 'ok') throw errorPropio(`${par} ${anio}: descarga de ${i.ruta} fallida (${x.motivo ?? x.estado})`)
    cache.guarda(par, anio, { ruta: i.ruta, firma: i.firma, crudo: x.crudo, shaRemoto: sha })
    velas = velas.concat(x.velas)
    lineas.push(`${par} ${anio}: ${porque}, descargados ${gastado} bytes de ${i.ruta}`)
  }
  return { velas, lineas, bytes }
}
