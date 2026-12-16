// Las dependencias REALES de las ordenes del mercado v1 (lib/mercado/orden-v1.mjs):
// copia local, descarga de forex-data, el almacen del bucket privado «mercado»
// y el cerrojo de public.mercado_cerrojo (supabase-js con service_role), el
// fichero de aceptaciones y el informe.
// BF-02 (bloque G, punto 8): todo error ajeno sale de aqui SANEADO («clase
// codigo», lib/mercado/errores.mjs): ni URL, ni clave, ni contenido. Las
// claves (orden 1-193, P6): del entorno (Actions) o de ~/.publicador.env (fichero
// temporal, permisos 600, fuera del repo; lib/mercado/claves-publicador.mjs),
// NUNCA de .env.local; nunca se escriben.
import { createClient } from '@supabase/supabase-js'
import { readFileSync, readdirSync, writeFileSync } from 'fs'
import { createHash } from 'crypto'
import path from 'path'
import { fileURLToPath } from 'url'
import * as F from '../lib/mercado/ficheros.mjs'
import * as L from '../lib/mercado/limites.mjs'
import { texto, errorPropio } from '../lib/mercado/errores.mjs'
import { cargaAceptados } from '../lib/mercado/aceptados.mjs'
import { BUCKET } from '../lib/mercado/publica-v1.mjs'
import { leeClaves } from '../lib/mercado/claves-publicador.mjs'
import { velasConCache } from '../lib/mercado/anuales-cache.mjs'
import { creaCache } from '../lib/mercado/cache-anual.mjs'
import { registro429, es429, SIN_FICHA } from '../lib/mercado/http429.mjs'
// la clave: SUPABASE_SECRET_KEY y, si no está, la vieja (lib/claveServidor.cjs, orden 2-018; este script llegó con main, orden 2-069)
import claveServidor from '../lib/claveServidor.cjs'
const { getClaveServidor, hayClaveServidor } = claveServidor

const RAIZ = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
export const FICHERO_ACEPTACIONES = path.join(RAIZ, 'lib/mercado/huecos-aceptados.jsonl')
// el primer año del mercado (spec § 7.3: 2,75 años desde 2024)
const ANIO_INICIAL = 2024
const saneado = (que, e) => errorPropio(`${que}: ${e?.propio ? e.message : texto(e)}`)

export function claves() {
  const { env } = leeClaves({ env: process.env, repo: RAIZ, hayClave: hayClaveServidor })
  return { url: env.NEXT_PUBLIC_SUPABASE_URL.trim(), key: getClaveServidor(env) }
}
// 1-321: el fetch del cliente apunta la ficha del ultimo 429 (cuerpo y Retry-After, saneados)
export const r429 = registro429()
// el fetch del cliente de Storage (exportado para la prueba: en la tanda, supabase-js es un doble)
export const fetchDelCliente = base => r429.envuelve(L.fetchConLimite(base, F.LIMITES.grandeMs))
let cliente = null
function sb() {
  if (cliente) return cliente
  let c
  try { c = claves() } catch (e) { throw saneado('claves de Supabase', e) }
  if (!c.url || !c.key) throw errorPropio('faltan NEXT_PUBLIC_SUPABASE_URL o la clave de servidor (lib/claveServidor.cjs)')
  cliente = createClient(c.url, c.key, { global: { fetch: fetchDelCliente((...a) => globalThis.fetch(...a)) } })
  return cliente
}

// el almacen del bucket privado «mercado». 1-321: un 429 sale con su ficha
// (http429: la que apunto el fetch, o SIN_FICHA si no la hay); cualquier otro
// error, como siempre
export function almacenDe(cli, reg) {
  const b = () => cli().storage.from(BUCKET)
  const conFicha = (err, e) => { if (!es429(e)) { reg.toma(); return err } return Object.assign(err, { http429: reg.toma() ?? SIN_FICHA }) }
  const saneado = (que, e) => conFicha(errorPropio(`${que}: ${e?.propio ? e.message : texto(e)}`), e)
  return {
    async lee(ruta) {
      let r
      try { r = await b().download(ruta) } catch (e) { throw saneado(`leer ${ruta}`, e) }
      if (r.error) { if (F.noExiste(r.error)) return null; throw saneado(`leer ${ruta}`, r.error) }
      // E2-04: materializar el cuerpo tambien puede fallar (red cortada a medias)
      try { return Buffer.from(await r.data.arrayBuffer()) } catch (e) { throw saneado(`leer ${ruta}`, e) }
    },
    async sube(ruta, bytes, { upsert = false } = {}) {
      let r
      try { r = await b().upload(ruta, bytes, { upsert, contentType: ruta.endsWith('.json') ? 'application/json' : 'application/octet-stream' }) } catch (e) { throw saneado(`subir ${ruta}`, e) }
      if (!r.error) return 'ok'
      if (String(r.error.statusCode) === '409') return 'existe'
      throw saneado(`subir ${ruta}`, r.error)
    },
    async borra(ruta) {
      let r
      try { r = await b().remove([ruta]) } catch (e) { throw saneado(`borrar ${ruta}`, e) }
      if (r.error) throw saneado(`borrar ${ruta}`, r.error)
    },
    async lista(prefijo) {
      const out = []
      const recorre = async carpeta => {
        for (let offset = 0; ; offset += 1000) {
          let r
          try { r = await b().list(carpeta, { limit: 1000, offset, sortBy: { column: 'name', order: 'asc' } }) } catch (e) { throw saneado(`listar ${carpeta}`, e) }
          if (r.error) throw saneado(`listar ${carpeta}`, r.error)
          for (const x of r.data) {
            const ruta = `${carpeta}/${x.name}`
            if (x.id == null) await recorre(ruta)
            else out.push({ ruta, bytes: Number(x.metadata?.size ?? -1) })
          }
          if (r.data.length < 1000) break
        }
      }
      await recorre(prefijo.replace(/\/$/, ''))
      return out
    },
  }
}
const almacen = () => almacenDe(sb, r429)

// 1-321: --proyecto rama|produccion: la URL de las claves es la de ese proyecto (sin peticiones)
export function compruebaProyectoDe(url, proyecto, referencia) {
  const refs = referencia?.refs ?? {}
  const ref = refs[proyecto]
  if (!/^[a-z]{20}$/.test(ref ?? '')) throw errorPropio(`el ref de «${proyecto}» no esta fijado en lib/mercado/sonda-referencia.json`)
  if (refs.produccion === refs.rama) throw errorPropio('lib/mercado/sonda-referencia.json tiene el MISMO ref para produccion y para la rama')
  if (String(url ?? '').trim().replace(/\/$/, '') !== `https://${ref}.supabase.co`) throw errorPropio(`la URL de las claves no es la del proyecto «${proyecto}»`)
}
async function compruebaProyecto(proyecto) {
  let c, ref
  try { c = claves() } catch (e) { throw saneado('claves de Supabase', e) }
  try { ref = JSON.parse(readFileSync(path.join(RAIZ, 'lib/mercado/sonda-referencia.json'), 'utf8')) } catch { throw errorPropio('lib/mercado/sonda-referencia.json ilegible') }
  compruebaProyectoDe(c.url, proyecto, ref)
}

// el cerrojo del publicador: public.mercado_cerrojo (sql/mercado-000-cerrojo.sql;
// E2R3-01). INSERT que falla si ya hay fila; DELETE condicional al dueño.
export function cerrojoDe(cliente) {
  const t = () => cliente().from('mercado_cerrojo')
  return {
    async adquiere(recurso, dueno, descripcion) {
      let r
      try { r = await t().insert({ recurso, dueno, descripcion }) } catch (e) { throw saneado('poner el cerrojo', e) }
      if (!r.error) return 'ok'
      if (r.error.code === '23505') return 'existe'
      throw saneado('poner el cerrojo', r.error)
    },
    async lee(recurso) {
      let r
      try { r = await t().select('dueno,desde,descripcion').eq('recurso', recurso).maybeSingle() } catch (e) { throw saneado('leer el cerrojo', e) }
      if (r.error) throw saneado('leer el cerrojo', r.error)
      return r.data ?? null
    },
    async suelta(recurso, dueno) {
      let r
      try { r = await t().delete().eq('recurso', recurso).eq('dueno', dueno).select('dueno') } catch (e) { throw saneado('soltar el cerrojo', e) }
      if (r.error) throw saneado('soltar el cerrojo', r.error)
      return Array.isArray(r.data) ? r.data.length : 0
    },
  }
}

// la copia local verificada: PAR_AAAA.json(.gz) con su .sha256 al lado (obligatorio)
async function leeCopia(base, par) {
  let nombres
  try { nombres = readdirSync(base) } catch (e) { throw saneado(`copia ${base}`, e) }
  const anuales = nombres.filter(n => new RegExp(`^${par}_\\d{4}\\.json(\\.gz)?$`).test(n)).sort()
  if (!anuales.length) throw errorPropio(`copia ${base}: no hay ficheros de ${par}`)
  let velas = []
  for (const n of anuales) {
    const ruta = path.join(base, n)
    let bytes, esperado
    try { bytes = readFileSync(ruta); esperado = readFileSync(ruta + '.sha256', 'utf8').trim().split(/\s+/)[0] } catch (e) { throw saneado(`copia ${n} (o su .sha256)`, e) }
    if (createHash('sha256').update(bytes).digest('hex') !== esperado) throw errorPropio(`copia ${n}: el sha256 no es el de su .sha256`)
    const r = F.decodifica(bytes, ruta)
    if (r.estado !== 'ok') throw errorPropio(`copia ${n}: ${r.motivo}`)
    velas = velas.concat(r.velas)
  }
  return velas
}
// los anuales del bucket forex-data (solo con --descarga-autorizada)
async function descarga(par) {
  let velas = []
  for (let anio = ANIO_INICIAL; anio <= new Date().getUTCFullYear(); anio++) {
    let r
    try { r = await F.leerVigente(sb(), par, anio, F.LIMITES) } catch (e) { throw saneado(`descargar ${par} ${anio}`, e) }
    if (r.estado === 'no-existe') continue
    if (r.estado !== 'ok') throw errorPropio(`descargar ${par} ${anio}: ${r.motivo ?? r.estado}`)
    velas = velas.concat(r.velas)
  }
  return velas
}

// ORDEN 1-193 (P3): los anuales por la cache de Actions del mercado diario (MERCADO_CACHE), dentro de lo que queda del tope
// de descarga de la ejecucion (MERCADO_TOPE_BYTES, que scripts/mercado-diario.sh pone a lo que no gastaron los pares).
// Sin cache o sin tope: PARA (nunca se descarga sin tope). La descarga va atada a info() (fetchConTope), como el diario
let clienteTope = null, presupuesto = null
const lineasDe = new Map()
function sbTope() {
  if (clienteTope) return clienteTope
  let c
  try { c = claves() } catch (e) { throw saneado('claves de Supabase', e) }
  clienteTope = createClient(c.url, c.key, { global: { fetch: L.fetchConTope(L.fetchConLimite((...a) => globalThis.fetch(...a), F.LIMITES.grandeMs)) } })
  return clienteTope
}
async function desdeCache(par) {
  const raiz = process.env.MERCADO_CACHE, tope = process.env.MERCADO_TOPE_BYTES
  if (!raiz) throw errorPropio('--cache-diario: falta MERCADO_CACHE (la cache de Actions del mercado diario)')
  if (!/^[0-9]+$/.test(tope ?? '')) throw errorPropio('--cache-diario: falta MERCADO_TOPE_BYTES (entero de bytes): sin tope no se descarga')
  presupuesto ??= { queda: Number(tope) }
  let url
  try { url = claves().url } catch (e) { throw saneado('claves de Supabase', e) }
  const cache = creaCache(raiz, { proyecto: new URL(url).host })
  const anios = []
  for (let a = ANIO_INICIAL; a <= new Date().getUTCFullYear(); a++) anios.push(a)
  const r = await velasConCache({ par, anios, cache, presupuesto,
    info: (p, a) => F.infoVigente(sbTope(), p, a, F.LIMITES),
    baja: (ruta, o) => F.leerRuta(sbTope(), ruta, F.LIMITES, { crudo: true, ...o }) })
  lineasDe.set(par, [...r.lineas, `${par}: ${r.bytes} bytes descargados; quedan ${presupuesto.queda} del tope`])
  return r.velas
}

export function dependencias() {
  const aceptados = cargaAceptados()
  return {
    leeCopia, descarga, desdeCache, lineasCache: par => lineasDe.get(par) ?? [], almacen, cerrojo: () => cerrojoDe(sb),
    compruebaProyecto, duerme: ms => new Promise(ok => setTimeout(ok, ms)),
    leeTexto: async () => readFileSync(FICHERO_ACEPTACIONES, 'utf8'),
    escribeTexto: async t => writeFileSync(FICHERO_ACEPTACIONES, t),
    escribeInforme: async (ruta, t) => writeFileSync(ruta, t),
    diasAceptadosDe: par => new Map([...aceptados].filter(([k]) => k.startsWith(par + '|')).map(([k, v]) => [k.slice(par.length + 1), v])),
    ahora: () => new Date().toISOString(),
  }
}
