#!/usr/bin/env node
/**
 * MERCADO V1 · EL BUCKET «mercado» POR LA STORAGE API, Y LA SONDA HTTP (contrato r5 del corte-storage, ronda 4:
 * revisiones-suite/2026-11-14-corte-storage-r5-contrato-r4.md, § 2 y § 3).
 *
 *   node scripts/mercado-v1-crea-bucket.mjs --proyecto produccion|rama                 SIMULACRO: 0 peticiones (codigo 1)
 *   node scripts/mercado-v1-crea-bucket.mjs --proyecto produccion|rama --ejecuta       el run (solo con la referencia APROBADA)
 *   node scripts/mercado-v1-crea-bucket.mjs --proyecto rama --mide                     P0: mide la referencia; nunca da 0 (codigo 3)
 *   node scripts/mercado-v1-crea-bucket.mjs --proyecto … --reconcilia                  solo reconcilia diarios (antes del paso 24)
 *   node scripts/mercado-v1-crea-bucket.mjs --proyecto … --reconcilia --decision 1-NNN cierra lo pendiente POR DECISION del CTO
 * Cualquier otro argumento: codigo 4. Con CI o GITHUB_ACTIONS definidos: codigo 1, 0 peticiones.
 * Codigos: 0 SONDA VERDE · 1 no ejecutado · 2 no cuadra: PARAR · 3 NO CONCLUYENTE: PARAR · 4 uso · 5 LIMPIEZA PENDIENTE.
 *
 * Claves (lib/mercado/claves-publicador.mjs, ~/.publicador.env, 600): NEXT_PUBLIC_SUPABASE_URL, la clave de servidor
 * (lib/claveServidor.cjs), SUPABASE_PUBLISHABLE_KEY, y MERCADO_SONDA_EMAIL y MERCADO_SONDA_PASSWORD (la CUENTA DE PRUEBA y su
 * contraseña temporal): el script INICIA SESION y el JWT vive solo en memoria (nunca se guarda ni se imprime). Ningun valor sale nunca.
 * Los datos fijos (refs de los proyectos, huella del id de la cuenta de prueba, forma del bucket, referencia de la matriz,
 * plazo) estan en lib/mercado/sonda-referencia.json; mientras su estado no sea «aprobada», --ejecuta no hace nada (3).
 * El diario del run: ~/mercado-r5-<run>.jsonl. Antes de CADA escritura se apunta; una escritura se envia UNA vez.
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createHash, randomBytes } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { leeClaves } from '../lib/mercado/claves-publicador.mjs'
import claveServidor from '../lib/claveServidor.cjs'
const { getClaveServidor, hayClaveServidor } = claveServidor

const RAIZ = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
export const RUTAS = {
  script: fileURLToPath(import.meta.url),
  referencia: path.join(RAIZ, 'lib/mercado/sonda-referencia.json'),
  sql: path.join(RAIZ, 'sql/mercado-r5-catalogo.sql'),
}
export const BUCKET = 'mercado'
export const LIMITE = 5242880
export const COD = { VERDE: 0, NO_EJECUTADO: 1, NO_CUADRA: 2, NO_CONCLUYENTE: 3, USO: 4, LIMPIEZA: 5 }
const sha = b => createHash('sha256').update(b).digest('hex')
const shaFichero = f => sha(fs.readFileSync(f))
const VISIBLE = /^[\x21-\x7E]+$/

class Para extends Error { constructor(codigo, motivo) { super(motivo); this.codigo = codigo } }
const para = (codigo, motivo) => { throw new Para(codigo, motivo) }
const log = (...a) => console.log(...a)

// ───────────────────────────── argumentos
export function argumentos(a) {
  const r = { proyecto: null, modo: 'simulacro', decision: null }
  const vistos = new Set()
  for (let i = 0; i < a.length; i++) {
    const x = a[i]
    if (vistos.has(x)) return null
    vistos.add(x)
    if (x === '--proyecto') { const v = a[++i]; if (v !== 'produccion' && v !== 'rama') return null; r.proyecto = v }
    else if (x === '--ejecuta' || x === '--mide' || x === '--reconcilia') { if (r.modo !== 'simulacro') return null; r.modo = x.slice(2) }
    else if (x === '--decision') { const v = a[++i]; if (!/^[12]-\d{3}$/.test(v ?? '')) return null; r.decision = v }
    else return null
  }
  if (!r.proyecto) return null
  if (r.modo === 'mide' && r.proyecto !== 'rama') return null
  if (r.decision && r.modo !== 'reconcilia') return null
  return r
}

// ───────────────────────────── el diario
export const diarioDe = (home, run) => path.join(home, `mercado-r5-${run}.jsonl`)
export function apunta(f, o) {
  const fd = fs.openSync(f, 'a', 0o600)
  try { fs.writeSync(fd, JSON.stringify({ ...o, hora: new Date().toISOString() }) + '\n'); fs.fsyncSync(fd) } finally { fs.closeSync(fd) }
}
export function leeDiario(f) {
  const lineas = fs.readFileSync(f, 'utf8').split('\n').filter(Boolean)
  return lineas.map((l, k) => { try { return JSON.parse(l) } catch { throw new Para(COD.NO_CONCLUYENTE, `diario ${path.basename(f)}: linea ${k + 1} ilegible`) } })
}
// el estado de las escrituras de un diario → { escrituras: Map(id → e), pendientes: [e] (sin cerrar), residuos: [e] (por decision) }
export function estadoDiario(entradas) {
  const esc = new Map()
  for (const x of entradas) {
    if (x.t === 'escritura') esc.set(x.id, { ...x, resultado: null, observada: false, cerrada: null })
    else if (x.t === 'resultado' && esc.has(x.id)) esc.get(x.id).resultado = x.clase
    else if (x.t === 'observada' && esc.has(x.id)) esc.get(x.id).observada = true
    else if (x.t === 'cerrada' && esc.has(x.id)) { esc.get(x.id).cerrada = x.por; esc.get(x.id).orden = x.orden ?? null }
  }
  const todas = [...esc.values()]
  return {
    escrituras: esc,
    pendientes: todas.filter(e => !e.cerrada),
    enVuelo: todas.filter(e => !e.cerrada && e.resultado !== 'definitivo-escrito' && e.resultado !== 'definitivo-rechazado' && !e.observada),
    residuos: todas.filter(e => e.cerrada === 'decision'),
    inicio: entradas.find(x => x.t === 'inicio') ?? null,
    fin: entradas.findLast(x => x.t === 'fin') ?? null,
  }
}
// ───────────────────────────── validacion de un diario (CORTESTOR5-01): ANTES de clasificarlo, reconciliarlo o pasarlo a P7
const RUN = /^\d{8}T\d{6}Z-[0-9a-f]{6}$/, HEX64 = /^[0-9a-f]{64}$/, ORDEN = /^[12]-\d{3}$/
const SUFIJOS = ['testigo', 'anon-nuevo', 'authenticated-nuevo', 'anon-mover', 'authenticated-mover', 'anon-copia', 'authenticated-copia']
const OPS = { testigo: ['servidor'], sube: ['anon', 'authenticated'], put: ['anon', 'authenticated'], upsert: ['anon', 'authenticated'], mover: ['anon', 'authenticated'], copiar: ['anon', 'authenticated'] }
// → null si es valido; si no, el motivo (sin valores)
export function motivoDiarioInvalido(entradas, fichero) {
  const nombre = path.basename(fichero ?? '')
  const deNombre = /^mercado-r5-(.+)\.jsonl$/.exec(nombre)?.[1]
  const ini = entradas[0]
  if (!ini || ini.t !== 'inicio' || entradas.filter(x => x?.t === 'inicio').length !== 1) return 'sin un «inicio» unico al principio'
  if (!RUN.test(ini.run ?? '') || ini.run !== deNombre) return 'el run del «inicio» no es el del nombre del fichero'
  if (!['produccion', 'rama'].includes(ini.proyecto)) return 'proyecto ausente o desconocido'
  if (!/^[a-z]{20}$/.test(ini.ref ?? '')) return 'ref ausente o mal formado'
  if (!['ejecuta', 'mide'].includes(ini.modo)) return 'modo ausente o desconocido'
  if (![ini.script, ini.sql, ini.referencia].every(h => HEX64.test(h ?? ''))) return 'huellas del «inicio» mal formadas'
  const prefijo = `v1/_sonda-r5-${ini.run}/`
  const esc = new Map()
  let ultimoId = 0
  for (const [k, x] of entradas.entries()) {
    const donde = `entrada ${k + 1}`
    if (!x || typeof x !== 'object') return `${donde}: no es un objeto`
    switch (x.t) {
      case 'inicio': break
      case 'escritura':
        if (!Number.isInteger(x.id) || x.id <= ultimoId) return `${donde}: id de escritura no creciente`
        if (!OPS[x.op]?.includes(x.rol)) return `${donde}: operacion o rol desconocidos`
        if (typeof x.ruta !== 'string' || !x.ruta.startsWith(prefijo) || !SUFIJOS.includes(x.ruta.slice(prefijo.length))) return `${donde}: ruta fuera del prefijo de su run`
        if (!HEX64.test(x.sha ?? '')) return `${donde}: sha del intento mal formado`
        ultimoId = x.id; esc.set(x.id, x); break
      case 'resultado':
        if (!esc.has(x.id) || !['definitivo-escrito', 'definitivo-rechazado', 'incierto'].includes(x.clase)) return `${donde}: resultado desconocido`
        if (esc.get(x.id).resultado) return `${donde}: segundo resultado de la misma escritura`
        esc.get(x.id).resultado = x.clase; break
      case 'observada': if (!esc.has(x.id)) return `${donde}: observada de una escritura que no existe`; esc.get(x.id).observada = true; break
      case 'cerrada': {
        const e = esc.get(x.id)
        if (!e || !['rechazada', 'borrada', 'observacion', 'decision'].includes(x.por)) return `${donde}: cierre desconocido`
        if (x.por === 'decision' && !ORDEN.test(x.orden ?? '')) return `${donde}: cierre por decision sin una orden 1-NNN`
        // TRANSICIONES: cada cierre, respaldado por lo anterior del mismo diario; uno por escritura (salvo decision → observacion)
        if (e.cierre && !(e.cierre === 'decision' && x.por === 'observacion')) return `${donde}: segundo cierre de la misma escritura`
        if (x.por === 'rechazada' && e.resultado !== 'definitivo-rechazado') return `${donde}: «rechazada» sin un resultado definitivo-rechazado`
        if (x.por === 'borrada' && e.resultado !== 'definitivo-escrito') return `${donde}: «borrada» sin un resultado definitivo-escrito`
        if (x.por === 'observacion' && !e.observada) return `${donde}: «observacion» sin una «observada» anterior`
        if (x.por === 'decision' && (e.resultado === 'definitivo-escrito' || e.resultado === 'definitivo-rechazado' || e.observada)) return `${donde}: «decision» de una escritura que no esta en vuelo`
        e.cierre = x.por; break
      }
      case 'borrado':
        if (![...esc.values()].some(e => e.ruta === x.ruta) || !['intento', 'resultado'].includes(x.fase)) return `${donde}: borrado de una ruta que no es del run`
        break
      case 'bucket': if (!['intento', 'resultado'].includes(x.fase)) return `${donde}: bucket mal formado`; break
      case 'fin': if (!Number.isInteger(x.codigo) || typeof x.veredicto !== 'string') return `${donde}: fin mal formado`; break
      default: return `${donde}: tipo desconocido`
    }
  }
  return null
}

export const diarios = home => fs.readdirSync(home).filter(n => /^mercado-r5-[0-9TZ-]+-[0-9a-f]{6}\.jsonl$/.test(n)).sort().map(n => path.join(home, n))

// ───────────────────────────── HTTP
function cliente({ url, claves, plazoMs }) {
  let peticiones = 0
  const cab = rol => rol === 'servidor' ? { apikey: claves.servidor }
    : rol === 'anon' ? { apikey: claves.publicable }
    : rol === 'authenticated' ? { apikey: claves.publicable, authorization: `Bearer ${claves.jwt}` }
    : para(COD.USO, 'rol desconocido')
  // → { red: true, motivo } | { status, cuerpo: Buffer, json: valor|undefined }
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
// definitivo: un 2xx (escrito) o un 4xx que es una respuesta del servidor (rechazado). Todo lo demas (red, 3xx, 408, 429, 499, 5xx): incierto
const clase = r => incierta(r) || ![2, 4].includes(Math.floor(r.status / 100)) || [408, 499].includes(r.status) ? 'incierto' : r.status < 300 ? 'definitivo-escrito' : 'definitivo-rechazado'
const enc = s => s.split('/').map(encodeURIComponent).join('/')

// ───────────────────────────── el run
export async function principal(argv = process.argv.slice(2), env = process.env, home = os.homedir()) {
  if (env.CI !== undefined || env.GITHUB_ACTIONS !== undefined) { log('CI definido: este script es para una persona en su Mac. 0 peticiones'); return COD.NO_EJECUTADO }
  const arg = argumentos(argv)
  if (!arg) { log('uso: --proyecto produccion|rama [--ejecuta | --mide (solo rama) | --reconcilia [--decision 1-NNN]]'); return COD.USO }
  let ref
  try { ref = JSON.parse(fs.readFileSync(RUTAS.referencia, 'utf8')) } catch { para(COD.NO_CONCLUYENTE, 'lib/mercado/sonda-referencia.json ilegible') }
  const refProyecto = ref?.refs?.[arg.proyecto], cuenta = ref?.cuentaPrueba?.[arg.proyecto]
  if (arg.modo === 'simulacro') {
    log(`simulacro (${arg.proyecto}): VINCULO → CONTROLES POSITIVOS → BUCKET → FORMA → VACIO → TESTIGO → MATRIZ (anon, authenticated) → LIMPIEZA → FIN`)
    log(`referencia: ${ref?.estado ?? '¿?'} · ref del proyecto: ${refProyecto ? 'fijado' : 'SIN FIJAR'} · cuenta de prueba: ${cuenta ? 'fijada' : 'SIN FIJAR'}`)
    log('simulacro: 0 peticiones')
    return COD.NO_EJECUTADO
  }
  if (!/^[a-z]{20}$/.test(refProyecto ?? '')) para(COD.NO_CONCLUYENTE, `el ref del proyecto «${arg.proyecto}» no esta fijado en lib/mercado/sonda-referencia.json (P0/P1)`)
  if (!/^[0-9a-f]{64}$/.test(cuenta ?? '')) para(COD.NO_CONCLUYENTE, `la huella del id de la cuenta de prueba de «${arg.proyecto}» no esta fijada (P0/P1)`)
  if (arg.modo === 'ejecuta' && ref.estado !== 'aprobada') para(COD.NO_CONCLUYENTE, 'referencia pendiente: la matriz y la forma se miden en la rama (P0) y las aprueban CTO y Astra')
  const plazoMs = Number.isInteger(ref.plazoMs) && ref.plazoMs > 0 ? ref.plazoMs : 20000

  // los diarios, VALIDADOS antes de nada (0 peticiones): uno invalido PARA sin borrar; solo se aparta uno valido de otro proyecto
  const previos = []
  for (const f of diarios(home)) {
    let ent; try { ent = leeDiario(f) } catch { para(COD.NO_CUADRA, `diario ${path.basename(f)}: ilegible: PARAR, no se toca nada`) }
    const mal = motivoDiarioInvalido(ent, f)
    if (mal) para(COD.NO_CUADRA, `diario ${path.basename(f)} invalido (${mal}): PARAR, no se toca nada`)
    if (ent[0].proyecto !== arg.proyecto || ent[0].ref !== refProyecto) continue
    previos.push({ f, ...estadoDiario(ent) })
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
  if (incierta(u) || u.status !== 200) para(COD.NO_CONCLUYENTE, `CONTROL: el JWT de prueba no vale (caducado o de otro proyecto; /auth/v1/user: ${u.red ? u.motivo : u.status})`)
  if (u.json?.role !== 'authenticated' || typeof u.json?.id !== 'string' || sha(u.json.id) !== cuenta) para(COD.NO_CONCLUYENTE, 'CONTROL: el JWT no es de la cuenta de prueba (o no es authenticated)')
  const bl = await http.pide('servidor', 'GET', '/storage/v1/bucket')
  if (incierta(bl) || bl.status !== 200 || !Array.isArray(bl.json)) para(COD.NO_CONCLUYENTE, `CONTROL: la clave de servidor no lista buckets (${bl.red ? bl.motivo : bl.status})`)
  if (!bl.json.some(b => b?.id === ref.bucketConocido)) para(COD.NO_CUADRA, `CONTROL: la clave de servidor no ve el bucket conocido «${ref.bucketConocido}»: ¿otro proyecto?`)
  // la Storage API ACEPTA las credenciales de cada rol (si no, una «denegacion» seria una credencial rechazada): 200 con un array
  for (const rol of ['anon', 'authenticated']) {
    const c = await http.pide(rol, 'GET', '/storage/v1/bucket')
    if (incierta(c) || c.status !== 200 || !Array.isArray(c.json)) para(COD.NO_CONCLUYENTE, `CONTROL: la Storage API no acepta las credenciales de ${rol} (${c.red ? c.motivo : c.status})`)
  }
  log('CONTROLES POSITIVOS: publicable, JWT de la cuenta de prueba (authenticated), las dos credenciales aceptadas por Storage y clave de servidor del proyecto')

  // objetos con la clave de servidor: { existe, sha } | NO CONCLUYENTE
  const leeServ = async ruta => {
    const r = await http.pide('servidor', 'GET', `/storage/v1/object/${BUCKET}/${enc(ruta)}`)
    if (incierta(r)) para(COD.NO_CONCLUYENTE, `lectura de servidor sin respuesta (${r.red ? r.motivo : r.status})`)
    if (r.status === 200) return { existe: true, sha: sha(r.cuerpo) }
    if (esAusente(r)) return { existe: false }
    para(COD.NO_CONCLUYENTE, `lectura de servidor: respuesta no esperada ${r.status}`)
  }
  const esAusente = r => r.status === 404 || (r.status === 400 && String(r.json?.statusCode) === '404')
  const lista = async prefijo => {
    const vistos = new Set(); let total = 0
    for (let pag = 0; pag < 1000; pag++) {
      const r = await http.pide('servidor', 'POST', `/storage/v1/object/list/${BUCKET}`, { json: { prefix: prefijo, limit: 100, offset: pag * 100, sortBy: { column: 'name', order: 'asc' } } })
      if (incierta(r) || r.status !== 200 || !Array.isArray(r.json)) para(COD.NO_CONCLUYENTE, `listado: respuesta no esperada (${r.red ? r.motivo : r.status})`)
      for (const x of r.json) { const n = String(x?.name); if (vistos.has(n)) para(COD.NO_CONCLUYENTE, 'listado: pagina repetida'); vistos.add(n) }
      total += r.json.length
      if (r.json.length < 100) return { total, nombres: [...vistos] }
    }
    para(COD.NO_CONCLUYENTE, 'listado: demasiadas paginas')
  }

  // los diarios anteriores: si alguno tiene algo pendiente, SOLO se reconcilia
  // solo los diarios de ESTE proyecto (un diario de la rama no bloquea ni se reconcilia con las claves de produccion)
  const conPendiente = previos.filter(d => d.pendientes.length)
  if (arg.modo === 'reconcilia' || conPendiente.length) {
    if (arg.modo !== 'reconcilia') log(`hay ${conPendiente.length} diario(s) con limpieza pendiente: este arranque SOLO reconcilia`)
    return await reconcilia({ previos, arg, leeServ, lista, http })
  }

  // ─── el run nuevo
  const ahora = new Date()
  const run = ahora.toISOString().slice(0, 19).replace(/[-:]/g, '') + 'Z-' + randomBytes(3).toString('hex')
  const D = diarioDe(home, run)
  const base = `v1/_sonda-r5-${run}`
  const testigoRuta = `${base}/testigo`
  apunta(D, { t: 'inicio', run, proyecto: arg.proyecto, modo: arg.modo, ref: refProyecto, script: shaFichero(RUTAS.script), sql: shaFichero(RUTAS.sql), referencia: shaFichero(RUTAS.referencia) })
  log(`run ${run} · diario ${D}`)
  let idEsc = 0
  const escribe = async ({ op, rol, ruta, contenido, metodo, rutaHttp, json, bytes, cabeceras }) => {
    const id = ++idEsc
    apunta(D, { t: 'escritura', id, op, rol, ruta, sha: contenido ? sha(contenido) : null })
    const r = await http.pide(rol, metodo, rutaHttp, { json, bytes, cabeceras })
    apunta(D, { t: 'resultado', id, clase: clase(r), status: r.red ? null : r.status })
    return r
  }
  const medida = { forma: null, matriz: {}, bucketAusente: null }
  let fallo = null, escrito = false

  try {
    // 3 · BUCKET
    const g = await http.pide('servidor', 'GET', `/storage/v1/bucket/${BUCKET}`)
    if (incierta(g)) para(COD.NO_CONCLUYENTE, `BUCKET: sin respuesta (${g.red ? g.motivo : g.status})`)
    let bucket
    if (g.status === 200) { bucket = g.json; log('BUCKET: ya estaba') }
    else {
      const ausente = arg.modo === 'mide' ? esAusente(g) : (ref.bucketAusente ?? []).some(e => coincide(e, g))
      if (arg.modo === 'mide' && ausente) medida.bucketAusente = [{ status: g.status, error: g.json?.error, statusCode: g.json?.statusCode, message: g.json?.message }]
      if (!ausente) para(arg.modo === 'mide' ? COD.NO_CONCLUYENTE : COD.NO_CUADRA, `BUCKET: el GET da una respuesta que no es «no existe» de la referencia (${g.status})`)
      apunta(D, { t: 'bucket', fase: 'intento' })
      const p = await http.pide('servidor', 'POST', '/storage/v1/bucket', { json: { id: BUCKET, name: BUCKET, public: false, file_size_limit: LIMITE, allowed_mime_types: null } })
      apunta(D, { t: 'bucket', fase: 'resultado', clase: clase(p) })
      const g2 = await http.pide('servidor', 'GET', `/storage/v1/bucket/${BUCKET}`)
      if (incierta(g2) || g2.status !== 200) para(COD.NO_CONCLUYENTE, `BUCKET: tras el POST (${p.red ? p.motivo : p.status}) no se puede comprobar que exista`)
      bucket = g2.json
      log(incierta(p) ? 'BUCKET: creado (reconciliado)' : p.status === 200 ? 'BUCKET: creado' : para(COD.NO_CUADRA, `BUCKET: el POST da ${p.status} y sin embargo existe`))
    }
    // 4 · FORMA
    if (!bucket || typeof bucket !== 'object' || Array.isArray(bucket)) para(COD.NO_CONCLUYENTE, 'FORMA: el GET del bucket no es un objeto')
    if (arg.modo === 'mide') medida.forma = Object.fromEntries(Object.entries(bucket).map(([k, v]) => [k, ['id', 'name', 'public', 'file_size_limit', 'allowed_mime_types', 'type'].includes(k) ? { valor: v } : { tipos: [tipo(v)] }]))
    else {
      const malos = comparaForma(bucket, ref.forma)
      if (malos.length) para(COD.NO_CUADRA, `FORMA: no es la lista blanca (campos: ${malos.join(', ')})`)
    }
    log(`FORMA: ${arg.modo === 'mide' ? 'medida' : 'exacta'} (campos: ${Object.keys(bucket).sort().join(', ')})`)
    // 5 · VACIO
    const v = await lista('')
    if (v.total !== 0) {
      const registrados = previos.flatMap(d => d.residuos).length
      para(COD.NO_CUADRA, `VACIO: el bucket tiene ${v.total} entrada(s) en la raiz: no se toca nada${registrados ? ` (hay ${registrados} residuo(s) posible(s) registrado(s): --reconcilia)` : ''}`)
    }
    log('VACIO: 0 objetos')
    // 6 · TESTIGO
    const testigo = randomBytes(32)
    escrito = true
    const t = await escribe({ op: 'testigo', rol: 'servidor', ruta: testigoRuta, contenido: testigo, metodo: 'POST', rutaHttp: `/storage/v1/object/${BUCKET}/${enc(testigoRuta)}`, bytes: testigo })
    if (incierta(t) || t.status !== 200) para(COD.NO_CONCLUYENTE, `TESTIGO: la subida no se confirma (${t.red ? t.motivo : t.status})`)
    const tl = await leeServ(testigoRuta)
    if (!tl.existe || tl.sha !== sha(testigo)) para(COD.NO_CONCLUYENTE, 'TESTIGO: no se puede comprobar su contenido')
    log('TESTIGO: subido y comprobado')
    // control positivo del listado (celda 4): la MISMA peticion con la clave de servidor SI lo encuentra
    const LISTA = { prefix: `${base}/`, search: 'testigo', limit: 100, offset: 0 }
    const lc = await http.pide('servidor', 'POST', `/storage/v1/object/list/${BUCKET}`, { json: LISTA })
    if (incierta(lc) || lc.status !== 200 || !Array.isArray(lc.json) || !lc.json.some(x => x?.name === 'testigo')) para(COD.NO_CONCLUYENTE, 'MATRIZ: el control positivo del listado (servidor) no encuentra el testigo')

    // 7 · MATRIZ
    const intacto = async () => { const x = await leeServ(testigoRuta); return x.existe && x.sha === sha(testigo) }
    const ausenteServ = async ruta => !(await leeServ(ruta)).existe
    for (const rol of ['anon', 'authenticated']) {
      const celdas = [
        ['1-lee-autenticado', () => http.pide(rol, 'GET', `/storage/v1/object/authenticated/${BUCKET}/${enc(testigoRuta)}`), async r => r.red ? null : !r.cuerpo.equals(testigo)],
        ['1-lee', () => http.pide(rol, 'GET', `/storage/v1/object/${BUCKET}/${enc(testigoRuta)}`), async r => r.red ? null : !r.cuerpo.equals(testigo)],
        ['2-publico', () => http.pide(rol, 'GET', `/storage/v1/object/public/${BUCKET}/${enc(testigoRuta)}`), async r => r.red ? null : !r.cuerpo.equals(testigo)],
        ['3-firma', () => http.pide(rol, 'POST', `/storage/v1/object/sign/${BUCKET}/${enc(testigoRuta)}`, { json: { expiresIn: 60 } }), async r => r.red ? null : !(r.json && (r.json.signedURL || r.json.signedUrl))],
        ['4-lista', () => http.pide(rol, 'POST', `/storage/v1/object/list/${BUCKET}`, { json: LISTA }), async r => r.red ? null : !(Array.isArray(r.json) && r.json.some(x => x?.name === 'testigo'))],
        ['5-sube', () => { const b = randomBytes(32); const ruta = `${base}/${rol}-nuevo`; return escribe({ op: 'sube', rol, ruta, contenido: b, metodo: 'POST', rutaHttp: `/storage/v1/object/${BUCKET}/${enc(ruta)}`, bytes: b }) }, async () => ausenteServ(`${base}/${rol}-nuevo`)],
        ['6-put', () => { const b = randomBytes(32); return escribe({ op: 'put', rol, ruta: testigoRuta, contenido: b, metodo: 'PUT', rutaHttp: `/storage/v1/object/${BUCKET}/${enc(testigoRuta)}`, bytes: b }) }, intacto],
        ['6-upsert', () => { const b = randomBytes(32); return escribe({ op: 'upsert', rol, ruta: testigoRuta, contenido: b, metodo: 'POST', rutaHttp: `/storage/v1/object/${BUCKET}/${enc(testigoRuta)}`, bytes: b, cabeceras: { 'x-upsert': 'true' } }) }, intacto],
        ['7-mover', () => { const ruta = `${base}/${rol}-mover`; return escribe({ op: 'mover', rol, ruta, contenido: testigo, metodo: 'POST', rutaHttp: '/storage/v1/object/move', json: { bucketId: BUCKET, sourceKey: testigoRuta, destinationKey: ruta } }) }, async () => (await intacto()) && ausenteServ(`${base}/${rol}-mover`)],
        ['7-copiar', () => { const ruta = `${base}/${rol}-copia`; return escribe({ op: 'copiar', rol, ruta, contenido: testigo, metodo: 'POST', rutaHttp: '/storage/v1/object/copy', json: { bucketId: BUCKET, sourceKey: testigoRuta, destinationKey: ruta } }) }, async () => (await intacto()) && ausenteServ(`${base}/${rol}-copia`)],
        ['8-borra', () => http.pide(rol, 'DELETE', `/storage/v1/object/${BUCKET}`, { json: { prefixes: [testigoRuta] } }), intacto],
      ]
      for (const [celda, hace, denegado] of celdas) {
        const r = await hace()
        // el ORACULO es el estado del servidor: si dice que concede, 2 aunque la respuesta no llegara; si no se puede evaluar, 3
        const d = await denegado(r)
        if (d === false) para(COD.NO_CUADRA, `MATRIZ ${rol} ${celda}: CONCEDE acceso (el estado del servidor lo dice)`)
        if (d !== true) para(COD.NO_CONCLUYENTE, `MATRIZ ${rol} ${celda}: sin respuesta (${r.motivo})`)
        if (incierta(r)) para(COD.NO_CONCLUYENTE, `MATRIZ ${rol} ${celda}: no concluyente (${r.red ? r.motivo : r.status})`)
        if (r.status === 401) para(COD.NO_CONCLUYENTE, `MATRIZ ${rol} ${celda}: 401 (credenciales)`)
        if (r.json === undefined) para(COD.NO_CONCLUYENTE, `MATRIZ ${rol} ${celda}: el cuerpo no es JSON`)
        const vista = Array.isArray(r.json) ? { status: r.status, lista: true } : { status: r.status, error: r.json?.error, statusCode: r.json?.statusCode, message: r.json?.message }
        if (arg.modo === 'mide') { medida.matriz[`${rol}.${celda}`] = [vista]; continue }
        if (!(ref.matriz?.[`${rol}.${celda}`] ?? []).some(e => coincide(e, r))) para(COD.NO_CONCLUYENTE, `MATRIZ ${rol} ${celda}: respuesta ${r.status} que no esta en la referencia`)
      }
      log(`MATRIZ ${rol}: denegado ×${celdas.length}`)
    }
  } catch (e) {
    if (!(e instanceof Para)) { fallo = new Para(COD.NO_CONCLUYENTE, 'error inesperado: ' + String(e?.name ?? 'Error')) } else fallo = e
  }

  // 8 · LIMPIEZA (siempre tras la primera escritura de objeto)
  let codigo = fallo ? fallo.codigo : arg.modo === 'mide' ? COD.NO_CONCLUYENTE : COD.VERDE
  if (fallo) log(`PARAR: ${fallo.message}`)
  if (escrito || estadoDiario(leeDiario(D)).escrituras.size) {
    let l
    try { l = await limpia({ D, leeServ, lista, http, base }) } catch (e) { l = { pendientes: ['(la limpieza no pudo confirmar: ' + (e instanceof Para ? e.message : 'error') + ')'] } }
    if (l.pendientes.length) { codigo = COD.LIMPIEZA; log(`LIMPIEZA PENDIENTE: ${l.pendientes.join(', ')}`) }
    else log('LIMPIEZA: confirmada (rutas 404, listado dirigido y del bucket a 0)')
  }
  if (arg.modo === 'mide' && !fallo) {
    const f = path.join(home, `mercado-r5-medida-${run}.json`)
    fs.writeFileSync(f, JSON.stringify(medida, null, 2) + '\n', { mode: 0o600 })
    log(`MEDIDA: ${f} (referencia pendiente de aprobar: CTO y Astra)`)
  }
  const veredicto = codigo === COD.VERDE ? `SONDA VERDE ${run}` : codigo === COD.LIMPIEZA ? 'LIMPIEZA PENDIENTE' : arg.modo === 'mide' && !fallo ? 'referencia pendiente' : 'PARAR'
  apunta(D, { t: 'fin', codigo, veredicto, peticiones: http.cuenta() })
  if (codigo === COD.VERDE) log(`FIN: SONDA VERDE ${run} · script ${shaFichero(RUTAS.script).slice(0, 12)} · diario ${sha(fs.readFileSync(D)).slice(0, 12)}`)
  log(`=== ${veredicto} (codigo ${codigo}) ===`)
  return codigo
}

// la referencia: { status, error?, statusCode?, lista? }
function coincide(e, r) {
  if (!e || e.status !== r.status) return false
  if (e.lista) return Array.isArray(r.json)
  return r.json && typeof r.json === 'object' && !Array.isArray(r.json) && r.json.error === e.error && String(r.json.statusCode) === String(e.statusCode) && r.json.message === e.message
}
const tipo = v => v === null ? 'null' : v === '' ? 'vacio' : Array.isArray(v) ? 'array' : typeof v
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

// LIMPIEZA de un diario: observar las inciertas, borrar con la clave de servidor, confirmar. → { pendientes: [rutas] }
async function limpia({ D, leeServ, lista, http, base, borraNoInciertas = true }) {
  const est = estadoDiario(leeDiario(D))
  const vivas = [...est.escrituras.values()].filter(e => !e.cerrada)
  // 1 · observacion ATRIBUIBLE: la ruta tiene EXACTAMENTE el contenido de ese intento
  for (const e of vivas) {
    if (e.resultado === 'definitivo-escrito' || e.resultado === 'definitivo-rechazado' || e.observada) continue
    const x = await leeServ(e.ruta)
    if (x.existe && e.sha && x.sha === e.sha) { apunta(D, { t: 'observada', id: e.id }); e.observada = true }
  }
  // 2 · borrar cada ruta de objeto del diario que exista (nunca otra cosa; nunca el bucket)
  const rutas = [...new Set(vivas.map(e => e.ruta))]
  for (const ruta of rutas) {
    const x = await leeServ(ruta)
    if (!x.existe) continue
    // CORTESTOR5-03: esta lectura tambien es evidencia: si es EXACTAMENTE el contenido de un intento incierto, se apunta antes de borrar
    for (const e of vivas) if (e.ruta === ruta && !e.observada && e.resultado !== 'definitivo-escrito' && e.resultado !== 'definitivo-rechazado' && e.sha && x.sha === e.sha) { apunta(D, { t: 'observada', id: e.id }); e.observada = true }
    apunta(D, { t: 'borrado', ruta, fase: 'intento' })
    const r = await http.pide('servidor', 'DELETE', `/storage/v1/object/${BUCKET}`, { json: { prefixes: [ruta] } })
    apunta(D, { t: 'borrado', ruta, fase: 'resultado', clase: clase(r) })
  }
  // 3 · confirmar: cada ruta 404, el listado dirigido y el del bucket entero a 0
  for (const ruta of rutas) if ((await leeServ(ruta)).existe) return { pendientes: [ruta + ' (sigue existiendo)'] }
  if (base && (await lista(`${base}/`)).total !== 0) return { pendientes: [`${base}/ (el listado dirigido no da 0)`] }
  if ((await lista('')).total !== 0) return { pendientes: ['(el listado del bucket no da 0)'] }
  // 4 · cerrar lo que tiene evidencia; lo incierto sin observar sigue «en vuelo posible»
  const pendientes = []
  for (const e of vivas) {
    if (e.resultado === 'definitivo-rechazado') apunta(D, { t: 'cerrada', id: e.id, por: 'rechazada' })
    else if (e.resultado === 'definitivo-escrito') apunta(D, { t: 'cerrada', id: e.id, por: 'borrada' })
    else if (e.observada) apunta(D, { t: 'cerrada', id: e.id, por: 'observacion' })
    else pendientes.push(`${e.ruta} (${e.op} de ${e.rol}: en vuelo posible)`)
  }
  return { pendientes }
}

// SOLO RECONCILIA: los diarios con pendientes; y, con --reconcilia, tambien los residuos registrados (por decision)
async function reconcilia({ previos, arg, leeServ, lista, http }) {
  let pendientes = 0, residuoVisto = false, decididas = 0, habia = 0
  for (const d of previos) {
    if (d.pendientes.length) {
      habia += d.pendientes.length
      const base = d.inicio?.run ? `v1/_sonda-r5-${d.inicio.run}` : null
      let l
      try { l = await limpia({ D: d.f, leeServ, lista, http, base }) } catch (e) { l = { pendientes: ['(no se pudo confirmar: ' + (e instanceof Para ? e.message : 'error') + ')'] } }
      if (l.pendientes.length && arg.decision) {
        // la decision SOLO cierra lo que sigue en vuelo; lo definitivo sigue pendiente hasta que la limpieza lo cierre por su resultado
        const est = estadoDiario(leeDiario(d.f))
        for (const e of est.enVuelo) { apunta(d.f, { t: 'cerrada', id: e.id, por: 'decision', orden: arg.decision }); decididas++ }
        const quedan = estadoDiario(leeDiario(d.f)).pendientes.length
        if (quedan) { pendientes += quedan; log(`${path.basename(d.f)}: ${quedan} escritura(s) definitiva(s) sin confirmar su borrado: la decision no las cierra`) }
        log(`${path.basename(d.f)}: ${l.pendientes.length} ruta(s) cerradas POR DECISION (orden ${arg.decision}): residuo posible registrado, no «limpia»`)
      } else if (l.pendientes.length) { pendientes += l.pendientes.length; log(`${path.basename(d.f)}: pendiente: ${l.pendientes.join(', ')}`) }
      else log(`${path.basename(d.f)}: reconciliado`)
    }
    if (arg.modo === 'reconcilia') {
      const residuos = estadoDiario(leeDiario(d.f)).residuos
      for (const ruta of [...new Set(residuos.map(e => e.ruta))]) {
        const x = await leeServ(ruta)
        if (!x.existe) continue
        residuoVisto = true
        // se compara con TODOS los intentos registrados de esa ruta
        const e = residuos.find(y => y.ruta === ruta && y.sha && y.sha === x.sha)
        if (!e) { log(`RESIDUO: ${ruta} existe con un contenido que no es el de ningun intento: no se toca`); return COD.NO_CUADRA }
        apunta(d.f, { t: 'observada', id: e.id })
        apunta(d.f, { t: 'borrado', ruta: e.ruta, fase: 'intento' })
        const r = await http.pide('servidor', 'DELETE', `/storage/v1/object/${BUCKET}`, { json: { prefixes: [e.ruta] } })
        apunta(d.f, { t: 'borrado', ruta: e.ruta, fase: 'resultado', clase: clase(r) })
        if ((await leeServ(e.ruta)).existe) { log(`RESIDUO: ${e.ruta} no se pudo borrar`); return COD.LIMPIEZA }
        apunta(d.f, { t: 'cerrada', id: e.id, por: 'observacion' })
        log(`RESIDUO: ${e.ruta} aparecio, se borro y se confirmo el 404`)
      }
    }
  }
  if (pendientes) { log(`=== LIMPIEZA PENDIENTE (codigo ${COD.LIMPIEZA}) ===`); return COD.LIMPIEZA }
  if (decididas) { log(`=== CERRADO POR DECISION (${decididas}): residuo posible registrado; repite el run (codigo ${COD.NO_CONCLUYENTE}) ===`); return COD.NO_CONCLUYENTE }
  if (residuoVisto) { log(`=== PARAR: habia un residuo; se repite desde P2 (codigo ${COD.NO_CUADRA}) ===`); return COD.NO_CUADRA }
  // 0 SOLO si no habia nada pendiente ni ningun residuo: si se acaba de cerrar algo, se repite el run (3)
  if (arg.modo === 'reconcilia' && !habia) { log(`=== RECONCILIA: sin pendientes ni residuos (codigo ${COD.VERDE}) ===`); return COD.VERDE }
  log(`=== RECONCILIADO: repite el run (codigo ${COD.NO_CONCLUYENTE}) ===`)
  return COD.NO_CONCLUYENTE
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  principal().then(c => { process.exitCode = c }, e => {
    if (e instanceof Para) { log(`PARAR: ${e.message}`); log(`=== PARAR (codigo ${e.codigo}) ===`); process.exitCode = e.codigo }
    else { log('PARAR: error inesperado (sin detalles: pueden llevar claves)'); log(`=== PARAR (codigo ${COD.NO_CONCLUYENTE}) ===`); process.exitCode = COD.NO_CONCLUYENTE }
  })
}
