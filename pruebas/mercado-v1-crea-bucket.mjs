/**
 * MERCADO V1 · LA SONDA (scripts/mercado-v1-crea-bucket.mjs) Y LA PUERTA (scripts/mercado-v1-puerta.mjs), contrato r5 del
 * corte-storage, ronda 4 (revisiones-suite/2026-11-14-corte-storage-r5-contrato-r4.md, § 2, § 3, § 4 P7 y § 7).
 *
 * Montaje: un repo TEMPORAL con COPIAS byte a byte de los dos scripts y de lo que importan, y una
 * lib/mercado/sonda-referencia.json DE ENSAYO (aprobada, refs y cuenta inventados, plazo 300 ms); un HOME temporal con su
 * ~/.publicador.env (600) y claves INVENTADAS; el doble de pruebas/storage-api-falsa.mjs en un SOCKET UNIX; y el script
 * en un proceso HIJO con pruebas/solo-socket.mjs (su fetch va al socket; el resto de la red, cortado). Sin Supabase.
 */
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createHash, randomBytes } from 'node:crypto'
import { titulo, ver, oraculo, fin, REPO } from './lib.mjs'
import { creaDoble, sirve } from './storage-api-falsa.mjs'
import { huellaDe } from '../lib/mercado/catalogo-r5.mjs'

const sha = b => createHash('sha256').update(b).digest('hex')
const hex = n => randomBytes(n).toString('hex')
const REF_P = 'pruebaproduccionabcd', REF_R = 'pruebaramaabcdefghij', OTRO = 'otroproyectoabcdefgh'
const CUENTA = 'cuenta-prueba-0001', EMAIL = 'prueba-' + hex(4) + '@ejemplo.test', PASSWORD = 'contrasena-' + hex(8)
const CLAVES = { servidor: 'sb_secret_' + hex(16), publicable: 'sb_publishable_' + hex(16) }
const jwtDe = (ref, sub = CUENTA) => [{ alg: 'HS256' }, { iss: `https://${ref}.supabase.co/auth/v1`, role: 'authenticated', sub }, 'firma'].map(x => typeof x === 'string' ? Buffer.from(x).toString('base64url') : Buffer.from(JSON.stringify(x)).toString('base64url')).join('.')
const DEN = { status: 400, error: 'not_found', statusCode: '404', message: 'Object not found' }, ESC = { status: 400, error: 'Unauthorized', statusCode: '403', message: 'new row violates row-level security policy' }, LISTA = { status: 200, lista: true }
const CELDAS = { '1-lee-autenticado': ['lee-autenticado', DEN], '1-lee': ['lee', DEN], '2-publico': ['publico', DEN], '3-firma': ['firma', DEN], '4-lista': ['lista', LISTA], '5-sube': ['sube', ESC], '6-put': ['put', ESC], '6-upsert': ['upsert', ESC], '7-mover': ['mover', DEN], '7-copiar': ['copiar', DEN], '8-borra': ['borra', LISTA] }
const REF = {
  estado: 'aprobada', refs: { produccion: REF_P, rama: REF_R }, cuentaPrueba: { produccion: sha(CUENTA), rama: sha(CUENTA) }, bucketConocido: 'forex-data', plazoMs: 300,
  bucketAusente: [{ status: 400, error: 'Bucket not found', statusCode: '404', message: 'Bucket not found' }],
  forma: { id: { valor: 'mercado' }, name: { valor: 'mercado' }, public: { valor: false }, type: { valor: 'STANDARD' }, file_size_limit: { valor: 5242880 }, allowed_mime_types: { valor: null }, owner: { tipos: ['null', 'vacio'] }, created_at: { tipos: ['string'] }, updated_at: { tipos: ['string'] } },
  matriz: Object.fromEntries(['anon', 'authenticated'].flatMap(r => Object.entries(CELDAS).map(([c, [, e]]) => [`${r}.${c}`, [e]]))),
}
const COPIAS = ['scripts/mercado-v1-crea-bucket.mjs', 'scripts/mercado-v1-puerta.mjs', 'lib/mercado/claves-publicador.mjs', 'lib/mercado/catalogo-r5.mjs', 'lib/claveServidor.cjs', 'sql/mercado-r5-catalogo.sql']
const salidas = []
const H64 = x => sha(String(x))
const INI = run => ({ t: 'inicio', run, proyecto: 'produccion', modo: 'ejecuta', ref: REF_P, script: H64('s'), sql: H64('q'), referencia: H64('r'), hora: '2020-01-01T00:00:00.000Z' })
// un diario VALIDO de otro run (por defecto, de produccion, con una subida incierta pendiente) en el HOME
function diarioValido(home, run, { proyecto = 'produccion', ref = REF_P, extra = [] } = {}) {
  const f = path.join(home, `mercado-r5-${run}.jsonl`)
  fs.writeFileSync(f, [{ ...INI(run), proyecto, ref }, { t: 'escritura', id: 1, op: 'sube', rol: 'anon', ruta: `v1/_sonda-r5-${run}/anon-nuevo`, sha: H64('ficticio') }, { t: 'resultado', id: 1, clase: 'incierto' }, ...extra].map(x => JSON.stringify(x)).join('\n') + '\n')
  return f
}

// un montaje: repo y HOME temporales, el doble en su socket. → { corre, doble, home, repo, cierra }
async function montaje({ esc = {}, ref = {}, url = `https://${REF_P}.supabase.co`, jwt = jwtDe(REF_P), env = {}, muta = null, cuentaEnv = true } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cb-'))
  const repo = path.join(dir, 'r'), home = path.join(dir, 'h')
  // PRUEBA_FUENTE=<raiz de otro arbol>: los mismos casos contra otros scripts (la contraprueba sobre 7e90e6e; nunca en la tanda)
  const FUENTE = process.env.PRUEBA_FUENTE || REPO
  for (const f of COPIAS) { fs.mkdirSync(path.join(repo, path.dirname(f)), { recursive: true }); fs.copyFileSync(path.join(FUENTE, f), path.join(repo, f)) }
  fs.writeFileSync(path.join(repo, 'lib/mercado/sonda-referencia.json'), JSON.stringify({ ...REF, ...ref }, null, 2))
  if (muta) { const f = path.join(repo, muta.f), t = fs.readFileSync(f, 'utf8'), n = t.replace(muta.de, muta.a); if (n === t) throw new Error('el mutante no aplica: ' + muta.nombre); fs.writeFileSync(f, n) }
  fs.mkdirSync(home)
  // la cuenta de prueba: email y contraseña (CORTESTOR5-02: el script inicia sesion; ningun JWT guardado). Con PRUEBA_FUENTE (la
  // contraprueba sobre el ancla anterior, que aun leia un JWT guardado) se escribe tambien MERCADO_SONDA_JWT
  fs.writeFileSync(path.join(home, '.publicador.env'), `NEXT_PUBLIC_SUPABASE_URL=${url}\nSUPABASE_SECRET_KEY=${CLAVES.servidor}\nSUPABASE_PUBLISHABLE_KEY=${CLAVES.publicable}\n` + (cuentaEnv ? `MERCADO_SONDA_EMAIL=${EMAIL}\nMERCADO_SONDA_PASSWORD=${PASSWORD}\n` : '') + (process.env.PRUEBA_FUENTE ? `MERCADO_SONDA_JWT=${jwt}\n` : ''), { mode: 0o600 })
  const socket = path.join(dir, 's')
  const doble = creaDoble({ claves: { ...CLAVES, jwt }, ...esc, cuenta: { id: CUENTA, email: EMAIL, password: PASSWORD, ...(esc.cuenta ?? {}) } })
  const srv = await sirve(doble, socket)
  const corre = (args, extra = {}, script = 'scripts/mercado-v1-crea-bucket.mjs') => new Promise(ok => {
    const h = spawn(process.execPath, ['--import', path.join(REPO, 'pruebas/solo-socket.mjs'), path.join(repo, script), ...args],
      { env: { PATH: process.env.PATH, HOME: home, PRUEBA_SOCKET: socket, ...env, ...extra }, stdio: ['ignore', 'pipe', 'pipe'] })
    let s = ''
    h.stdout.on('data', x => { s += x }); h.stderr.on('data', x => { s += x })
    h.on('close', c => { salidas.push(s); ok({ codigo: c, salida: s }) })
  })
  const puerta = (...a) => corre(a, {}, 'scripts/mercado-v1-puerta.mjs')
  return { corre, puerta, doble, home, repo, dir, cierra: async () => { await srv.cierra(); fs.rmSync(dir, { recursive: true, force: true }) } }
}
const EJ = ['--proyecto', 'produccion', '--ejecuta']
const diariosDe = home => fs.readdirSync(home).filter(n => /^mercado-r5-.*\.jsonl$/.test(n)).sort().map(n => path.join(home, n))
const lineas = f => fs.readFileSync(f, 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l))
const ultimaLinea = s => s.trim().split('\n').at(-1)
const sinObjetos = d => d.estado.objetos.size === 0

// ───────────────────────── uso, CI, simulacro, referencia pendiente
titulo('uso, CI, simulacro y referencia pendiente: 0 peticiones')
{
  const m = await montaje()
  for (const a of [['--proyecto', 'produccion', '--otro'], ['--ejecuta'], ['--proyecto', 'produccion', '--mide'], ['--proyecto', 'produccion', '--ejecuta', '--ejecuta'], ['--proyecto', 'produccion', '--ejecuta', '--decision', '1-001'], ['--proyecto', 'produccion', '--reconcilia', '--decision', 'x']]) {
    const r = await m.corre(a)
    oraculo(`CB-USO ${a.join(' ')}`, 'codigo 4', r.codigo === 4, ultimaLinea(r.salida))
  }
  const ci = await m.corre(EJ, { CI: '1' })
  oraculo('CB-CI', 'con CI definido: codigo 1', ci.codigo === 1)
  const s = await m.corre(['--proyecto', 'produccion'])
  oraculo('CB-SIMULACRO', 'sin --ejecuta: «simulacro: 0 peticiones», codigo 1', s.codigo === 1 && /simulacro: 0 peticiones/.test(s.salida))
  ver('ninguna de las anteriores hizo una sola peticion', m.doble.peticiones.length === 0, m.doble.peticiones.length)
  await m.cierra()
  const p = await montaje({ ref: { estado: 'pendiente' } })
  const r = await p.corre(EJ)
  oraculo('CB-REF-PENDIENTE', 'referencia pendiente: --ejecuta da 3 y 0 peticiones', r.codigo === 3 && /referencia pendiente/.test(r.salida) && p.doble.peticiones.length === 0, ultimaLinea(r.salida))
  await p.cierra()
  const q = await montaje({ ref: { refs: { produccion: null, rama: REF_R } } })
  const r2 = await q.corre(EJ)
  oraculo('CB-REF-SIN-FIJAR', 'ref de produccion sin fijar: 3 y 0 peticiones', r2.codigo === 3 && q.doble.peticiones.length === 0, ultimaLinea(r2.salida))
  await q.cierra()
}

// ───────────────────────── el run verde
titulo('el run verde')
const VERDE = await montaje()
{
  const r = await VERDE.corre(EJ)
  oraculo('CB-VERDE', 'SONDA VERDE, codigo 0; el bucket creado una vez y vacio al acabar', r.codigo === 0 && /SONDA VERDE/.test(r.salida) && VERDE.doble.cuenta('servidor.bucket.post') === 1 && sinObjetos(VERDE.doble), ultimaLinea(r.salida))
  ver('la forma del POST es exactamente la del contrato', (() => { const p = VERDE.doble.peticiones.find(x => x.clave === 'servidor.bucket.post'); return p && p.cuerpo === JSON.stringify({ id: 'mercado', name: 'mercado', public: false, file_size_limit: 5242880, allowed_mime_types: null }) })())
  ver('cada celda de la matriz se pidio por los dos roles (lee-autenticado/lee/publico: una vez cada una)', Object.values(CELDAS).every(([op]) => VERDE.doble.cuenta(`anon.${op}`) === 1 && VERDE.doble.cuenta(`authenticated.${op}`) === 1), Object.values(CELDAS).map(([op]) => `${op}:${VERDE.doble.cuenta(`anon.${op}`)}/${VERDE.doble.cuenta(`authenticated.${op}`)}`).join(' '))
  ver('nunca se borra un bucket (ningun DELETE de /bucket)', !VERDE.doble.peticiones.some(p => p.metodo === 'DELETE' && /\/bucket/.test(p.ruta)))
}

// ───────────────────────── vinculo y controles
titulo('VINCULO y CONTROLES POSITIVOS')
for (const [id, desc, o, codigo] of [
  ['CB-VINCULO-URL', 'la URL de otro proyecto → 2, 0 peticiones', { url: `https://${OTRO}.supabase.co` }, 2],
  ['CB-VINCULO-ISS', 'el login devuelve un JWT de otro proyecto (iss) → 2, sin ninguna peticion mas que el login', { jwt: jwtDe(OTRO) }, 2],
]) { const m = await montaje(o); const r = await m.corre(EJ); oraculo(id, desc, r.codigo === codigo && m.doble.peticiones.every(p => p.clave === 'anon.token') && m.doble.peticiones.length <= 1, ultimaLinea(r.salida)); await m.cierra() }
titulo('LOGIN de la cuenta de prueba (CORTESTOR5-02): el JWT solo en memoria')
{
  const m = await montaje({ esc: { cuenta: { password: 'otra' } } })
  const r = await m.corre(EJ)
  oraculo('CB-LOGIN-MAL', 'contraseña equivocada → 3, sin ninguna peticion de Storage', r.codigo === 3 && /LOGIN/.test(r.salida) && m.doble.peticiones.every(p => p.clave === 'anon.token'), ultimaLinea(r.salida))
  await m.cierra()
  const n = await montaje({ cuentaEnv: false })
  const rn = await n.corre(EJ)
  oraculo('CB-LOGIN-SIN-CUENTA', 'sin MERCADO_SONDA_EMAIL/PASSWORD → 3 y 0 peticiones (un JWT guardado no sirve de nada)', rn.codigo === 3 && /falta MERCADO_SONDA_EMAIL/.test(rn.salida) && n.doble.peticiones.length === 0, ultimaLinea(rn.salida))
  await n.cierra()
  const v = await montaje()
  const rv = await v.corre(EJ)
  const p = v.doble.peticiones.find(x => x.clave === 'anon.token')
  oraculo('CB-LOGIN-VERDE', 'sin JWT guardado: inicia sesion UNA vez (grant_type=password) y llega a SONDA VERDE; ningun fichero del HOME lleva el JWT', rv.codigo === 0 && v.doble.cuenta('anon.token') === 1 && p && !fs.readdirSync(v.home).some(n => fs.readFileSync(path.join(v.home, n), 'utf8').includes(jwtDe(REF_P).split('.')[1])), ultimaLinea(rv.salida))
  await v.cierra()
}
for (const [id, desc, esc, codigo] of [
  ['CB-JWT-CADUCADO', 'JWT caducado → 3', { jwtCaducado: true }, 3],
  ['CB-OTRA-CUENTA', 'el JWT es de otra cuenta → 3', { cuenta: { id: 'otra-cuenta' } }, 3],
  ['CB-CLAVE-OTRO-PROYECTO', 'la clave de servidor no ve forex-data → 2', { forzar: { 'servidor.buckets': { status: 200, body: [] } } }, 2],
]) { const m = await montaje({ esc }); const r = await m.corre(EJ); oraculo(id, desc, r.codigo === codigo && m.doble.cuenta('servidor.bucket.post') === 0, ultimaLinea(r.salida)); await m.cierra() }

// ───────────────────────── bucket, forma, vacio
titulo('BUCKET, FORMA y VACIO')
{
  const m = await montaje({ esc: { bucket: { id: 'mercado', name: 'mercado', owner: null, public: false, type: 'STANDARD', file_size_limit: 5242880, allowed_mime_types: null, created_at: 'x', updated_at: 'x' }, objetos: { 'v1/actual.json': 'ajeno' } } })
  const r = await m.corre(EJ)
  oraculo('CB-NO-VACIO', 'el bucket ya tiene objetos → 2, sin tocarlos ni escribir nada', r.codigo === 2 && m.doble.estado.objetos.get('v1/actual.json')?.toString() === 'ajeno' && !m.doble.peticiones.some(p => p.clave === 'servidor.borra' || p.clave === 'servidor.sube'), ultimaLinea(r.salida))
  await m.cierra()
  const b = await montaje({ esc: { bucket: { id: 'mercado', name: 'mercado', owner: null, public: false, type: 'STANDARD', file_size_limit: 5242880, allowed_mime_types: null, created_at: 'x', updated_at: 'x' } } })
  const rb = await b.corre(EJ)
  oraculo('CB-YA-ESTABA', 'el bucket ya estaba, con la forma exacta y vacio → «ya estaba» y verde, sin POST', rb.codigo === 0 && /ya estaba/.test(rb.salida) && b.doble.cuenta('servidor.bucket.post') === 0, ultimaLinea(rb.salida))
  await b.cierra()
}
for (const [id, desc, esc] of [
  ['CB-FORMA-EXTRA', 'un campo desconocido (versioning_status) → 2', { formaExtra: { versioning_status: 'DISABLED' } }],
  ['CB-FORMA-AUSENTE', 'owner ausente (ausente ≠ null) → 2', { formaQuita: ['owner'] }],
  ['CB-FORMA-TIPO', 'file_size_limit como texto → 2', { formaExtra: { file_size_limit: '5242880' } }],
  ['CB-FORMA-PUBLICO', 'public true → 2', { formaExtra: { public: true } }],
]) { const m = await montaje({ esc }); const r = await m.corre(EJ); oraculo(id, desc, r.codigo === 2 && /FORMA: no es la lista blanca/.test(r.salida) && !/DISABLED/.test(r.salida), ultimaLinea(r.salida)); await m.cierra() }

// ───────────────────────── la matriz: cada celda concediendo → 2
titulo('MATRIZ: cada celda que concede acceso → 2, y la limpieza deja el bucket vacio')
for (const rol of ['anon', 'authenticated']) for (const [celda, [op]] of Object.entries(CELDAS)) {
  const m = await montaje({ esc: { permite: { [rol]: [op] } } })
  const r = await m.corre(EJ)
  oraculo(`CB-CONCEDE ${rol} ${celda}`, 'codigo 2 y el bucket vacio', r.codigo === 2 && /CONCEDE/.test(r.salida) && sinObjetos(m.doble), ultimaLinea(r.salida))
  await m.cierra()
}
for (const [id, desc, forzar] of [
  ['CB-429', 'un 429 en una celda → 3', { 'anon.lee': { status: 429, body: { error: 'x' } } }],
  ['CB-5XX', 'un 503 en una celda → 3', { 'authenticated.firma': { status: 503, body: {} } }],
  ['CB-401', 'un 401 en una celda → 3', { 'anon.publico': { status: 401, body: { error: 'Unauthorized', statusCode: '401' } } }],
  ['CB-FUERA-REFERENCIA', 'una denegacion que no esta en la referencia → 3', { 'authenticated.lista': { status: 403, body: { error: 'otro', statusCode: '403' } } }],
  ['CB-MESSAGE', 'la misma forma de denegacion con otro message (una firma rechazada) → 3', { 'authenticated.lee': { status: 400, body: { statusCode: '404', error: 'not_found', message: 'invalid signature' } } }],
  ['CB-STORAGE-CREDENCIAL', 'Storage no acepta el JWT de prueba (control positivo por rol) → 3, sin matriz', { 'authenticated.buckets': { status: 400, body: { statusCode: '403', error: 'Unauthorized', message: 'invalid signature' } } }],
]) { const m = await montaje({ esc: { forzar } }); const r = await m.corre(EJ); oraculo(id, desc, r.codigo === 3 && sinObjetos(m.doble), ultimaLinea(r.salida)); await m.cierra() }

// ───────────────────────── escrituras inciertas
titulo('ESCRITURAS INCIERTAS (C2-02, C3-02): nada se cierra por ausencia')
{
  const m = await montaje({ esc: { forzar: { 'servidor.bucket.post': 'aplica-y-corta' } } })
  const r = await m.corre(EJ)
  oraculo('CB-BUCKET-RECONCILIADO', 'el POST del bucket corta tras crearlo → «creado (reconciliado)» y verde', r.codigo === 0 && /creado \(reconciliado\)/.test(r.salida), ultimaLinea(r.salida))
  await m.cierra()
}
{
  const m = await montaje({ esc: { forzar: { 'servidor.sube#1': 'aplica-y-corta' } } })
  const r = await m.corre(EJ)
  oraculo('CB-TESTIGO-INCIERTO', 'el testigo sube y la conexion se corta → 3; se ve con SU contenido, se borra y se cierra (no 5)', r.codigo === 3 && sinObjetos(m.doble) && !/LIMPIEZA PENDIENTE/.test(r.salida), ultimaLinea(r.salida))
  await m.cierra()
}
{
  const m = await montaje({ esc: { forzar: { 'anon.sube': 'aplica-y-corta' } } })
  const r = await m.corre(EJ)
  oraculo('CB-SUBE-CORTA', 'una subida del rol entra y se corta → 2 (el estado lo dice); observada, borrada, cerrada', r.codigo === 2 && sinObjetos(m.doble) && !/LIMPIEZA PENDIENTE/.test(r.salida), ultimaLinea(r.salida))
  await m.cierra()
}
{ // la escritura tardia en una ruta nueva
  const m = await montaje({ esc: { retener: ['anon.sube#1'] } })
  const r1 = await m.corre(EJ)
  oraculo('CB-TARDIA-NUEVA-1', 'subida retenida: timeout, 404 y listado vacio NO la cierran → 5', r1.codigo === 5 && /en vuelo posible/.test(r1.salida), ultimaLinea(r1.salida))
  oraculo('CB-UNA-VEZ', 'la escritura se envio UNA sola vez (sin reintentos)', m.doble.cuenta('anon.sube') === 1, m.doble.cuenta('anon.sube'))
  const r1b = await m.corre(EJ)
  oraculo('CB-TARDIA-NUEVA-2', 'otro arranque antes de que llegue: solo reconcilia y sigue en 5 (ninguna matriz nueva)', r1b.codigo === 5 && m.doble.cuenta('anon.sube') === 1, ultimaLinea(r1b.salida))
  m.doble.suelta()
  ver('control: la escritura tardia SI aparece despues', [...m.doble.estado.objetos.keys()].some(k => k.endsWith('anon-nuevo')))
  const r2 = await m.corre(['--proyecto', 'produccion', '--reconcilia'])
  oraculo('CB-TARDIA-NUEVA-3', '--reconcilia la ve con SU contenido, la borra y la cierra → 3 «repite el run» (nunca 0: acababa de aparecer algo)', r2.codigo === 3 && /RECONCILIADO/.test(r2.salida) && sinObjetos(m.doble), ultimaLinea(r2.salida))
  const r3 = await m.corre(EJ)
  oraculo('CB-TARDIA-NUEVA-4', 'y el run siguiente, verde', r3.codigo === 0, ultimaLinea(r3.salida))
  await m.cierra()
}
for (const op of ['put', 'upsert']) { // C3-02: ver el testigo ORIGINAL no cierra un PUT/upsert incierto
  const rol = op === 'put' ? 'anon' : 'authenticated'
  const m = await montaje({ esc: { retener: [`${rol}.${op}#1`] } })
  const r1 = await m.corre(EJ)
  oraculo(`CB-TARDIA-${op.toUpperCase()}-1`, `${op} retenido sobre el testigo: la limpieza ve el ORIGINAL, que no es atribuible → 5`, r1.codigo === 5 && /en vuelo posible/.test(r1.salida) && sinObjetos(m.doble), ultimaLinea(r1.salida))
  m.doble.suelta()
  ver(`control: el ${op} tardio RECREA el testigo con su contenido`, m.doble.estado.objetos.size === 1)
  const r2 = await m.corre(EJ)
  oraculo(`CB-TARDIA-${op.toUpperCase()}-2`, 'el arranque siguiente ve la version del intento, la borra y cierra → 3', r2.codigo === 3 && sinObjetos(m.doble), ultimaLinea(r2.salida))
  await m.cierra()
}
{ // por decision, el residuo registrado, VACIO que no borra, y --reconcilia antes del paso 24
  const m = await montaje({ esc: { retener: ['anon.sube#1'] } })
  await m.corre(EJ)
  const d = await m.corre(['--proyecto', 'produccion', '--reconcilia', '--decision', '1-999'])
  oraculo('CB-DECISION', '--reconcilia --decision: lo pendiente queda «cerrado por decision», no limpio → 3', d.codigo === 3 && /CERRADO POR DECISION/.test(ultimaLinea(d.salida)) && lineas(diariosDe(m.home)[0]).some(x => x.t === 'cerrada' && x.por === 'decision' && x.orden === '1-999'), ultimaLinea(d.salida))
  const v = await m.corre(EJ)
  ver('con el residuo sin aparecer, un run nuevo puede ir a verde', v.codigo === 0, ultimaLinea(v.salida))
  m.doble.suelta()
  const borradosAntes = m.doble.cuenta('servidor.borra')
  const v2 = await m.corre(EJ)
  oraculo('CB-VACIO-NO-BORRA', 'el residuo aparece: VACIO da 2, lo nombra y NO borra nada', v2.codigo === 2 && /residuo/.test(v2.salida) && m.doble.cuenta('servidor.borra') === borradosAntes && m.doble.estado.objetos.size === 1, ultimaLinea(v2.salida))
  const rc = await m.corre(['--proyecto', 'produccion', '--reconcilia'])
  oraculo('CB-RECONCILIA-RESIDUO', '--reconcilia (antes del paso 24): lo ve, lo borra, confirma el 404 y PARA (2)', rc.codigo === 2 && sinObjetos(m.doble) && /se borro/.test(rc.salida), ultimaLinea(rc.salida))
  const rc2 = await m.corre(['--proyecto', 'produccion', '--reconcilia'])
  oraculo('CB-RECONCILIA-LIMPIO', '--reconcilia sin residuos ni pendientes → 0', rc2.codigo === 0, ultimaLinea(rc2.salida))
  await m.cierra()
}
{ // la decision SOLO cierra lo que sigue en vuelo, no lo definitivo (el testigo que la limpieza no pudo confirmar)
  const m = await montaje({ esc: { aparece: { k: 'servidor.sube#1', ruta: 'v1/fantasma' }, retener: ['anon.put#1'] } })
  const r1 = await m.corre(EJ)
  const d = await m.corre(['--proyecto', 'produccion', '--reconcilia', '--decision', '1-998'])
  const D = lineas(diariosDe(m.home)[0])
  const idTestigo = D.find(x => x.t === 'escritura' && x.op === 'testigo')?.id, idPut = D.find(x => x.t === 'escritura' && x.op === 'put')?.id
  oraculo('CB-DECISION-SOLO-EN-VUELO', 'con un objeto ajeno que impide confirmar: la decision cierra el PUT en vuelo, NO el testigo definitivo, y sigue en 5', r1.codigo === 5 && d.codigo === 5 && D.some(x => x.t === 'cerrada' && x.id === idPut && x.por === 'decision') && !D.some(x => x.t === 'cerrada' && x.id === idTestigo && x.por === 'decision'), ultimaLinea(d.salida))
  await m.cierra()
}
{ // un diario de la RAMA con algo pendiente no bloquea ni se reconcilia en produccion
  const m = await montaje()
  diarioValido(m.home, '20200101T000000Z-aaaaaa', { proyecto: 'rama', ref: REF_R })
  const r = await m.corre(EJ)
  oraculo('CB-OTRO-PROYECTO', 'el diario pendiente de la rama no bloquea el run de produccion', r.codigo === 0, ultimaLinea(r.salida))
  await m.cierra()
}
{
  const m = await montaje({ esc: { aparece: { k: 'servidor.sube#1', ruta: 'v1/fantasma' } } })
  const r = await m.corre(EJ)
  oraculo('CB-LIMPIEZA-BUCKET', 'aparece un objeto fuera de las rutas del run: el listado del bucket no da 0 → 5, y ese objeto no se toca', r.codigo === 5 && m.doble.estado.objetos.has('v1/fantasma'), ultimaLinea(r.salida))
  await m.cierra()
}
{
  const m = await montaje({ esc: { borraNoBorra: true } })
  const r = await m.corre(EJ)
  oraculo('CB-LIMPIEZA-FALLA', 'el borrado no borra → LIMPIEZA PENDIENTE (5), aunque la matriz fuera verde', r.codigo === 5 && /LIMPIEZA PENDIENTE/.test(r.salida), ultimaLinea(r.salida))
  await m.cierra()
}

// ───────────────────────── --mide (P0)
titulo('--mide en la rama (P0)')
{
  const m = await montaje({ ref: { estado: 'pendiente', matriz: null, forma: null, bucketAusente: null }, url: `https://${REF_R}.supabase.co`, jwt: jwtDe(REF_R) })
  const r = await m.corre(['--proyecto', 'rama', '--mide'])
  const f = fs.readdirSync(m.home).find(n => n.startsWith('mercado-r5-medida-'))
  const med = f ? JSON.parse(fs.readFileSync(path.join(m.home, f), 'utf8')) : null
  oraculo('CB-MIDE', '--mide: codigo 3 «referencia pendiente», la medida con las 22 celdas y la forma, y el bucket vacio', r.codigo === 3 && /referencia pendiente/.test(r.salida) && med && Object.keys(med.matriz).length === 22 && med.forma?.created_at?.tipos?.[0] === 'string' && !('valor' in med.forma.created_at) && sinObjetos(m.doble), ultimaLinea(r.salida))
  await m.cierra()
}

// ───────────────────────── la puerta (P7)
titulo('LA PUERTA (P7)')
{
  const fD = diariosDe(VERDE.home)[0]
  const D = lineas(fD)
  const t0 = new Date(D[0].hora), t1 = new Date(D.at(-1).hora)
  const utc = t => t.toISOString().replace('T', ' ').replace('Z', '')
  const ROLES = [['anon', 10], ['authenticated', 11], ['authenticator', 12], ['supabase_storage_admin', 13], ['service_role', 14], ['postgres', 15]]
  const csv = ({ hora, politicas = [], resumen = null, cabecera = 'seccion,objeto,detalle', aristas = [], roles = [], extra = [] } = {}) => {
    const crudas = [
      { seccion: 'tabla', objeto: 'storage.objects', detalle: 'oid=100;force=false;dueno=13' }, { seccion: 'tabla', objeto: 'storage.buckets', detalle: 'oid=101;force=false;dueno=13' },
      { seccion: 'rls', objeto: 'storage.objects', detalle: 'true' }, { seccion: 'rls', objeto: 'storage.buckets', detalle: 'true' },
      ...[...ROLES, ...roles].map(([n, o]) => ({ seccion: 'rol', objeto: n, detalle: `oid=${o};super=${n === 'postgres'};bypass=${n === 'service_role' || n === 'postgres'}` })),
      ...[[10, 12], [11, 12], [14, 12], ...aristas].map(([r, m]) => ({ seccion: 'arista', objeto: `${r}>${m}`, detalle: `roleid=${r};member=${m}` })),
      { seccion: 'politica', objeto: 'storage.objects/servidor', detalle: 'cmd=*;permisiva=true;roles={14};using=abc;check=-' },
      ...politicas.map((p, k) => ({ seccion: 'politica', objeto: `storage.objects/p${k}`, detalle: `cmd=r;permisiva=true;roles=${p};using=abc;check=-` })),
      { seccion: 'disparador', objeto: 'storage.objects/tr', detalle: 'habilitado=O;tipo=5;funcion=200;nargs=0;args=d41d8cd98f00b204e9800998ecf8427e;prosrc=abc' },
      ...extra,
    ]
    const filas = [...crudas, { seccion: 'politicas-cliente', objeto: 'storage', detalle: resumen ?? '0' }, { seccion: 'roles-cliente', objeto: 'cierre', detalle: 'ok' },
      { seccion: 'hora', objeto: 'transaccion', detalle: utc(hora) }, { seccion: 'huella', objeto: 'catalogo', detalle: huellaDe(crudas) }, { seccion: 'FIN', objeto: 'mercado-r5-catalogo', detalle: 'solo lectura' }]
    return [cabecera, ...filas.map(f => [f.seccion, f.objeto, f.detalle].map(c => /[",\n]/.test(c) ? `"${c.replace(/"/g, '""')}"` : c).join(','))].join('\n') + '\n'
  }
  const escribe = (n, t) => { const f = path.join(VERDE.dir, n); fs.writeFileSync(f, t); return f }
  const ini = escribe('ini.csv', csv({ hora: new Date(t0 - 60000) })), fi = escribe('fin.csv', csv({ hora: new Date(+t1 + 60000) }))
  const ok = await VERDE.puerta(fD, ini, fi)
  oraculo('PU-VERDE', 'diario verde, CSV coherentes, huellas iguales y horas en orden → PUERTA VERDE (0)', ok.codigo === 0 && /PUERTA VERDE/.test(ok.salida), ok.salida.trim().split('\n').slice(-3).join(' | '))
  const casos = [
    ['PU-HUELLA-DISTINTA', 'el CSV final con otra politica (otra huella)', [fD, ini, escribe('f2.csv', csv({ hora: new Date(+t1 + 60000), politicas: ['{14}'] }))]],
    // estos tres, con la MISMA politica en los dos CSV (huellas iguales): solo los caza el recalculo de la condicion
    ['PU-PUBLIC', 'una politica PUBLIC en las filas crudas con el resumen en 0', [fD, escribe('i2.csv', csv({ hora: new Date(t0 - 60000), politicas: ['{0}'] })), escribe('f2b.csv', csv({ hora: new Date(+t1 + 60000), politicas: ['{0}'] }))]],
    ['PU-CIERRE', 'una politica de un rol concedido a authenticator (hook)', [fD, escribe('i3.csv', csv({ hora: new Date(t0 - 60000), politicas: ['{16}'], aristas: [[16, 12]], roles: [['premium', 16]] })), escribe('f3b.csv', csv({ hora: new Date(+t1 + 60000), politicas: ['{16}'], aristas: [[16, 12]], roles: [['premium', 16]] }))]],
    ['PU-HUERFANO', 'un oid de polroles que no es ningun rol', [fD, escribe('i4.csv', csv({ hora: new Date(t0 - 60000), politicas: ['{999}'] })), escribe('f4b.csv', csv({ hora: new Date(+t1 + 60000), politicas: ['{999}'] }))]],
    ['PU-HORA-INICIO', 'el CSV inicial es posterior al inicio del run', [fD, escribe('i5.csv', csv({ hora: new Date(+t1 + 1000) })), fi]],
    ['PU-HORA-FIN', 'el CSV final es anterior al fin del run', [fD, ini, escribe('f3.csv', csv({ hora: new Date(t0 - 1000) }))]],
    ['PU-DUPLICADA', 'una fila rls repetida (false y despues true), con la huella recalculada', [fD, escribe('i8.csv', csv({ hora: new Date(t0 - 60000), extra: [{ seccion: 'rls', objeto: 'storage.objects', detalle: 'false' }] })), escribe('f8.csv', csv({ hora: new Date(+t1 + 60000), extra: [{ seccion: 'rls', objeto: 'storage.objects', detalle: 'false' }] }))]],
    ['PU-TRANSITIVA', 'una politica de un rol concedido a service_role (alcanzable desde authenticator)', [fD, escribe('i9.csv', csv({ hora: new Date(t0 - 60000), politicas: ['{17}'], aristas: [[17, 14]], roles: [['w', 17]] })), escribe('f9.csv', csv({ hora: new Date(+t1 + 60000), politicas: ['{17}'], aristas: [[17, 14]], roles: [['w', 17]] }))]],
    ['PU-CABECERA', 'un CSV sin la cabecera exacta', [fD, escribe('i6.csv', csv({ hora: new Date(t0 - 60000), cabecera: 'a,b,c' })), fi]],
    ['PU-HUELLA-FALSA', 'un CSV cuya fila huella no es la de sus filas crudas', [fD, escribe('i7.csv', csv({ hora: new Date(t0 - 60000) }).replace(/huella,catalogo,[0-9a-f]+/, 'huella,catalogo,' + '0'.repeat(32))), fi]],
  ]
  for (const [id, desc, a] of casos) { const r = await VERDE.puerta(...a); oraculo(id, `${desc} → PARAR (2)`, r.codigo === 2, r.salida.trim().split('\n')[0]) }
  // el resumen dice 0 pero la fila PUBLIC la reconstruye la puerta: ya cubierto (PU-PUBLIC); una entrada tras «fin»:
  const fD2 = path.join(VERDE.dir, path.basename(fD)); fs.copyFileSync(fD, fD2)
  fs.appendFileSync(fD2, JSON.stringify({ t: 'escritura', id: 99, op: 'sube', rol: 'anon', ruta: 'x', sha: null, hora: new Date().toISOString() }) + '\n')
  fs.mkdirSync(path.join(VERDE.dir, 'sin-hora'), { recursive: true }); const sinHora = path.join(VERDE.dir, 'sin-hora', path.basename(fD)); fs.writeFileSync(sinHora, D.map(x => JSON.stringify(x.t === 'fin' ? { ...x, hora: undefined } : x)).join('\n') + '\n')
  const sh = await VERDE.puerta(sinHora, ini, fi)
  oraculo('PU-SIN-HORA', 'un diario cuyo «fin» no tiene hora → PARAR', sh.codigo === 2 && /sin hora/.test(sh.salida), sh.salida.trim().split('\n')[0])
  const tras = await VERDE.puerta(fD2, ini, fi)
  oraculo('PU-TRAS-FIN', 'un diario con una escritura sin cerrar despues de «fin» → PARAR', tras.codigo === 2, tras.salida.trim().split('\n')[0])
  const rama = diarioValido(VERDE.home, '20200101T000000Z-bbbbbb', { proyecto: 'rama', ref: REF_R })
  const pr = await VERDE.puerta(fD, ini, fi)
  oraculo('PU-RAMA-NO-CUENTA', 'un diario pendiente de la RAMA no bloquea la puerta de produccion', pr.codigo === 0, pr.salida.trim().split('\n')[0])
  fs.rmSync(rama)
  const otro = diarioValido(VERDE.home, '20200101T000000Z-abcdef')
  const pend = await VERDE.puerta(fD, ini, fi)
  oraculo('PU-OTRO-PENDIENTE', 'otro diario de la carpeta con una escritura en vuelo posible → PARAR', pend.codigo === 2 && /pendiente/.test(pend.salida), pend.salida.trim().split('\n')[0])
  fs.appendFileSync(otro, JSON.stringify({ t: 'cerrada', id: 1, por: 'decision', orden: '1-999' }) + '\n')
  const dec = await VERDE.puerta(fD, ini, fi)
  oraculo('PU-RESIDUO-AVISO', 'el mismo, cerrado POR DECISION: verde, y lo enumera con su orden', dec.codigo === 0 && /residuo posible registrado: v1\/_sonda-r5-20200101T000000Z-abcdef\/anon-nuevo .*1-999/.test(dec.salida), dec.salida.trim().split('\n')[0])
  // CORTESTOR5-01: una decision sin orden, o con una orden mal formada, NO es verde
  for (const [id, orden] of [['PU-DECISION-SIN-ORDEN', null], ['PU-DECISION-ORDEN-INVALIDA', 'no-es-una-orden']]) {
    diarioValido(VERDE.home, '20200101T000000Z-abcdef', { extra: [{ t: 'cerrada', id: 1, por: 'decision', ...(orden ? { orden } : {}) }] })
    const r = await VERDE.puerta(fD, ini, fi)
    oraculo(id, `un diario anterior cerrado por decision ${orden ? 'con una orden mal formada' : 'sin orden'} → PARAR`, r.codigo === 2 && /invalido/.test(r.salida), r.salida.trim().split('\n')[0])
  }
  fs.rmSync(otro)
  { // el ref del run, contra el APROBADO
    const original = fs.readFileSync(fD, 'utf8')
    fs.writeFileSync(fD, D.map(x => JSON.stringify(x.t === 'inicio' ? { ...x, ref: OTRO } : x)).join('\n') + '\n')
    const r = await VERDE.puerta(fD, ini, fi)
    oraculo('PU-REF-DISTINTO', 'el diario del run con otro ref (huellas correctas) → PARAR', r.codigo === 2 && /ref del run/.test(r.salida), r.salida.trim().split('\n')[0])
    fs.writeFileSync(fD, original)
  }
  const PMUT = [
    ['sin comparar las huellas de P2 y P6', "if (cat.inicio?.huella && cat.fin?.huella && cat.inicio.huella !== cat.fin.huella)", 'if (false)', casos[0][2]],
    ['sin la hora del CSV inicial', "if (cat.inicio?.hora && hIni && !(cat.inicio.hora < hIni))", 'if (false)', casos[4][2]],
    ['sin los otros diarios', "if (e.pendientes.length) problemas.push(`${path.basename(f)}: ${e.pendientes.length} escritura(s) pendiente(s): --reconcilia`)", '', null],
    ['sin recalcular la condicion del CSV', "const e = evalua(filasDeCsv(b.toString('utf8'))); cat[k] = e; for (const p of e.problemas) problemas.push(`CSV ${k}: ${p}`)", "const e = evalua(filasDeCsv(b.toString('utf8'))); cat[k] = e", casos[1][2]],
  ]
  const fP = path.join(VERDE.repo, 'scripts/mercado-v1-puerta.mjs'), original = fs.readFileSync(fP, 'utf8')
  for (const [nombre, de, a, args] of PMUT) {
    const t = original.replace(de, a)
    if (t === original) { ver(`mutante de la puerta «${nombre}»: no aplica`, false); continue }
    fs.writeFileSync(fP, t)
    let rojo
    if (args) rojo = (await VERDE.puerta(...args)).codigo === 0
    else {
      const otro = diarioValido(VERDE.home, '20200101T000000Z-abcdef')
      rojo = (await VERDE.puerta(fD, ini, fi)).codigo === 0
      fs.rmSync(otro)
    }
    fs.writeFileSync(fP, original)
    ver(`mutante de la puerta «${nombre}»: sale en ROJO`, rojo)
  }
  fs.appendFileSync(path.join(VERDE.repo, 'scripts/mercado-v1-crea-bucket.mjs'), '\n// cambio\n')
  const hs = await VERDE.puerta(fD, ini, fi)
  oraculo('PU-HUELLA-SCRIPT', 'el script cambio despues del run (P1) → PARAR', hs.codigo === 2 && /huella del script/.test(hs.salida), hs.salida.trim().split('\n')[0])
}
await VERDE.cierra()

// ───────────────────────── diarios validados (CORTESTOR5-01) y la atribucion justo antes de borrar (CORTESTOR5-03)
titulo('DIARIOS: se validan antes de reconciliar; ningun DELETE de una ruta ajena')
for (const [id, desc, filas] of [
  ['CB-DIARIO-SIN-INICIO', 'sin «inicio», con una ruta ajena', [{ t: 'escritura', id: 1, op: 'sube', rol: 'anon', ruta: 'v1/ajeno', sha: sha('otro') }, { t: 'resultado', id: 1, clase: 'incierto' }]],
  ['CB-DIARIO-SIN-REF', 'con «inicio» de produccion pero sin ref', [{ ...INI('20200101T000000Z-aaaaaa'), ref: undefined }, { t: 'escritura', id: 1, op: 'sube', rol: 'anon', ruta: 'v1/_sonda-r5-20200101T000000Z-aaaaaa/anon-nuevo', sha: sha('otro') }, { t: 'resultado', id: 1, clase: 'incierto' }]],
  ['CB-DIARIO-CIERRE-RARO', 'con un cierre desconocido', [INI('20200101T000000Z-aaaaaa'), { t: 'escritura', id: 1, op: 'sube', rol: 'anon', ruta: 'v1/_sonda-r5-20200101T000000Z-aaaaaa/anon-nuevo', sha: sha('otro') }, { t: 'resultado', id: 1, clase: 'incierto' }, { t: 'cerrada', id: 1, por: 'no-es-un-estado' }]],
  ['CB-DIARIO-CIERRE-SIN-RESPALDO', 'con una escritura incierta «cerrada por: rechazada» (sin resultado que lo respalde)', [INI('20200101T000000Z-aaaaaa'), { t: 'escritura', id: 1, op: 'sube', rol: 'anon', ruta: 'v1/_sonda-r5-20200101T000000Z-aaaaaa/anon-nuevo', sha: sha('otro') }, { t: 'resultado', id: 1, clase: 'incierto' }, { t: 'cerrada', id: 1, por: 'rechazada' }]],
  ['CB-DIARIO-PREFIJO-AJENO', 'con «inicio» valido y una ruta fuera del prefijo de su run', [INI('20200101T000000Z-aaaaaa'), { t: 'escritura', id: 1, op: 'sube', rol: 'anon', ruta: 'v1/ajeno', sha: sha('otro') }, { t: 'resultado', id: 1, clase: 'incierto' }]],
]) {
  const m = await montaje({ esc: { bucket: { id: 'mercado' }, objetos: { 'v1/ajeno': 'contenido-ajeno', 'v1/_sonda-r5-20200101T000000Z-aaaaaa/anon-nuevo': 'otro' } } })
  fs.writeFileSync(path.join(m.home, 'mercado-r5-20200101T000000Z-aaaaaa.jsonl'), filas.map(x => JSON.stringify(x)).join('\n') + '\n')
  const r = await m.corre(['--proyecto', 'produccion', '--reconcilia'])
  oraculo(id, `${desc}: --reconcilia PARA (2) con 0 peticiones y no borra nada`, r.codigo === 2 && /invalido/.test(r.salida) && m.doble.peticiones.length === 0 && m.doble.estado.objetos.has('v1/ajeno'), ultimaLinea(r.salida))
  await m.cierra()
}
{
  const m = await montaje({ esc: { retener: ['anon.sube#1'] } })
  const orig = m.doble.atiende; let gets = 0
  m.doble.atiende = (q, r) => { if (q.method === 'GET' && q.url.endsWith('/anon-nuevo') && ++gets === 3) m.doble.suelta(); return orig(q, r) }
  const a = await m.corre(EJ)
  const D = lineas(diariosDe(m.home)[0])
  const b = await m.corre(EJ)
  oraculo('CB-ATRIBUCION-ANTES-BORRAR', 'la subida llega entre la observacion y el borrado: se apunta «observada» con esa lectura → 3, y el run siguiente 0', a.codigo === 3 && D.some(x => x.t === 'observada') && b.codigo === 0 && sinObjetos(m.doble) && m.doble.cuenta('anon.sube') === 2, `${ultimaLinea(a.salida)} | ${ultimaLinea(b.salida)}`)
  await m.cierra()
}

// ───────────────────────── mutantes del script y de la puerta: cada uno, en ROJO en el caso que lo caza
titulo('MUTANTES: cada rama, cazada')
const S = 'scripts/mercado-v1-crea-bucket.mjs', P = 'scripts/mercado-v1-puerta.mjs'
const MUT = [
  ['cierra por ausencia', S, 'if (x.existe && e.sha && x.sha === e.sha)', 'if (!x.existe || (e.sha && x.sha === e.sha))', { esc: { retener: ['anon.sube#1'] } }, r => r.codigo === 5],
  ['observa sin atribuir (ver el testigo original vale)', S, 'if (x.existe && e.sha && x.sha === e.sha)', 'if (x.existe)', { esc: { retener: ['anon.put#1'] } }, r => r.codigo === 5],
  ['sin el vinculo de la URL', S, 'if (url !== `https://${refProyecto}.supabase.co`)', 'if (false)', { url: `https://${OTRO}.supabase.co` }, r => r.codigo === 2],
  ['sin el iss', S, "if (carga?.iss !== `https://${refProyecto}.supabase.co/auth/v1`)", 'if (false)', { jwt: jwtDe(OTRO) }, r => r.codigo === 2],
  ['sin la cuenta de prueba', S, '|| sha(u.json.id) !== cuenta)', ')', { esc: { cuenta: { id: 'otra' } } }, r => r.codigo === 3],
  ['forma: campo desconocido admitido', S, 'for (const k of Object.keys(b)) if (!Object.hasOwn(forma, k)) malos.push(k)', '', { esc: { formaExtra: { versioning_status: 'x' } } }, r => r.codigo === 2],
  ['sin la referencia de la matriz', S, "if (!(ref.matriz?.[`${rol}.${celda}`] ?? []).some(e => coincide(e, r)))", 'if (false)', { esc: { forzar: { 'authenticated.lista': { status: 403, body: { error: 'otro', statusCode: '403' } } } } }, r => r.codigo === 3],
  ['el oraculo de la subida por el codigo HTTP', S, "async () => ausenteServ(`${base}/${rol}-nuevo`)]", 'async r => r.status !== 200]', { esc: { forzar: { 'anon.sube': 'aplica-y-corta' } } }, r => r.codigo === 2],
  ['VACIO no mira', S, 'if (v.total !== 0) {', 'if (false) {', { esc: { bucket: { id: 'mercado', name: 'mercado', owner: null, public: false, type: 'STANDARD', file_size_limit: 5242880, allowed_mime_types: null, created_at: 'x', updated_at: 'x' }, objetos: { 'v1/actual.json': 'ajeno' } } }, r => r.codigo === 2],
  ['la limpieza no exige el listado del bucket a 0', S, "if ((await lista('')).total !== 0) return { pendientes: ['(el listado del bucket no da 0)'] }", '', { esc: { aparece: { k: 'servidor.sube#1', ruta: 'v1/fantasma' } } }, r => r.codigo === 5],
  ['--decision sale con 0', S, 'if (decididas) {', 'if (false) {', null, null],
]
for (const [nombre, f, de, a, o, bien] of MUT) {
  if (!o) continue
  const m = await montaje({ ...o, muta: { f, de, a, nombre } })
  const r = await m.corre(EJ)
  ver(`mutante «${nombre}»: sale en ROJO`, !bien(r), ultimaLinea(r.salida))
  await m.cierra()
}
{ // el de --decision: necesita su secuencia
  const m = await montaje({ esc: { retener: ['anon.sube#1'] }, muta: { f: S, de: 'if (decididas) {', a: 'if (false) {', nombre: 'decision' } })
  await m.corre(EJ)
  const d = await m.corre(['--proyecto', 'produccion', '--reconcilia', '--decision', '1-999'])
  ver('mutante «sin el cierre POR DECISION al final»: sale en ROJO', !/CERRADO POR DECISION/.test(ultimaLinea(d.salida)), ultimaLinea(d.salida))
  await m.cierra()
}

// ───────────────────────── las claves nunca salen
titulo('las claves nunca salen')
const trozos = [EMAIL, PASSWORD, CLAVES.servidor, CLAVES.publicable, CLAVES.servidor.slice(10, 26), CLAVES.publicable.slice(15, 31), jwtDe(REF_P).split('.')[1].slice(0, 20), jwtDe(REF_R).split('.')[1].slice(0, 20), CUENTA]
oraculo('CB-SIN-CLAVES', `ningun trozo de clave, del JWT ni el id de la cuenta en ninguna salida (${salidas.length} ejecuciones)`, !salidas.some(s => trozos.some(t => s.includes(t))))
fin()
