// MEDIDA (orden 1-334, bloque 1): el PESO POR DIA de mercado de los trozos de los 9 pares en el formato de entrega de
// GET /api/sim/trozos (lib/servidor/trozos.mjs: el trozo descomprimido en base64 dentro de JSON), con el mercado REAL.
//   node pruebas/medidas/trozos-peso.mjs <carpeta con PAR_AAAA.json> <desde AAAA-MM-DD> <hasta AAAA-MM-DD>
// Los trozos se construyen como los publica el publicador (planificaPar: los mismos bytes que el almacen guarda, sin
// comprimir); la carpeta solo se LEE. Por dia de mercado y para los 9 pares juntos:
//   crudo   los bytes del trozo descomprimido (lo que lee MF.leeTrozo)
//   br      lo que guarda el almacen (brotli calidad 11, publica-v1 comprime)
//   json    el cuerpo de /api/sim/trozos para ese dia (cada trozo en gzip y base64, en JSON): LO QUE VIAJA
//   gzip / brotli  ese cuerpo comprimido otra vez (si la plataforma comprimiera la respuesta: no esta medido que lo haga)
import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'
import { pathToFileURL } from 'node:url'
const REPO = path.resolve(import.meta.dirname, '..', '..')
const importa = p => import(pathToFileURL(path.join(REPO, p)).href)
const P = await importa('lib/mercado/publicador-v1.mjs'), PV = await importa('lib/mercado/publica-v1.mjs')
const { PARES } = await importa('lib/servidor/mercado.mjs'), B = await importa('lib/motor/binario.mjs')
const { cuerpoDeTrozos } = await importa('lib/servidor/trozos.mjs')

const [dir, desde, hasta] = process.argv.slice(2)
if (!dir || !desde || !hasta) { console.error('uso: trozos-peso.mjs <carpeta> <desde> <hasta>'); process.exit(2) }
const D = d => Date.parse(d + 'T00:00:00Z') / 1000
const anio = desde.slice(0, 4)
if (hasta.slice(0, 4) !== anio) { console.error('desde y hasta, en el mismo año'); process.exit(2) }
// un margen de 3 dias a cada lado: el publicador necesita la vela siguiente para dar un dia por bueno
const ini = D(desde) - 3 * 86400, fin = D(hasta) + 4 * 86400
const lee = par => {
  const f = path.join(dir, `${par}_${anio}.json`), g = f + '.gz'
  const txt = fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : zlib.gunzipSync(fs.readFileSync(g)).toString('utf8')
  return JSON.parse(txt).filter(v => v.time >= ini && v.time < fin)
}
const porDia = new Map()   // dia → { PAR: buffer }
for (const par of PARES) {
  const p = P.planificaPar({ par, velas: lee(par), texto: '', anterior: null, diasAceptados: new Map() })
  if (!p.todos?.length) { console.log(`${par}: sin trozos (${p.estado} ${p.incidente ?? p.retenido?.motivo ?? ''})`); continue }
  for (const t of p.todos) if (t.dia >= desde && t.dia <= hasta) { if (!porDia.has(t.dia)) porDia.set(t.dia, {}); porDia.get(t.dia)[par] = t.buffer }
}
const filas = []
for (const [dia, pares] of [...porDia].sort()) {
  const n = Object.keys(pares).length
  const crudo = Object.values(pares).reduce((s, b) => s + b.length, 0)
  const br = Object.values(pares).reduce((s, b) => s + PV.comprime(b).length, 0)
  const cuerpo = Buffer.from(JSON.stringify(cuerpoDeTrozos(Object.fromEntries(Object.entries(pares).map(([par, b]) => [par, [{ dia, sha256: B.huella(b), buffer: b }]])))))
  filas.push({ dia, pares: n, crudo, br, json: cuerpo.length, gzip: zlib.gzipSync(cuerpo).length, brotli: zlib.brotliCompressSync(cuerpo).length })
}
const kb = x => (x / 1024).toFixed(1)
console.log('dia        | pares | crudo KB | almacen br KB | json KB | json gzip KB | json brotli KB')
for (const f of filas) console.log(`${f.dia} | ${f.pares} | ${kb(f.crudo)} | ${kb(f.br)} | ${kb(f.json)} | ${kb(f.gzip)} | ${kb(f.brotli)}`)
const llenos = filas.filter(f => f.pares === PARES.length)
const media = k => llenos.reduce((s, f) => s + f[k], 0) / (llenos.length || 1)
console.log(`\nMEDIA de ${llenos.length} dias con los 9 pares (KB por dia de mercado): crudo ${kb(media('crudo'))} · almacen ${kb(media('br'))} · json ${kb(media('json'))} · gzip ${kb(media('gzip'))} · brotli ${kb(media('brotli'))}`)
console.log(`la ventana de arranque (15 dias de calendario ≈ 11 de mercado): json ${kb(11 * media('json'))} KB · gzip ${kb(11 * media('gzip'))} KB`)
