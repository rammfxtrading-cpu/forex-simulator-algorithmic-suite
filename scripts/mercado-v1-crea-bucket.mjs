#!/usr/bin/env node
/**
 * MERCADO V1 · EL BUCKET «mercado» POR LA STORAGE API, Y LA SONDA HTTP (contrato r5 del corte-storage, ronda r5c:
 * revisiones-suite/2026-11-15-corte-storage-r5-contrato-r5c.md, § 2 y § 3; orden 1-268: SIN centinela, SIN diario).
 *
 *   node scripts/mercado-v1-crea-bucket.mjs --proyecto produccion|rama                    SIMULACRO: 0 peticiones (codigo 1)
 *   node scripts/mercado-v1-crea-bucket.mjs --proyecto produccion|rama --crea             crea el bucket (privado) y lo comprueba
 *   node scripts/mercado-v1-crea-bucket.mjs --proyecto produccion|rama --comprueba <catalogo.csv>
 *                                                                                         F6b, justo ANTES de publicar: no crea nada;
 *                                                                                         exige el CSV del catalogo crudo de F6 (tras
 *                                                                                         F4b), valido y RECIENTE (≤ 60 min); despues,
 *                                                                                         el bucket existe, privado (forma exacta) y vacio
 *   node scripts/mercado-v1-crea-bucket.mjs --proyecto produccion|rama --sonda <objeto>   DESPUES de publicar: la sonda de lectura
 *                                                                                         sobre <objeto> (real, ya publicado) y las
 *                                                                                         de escritura de los clientes
 *   node scripts/mercado-v1-crea-bucket.mjs --proyecto rama --mide                        P0: mide la referencia; nunca da 0 (codigo 3)
 * Cualquier otro argumento: codigo 4, 0 peticiones. Con CI o GITHUB_ACTIONS definidos: codigo 1, 0 peticiones.
 * Codigos: 0 hecho · 1 no ejecutado · 2 no cuadra: PARAR · 3 NO CONCLUYENTE: PARAR · 4 uso.
 * Una escritura de cliente que responde 2xx o queda incierta es PARAR, y su limpieza es MANUAL (la hoja): el script dice el
 * prefijo de la sonda y no borra nada. El script NUNCA escribe ni borra un objeto con la clave de servidor en produccion.
 *
 * Claves (lib/mercado/claves-publicador.mjs, ~/.publicador.env, 600): NEXT_PUBLIC_SUPABASE_URL, la clave de servidor
 * (lib/claveServidor.cjs), SUPABASE_PUBLISHABLE_KEY, y MERCADO_SONDA_EMAIL y MERCADO_SONDA_PASSWORD (la CUENTA DE PRUEBA):
 * el script INICIA SESION y el JWT vive solo en memoria. Ningun valor sale nunca.
 * Los datos fijos (refs, huella del UUID de la cuenta de prueba, forma del bucket, referencia de la matriz, plazo) estan en
 * lib/mercado/sonda-referencia.json; mientras su estado no sea «aprobada», --crea y --sonda no hacen nada (3).
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createHash, randomBytes } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { leeClaves } from '../lib/mercado/claves-publicador.mjs'
import { filasDeCsv, evalua } from '../lib/mercado/catalogo-r5.mjs'
import claveServidor from '../lib/claveServidor.cjs'
const { getClaveServidor, hayClaveServidor } = claveServidor

const RAIZ = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
export const RUTAS = { script: fileURLToPath(import.meta.url), referencia: path.join(RAIZ, 'lib/mercado/sonda-referencia.json') }
export const BUCKET = 'mercado'
export const LIMITE = 5242880
export const COD = { VERDE: 0, NO_EJECUTADO: 1, NO_CUADRA: 2, NO_CONCLUYENTE: 3, USO: 4 }
// CORTESTOR5e-01: el catalogo de F6 que exige --comprueba tiene, como mucho, esta edad (y no esta en el futuro: margen de reloj)
export const VIGENCIA_CATALOGO_MIN = 60, MARGEN_RELOJ_MIN = 5
const sha = b => createHash('sha256').update(b).digest('hex')
const VISIBLE = /^[\x21-\x7E]+$/
// un objeto REAL publicado: ruta bajo v1/, sin «..», sin el prefijo de las sondas
export const OBJETO = /^v1\/(?!_sonda-)[A-Za-z0-9._-]+(\/[A-Za-z0-9._-]+)*$/

class Para extends Error { constructor(codigo, motivo) { super(motivo); this.codigo = codigo } }
const para = (codigo, motivo) => { throw new Para(codigo, motivo) }
const log = (...a) => console.log(...a)

// ───────────────────────────── argumentos (CORTESTOR5b-02: ninguna clave de fuera se busca sin hasOwn)
export function argumentos(a) {
  const r = { proyecto: null, modo: 'simulacro', objeto: null, catalogo: null }
  const vistos = new Set()
  for (let i = 0; i < a.length; i++) {
    const x = a[i]
    if (vistos.has(x)) return null
    vistos.add(x)
    if (x === '--proyecto') { const v = a[++i]; if (v !== 'produccion' && v !== 'rama') return null; r.proyecto = v }
    else if (x === '--crea' || x === '--mide') { if (r.modo !== 'simulacro') return null; r.modo = x.slice(2) }
    // --comprueba <catalogo.csv>: sin el CSV, el rechazo (2, sin peticiones) lo da principal()
    else if (x === '--comprueba') { if (r.modo !== 'simulacro') return null; r.modo = 'comprueba'; if (a[i + 1] !== undefined && !a[i + 1].startsWith('--')) r.catalogo = a[++i] }
    else if (x === '--sonda') { if (r.modo !== 'simulacro') return null; const v = a[++i]; if (!OBJETO.test(v ?? '') || v.includes('..')) return null; r.modo = 'sonda'; r.objeto = v }
    else return null
  }
  if (!r.proyecto) return null
  if (r.modo === 'mide' && r.proyecto !== 'rama') return null
  return r
}

// ───────────────────────────── HTTP
function cliente({ url, claves, plazoMs }) {
  let peticiones = 0
  const cab = rol => rol === 'servidor' ? { apikey: claves.servidor }
    : rol === 'anon' ? { apikey: claves.publicable }
    : rol === 'authenticated' ? { apikey: claves.publicable, authorization: `Bearer ${claves.jwt}` }
    : para(COD.USO, 'rol desconocido')
  async function pide(rol, metodo, ruta, { json, bytes, cabeceras = {} } = {}) {
    peticiones++
    const h = { ...cab(rol), ...cabeceras }
    let body
    if (json !== undefined) { body = JSON.stringify(json); h['content-type'] = 'application/json' }
    if (bytes !== undefined) { body = bytes; h['content-type'] = 'application/octet-stream' }
    try {
      const r = await fetch(url + ruta, { method: metodo, headers: h, body, signal: AbortSignal.timeout(plazoMs), redirect: 'manual' })
      const cuerpo = Buffer.from(await r.arrayBuffer())
      let j; try { j = JSON.parse(cuerpo.toString('utf8')) } catch { j = undefined }
      return { status: r.status, cuerpo, json: j }
    } catch (e) { return { red: true, motivo: e?.name === 'TimeoutError' || e?.name === 'AbortError' ? 'plazo agotado' : 'red' } }
  }
  return { pide, cuenta: () => peticiones }
}
const incierta = r => r.red || r.status === 429 || r.status >= 500
// una escritura: definitiva solo un 2xx (ESCRITA) o un 4xx salvo 408, 429 y 499 (RECHAZADA). Todo lo demas, incierta
const escrita = r => !r.red && r.status >= 200 && r.status < 300
const rechazada = r => !r.red && r.status >= 400 && r.status < 500 && ![408, 429, 499].includes(r.status)
const enc = s => s.split('/').map(encodeURIComponent).join('/')
const tipo = v => v === null ? 'null' : v === '' ? 'vacio' : Array.isArray(v) ? 'array' : typeof v

// la referencia: { status, error?, statusCode?, message?, lista? }
function coincide(e, r) {
  if (!e || e.status !== r.status) return false
  if (e.lista) return Array.isArray(r.json)
  return r.json && typeof r.json === 'object' && !Array.isArray(r.json) && r.json.error === e.error && String(r.json.statusCode) === String(e.statusCode) && r.json.message === e.message
}
const entradas = (o, k) => o && typeof o === 'object' && Object.hasOwn(o, k) && Array.isArray(o[k]) ? o[k] : []
// la lista blanca: { campo: { valor } | { tipos: [...] } }. Ausente ≠ null; un string no es un numero; campo desconocido → malo
export function comparaForma(b, forma) {
  if (!forma || typeof forma !== 'object') return ['(forma sin aprobar)']
  const malos = []
  for (const k of Object.keys(b)) if (!Object.hasOwn(forma, k)) malos.push(k)
  for (const [k, regla] of Object.entries(forma)) {
    if (!Object.hasOwn(b, k)) { malos.push(k); continue }
    if (Object.hasOwn(regla, 'valor') ? JSON.stringify(b[k]) !== JSON.stringify(regla.valor) : !(regla.tipos ?? []).includes(tipo(b[k]))) malos.push(k)
  }
  return [...new Set(malos)].sort()
}

// ───────────────────────────── el run
export async function principal(argv = process.argv.slice(2), env = process.env, home = os.homedir()) {
  if (env.CI !== undefined || env.GITHUB_ACTIONS !== undefined) { log('CI definido: este script es para una persona en su Mac. 0 peticiones'); return COD.NO_EJECUTADO }
  const arg = argumentos(argv)
  if (!arg) { log('uso: --proyecto produccion|rama [--crea | --comprueba <catalogo.csv> | --sonda <objeto publicado en v1/> | --mide (solo rama)]'); return COD.USO }
  let ref
  try { ref = JSON.parse(fs.readFileSync(RUTAS.referencia, 'utf8')) } catch { para(COD.NO_CONCLUYENTE, 'lib/mercado/sonda-referencia.json ilegible') }
  const refProyecto = ref?.refs?.[arg.proyecto], cuenta = ref?.cuentaPrueba?.[arg.proyecto]
  if (arg.modo === 'simulacro') {
    log(`simulacro (${arg.proyecto}): --crea (VINCULO → LOGIN → CONTROLES → BUCKET → FORMA → VACIO) y, tras publicar, --sonda <objeto> (LECTURA sobre el objeto real → ESCRITURAS de cliente)`)
    log(`referencia: ${ref?.estado ?? '¿?'} · ref del proyecto: ${refProyecto ? 'fijado' : 'SIN FIJAR'} · cuenta de prueba: ${cuenta ? 'fijada' : 'SIN FIJAR'}`)
    log('simulacro: 0 peticiones')
    return COD.NO_EJECUTADO
  }
  if (!/^[a-z]{20}$/.test(refProyecto ?? '')) para(COD.NO_CONCLUYENTE, `el ref del proyecto «${arg.proyecto}» no esta fijado en lib/mercado/sonda-referencia.json`)
  if (ref.refs?.produccion && ref.refs.produccion === ref.refs?.rama) para(COD.NO_CONCLUYENTE, 'la referencia tiene el MISMO ref para produccion y para la rama: PARAR')
  if (!/^[0-9a-f]{64}$/.test(cuenta ?? '')) para(COD.NO_CONCLUYENTE, `la huella del UUID de la cuenta de prueba de «${arg.proyecto}» no esta fijada`)
  if (arg.modo !== 'mide' && ref.estado !== 'aprobada') para(COD.NO_CONCLUYENTE, 'referencia pendiente: la matriz y la forma se miden en la rama (P0) y las aprueban CTO y Astra')
  const plazoMs = Number.isInteger(ref.plazoMs) && ref.plazoMs > 0 ? ref.plazoMs : 20000

  // CORTESTOR5e-01: --comprueba solo despues de F4b → F6. Exige el CSV del catalogo crudo de F6, VALIDO (condicion y huella
  // recalculadas desde sus filas crudas) y RECIENTE. Si no, 2 y NINGUNA peticion
  if (arg.modo === 'comprueba') {
    if (!arg.catalogo) para(COD.NO_CUADRA, 'COMPRUEBA: falta el CSV del catalogo crudo de F6 (F4b renovado → F6 → F6b): no se hace ninguna peticion')
    let st; try { st = fs.lstatSync(arg.catalogo) } catch { para(COD.NO_CUADRA, 'COMPRUEBA: el CSV del catalogo de F6 no existe') }
    if (!st.isFile() || st.size > 5 * 1024 * 1024) para(COD.NO_CUADRA, 'COMPRUEBA: el CSV del catalogo de F6 no es un fichero normal (o es demasiado grande)')
    let e; try { e = evalua(filasDeCsv(fs.readFileSync(arg.catalogo, 'utf8'))) } catch (x) { para(COD.NO_CUADRA, `COMPRUEBA: el CSV del catalogo de F6 no se puede leer (${x.message})`) }
    if (e.problemas.length) para(COD.NO_CUADRA, `COMPRUEBA: el catalogo de F6 no pasa (${e.problemas.join('; ')})`)
    const edadMin = (Date.now() - e.hora.getTime()) / 60000
    if (edadMin > VIGENCIA_CATALOGO_MIN) para(COD.NO_CUADRA, `COMPRUEBA: el catalogo de F6 tiene ${Math.round(edadMin)} min (maximo ${VIGENCIA_CATALOGO_MIN}): F4b renovado → F6 → F6b`)
    if (edadMin < -MARGEN_RELOJ_MIN) para(COD.NO_CUADRA, 'COMPRUEBA: la hora del catalogo de F6 esta en el futuro')
    log(`COMPRUEBA: catalogo de F6 valido, de hace ${Math.max(0, Math.round(edadMin))} min, huella ${e.huella}`)
  }

  // las claves, sin imprimir ningun valor
  let claves, url
  try {
    const { env: v } = leeClaves({ env, home, repo: RAIZ, hayClave: hayClaveServidor })
    url = String(v.NEXT_PUBLIC_SUPABASE_URL ?? '').trim().replace(/\/$/, '')
    const servidor = getClaveServidor(v)
    const publicable = String(v.SUPABASE_PUBLISHABLE_KEY ?? '').trim()
    const email = String(v.MERCADO_SONDA_EMAIL ?? '').trim(), password = String(v.MERCADO_SONDA_PASSWORD ?? '')
    if (!publicable) para(COD.NO_CONCLUYENTE, 'falta SUPABASE_PUBLISHABLE_KEY')
    if (!VISIBLE.test(publicable) || !publicable.startsWith('sb_publishable_')) para(COD.NO_CONCLUYENTE, 'SUPABASE_PUBLISHABLE_KEY no tiene forma de clave publicable (sb_publishable_…)')
    if (!email) para(COD.NO_CONCLUYENTE, 'falta MERCADO_SONDA_EMAIL')
    if (!password) para(COD.NO_CONCLUYENTE, 'falta MERCADO_SONDA_PASSWORD')
    claves = { servidor, publicable, jwt: null, login: { email, password } }
  } catch (e) { if (e instanceof Para) throw e; para(COD.NO_CONCLUYENTE, 'claves: ' + String(e?.message ?? e).replace(/sb_[a-z]+_[A-Za-z0-9_-]+/g, '<clave>')) }

  // 1 · VINCULO (la URL, sin peticiones) y el LOGIN de la cuenta de prueba: el JWT, solo en memoria
  if (url !== `https://${refProyecto}.supabase.co`) para(COD.NO_CUADRA, `VINCULO: la URL no es la del proyecto «${arg.proyecto}»`)
  const http = cliente({ url, claves, plazoMs })
  const lg = await http.pide('anon', 'POST', '/auth/v1/token?grant_type=password', { json: claves.login })
  delete claves.login
  if (incierta(lg) || lg.status !== 200) para(COD.NO_CONCLUYENTE, `LOGIN: la cuenta de prueba no inicia sesion (${lg.red ? lg.motivo : lg.status})`)
  const token = lg.json?.access_token
  if (typeof token !== 'string' || !VISIBLE.test(token) || token.split('.').length !== 3) para(COD.NO_CONCLUYENTE, 'LOGIN: la respuesta no trae un JWT')
  claves.jwt = token
  let carga
  try { carga = JSON.parse(Buffer.from(claves.jwt.split('.')[1], 'base64url').toString('utf8')) } catch { para(COD.NO_CONCLUYENTE, 'VINCULO: el JWT de prueba no se puede leer') }
  if (carga?.iss !== `https://${refProyecto}.supabase.co/auth/v1`) para(COD.NO_CUADRA, `VINCULO: el JWT de prueba no es del proyecto «${arg.proyecto}» (iss)`)
  log(`VINCULO: ${arg.proyecto} · URL e iss cuadran (sesion de la cuenta de prueba iniciada; el JWT no se guarda)`)

  // 2 · CONTROLES POSITIVOS
  const s = await http.pide('anon', 'GET', '/auth/v1/settings')
  if (incierta(s) || s.status !== 200) para(COD.NO_CONCLUYENTE, `CONTROL: la clave publicable no vale (/auth/v1/settings: ${s.red ? s.motivo : s.status})`)
  const u = await http.pide('authenticated', 'GET', '/auth/v1/user')
  if (incierta(u) || u.status !== 200) para(COD.NO_CONCLUYENTE, `CONTROL: el JWT de prueba no vale (/auth/v1/user: ${u.red ? u.motivo : u.status})`)
  if (u.json?.role !== 'authenticated' || typeof u.json?.id !== 'string' || sha(u.json.id) !== cuenta) para(COD.NO_CONCLUYENTE, 'CONTROL: el JWT no es de la cuenta de prueba (o no es authenticated)')
  const bl = await http.pide('servidor', 'GET', '/storage/v1/bucket')
  if (incierta(bl) || bl.status !== 200 || !Array.isArray(bl.json)) para(COD.NO_CONCLUYENTE, `CONTROL: la clave de servidor no lista buckets (${bl.red ? bl.motivo : bl.status})`)
  if (!bl.json.some(b => b?.id === ref.bucketConocido)) para(COD.NO_CUADRA, `CONTROL: la clave de servidor no ve el bucket conocido «${ref.bucketConocido}»: ¿otro proyecto?`)
  for (const rol of ['anon', 'authenticated']) {
    const c = await http.pide(rol, 'GET', '/storage/v1/bucket')
    if (incierta(c) || c.status !== 200 || !Array.isArray(c.json)) para(COD.NO_CONCLUYENTE, `CONTROL: la Storage API no acepta las credenciales de ${rol} (${c.red ? c.motivo : c.status})`)
  }
  log('CONTROLES POSITIVOS: publicable, la cuenta de prueba (authenticated), las dos credenciales aceptadas por Storage y la clave de servidor del proyecto')

  const esAusente = r => r.status === 404 || (r.status === 400 && String(r.json?.statusCode) === '404')
  const leeServ = async ruta => {
    const r = await http.pide('servidor', 'GET', `/storage/v1/object/${BUCKET}/${enc(ruta)}`)
    if (incierta(r)) para(COD.NO_CONCLUYENTE, `lectura de servidor sin respuesta (${r.red ? r.motivo : r.status})`)
    if (r.status === 200) return { existe: true, cuerpo: r.cuerpo }
    if (esAusente(r)) return { existe: false }
    para(COD.NO_CONCLUYENTE, `lectura de servidor: respuesta no esperada ${r.status}`)
  }
  const lista = async prefijo => {
    const vistos = new Set(); let total = 0
    for (let pag = 0; pag < 1000; pag++) {
      const r = await http.pide('servidor', 'POST', `/storage/v1/object/list/${BUCKET}`, { json: { prefix: prefijo, limit: 100, offset: pag * 100, sortBy: { column: 'name', order: 'asc' } } })
      if (incierta(r) || r.status !== 200 || !Array.isArray(r.json)) para(COD.NO_CONCLUYENTE, `listado: respuesta no esperada (${r.red ? r.motivo : r.status})`)
      for (const x of r.json) { const n = String(x?.name); if (vistos.has(n)) para(COD.NO_CONCLUYENTE, 'listado: pagina repetida'); vistos.add(n) }
      total += r.json.length
      if (r.json.length < 100) return total
    }
    para(COD.NO_CONCLUYENTE, 'listado: demasiadas paginas')
  }
  const medida = { forma: null, matriz: {}, bucketAusente: null }

  // 3 · BUCKET, FORMA y VACIO (--crea y --mide). --sonda solo comprueba la FORMA: el bucket ya tiene lo publicado
  const g = await http.pide('servidor', 'GET', `/storage/v1/bucket/${BUCKET}`)
  if (incierta(g)) para(COD.NO_CONCLUYENTE, `BUCKET: sin respuesta (${g.red ? g.motivo : g.status})`)
  let bucket
  if (g.status === 200) { bucket = g.json; log('BUCKET: ya estaba') }
  else {
    if (arg.modo === 'sonda') para(COD.NO_CUADRA, 'BUCKET: no existe; la sonda va DESPUES de crear y publicar')
    if (arg.modo === 'comprueba') para(COD.NO_CUADRA, 'BUCKET: no existe; --comprueba no crea nada (F5 antes)')
    const ausente = arg.modo === 'mide' ? esAusente(g) : entradas(ref, 'bucketAusente').some(e => coincide(e, g))
    if (arg.modo === 'mide' && ausente) medida.bucketAusente = [{ status: g.status, error: g.json?.error, statusCode: g.json?.statusCode, message: g.json?.message }]
    if (!ausente) para(arg.modo === 'mide' ? COD.NO_CONCLUYENTE : COD.NO_CUADRA, `BUCKET: el GET da una respuesta que no es «no existe» de la referencia (${g.status})`)
    const p = await http.pide('servidor', 'POST', '/storage/v1/bucket', { json: { id: BUCKET, name: BUCKET, public: false, file_size_limit: LIMITE, allowed_mime_types: null } })
    const g2 = await http.pide('servidor', 'GET', `/storage/v1/bucket/${BUCKET}`)
    if (incierta(g2) || g2.status !== 200) para(COD.NO_CONCLUYENTE, `BUCKET: tras el POST (${p.red ? p.motivo : p.status}) no se puede comprobar que exista`)
    bucket = g2.json
    log(incierta(p) ? 'BUCKET: creado (reconciliado con un GET)' : p.status === 200 ? 'BUCKET: creado' : para(COD.NO_CUADRA, `BUCKET: el POST da ${p.status} y sin embargo existe`))
  }
  if (!bucket || typeof bucket !== 'object' || Array.isArray(bucket)) para(COD.NO_CONCLUYENTE, 'FORMA: el GET del bucket no es un objeto')
  if (arg.modo === 'mide') medida.forma = Object.fromEntries(Object.entries(bucket).map(([k, v]) => [k, ['id', 'name', 'public', 'file_size_limit', 'allowed_mime_types', 'type'].includes(k) ? { valor: v } : { tipos: [tipo(v)] }]))
  else { const malos = comparaForma(bucket, ref.forma); if (malos.length) para(COD.NO_CUADRA, `FORMA: no es la lista blanca (campos: ${malos.join(', ')})`) }
  log(`FORMA: ${arg.modo === 'mide' ? 'medida' : 'exacta'} (campos: ${Object.keys(bucket).sort().join(', ')})`)
  if (arg.modo === 'crea' || arg.modo === 'mide' || arg.modo === 'comprueba') {
    const total = await lista('')
    if (total !== 0) para(COD.NO_CUADRA, `VACIO: el bucket tiene ${total} entrada(s) en la raiz: no se toca nada`)
    log('VACIO: 0 objetos')
  }
  // CORTESTOR5c-01: F6 vuelve a acreditar, JUSTO ANTES de publicar y dentro de la congelacion, que el bucket sigue privado y vacio
  if (arg.modo === 'comprueba') { log('=== LISTO PARA PUBLICAR: el bucket sigue privado (public=false, forma exacta) y vacio (codigo 0) ==='); return COD.VERDE }
  if (arg.modo === 'crea') { log('=== BUCKET LISTO: privado, con la forma exacta y vacio (codigo 0). Siguiente: el catalogo crudo (P2) y publicar ==='); return COD.VERDE }

  // el OBJETO de la sonda de lectura: el real publicado (--sonda); en la rama (--mide) uno de medida subido con la clave de
  // servidor, que se queda en la rama (desechable). En produccion el script NUNCA escribe con la clave de servidor
  let objeto = arg.objeto
  if (arg.modo === 'mide') {
    objeto = 'v1/_medida-r5/objeto'
    const r = await http.pide('servidor', 'POST', `/storage/v1/object/${BUCKET}/${enc(objeto)}`, { bytes: randomBytes(32), cabeceras: { 'x-upsert': 'true' } })
    if (!escrita(r)) para(COD.NO_CONCLUYENTE, `MEDIDA: no se pudo subir el objeto de medida a la rama (${r.red ? r.motivo : r.status})`)
  }
  const real = await leeServ(objeto)
  if (!real.existe) para(COD.NO_CUADRA, `LECTURA: el objeto ${objeto} no existe (¿se ha publicado?)`)
  const huellaReal = sha(real.cuerpo)
  const carpeta = objeto.slice(0, objeto.lastIndexOf('/') + 1), nombre = objeto.slice(objeto.lastIndexOf('/') + 1)
  const LISTA = { prefix: carpeta, search: nombre, limit: 100, offset: 0 }
  const lc = await http.pide('servidor', 'POST', `/storage/v1/object/list/${BUCKET}`, { json: LISTA })
  if (incierta(lc) || lc.status !== 200 || !Array.isArray(lc.json) || !lc.json.some(x => x?.name === nombre)) para(COD.NO_CONCLUYENTE, 'LECTURA: el control positivo del listado (servidor) no encuentra el objeto')
  log(`LECTURA: objeto real ${objeto} (leido con la clave de servidor; control del listado)`)

  // 4 · la matriz: una celda, un oraculo de ESTADO; y su respuesta, contra la referencia
  const run = new Date().toISOString().slice(0, 19).replace(/[-:]/g, '') + 'Z-' + randomBytes(3).toString('hex')
  const prefijo = `v1/_sonda-r5-${run}/`
  let escribio = false
  const celda = async (rol, nombreCelda, hace, denegado, esEscritura) => {
    if (esEscritura) escribio = true
    const r = await hace()
    if (esEscritura && escrita(r)) para(COD.NO_CUADRA, `ESCRITURA ${rol} ${nombreCelda}: la API la ACEPTA (${r.status})`)
    if (esEscritura && !rechazada(r)) para(COD.NO_CONCLUYENTE, `ESCRITURA ${rol} ${nombreCelda}: incierta (${r.red ? r.motivo : r.status})`)
    const d = await denegado(r)
    if (d === false) para(COD.NO_CUADRA, `${esEscritura ? 'ESCRITURA' : 'LECTURA'} ${rol} ${nombreCelda}: CONCEDE acceso (el estado del servidor lo dice)`)
    if (d !== true || incierta(r)) para(COD.NO_CONCLUYENTE, `${rol} ${nombreCelda}: no concluyente (${r.red ? r.motivo : r.status})`)
    if (r.status === 401) para(COD.NO_CONCLUYENTE, `${rol} ${nombreCelda}: 401 (credenciales)`)
    if (r.json === undefined) para(COD.NO_CONCLUYENTE, `${rol} ${nombreCelda}: el cuerpo no es JSON`)
    const vista = Array.isArray(r.json) ? { status: r.status, lista: true } : { status: r.status, error: r.json?.error, statusCode: r.json?.statusCode, message: r.json?.message }
    if (arg.modo === 'mide') { medida.matriz[`${rol}.${nombreCelda}`] = [vista]; return }
    if (!entradas(ref.matriz, `${rol}.${nombreCelda}`).some(e => coincide(e, r))) para(COD.NO_CONCLUYENTE, `${rol} ${nombreCelda}: respuesta ${r.status} que no esta en la referencia`)
  }
  const noEsElReal = async r => r.red ? null : sha(r.cuerpo) !== huellaReal
  const ausente = ruta => async () => !(await leeServ(ruta)).existe
  try {
    for (const rol of ['anon', 'authenticated']) {
      await celda(rol, '1-lee-autenticado', () => http.pide(rol, 'GET', `/storage/v1/object/authenticated/${BUCKET}/${enc(objeto)}`), noEsElReal)
      await celda(rol, '1-lee', () => http.pide(rol, 'GET', `/storage/v1/object/${BUCKET}/${enc(objeto)}`), noEsElReal)
      await celda(rol, '2-publico', () => http.pide(rol, 'GET', `/storage/v1/object/public/${BUCKET}/${enc(objeto)}`), noEsElReal)
      await celda(rol, '3-firma', () => http.pide(rol, 'POST', `/storage/v1/object/sign/${BUCKET}/${enc(objeto)}`, { json: { expiresIn: 60 } }), async r => r.red ? null : !(r.json && (r.json.signedURL || r.json.signedUrl)))
      await celda(rol, '4-lista', () => http.pide(rol, 'POST', `/storage/v1/object/list/${BUCKET}`, { json: LISTA }), async r => r.red ? null : !(Array.isArray(r.json) && r.json.some(x => x?.name === nombre)))
      log(`LECTURA ${rol}: denegado ×5`)
    }
    // ESCRITURAS de cliente: cada una a una ruta UNICA bajo el prefijo de la sonda (nunca un objeto real), 32 bytes propios
    for (const rol of ['anon', 'authenticated']) {
      const ruta = n => `${prefijo}${rol}-${n}`
      await celda(rol, '5-sube', () => http.pide(rol, 'POST', `/storage/v1/object/${BUCKET}/${enc(ruta('sube'))}`, { bytes: randomBytes(32) }), ausente(ruta('sube')), true)
      await celda(rol, '6-put', () => http.pide(rol, 'PUT', `/storage/v1/object/${BUCKET}/${enc(ruta('put'))}`, { bytes: randomBytes(32) }), ausente(ruta('put')), true)
      await celda(rol, '6-upsert', () => http.pide(rol, 'POST', `/storage/v1/object/${BUCKET}/${enc(ruta('upsert'))}`, { bytes: randomBytes(32), cabeceras: { 'x-upsert': 'true' } }), ausente(ruta('upsert')), true)
      // borrar: una ruta inexistente de la sonda; un 200 con [] solo dice que NO borro nada (LIMITE declarado: no prueba la
      // denegacion; eso lo da el catalogo). Nunca se pide borrar un objeto real
      await celda(rol, '8-borra', () => http.pide(rol, 'DELETE', `/storage/v1/object/${BUCKET}`, { json: { prefixes: [ruta('borra')] } }), async r => r.red ? null : !(Array.isArray(r.json) && r.json.length > 0))
      log(`ESCRITURA ${rol}: denegado ×4`)
    }
    // el objeto real sigue igual, y bajo el prefijo de la sonda no hay nada
    const fin = await leeServ(objeto)
    if (!fin.existe || sha(fin.cuerpo) !== huellaReal) para(COD.NO_CUADRA, `el objeto real ${objeto} ha cambiado durante la sonda`)
    if (await lista(prefijo) !== 0) para(COD.NO_CUADRA, `hay objetos bajo ${prefijo}`)
  } catch (e) {
    if (e instanceof Para && escribio) log(`LIMPIEZA MANUAL: en el panel, Storage → mercado → borra la carpeta ${prefijo} si existe (la hoja). El script no borra nada.`)
    throw e
  }
  if (arg.modo === 'mide') {
    const f = path.join(home, `mercado-r5-medida-${run}.json`)
    fs.writeFileSync(f, JSON.stringify(medida, null, 2) + '\n', { mode: 0o600 })
    log(`MEDIDA: ${f} (referencia pendiente de aprobar: CTO y Astra). El objeto de medida se queda en la rama.`)
    log(`=== referencia pendiente (codigo ${COD.NO_CONCLUYENTE}) ===`)
    return COD.NO_CONCLUYENTE
  }
  log(`=== SONDA VERDE ${run} · objeto ${objeto} · peticiones ${http.cuenta()} (codigo 0) ===`)
  return COD.VERDE
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  principal().then(c => { process.exitCode = c }, e => {
    if (e instanceof Para) { log(`PARAR: ${e.message}`); log(`=== PARAR (codigo ${e.codigo}) ===`); process.exitCode = e.codigo }
    else { log('PARAR: error inesperado (sin detalles: pueden llevar claves)'); log(`=== PARAR (codigo ${COD.NO_CONCLUYENTE}) ===`); process.exitCode = COD.NO_CONCLUYENTE }
  })
}
