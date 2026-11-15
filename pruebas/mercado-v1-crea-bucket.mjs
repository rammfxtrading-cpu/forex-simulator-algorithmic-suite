/**
 * MERCADO V1 · EL BUCKET Y LA SONDA (scripts/mercado-v1-crea-bucket.mjs), contrato r5 del corte-storage, ronda r5c
 * (revisiones-suite/2026-11-15-corte-storage-r5-contrato-r5c.md; orden 1-268: sin centinela, sin diario, sin P7).
 *
 * Montaje: un repo TEMPORAL con COPIAS byte a byte del script y de lo que importa, y una lib/mercado/sonda-referencia.json
 * DE ENSAYO (aprobada, refs y cuenta inventados, plazo 300 ms); un HOME temporal con su ~/.publicador.env (600), claves y
 * cuenta de prueba INVENTADAS; el doble de pruebas/storage-api-falsa.mjs en un SOCKET UNIX; y el script en un proceso HIJO
 * con pruebas/solo-socket.mjs (su fetch va al socket; el resto de la red, cortado). Sin Supabase.
 */
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createHash, randomBytes } from 'node:crypto'
import { titulo, ver, oraculo, fin, REPO } from './lib.mjs'
import { creaDoble, sirve, FORMA } from './storage-api-falsa.mjs'
import { huellaDe } from '../lib/mercado/catalogo-r5.mjs'

const sha = b => createHash('sha256').update(b).digest('hex')
const hex = n => randomBytes(n).toString('hex')
const REF_P = 'pruebaproduccionabcd', REF_R = 'pruebaramaabcdefghij', OTRO = 'otroproyectoabcdefgh'
const CUENTA = 'cuenta-prueba-0001', EMAIL = 'prueba-' + hex(4) + '@ejemplo.test', PASSWORD = 'contrasena-' + hex(8)
const CLAVES = { servidor: 'sb_secret_' + hex(16), publicable: 'sb_publishable_' + hex(16) }
const jwtDe = (ref, sub = CUENTA) => [{ alg: 'HS256' }, { iss: `https://${ref}.supabase.co/auth/v1`, role: 'authenticated', sub }, 'firma'].map(x => typeof x === 'string' ? Buffer.from(x).toString('base64url') : Buffer.from(JSON.stringify(x)).toString('base64url')).join('.')
const DEN = { status: 400, error: 'not_found', statusCode: '404', message: 'Object not found' }, ESC = { status: 400, error: 'Unauthorized', statusCode: '403', message: 'new row violates row-level security policy' }, LISTA = { status: 200, lista: true }
// celda → [op del doble, respuesta de denegacion]
const LECTURA = { '1-lee-autenticado': ['lee-autenticado', DEN], '1-lee': ['lee', DEN], '2-publico': ['publico', DEN], '3-firma': ['firma', DEN], '4-lista': ['lista', LISTA] }
const ESCRITURA = { '5-sube': ['sube', ESC], '6-put': ['put', ESC], '6-upsert': ['upsert', ESC], '8-borra': ['borra', LISTA] }
const CELDAS = { ...LECTURA, ...ESCRITURA }
const REF = {
  estado: 'aprobada', refs: { produccion: REF_P, rama: REF_R }, cuentaPrueba: { produccion: sha(CUENTA), rama: sha(CUENTA) }, bucketConocido: 'forex-data', plazoMs: 300,
  bucketAusente: [{ status: 400, error: 'Bucket not found', statusCode: '404', message: 'Bucket not found' }],
  forma: { id: { valor: 'mercado' }, name: { valor: 'mercado' }, public: { valor: false }, type: { valor: 'STANDARD' }, file_size_limit: { valor: 5242880 }, allowed_mime_types: { valor: null }, owner: { tipos: ['null', 'vacio'] }, created_at: { tipos: ['string'] }, updated_at: { tipos: ['string'] } },
  matriz: Object.fromEntries(['anon', 'authenticated'].flatMap(r => Object.entries(CELDAS).map(([c, [, e]]) => [`${r}.${c}`, [e]]))),
}
const COPIAS = ['scripts/mercado-v1-crea-bucket.mjs', 'lib/mercado/claves-publicador.mjs', 'lib/mercado/catalogo-r5.mjs', 'lib/claveServidor.cjs']
const OBJ = 'v1/actual.json', CONTENIDO = 'puntero-publicado-' + hex(8)
const PUBLICADO = { bucket: { ...FORMA }, objetos: { [OBJ]: CONTENIDO } }
const salidas = []
// un CSV del catalogo crudo de F6 (la forma de sql/mercado-r5-catalogo.sql), con su hora; politicas extra = oids de polroles
function catalogoCsv({ hora = new Date(), politicas = [], huellaFalsa = false } = {}) {
  const ROLES = [['anon', 10], ['authenticated', 11], ['authenticator', 12], ['supabase_storage_admin', 13], ['service_role', 14], ['postgres', 15]]
  const crudas = [
    { seccion: 'tabla', objeto: 'storage.objects', detalle: 'oid=100;force=false;dueno=13' }, { seccion: 'tabla', objeto: 'storage.buckets', detalle: 'oid=101;force=false;dueno=13' },
    { seccion: 'rls', objeto: 'storage.objects', detalle: 'true' }, { seccion: 'rls', objeto: 'storage.buckets', detalle: 'true' },
    ...ROLES.map(([n, o]) => ({ seccion: 'rol', objeto: n, detalle: `oid=${o};super=${n === 'postgres'};bypass=${n === 'service_role' || n === 'postgres'}` })),
    ...[[10, 12], [11, 12], [14, 12]].map(([r, m]) => ({ seccion: 'arista', objeto: `${r}>${m}`, detalle: `roleid=${r};member=${m}` })),
    { seccion: 'politica', objeto: 'storage.objects/servidor', detalle: 'cmd=*;permisiva=true;roles={14};using=abc;check=-' },
    ...politicas.map((p, k) => ({ seccion: 'politica', objeto: `storage.objects/p${k}`, detalle: `cmd=r;permisiva=true;roles=${p};using=abc;check=-` })),
  ]
  const filas = [...crudas, { seccion: 'politicas-cliente', objeto: 'storage', detalle: '0' }, { seccion: 'roles-cliente', objeto: 'cierre', detalle: 'ok' },
    { seccion: 'hora', objeto: 'transaccion', detalle: hora.toISOString().replace('T', ' ').replace('Z', '') }, { seccion: 'huella', objeto: 'catalogo', detalle: huellaFalsa ? '0'.repeat(32) : huellaDe(crudas) }, { seccion: 'FIN', objeto: 'mercado-r5-catalogo', detalle: 'solo lectura' }]
  return ['seccion,objeto,detalle', ...filas.map(f => [f.seccion, f.objeto, f.detalle].join(','))].join('\n') + '\n'
}
const escribeCatalogo = (m, opciones) => { const f = path.join(m.dir, `catalogo-${hex(3)}.csv`); fs.writeFileSync(f, catalogoCsv(opciones)); return f }

async function montaje({ esc = {}, ref = {}, url = `https://${REF_P}.supabase.co`, jwt = jwtDe(REF_P), muta = null, cuentaEnv = true } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cb-'))
  const repo = path.join(dir, 'r'), home = path.join(dir, 'h')
  // PRUEBA_FUENTE=<raiz de otro arbol>: los mismos casos contra otros scripts (contraprueba sobre el ancla anterior; nunca en la tanda)
  const FUENTE = process.env.PRUEBA_FUENTE || REPO
  for (const f of COPIAS) { fs.mkdirSync(path.join(repo, path.dirname(f)), { recursive: true }); fs.copyFileSync(path.join(FUENTE, f), path.join(repo, f)) }
  fs.writeFileSync(path.join(repo, 'lib/mercado/sonda-referencia.json'), JSON.stringify({ ...REF, ...ref }, null, 2))
  if (muta) { const f = path.join(repo, muta.f), t = fs.readFileSync(f, 'utf8'), n = t.replace(muta.de, muta.a); if (n === t) throw new Error('el mutante no aplica: ' + muta.nombre); fs.writeFileSync(f, n) }
  fs.mkdirSync(home)
  fs.writeFileSync(path.join(home, '.publicador.env'), `NEXT_PUBLIC_SUPABASE_URL=${url}\nSUPABASE_SECRET_KEY=${CLAVES.servidor}\nSUPABASE_PUBLISHABLE_KEY=${CLAVES.publicable}\n` + (cuentaEnv ? `MERCADO_SONDA_EMAIL=${EMAIL}\nMERCADO_SONDA_PASSWORD=${PASSWORD}\n` : ''), { mode: 0o600 })
  const socket = path.join(dir, 's')
  const doble = creaDoble({ claves: { ...CLAVES, jwt }, ...esc, cuenta: { id: CUENTA, email: EMAIL, password: PASSWORD, ...(esc.cuenta ?? {}) } })
  const srv = await sirve(doble, socket)
  const corre = (args, extra = {}) => new Promise(ok => {
    const h = spawn(process.execPath, ['--import', path.join(REPO, 'pruebas/solo-socket.mjs'), path.join(repo, 'scripts/mercado-v1-crea-bucket.mjs'), ...args],
      { env: { PATH: process.env.PATH, HOME: home, PRUEBA_SOCKET: socket, ...extra }, stdio: ['ignore', 'pipe', 'pipe'] })
    let s = ''
    h.stdout.on('data', x => { s += x }); h.stderr.on('data', x => { s += x })
    h.on('close', c => { salidas.push(s); ok({ codigo: c, salida: s }) })
  })
  return { corre, doble, home, repo, dir, cierra: async () => { await srv.cierra(); fs.rmSync(dir, { recursive: true, force: true }) } }
}
const CREA = ['--proyecto', 'produccion', '--crea'], SONDA = ['--proyecto', 'produccion', '--sonda', OBJ]
const ultimaLinea = s => s.trim().split('\n').at(-1)
const escriturasServidor = d => d.peticiones.filter(p => /^servidor\.(sube|put|upsert|borra|mover|copiar)$/.test(p.clave)).length

// ───────────────────────── uso, CI, simulacro, referencia
titulo('uso, CI, simulacro y referencia pendiente: 0 peticiones')
{
  const m = await montaje()
  for (const a of [['--proyecto', 'produccion', '--otro'], ['--crea'], ['--proyecto', 'produccion', '--mide'], ['--proyecto', 'produccion', '--crea', '--crea'], ['--proyecto', 'produccion', '--ejecuta'], ['--proyecto', 'produccion', '--reconcilia'],
    ['--proyecto', 'produccion', '--sonda'], ['--proyecto', 'produccion', '--sonda', 'v1/_sonda-r5-x/anon-sube'], ['--proyecto', 'produccion', '--sonda', 'v1/../x'], ['--proyecto', 'produccion', '--sonda', 'constructor'], ['--proyecto', 'produccion', '--sonda', 'v1/constructor/../__proto__'], ['--proyecto', 'produccion', '--crea', '--sonda', OBJ], ['--proyecto', 'produccion', '--comprueba', 'x.csv', '--crea']]) {
    const r = await m.corre(a)
    oraculo(`CB-USO ${a.join(' ')}`, 'codigo 4', r.codigo === 4, ultimaLinea(r.salida))
  }
  const ci = await m.corre(CREA, { CI: '1' })
  oraculo('CB-CI', 'con CI definido: codigo 1', ci.codigo === 1)
  const s = await m.corre(['--proyecto', 'produccion'])
  oraculo('CB-SIMULACRO', 'sin modo: «simulacro: 0 peticiones», codigo 1', s.codigo === 1 && /simulacro: 0 peticiones/.test(s.salida))
  ver('ninguna de las anteriores hizo una sola peticion', m.doble.peticiones.length === 0, m.doble.peticiones.length)
  await m.cierra()
  for (const [id, ref, args] of [['CB-REFS-IGUALES', { refs: { produccion: REF_P, rama: REF_P } }, CREA], ['CB-REF-PENDIENTE', { estado: 'pendiente' }, CREA], ['CB-REF-PENDIENTE-SONDA', { estado: 'pendiente' }, SONDA], ['CB-REF-SIN-FIJAR', { refs: { produccion: null, rama: REF_R } }, CREA], ['CB-CUENTA-SIN-FIJAR', { cuentaPrueba: { produccion: null, rama: null } }, SONDA]]) {
    const p = await montaje({ ref }); const r = await p.corre(args)
    oraculo(id, '3 y 0 peticiones', r.codigo === 3 && p.doble.peticiones.length === 0, ultimaLinea(r.salida)); await p.cierra()
  }
}

// ───────────────────────── --crea
titulo('--crea: el bucket privado, con la forma exacta y vacio; NINGUNA escritura de objetos')
{
  const m = await montaje()
  const r = await m.corre(CREA)
  oraculo('CB-CREA', 'BUCKET LISTO (0): creado una vez, vacio, sin escribir ni borrar un solo objeto', r.codigo === 0 && /BUCKET LISTO/.test(r.salida) && m.doble.cuenta('servidor.bucket.post') === 1 && m.doble.estado.objetos.size === 0 && escriturasServidor(m.doble) === 0 && !m.doble.peticiones.some(p => /^(anon|authenticated)\.(sube|put|upsert|borra)$/.test(p.clave)), ultimaLinea(r.salida))
  ver('la forma del POST es exactamente la del contrato', m.doble.peticiones.find(x => x.clave === 'servidor.bucket.post')?.cuerpo === JSON.stringify({ id: 'mercado', name: 'mercado', public: false, file_size_limit: 5242880, allowed_mime_types: null }))
  ver('nunca se borra un bucket (ningun DELETE de /bucket)', !m.doble.peticiones.some(p => p.metodo === 'DELETE' && /\/bucket/.test(p.ruta)))
  await m.cierra()
}
for (const [id, desc, esc, cod, re] of [
  ['CB-CREA-YA-ESTABA', 'el bucket ya estaba, exacto y vacio → 0, sin POST', { bucket: { ...FORMA } }, 0, /ya estaba/],
  ['CB-CREA-NO-VACIO', 'el bucket ya tiene objetos → 2, sin tocarlos', { bucket: { ...FORMA }, objetos: { 'v1/ajeno': 'ajeno' } }, 2, /VACIO/],
  ['CB-CREA-RECONCILIADO', 'el POST corta tras crearlo → «creado (reconciliado con un GET)» y 0', { forzar: { 'servidor.bucket.post': 'aplica-y-corta' } }, 0, /reconciliado/],
  ['CB-FORMA-EXTRA', 'un campo desconocido → 2', { formaExtra: { versioning_status: 'DISABLED' } }, 2, /FORMA: no es la lista blanca/],
  ['CB-FORMA-AUSENTE', 'owner ausente (ausente ≠ null) → 2', { formaQuita: ['owner'] }, 2, /FORMA: no es la lista blanca/],
  ['CB-FORMA-TIPO', 'file_size_limit como texto → 2', { formaExtra: { file_size_limit: '5242880' } }, 2, /FORMA: no es la lista blanca/],
  ['CB-FORMA-PUBLICO', 'public true → 2', { formaExtra: { public: true } }, 2, /FORMA: no es la lista blanca/],
]) {
  const m = await montaje({ esc }); const r = await m.corre(CREA)
  oraculo(id, desc, r.codigo === cod && re.test(r.salida) && escriturasServidor(m.doble) === 0 && (!esc.objetos || m.doble.estado.objetos.get('v1/ajeno')?.toString() === 'ajeno'), ultimaLinea(r.salida)); await m.cierra()
}

// ───────────────────────── --comprueba (F6, CORTESTOR5c-01): justo antes de publicar, sin crear nada
titulo('--comprueba: el bucket sigue privado y vacio justo antes de publicar (CORTESTOR5c-01)')
const COMPRUEBA = cat => ['--proyecto', 'produccion', '--comprueba', cat]
// CORTESTOR5e-01: sin el catalogo de F6 (tras F4b), o con uno viejo, del futuro o que no pasa: 2 y NINGUNA peticion
for (const [id, desc, args] of [
  ['CB-COMPRUEBA-SIN-CATALOGO', 'sin el CSV del catalogo de F6', m => ['--proyecto', 'produccion', '--comprueba']],
  ['CB-COMPRUEBA-CATALOGO-NO-EXISTE', 'con una ruta que no existe', m => COMPRUEBA(path.join(m.dir, 'no-existe.csv'))],
  ['CB-COMPRUEBA-CATALOGO-VIEJO', 'con un catalogo de hace 61 min', m => COMPRUEBA(escribeCatalogo(m, { hora: new Date(Date.now() - 61 * 60000) }))],
  ['CB-COMPRUEBA-CATALOGO-FUTURO', 'con un catalogo de dentro de 10 min', m => COMPRUEBA(escribeCatalogo(m, { hora: new Date(Date.now() + 10 * 60000) }))],
  ['CB-COMPRUEBA-CATALOGO-PUBLIC', 'con un catalogo que tiene una politica PUBLIC', m => COMPRUEBA(escribeCatalogo(m, { politicas: ['{0}'] }))],
  ['CB-COMPRUEBA-CATALOGO-HUELLA', 'con un catalogo cuya huella no es la de sus filas', m => COMPRUEBA(escribeCatalogo(m, { huellaFalsa: true }))],
]) {
  const m = await montaje({ esc: { bucket: { ...FORMA } } }); const r = await m.corre(args(m))
  oraculo(id, `--comprueba ${desc} → 2 y 0 peticiones`, r.codigo === 2 && /COMPRUEBA/.test(r.salida) && m.doble.peticiones.length === 0, ultimaLinea(r.salida)); await m.cierra()
}
for (const [id, desc, esc, cod, re] of [
  ['CB-COMPRUEBA', 'el bucket existe, privado, exacto y vacio → LISTO PARA PUBLICAR (0), sin escribir nada', { bucket: { ...FORMA } }, 0, /LISTO PARA PUBLICAR/],
  ['CB-COMPRUEBA-PUBLICO', 'el bucket se ha vuelto publico → 2 por FORMA', { bucket: { ...FORMA, public: true } }, 2, /FORMA: no es la lista blanca \(campos: public\)/],
  ['CB-COMPRUEBA-SIN-BUCKET', 'sin bucket → 2 y NO lo crea', {}, 2, /no crea nada/],
  ['CB-COMPRUEBA-NO-VACIO', 'el bucket tiene objetos → 2 sin tocarlos', { bucket: { ...FORMA }, objetos: { 'v1/ajeno': 'x' } }, 2, /VACIO/],
]) {
  const m = await montaje({ esc }); const r = await m.corre(COMPRUEBA(escribeCatalogo(m)))
  oraculo(id, desc, r.codigo === cod && re.test(r.salida) && m.doble.cuenta('servidor.bucket.post') === 0 && escriturasServidor(m.doble) === 0, ultimaLinea(r.salida)); await m.cierra()
}
{ // la VENTANA de Astra: F5 verde, un cambio administrativo a publico, y F6 (--comprueba) lo caza ANTES de publicar
  const m = await montaje()
  const f5 = await m.corre(CREA)
  m.doble.estado.bucket.public = true
  const f6 = await m.corre(COMPRUEBA(escribeCatalogo(m)))
  oraculo('CB-VENTANA-F5-F6', 'F5 da 0; el bucket se vuelve publico entre F5 y F6; F6 (--comprueba) da 2 ANTES de publicar', f5.codigo === 0 && f6.codigo === 2 && /campos: public/.test(f6.salida), `${ultimaLinea(f5.salida)} | ${ultimaLinea(f6.salida)}`)
  await m.cierra()
}

// ───────────────────────── vinculo, login y controles
titulo('VINCULO, LOGIN (el JWT solo en memoria) y CONTROLES POSITIVOS')
for (const [id, desc, o, codigo] of [
  ['CB-VINCULO-URL', 'la URL de otro proyecto → 2, 0 peticiones', { url: `https://${OTRO}.supabase.co` }, 2],
  ['CB-VINCULO-ISS', 'el login devuelve un JWT de otro proyecto (iss) → 2, sin nada mas que el login', { jwt: jwtDe(OTRO) }, 2],
]) { const m = await montaje(o); const r = await m.corre(CREA); oraculo(id, desc, r.codigo === codigo && m.doble.peticiones.every(p => p.clave === 'anon.token') && m.doble.peticiones.length <= 1, ultimaLinea(r.salida)); await m.cierra() }
{
  const m = await montaje({ esc: { cuenta: { password: 'otra' } } }); const r = await m.corre(CREA)
  oraculo('CB-LOGIN-MAL', 'contraseña equivocada → 3, sin ninguna peticion de Storage', r.codigo === 3 && /LOGIN/.test(r.salida) && m.doble.peticiones.every(p => p.clave === 'anon.token'), ultimaLinea(r.salida)); await m.cierra()
  const n = await montaje({ cuentaEnv: false }); const rn = await n.corre(CREA)
  oraculo('CB-LOGIN-SIN-CUENTA', 'sin MERCADO_SONDA_EMAIL/PASSWORD → 3 y 0 peticiones', rn.codigo === 3 && /falta MERCADO_SONDA_EMAIL/.test(rn.salida) && n.doble.peticiones.length === 0, ultimaLinea(rn.salida)); await n.cierra()
}
for (const [id, desc, esc, codigo] of [
  ['CB-JWT-CADUCADO', 'el JWT del login no vale en /auth/v1/user → 3', { jwtCaducado: true }, 3],
  ['CB-OTRA-CUENTA', 'el login es de otra cuenta → 3', { cuenta: { id: 'otra-cuenta' } }, 3],
  ['CB-CLAVE-OTRO-PROYECTO', 'la clave de servidor no ve forex-data → 2', { forzar: { 'servidor.buckets': { status: 200, body: [] } } }, 2],
  ['CB-STORAGE-CREDENCIAL', 'Storage no acepta la credencial de authenticated → 3', { forzar: { 'authenticated.buckets': { status: 400, body: { statusCode: '403', error: 'Unauthorized', message: 'invalid signature' } } } }, 3],
]) { const m = await montaje({ esc }); const r = await m.corre(CREA); oraculo(id, desc, r.codigo === codigo && m.doble.cuenta('servidor.bucket.post') === 0, ultimaLinea(r.salida)); await m.cierra() }

// ───────────────────────── --sonda, despues de publicar
titulo('--sonda <objeto real>: lectura sobre lo publicado y escrituras de cliente; el servidor NO escribe nada')
{
  const m = await montaje({ esc: PUBLICADO })
  const r = await m.corre(SONDA)
  oraculo('CB-SONDA', 'SONDA VERDE (0); cada celda, una vez por rol; el objeto real intacto; ninguna escritura del servidor', r.codigo === 0 && /SONDA VERDE/.test(r.salida) && Object.values(CELDAS).every(([op]) => m.doble.cuenta(`anon.${op}`) === 1 && m.doble.cuenta(`authenticated.${op}`) === 1) && m.doble.estado.objetos.get(OBJ)?.toString() === CONTENIDO && m.doble.estado.objetos.size === 1 && escriturasServidor(m.doble) === 0, ultimaLinea(r.salida))
  ver('las escrituras de cliente van a rutas UNICAS bajo v1/_sonda-r5-<run>/ (nunca al objeto real)', m.doble.peticiones.filter(p => /^(anon|authenticated)\.(sube|put|upsert)$/.test(p.clave)).every(p => /\/v1\/_sonda-r5-\d{8}T\d{6}Z-[0-9a-f]{6}\/(anon|authenticated)-(sube|put|upsert)$/.test(p.ruta)))
  await m.cierra()
}
for (const [id, desc, esc, codigo] of [
  ['CB-SONDA-SIN-BUCKET', 'sin bucket → 2 (la sonda va despues de crear y publicar), sin crearlo', {}, 2],
  ['CB-SONDA-SIN-OBJETO', 'el objeto no esta publicado → 2', { bucket: { ...FORMA } }, 2],
]) { const m = await montaje({ esc }); const r = await m.corre(SONDA); oraculo(id, desc, r.codigo === codigo && m.doble.cuenta('servidor.bucket.post') === 0 && escriturasServidor(m.doble) === 0, ultimaLinea(r.salida)); await m.cierra() }
for (const rol of ['anon', 'authenticated']) for (const [celda, [op]] of Object.entries(LECTURA)) {
  const m = await montaje({ esc: { ...PUBLICADO, permite: { [rol]: [op] } } }); const r = await m.corre(SONDA)
  oraculo(`CB-CONCEDE-LECTURA ${rol} ${celda}`, '2 (el estado lo dice)', r.codigo === 2 && /CONCEDE/.test(r.salida), ultimaLinea(r.salida)); await m.cierra()
}
for (const rol of ['anon', 'authenticated']) for (const op of ['sube', 'upsert']) {
  const m = await montaje({ esc: { ...PUBLICADO, permite: { [rol]: [op] } } }); const r = await m.corre(SONDA)
  oraculo(`CB-CONCEDE-ESCRITURA ${rol} ${op}`, '2xx → PARAR (2), con la LIMPIEZA MANUAL del prefijo; el script no borra nada', r.codigo === 2 && /ACEPTA/.test(r.salida) && /LIMPIEZA MANUAL: .*v1\/_sonda-r5-/.test(r.salida) && escriturasServidor(m.doble) === 0 && m.doble.estado.objetos.size === 2, ultimaLinea(r.salida)); await m.cierra()
}
{
  const m = await montaje({ esc: { ...PUBLICADO, permite: { anon: ['put'] } } }); const r = await m.corre(SONDA)
  oraculo('CB-CONCEDE-PUT', 'un PUT concedido sobre una ruta nueva no crea nada y responde fuera de la referencia → PARAR (≠ 0), con la LIMPIEZA MANUAL', r.codigo !== 0 && /LIMPIEZA MANUAL/.test(r.salida), ultimaLinea(r.salida)); await m.cierra()
  const b = await montaje({ esc: { ...PUBLICADO, permite: { anon: ['borra'] } } }); const rb = await b.corre(SONDA)
  oraculo('CB-LIMITE-BORRA', 'LIMITE DECLARADO: un DELETE concedido sobre la ruta inexistente de la sonda no se distingue (0); nunca se pide borrar el objeto real', rb.codigo === 0 && !b.doble.peticiones.some(p => p.clave.endsWith('.borra') && p.cuerpo.includes(OBJ)), ultimaLinea(rb.salida)); await b.cierra()
}
for (const [id, desc, forzar, codigo] of [
  ['CB-ESCRITURA-INCIERTA', 'una subida sin respuesta → PARAR (3) con la LIMPIEZA MANUAL; sin reintento', { 'anon.sube': 'red' }, 3],
  ['CB-ESCRITURA-CORTA', 'una subida que entra y se corta → PARAR (3) con la LIMPIEZA MANUAL', { 'authenticated.upsert': 'aplica-y-corta' }, 3],
  ['CB-ESCRITURA-503', 'una subida con 503 → PARAR (3)', { 'anon.upsert': { status: 503, body: {} } }, 3],
]) {
  const m = await montaje({ esc: { ...PUBLICADO, forzar } }); const r = await m.corre(SONDA)
  const op = Object.keys(forzar)[0]
  oraculo(id, desc, r.codigo === codigo && /LIMPIEZA MANUAL/.test(r.salida) && m.doble.cuenta(op) === 1 && escriturasServidor(m.doble) === 0, ultimaLinea(r.salida)); await m.cierra()
}
{ // el oraculo de ESTADO de las escrituras, y las comprobaciones del FIN
  const m = await montaje({ esc: { ...PUBLICADO, forzar: { 'anon.sube': 'aplica-y-deniega' } } }); const r = await m.corre(SONDA)
  oraculo('CB-ESTADO-ESCRITURA', 'una subida que responde 4xx pero SE APLICA → 2 (lo dice el estado), con la LIMPIEZA MANUAL', r.codigo === 2 && /CONCEDE/.test(r.salida) && /LIMPIEZA MANUAL/.test(r.salida), ultimaLinea(r.salida)); await m.cierra()
  const c = await montaje({ esc: { ...PUBLICADO, aparece: { k: 'authenticated.upsert#1', enCarpeta: true } } }); const rc = await c.corre(SONDA)
  oraculo('CB-FIN-PREFIJO', 'aparece un objeto bajo el prefijo de la sonda (fuera de las rutas pedidas) → 2 en el FIN', rc.codigo === 2 && /hay objetos bajo v1\/_sonda-r5-/.test(rc.salida), ultimaLinea(rc.salida)); await c.cierra()
  const o = await montaje({ esc: { ...PUBLICADO, aparece: { k: 'anon.borra#1', ruta: OBJ } } }); const ro = await o.corre(SONDA)
  oraculo('CB-FIN-OBJETO', 'el objeto real cambia durante la sonda → 2 en el FIN', ro.codigo === 2 && /ha cambiado durante la sonda/.test(ro.salida), ultimaLinea(ro.salida)); await o.cierra()
  const z = await montaje({ esc: PUBLICADO, ref: { matriz: Object.fromEntries(Object.entries(REF.matriz).filter(([k]) => k !== 'anon.1-lee')) } }); const rz = await z.corre(SONDA)
  oraculo('CB-REF-SIN-CELDA', 'la referencia aprobada sin una celda → 3 (no hay entrada propia que coincida)', rz.codigo === 3 && /no esta en la referencia/.test(rz.salida), ultimaLinea(rz.salida)); await z.cierra()
}
for (const [id, desc, forzar] of [
  ['CB-429', 'un 429 en una lectura → 3', { 'anon.lee': { status: 429, body: { error: 'x' } } }],
  ['CB-401', 'un 401 en una lectura → 3', { 'anon.publico': { status: 401, body: { error: 'Unauthorized', statusCode: '401' } } }],
  ['CB-FUERA-REFERENCIA', 'una denegacion que no esta en la referencia → 3', { 'authenticated.lista': { status: 403, body: { error: 'otro', statusCode: '403' } } }],
  ['CB-MESSAGE', 'la misma forma de denegacion con otro message → 3', { 'authenticated.lee': { status: 400, body: { statusCode: '404', error: 'not_found', message: 'invalid signature' } } }],
]) { const m = await montaje({ esc: { ...PUBLICADO, forzar } }); const r = await m.corre(SONDA); oraculo(id, desc, r.codigo === 3, ultimaLinea(r.salida)); await m.cierra() }

// ───────────────────────── --mide (P0, en la rama)
titulo('--mide en la rama (P0)')
{
  const m = await montaje({ ref: { estado: 'pendiente', matriz: null, forma: null, bucketAusente: null }, url: `https://${REF_R}.supabase.co`, jwt: jwtDe(REF_R) })
  const r = await m.corre(['--proyecto', 'rama', '--mide'])
  const f = fs.readdirSync(m.home).find(n => n.startsWith('mercado-r5-medida-'))
  const med = f ? JSON.parse(fs.readFileSync(path.join(m.home, f), 'utf8')) : null
  oraculo('CB-MIDE', '--mide: 3 «referencia pendiente», la medida con las 18 celdas, la forma por tipo y el «no existe» del bucket; el objeto de medida se queda en la rama', r.codigo === 3 && /referencia pendiente/.test(r.salida) && med && Object.keys(med.matriz).length === 18 && med.forma?.created_at?.tipos?.[0] === 'string' && med.bucketAusente?.length === 1 && m.doble.estado.objetos.has('v1/_medida-r5/objeto'), ultimaLinea(r.salida))
  await m.cierra()
}

// ───────────────────────── mutantes
titulo('MUTANTES: cada rama, cazada')
const S = 'scripts/mercado-v1-crea-bucket.mjs'
for (const [nombre, de, a, o, args, bien] of [
  ['sin el vinculo de la URL', 'if (url !== `https://${refProyecto}.supabase.co`)', 'if (false)', { url: `https://${OTRO}.supabase.co` }, CREA, r => r.codigo === 2],
  ['sin el iss', "if (carga?.iss !== `https://${refProyecto}.supabase.co/auth/v1`)", 'if (false)', { jwt: jwtDe(OTRO) }, CREA, r => r.codigo === 2],
  ['sin la cuenta de prueba', '|| sha(u.json.id) !== cuenta)', ')', { esc: { cuenta: { id: 'otra' } } }, CREA, r => r.codigo === 3],
  ['forma: campo desconocido admitido', 'for (const k of Object.keys(b)) if (!Object.hasOwn(forma, k)) malos.push(k)', '', { esc: { formaExtra: { versioning_status: 'x' } } }, CREA, r => r.codigo === 2],
  ['VACIO no mira', 'if (total !== 0) para(', 'if (false) para(', { esc: { bucket: { ...FORMA }, objetos: { 'v1/ajeno': 'x' } } }, CREA, r => r.codigo === 2],
  ['sin la referencia de la matriz', "if (!entradas(ref.matriz, `${rol}.${nombreCelda}`).some(e => coincide(e, r)))", 'if (false)', { esc: { ...PUBLICADO, forzar: { 'authenticated.lista': { status: 403, body: { error: 'otro', statusCode: '403' } } } } }, SONDA, r => r.codigo === 3],
  ['la lectura juzgada por el codigo HTTP', 'const noEsElReal = async r => r.red ? null : sha(r.cuerpo) !== huellaReal', 'const noEsElReal = async r => r.red ? null : true', { esc: { ...PUBLICADO, permite: { anon: ['publico'] } } }, SONDA, r => r.codigo === 2],
  ['un 2xx de escritura no para', 'if (esEscritura && escrita(r)) para(', 'if (false) para(', { esc: { ...PUBLICADO, permite: { anon: ['upsert'] } } }, SONDA, r => r.codigo === 2 && /ACEPTA/.test(r.salida)],
  ['una escritura incierta no para', 'if (esEscritura && !rechazada(r)) para(', 'if (false) para(', { esc: { ...PUBLICADO, forzar: { 'anon.sube': 'red' } } }, SONDA, r => r.codigo === 3 && /incierta/.test(r.salida)],
  ['el oraculo de estado de la escritura, siempre «ausente»', 'const ausente = ruta => async () => !(await leeServ(ruta)).existe', 'const ausente = ruta => async () => true', { esc: { ...PUBLICADO, forzar: { 'anon.sube': 'aplica-y-deniega' } } }, SONDA, r => r.codigo === 2 && /CONCEDE/.test(r.salida)],  // (sin el oraculo, el FIN tambien para, pero por el prefijo: no por la celda)
  ['sin comprobar el objeto real en el FIN', 'if (!fin.existe || sha(fin.cuerpo) !== huellaReal) para(', 'if (false) para(', { esc: { ...PUBLICADO, aparece: { k: 'anon.borra#1', ruta: OBJ } } }, SONDA, r => r.codigo === 2],
  ['sin comprobar el prefijo en el FIN', 'if (await lista(prefijo) !== 0) para(', 'if (false) para(', { esc: { ...PUBLICADO, aparece: { k: 'authenticated.upsert#1', enCarpeta: true } } }, SONDA, r => r.codigo === 2],
  ['sin la guarda de refs iguales', "if (ref.refs?.produccion && ref.refs.produccion === ref.refs?.rama) para(", 'if (false) para(', { ref: { refs: { produccion: REF_P, rama: REF_P } } }, CREA, r => r.codigo === 3],
  ['--comprueba no mira la forma', "else { const malos = comparaForma(bucket, ref.forma); if (malos.length) para(", "else { const malos = arg.modo === 'comprueba' ? [] : comparaForma(bucket, ref.forma); if (malos.length) para(", { esc: { bucket: { ...FORMA, public: true } } }, null, r => r.codigo === 2],
  ['--comprueba sin mirar la edad del catalogo', 'if (edadMin > VIGENCIA_CATALOGO_MIN) para(', 'if (false) para(', { esc: { bucket: { ...FORMA } } }, 'viejo', r => r.codigo === 2],
  ['--comprueba sin exigir el catalogo', "if (!arg.catalogo) para(", 'if (false) para(', { esc: { bucket: { ...FORMA } } }, ['--proyecto', 'produccion', '--comprueba'], r => r.codigo === 2 && /falta el CSV/.test(r.salida)],
  ['sin la LIMPIEZA MANUAL', 'if (e instanceof Para && escribio) log(', 'if (false) log(', { esc: { ...PUBLICADO, permite: { anon: ['sube'] } } }, SONDA, r => /LIMPIEZA MANUAL/.test(r.salida)],
]) {
  let m
  try { m = await montaje({ ...o, muta: { f: S, de, a, nombre } }) } catch (e) { if (process.env.PRUEBA_FUENTE && /no aplica/.test(e.message)) { ver(`(contraprueba: el mutante «${nombre}» no existe en el ancla)`, true); continue } throw e }
  const r = await m.corre(args === null ? COMPRUEBA(escribeCatalogo(m)) : args === 'viejo' ? COMPRUEBA(escribeCatalogo(m, { hora: new Date(Date.now() - 61 * 60000) })) : args)
  ver(`mutante «${nombre}»: sale en ROJO`, !bien(r), ultimaLinea(r.salida))
  await m.cierra()
}

// ───────────────────────── las claves nunca salen
titulo('las claves nunca salen')
const trozos = [EMAIL, PASSWORD, CLAVES.servidor, CLAVES.publicable, CLAVES.servidor.slice(10, 26), CLAVES.publicable.slice(15, 31), jwtDe(REF_P).split('.')[1].slice(0, 20), jwtDe(REF_R).split('.')[1].slice(0, 20), CUENTA]
oraculo('CB-SIN-CLAVES', `ningun trozo de clave, del email, la contraseña, el JWT ni el id de la cuenta en ninguna salida (${salidas.length} ejecuciones)`, !salidas.some(s => trozos.some(t => s.includes(t))))
fin()
