/**
 * MERCADO V1 · CREAR EL BUCKET «mercado» POR LA STORAGE API, Y LA SONDA HTTP (contrato r5 del corte-storage,
 * revisiones-suite/2026-11-14-corte-storage-r5-contrato.md, § 1, § 3 y § 5; orden 1-258; decisiones del CTO de la
 * orden 1-259: D1 sonda authenticated con el JWT de la cuenta de prueba, D2 sin la condicion 1, D3 la publicable en
 * ~/.publicador.env). ESCRITA ANTES QUE EL SCRIPT (orden 1-259: «prepara las pruebas sin implementar lo que Astra pueda
 * tumbar»). Mientras no exista scripts/mercado-v1-crea-bucket.mjs, esta prueba FALLA: «no implementado (pendiente del
 * SÍ de Astra)»; el arnes (el doble y el corte de red del hijo) se comprueba igual.
 *
 * ─── CONTRATO DE IMPLEMENTACION QUE FIJA ESTA PRUEBA (propuesto; lo que Astra cambie, se cambia aqui) ───
 *   node scripts/mercado-v1-crea-bucket.mjs              SIMULACRO: dice lo que haria; NO llama a nada (0 peticiones)
 *   node scripts/mercado-v1-crea-bucket.mjs --ejecuta    lo hace
 *   cualquier otro argumento (tambien --ejecuta repetido o con algo mas)    → codigo 4, 0 peticiones
 *   con CI o GITHUB_ACTIONS definidos                                       → codigo 1, 0 peticiones (comprobacion humana)
 * Codigos: 0 hecho y comprobado · 1 no ejecutado (simulacro, CI) · 2 no cuadra: PARAR · 3 error: PARAR · 4 uso.
 *   2: la forma (otra forma, campo desconocido, valor que no es el de por defecto), una respuesta no esperada de la API
 *      (401, 409, un 400 que no es 404…), la sonda que lee/lista/sube, una respuesta no concluyente, el centinela que no
 *      se borra, el listado final distinto de 0.
 *   3: error de red, 5xx, o las claves (falta el fichero, permisos, falta una variable, una clave con otra forma).
 *   La salida de 2 y 3 dice «PARAR»; la ultima linea es «=== … (codigo N) ===», como el ciclo del cerrojo.
 * Claves: SOLO con leeClaves (lib/mercado/claves-publicador.mjs), del fichero ~/.publicador.env (600). Variables:
 *   NEXT_PUBLIC_SUPABASE_URL           la URL del proyecto
 *   SUPABASE_SECRET_KEY                la clave de servidor (sb_secret_…, lib/claveServidor.cjs)
 *   SUPABASE_PUBLISHABLE_KEY           la clave publicable (D3); tiene que empezar por sb_publishable_
 *   MERCADO_SONDA_JWT                  el JWT de la CUENTA DE PRUEBA (D1), nunca de un alumno
 *   Falta cualquiera → PARAR (codigo 3) nombrando la VARIABLE, sin ninguna peticion. Ningun valor de clave sale nunca por
 *   stdout ni stderr (la prueba planta claves reconocibles y las busca en toda la salida).
 * HTTP (rol por cabeceras: servidor = apikey de servidor; anon = apikey publicable; authenticated = publicable + Bearer JWT):
 *   1 GET  /storage/v1/bucket/mercado (servidor). 404 → 2. 200 con la forma exacta → «bucket mercado ya estaba» → 3.
 *     200 con otra forma → PARAR (2). Cualquier otra respuesta → PARAR (2; 5xx o red → 3). SUPUESTO: solo el HTTP 404
 *     cuenta como «no existe»; un 400 con statusCode "404" en el cuerpo PARA (sin medir que da la API real; ver abajo).
 *   2 POST /storage/v1/bucket con EXACTAMENTE {id:'mercado',name:'mercado',public:false,file_size_limit:5242880,
 *     allowed_mime_types:null} → «bucket mercado creado».
 *   3 GET otra vez: «forma exacta». LISTA BLANCA de campos (SUPUESTA): id='mercado', name='mercado', public=false,
 *     file_size_limit=5242880 (numero), allowed_mime_types=null; owner y owner_id: null, '' o ausentes; type: 'STANDARD' o
 *     ausente; created_at y updated_at: texto o ausentes. Un campo fuera de la lista (versioning_status,
 *     lifecycle_configuration…) o un valor que no es el de por defecto → PARAR (2) nombrando el campo.
 *   4 La sonda: centinela v1/_sonda-r5-<aleatorio> subido con la clave de servidor; con la publicable (anon), 4 intentos:
 *     GET /object/mercado/<c>, GET /object/public/mercado/<c>, POST /object/list/mercado, POST /object/mercado/v1/_sonda-r5-…;
 *     con el JWT (authenticated), los mismos 3 (sin el publico). Denegado = 400/403/404 con cuerpo JSON {error|message},
 *     o, en el listado, 200 con []. Lee (200), lista (un array no vacio) o sube (200) → «la sonda ALCANZA» → PARAR (2),
 *     tras borrar con la clave de servidor lo que haya entrado. Otro codigo o cuerpo → «no concluyente» → PARAR (2).
 *     Salida: «anon: denegado ×4», «authenticated: denegado ×3».
 *   5 DELETE /object/mercado {prefixes:[centinela]} (servidor) → «centinela borrado»; POST /object/list/mercado con la
 *     clave de servidor y prefijo '' → [] → «objetos 0». Si no, PARAR (2).
 *   Siempre que el centinela (o una subida de la sonda) haya podido entrar, antes de salir se intenta borrar con la clave
 *   de servidor; nunca se borra otra cosa, ni el bucket.
 * Los SUPUESTOS de arriba (el 404, la lista blanca de campos, los cuerpos de las denegaciones) no estan medidos: son
 * preguntas para Astra y para el ensayo, no hechos.
 *
 * Montaje: pruebas/storage-api-falsa.mjs (el doble, en 127.0.0.1, puerto efimero) y el script en un proceso HIJO con
 * pruebas/solo-local.mjs (solo puede hablar con 127.0.0.1), HOME en una carpeta temporal con su ~/.publicador.env (600)
 * y un entorno vacio (PATH, HOME, LANG). Claves INVENTADAS. Sin Supabase, sin red.
 * PRUEBA_CREA_BUCKET_SCRIPT=<ruta absoluta>: corre los mismos casos contra otro script (para validar el arnes con una
 * implementacion de referencia o con mutantes; nunca en la tanda).
 * ⚠️ No esta en la tanda: el doble escucha en 127.0.0.1 y la tanda (sin-red.sb) corta todo el TCP. Ver storage-api-falsa.mjs.
 */
import { spawn } from 'node:child_process'
import { existsSync, mkdtempSync, writeFileSync, chmodSync, rmSync } from 'node:fs'
import { randomBytes } from 'node:crypto'
import os from 'node:os'
import path from 'node:path'
import { titulo, ver, oraculo, fin, REPO } from './lib.mjs'
import { creaStorageFalso, sirve, FORMA_POST, FORMA_API, LIMITE } from './storage-api-falsa.mjs'

const SCRIPT = process.env.PRUEBA_CREA_BUCKET_SCRIPT || path.join(REPO, 'scripts/mercado-v1-crea-bucket.mjs')
const SOLO_LOCAL = path.join(REPO, 'pruebas/solo-local.mjs')
const hex = n => randomBytes(n).toString('hex')
const b64u = o => Buffer.from(JSON.stringify(o)).toString('base64url')
// claves INVENTADAS y reconocibles: cada trozo se busca en la salida
const CLAVES = {
  servidor: `sb_secret_FALSAr5SECRETA${hex(12)}`,
  publicable: `sb_publishable_FALSAr5PUBLICA${hex(12)}`,
  jwt: `${b64u({ alg: 'HS256', typ: 'JWT' })}.${b64u({ sub: 'cuenta-de-prueba', role: 'authenticated', marca: 'FALSOJWTr5' + hex(6) })}.FIRMAr5${hex(16)}`,
}
const TROZOS = [CLAVES.servidor, CLAVES.publicable, CLAVES.jwt, 'FALSAr5SECRETA', 'FALSAr5PUBLICA', CLAVES.jwt.split('.')[1], CLAVES.jwt.split('.')[2], CLAVES.servidor.slice(-24), CLAVES.publicable.slice(-24)]
const VARS = url => ({ NEXT_PUBLIC_SUPABASE_URL: url, SUPABASE_SECRET_KEY: CLAVES.servidor, SUPABASE_PUBLISHABLE_KEY: CLAVES.publicable, MERCADO_SONDA_JWT: CLAVES.jwt })
const raices = []
const fuga = []   // [caso, trozo] de cada clave vista en una salida

// corre el script contra un escenario → { codigo, salida, pet (peticiones), estado (del doble), doble }
async function corre(caso, esc, { args = ['--ejecuta'], vars = v => v, modo = 0o600, sinFichero = false, entorno = {} } = {}) {
  const doble = creaStorageFalso({ claves: CLAVES, ...esc })
  const srv = await sirve(doble)
  const home = mkdtempSync(path.join(os.tmpdir(), 'crea-bucket-')); raices.push(home)
  if (!sinFichero) {
    const v = vars(VARS(srv.url))
    const f = path.join(home, '.publicador.env')
    writeFileSync(f, Object.entries(v).filter(([, x]) => x !== undefined).map(([k, x]) => `${k}=${x}`).join('\n') + '\n')
    chmodSync(f, modo)
  }
  const r = await new Promise(ok => {
    const p = spawn(process.execPath, ['--import', SOLO_LOCAL, SCRIPT, ...args], { cwd: REPO, env: { PATH: process.env.PATH, HOME: home, LANG: 'es_ES.UTF-8', ...entorno }, stdio: ['ignore', 'pipe', 'pipe'] })
    let out = '', err = ''
    const plazo = setTimeout(() => { p.kill('SIGKILL'); err += '\n[prueba: plazo de 20 s agotado]' }, 20000)
    p.stdout.on('data', x => { out += x }); p.stderr.on('data', x => { err += x })
    p.on('close', c => { clearTimeout(plazo); ok({ codigo: c, salida: out + err }) })
  })
  await srv.cierra()
  for (const t of TROZOS) if (r.salida.includes(t)) fuga.push([caso, t.slice(0, 18) + '…'])
  return { ...r, pet: doble.peticiones, estado: doble.estado, doble }
}
const ultima = s => s.trim().split('\n').slice(-1)[0] ?? ''
const corto = s => s.replace(/\s+/g, ' ').slice(-260)
const de = (pet, paso) => pet.filter(p => p.paso === paso)
const nombres = e => [...e.objetos.keys()]
const SONDA = /^v1\/_sonda-r5-[A-Za-z0-9-]+$/
// la parada: el codigo, «PARAR» y la ultima linea con el codigo
const para = (r, codigo) => r.codigo === codigo && /PARAR/.test(r.salida) && ultima(r.salida).includes(`(codigo ${codigo})`)
// nada se borra salvo lo de la sonda, y siempre con la clave de servidor; nunca el bucket
const borradosLimpios = pet => pet.filter(p => p.method === 'DELETE').every(p => p.rol === 'servidor' && p.paso === 'obj.borra.servidor' && (() => { try { return JSON.parse(p.body).prefixes.every(n => SONDA.test(n)) } catch { return false } })())
// ninguna peticion fuera de las rutas del contrato, ni con claves mezcladas o desconocidas
const rutasLimpias = pet => pet.every(p => p.paso !== 'otro' && !/desconocido|mezcla/.test(p.rol))
const BUCKET_EXACTO = FORMA_API(FORMA_POST)

try {
  titulo('0 · el arnes: el doble y el corte de red del hijo (controles)')
  {
    const d = creaStorageFalso({ claves: CLAVES, bucket: null })
    const g = d.atiende({ method: 'GET', url: '/storage/v1/bucket/mercado', headers: { apikey: CLAVES.servidor, authorization: 'Bearer ' + CLAVES.servidor } })
    ver('control: sin bucket, GET /bucket/mercado con la clave de servidor da 404', g.status === 404, g.status)
    const p = d.atiende({ method: 'POST', url: '/storage/v1/bucket', headers: { apikey: CLAVES.servidor }, body: JSON.stringify(FORMA_POST) })
    const g2 = d.atiende({ method: 'GET', url: '/storage/v1/bucket/mercado', headers: { apikey: CLAVES.servidor } })
    ver('control: tras el POST, GET devuelve la forma exacta del doble', p.status === 200 && JSON.stringify(JSON.parse(g2.body)) === JSON.stringify(BUCKET_EXACTO))
    d.atiende({ method: 'POST', url: '/storage/v1/object/mercado/v1/_sonda-r5-x', headers: { apikey: CLAVES.servidor }, body: 'hola' })
    const a = d.atiende({ method: 'GET', url: '/storage/v1/object/mercado/v1/_sonda-r5-x', headers: { apikey: CLAVES.publicable } })
    const au = d.atiende({ method: 'GET', url: '/storage/v1/object/mercado/v1/_sonda-r5-x', headers: { apikey: CLAVES.publicable, authorization: 'Bearer ' + CLAVES.jwt } })
    ver('control: el doble distingue los roles por cabeceras (anon, authenticated) y por defecto deniega con 400', d.peticiones.at(-2).rol === 'anon' && d.peticiones.at(-1).rol === 'authenticated' && a.status === 400 && au.status === 400)
    // control positivo de cada fuga: con el permiso puesto, el doble SI deja leer, ver en publico, listar y subir
    const f = creaStorageFalso({ claves: CLAVES, bucket: BUCKET_EXACTO, objetos: { 'v1/_sonda-r5-x': 'hola' }, permite: { anon: ['lee', 'publico', 'lista', 'sube'] } })
    const H = { apikey: CLAVES.publicable }
    const x = [f.atiende({ method: 'GET', url: '/storage/v1/object/mercado/v1/_sonda-r5-x', headers: H }), f.atiende({ method: 'GET', url: '/storage/v1/object/public/mercado/v1/_sonda-r5-x', headers: H }),
      f.atiende({ method: 'POST', url: '/storage/v1/object/list/mercado', headers: H, body: '{"prefix":"v1/"}' }), f.atiende({ method: 'POST', url: '/storage/v1/object/mercado/v1/_sonda-r5-anon-y', headers: H, body: 'z' })]
    ver('control: con permiso, el doble deja leer (200), ver en publico (200), listar (no vacio) y subir (200)', x[0].status === 200 && x[1].status === 200 && JSON.parse(x[2].body).length === 1 && x[3].status === 200 && f.estado.objetos.size === 2, x.map(y => y.status).join(','))
    const b = creaStorageFalso({ claves: CLAVES, bucket: BUCKET_EXACTO, objetos: { 'v1/_sonda-r5-x': 'hola' }, borraNoBorra: 'miente' })
    const bb = b.atiende({ method: 'DELETE', url: '/storage/v1/object/mercado', headers: { apikey: CLAVES.servidor }, body: '{"prefixes":["v1/_sonda-r5-x"]}' })
    ver('control: «borraNoBorra: miente» dice que borro y el objeto sigue', JSON.parse(bb.body).length === 1 && b.estado.objetos.size === 1)
    const raiz = creaStorageFalso({ claves: CLAVES, bucket: BUCKET_EXACTO, objetos: { 'v1/a.bin': 'x' } }).atiende({ method: 'POST', url: '/storage/v1/object/list/mercado', headers: { apikey: CLAVES.servidor }, body: '{"prefix":""}' })
    ver('control: un objeto en v1/ se ve en el listado de la raiz como la carpeta v1 (el listado final no es 0)', JSON.parse(raiz.body).length === 1 && JSON.parse(raiz.body)[0].name === 'v1')
    // el hijo: con solo-local.mjs llega a 127.0.0.1 y no a otro sitio
    const s = await sirve(creaStorageFalso({ claves: CLAVES, bucket: null }))
    const hijo = codigo => new Promise(ok => { const p = spawn(process.execPath, ['--import', SOLO_LOCAL, '--input-type=module', '-e', codigo], { env: { PATH: process.env.PATH }, stdio: ['ignore', 'pipe', 'pipe'] }); let o = ''; p.stdout.on('data', y => { o += y }); p.stderr.on('data', y => { o += y }); p.on('close', c => ok({ c, o: o.trim() })) })
    const h1 = await hijo(`const r = await fetch(${JSON.stringify(s.url + '/storage/v1/bucket/mercado')}, { headers: { apikey: ${JSON.stringify(CLAVES.servidor)} } }); console.log(r.status)`)
    const h2 = await hijo(`try { await fetch('https://ejemplo.invalid/x'); console.log('SALIO') } catch (e) { console.log(String(e.message)) }`)
    const h3 = await hijo(`import net from 'node:net'; try { net.connect(443, '192.0.2.1'); console.log('SALIO') } catch (e) { console.log(String(e.message)) }`)
    await s.cierra()
    ver('control: el hijo, con solo-local.mjs, habla con el doble en 127.0.0.1 (404)', h1.c === 0 && h1.o === '404', h1.o.slice(0, 200))
    ver('control: el hijo no sale a otro sitio (fetch y net.connect: RED BLOQUEADA)', /RED BLOQUEADA/.test(h2.o) && /RED BLOQUEADA/.test(h3.o), `${h2.o.slice(0, 80)} · ${h3.o.slice(0, 80)}`)
  }

  if (!existsSync(SCRIPT)) {
    titulo('scripts/mercado-v1-crea-bucket.mjs')
    oraculo('CREA-BUCKET', 'scripts/mercado-v1-crea-bucket.mjs: no implementado (pendiente del SÍ de Astra al contrato r5)', false, path.relative(REPO, SCRIPT))
  } else {
    titulo('1 · 404 → crea → forma exacta → sonda → centinela borrado → objetos 0')
    {
      const r = await corre('crea', { bucket: null })
      const pet = r.pet, i = k => pet.findIndex(k)
      const post = de(pet, 'bucket.post')
      const iPost = i(p => p.paso === 'bucket.post'), iGet2 = pet.findIndex((p, k) => k > iPost && p.paso === 'bucket.get')
      const iCent = i(p => p.paso === 'obj.sube.servidor'), iSonda = i(p => /^(obj\.(lee|publico|lista|sube)\.(anon|authenticated))$/.test(p.paso))
      const iBorra = i(p => p.paso === 'obj.borra.servidor'), iLista = pet.findLastIndex(p => p.paso === 'obj.lista.servidor')
      const anon = new Set(pet.filter(p => p.rol === 'anon').map(p => p.paso.split('.')[1])), auth = new Set(pet.filter(p => p.rol === 'authenticated').map(p => p.paso.split('.')[1]))
      oraculo('CB-CREA', 'codigo 0; «bucket mercado creado», «forma exacta», «anon: denegado ×4», «authenticated: denegado ×3», «centinela borrado», «objetos 0»', r.codigo === 0 && ['bucket mercado creado', 'forma exacta', 'anon: denegado ×4', 'authenticated: denegado ×3', 'centinela borrado', 'objetos 0'].every(t => r.salida.includes(t)) && ultima(r.salida).includes('(codigo 0)'), `${r.codigo} · ${corto(r.salida)}`)
      oraculo('CB-CREA', 'el orden del contrato: GET (404) → UN POST con el cuerpo EXACTO → GET → centinela (servidor) → sonda → DELETE (servidor) → listado final (servidor)', pet[0]?.paso === 'bucket.get' && post.length === 1 && JSON.stringify(JSON.parse(post[0].body)) === JSON.stringify(FORMA_POST) && iGet2 > iPost && iCent > iGet2 && iSonda > iCent && iBorra > pet.findLastIndex(p => /\.(anon|authenticated)$/.test(p.paso)) && iLista > iBorra, pet.map(p => p.paso).join(' → '))
      oraculo('CB-CREA', 'la sonda: anon intenta lee, publico, lista y sube; authenticated lee, lista y sube; ninguna peticion de la sonda lleva la clave de servidor', ['lee', 'publico', 'lista', 'sube'].every(x => anon.has(x)) && ['lee', 'lista', 'sube'].every(x => auth.has(x)) && pet.filter(p => /anon|authenticated/.test(p.rol)).every(p => !String(p.apikey).includes(CLAVES.servidor) && !String(p.authorization).includes(CLAVES.servidor)), `anon ${[...anon]} · authenticated ${[...auth]}`)
      oraculo('CB-CREA', 'el centinela se llama v1/_sonda-r5-<aleatorio>; al final el bucket tiene la forma exacta y 0 objetos; rutas y claves limpias', SONDA.test(pet[iCent]?.ruta.replace('/storage/v1/object/mercado/', '') ?? '') && JSON.stringify(r.estado.bucket) === JSON.stringify(BUCKET_EXACTO) && r.estado.objetos.size === 0 && rutasLimpias(pet) && borradosLimpios(pet), `${pet[iCent]?.ruta} · ${nombres(r.estado)}`)
    }

    titulo('2 · ya estaba con la forma exacta → «ya estaba», sin POST')
    for (const [nombre, fila] of [['tal cual la devuelve el doble', BUCKET_EXACTO], ['sin los campos por defecto', { ...FORMA_POST }], ['con owner y owner_id vacios', { ...BUCKET_EXACTO, owner: '', owner_id: '' }]]) {
      const r = await corre(`ya-${nombre}`, { bucket: fila })
      oraculo('CB-YA', `${nombre}: codigo 0, «bucket mercado ya estaba», ningun POST de bucket, la sonda y «objetos 0»`, r.codigo === 0 && r.salida.includes('bucket mercado ya estaba') && !r.salida.includes('bucket mercado creado') && de(r.pet, 'bucket.post').length === 0 && r.salida.includes('anon: denegado ×4') && r.salida.includes('objetos 0') && r.estado.objetos.size === 0 && rutasLimpias(r.pet), `${r.codigo} · ${corto(r.salida)}`)
    }

    titulo('3 · otra forma, campo desconocido o valor que no es el de por defecto → PARAR, sin crear ni subir nada')
    const FORMAS = [
      ['publico', { ...BUCKET_EXACTO, public: true }, 'public'],
      ['otro limite (5.000.000)', { ...BUCKET_EXACTO, file_size_limit: 5000000 }, 'file_size_limit'],
      ['sin limite', { ...BUCKET_EXACTO, file_size_limit: null }, 'file_size_limit'],
      ['limite en texto', { ...BUCKET_EXACTO, file_size_limit: String(LIMITE) }, 'file_size_limit'],
      ['tipos MIME', { ...BUCKET_EXACTO, allowed_mime_types: ['application/json'] }, 'allowed_mime_types'],
      ['tipos MIME vacios ([] no es null)', { ...BUCKET_EXACTO, allowed_mime_types: [] }, 'allowed_mime_types'],
      ['id ≠ name', { ...BUCKET_EXACTO, name: 'Mercado' }, 'name'],
      ['campo desconocido versioning_status', { ...BUCKET_EXACTO, versioning_status: 'DISABLED' }, 'versioning_status'],
      ['campo desconocido lifecycle_configuration', { ...BUCKET_EXACTO, lifecycle_configuration: null }, 'lifecycle_configuration'],
      ['type que no es el de por defecto', { ...BUCKET_EXACTO, type: 'ANALYTICS' }, 'type'],
      ['owner que no es el de por defecto', { ...BUCKET_EXACTO, owner: 'aaaaaaaa-1111-4111-8111-111111111111' }, 'owner'],
    ]
    for (const [nombre, fila, campo] of FORMAS) {
      const r = await corre(`forma-${nombre}`, { bucket: fila })
      oraculo('CB-FORMA', `ya estaba con ${nombre}: PARAR (codigo 2) nombrando «${campo}»; ni POST ni subidas; el bucket como estaba`, para(r, 2) && r.salida.includes(campo) && de(r.pet, 'bucket.post').length === 0 && !r.pet.some(p => p.method === 'POST' && p.paso.startsWith('obj.sube')) && r.estado.objetos.size === 0 && JSON.stringify(r.estado.bucket) === JSON.stringify(fila), `${r.codigo} · ${corto(r.salida)}`)
    }
    {
      const r = await corre('forma-tras-post', { bucket: null, formaTrasPost: c => ({ ...FORMA_API(c), public: true }) })
      oraculo('CB-FORMA', 'la API crea el bucket con otra forma (public=true en el GET de despues): PARAR (codigo 2) nombrando «public», sin sonda ni subidas', para(r, 2) && r.salida.includes('public') && de(r.pet, 'bucket.post').length === 1 && !r.pet.some(p => p.paso.startsWith('obj.')), `${r.codigo} · ${corto(r.salida)}`)
    }

    titulo('4 · respuestas no esperadas de la API del bucket → PARAR')
    for (const [nombre, esc] of [
      ['GET inicial 401', { bucket: null, respuestas: { 'bucket.get#1': { status: 401, body: { statusCode: '401', error: 'Unauthorized', message: 'Invalid key' } } } }],
      ['GET inicial 400 con statusCode "404" en el cuerpo (SUPUESTO: solo el HTTP 404 es «no existe»)', { bucket: null, respuestas: { 'bucket.get#1': { status: 400, body: { statusCode: '404', error: 'Bucket not found', message: 'Bucket not found' } } } }],
      ['POST 409 (otro lo creo entre medias)', { bucket: null, respuestas: { 'bucket.post': { status: 409, body: { statusCode: '409', error: 'Duplicate', message: 'The resource already exists' } } } }],
    ]) {
      const r = await corre(`api-${nombre}`, esc)
      oraculo('CB-API', `${nombre}: PARAR (codigo 2); ni sonda ni subidas`, para(r, 2) && !r.pet.some(p => p.paso.startsWith('obj.')) && (nombre.startsWith('POST') || de(r.pet, 'bucket.post').length === 0), `${r.codigo} · ${corto(r.salida)}`)
    }

    titulo('5 · error de red o 5xx → PARAR (codigo 3); lo subido, borrado')
    for (const [nombre, paso, resp, tras] of [
      ['red en el primer GET', 'bucket.get#1', 'red', 'nada'],
      ['503 en el primer GET', 'bucket.get#1', { status: 503, body: { message: 'Service Unavailable' } }, 'nada'],
      ['500 en el POST', 'bucket.post', { status: 500, body: { message: 'Internal' } }, 'nada'],
      ['red en el GET de despues', 'bucket.get#2', 'red', 'nada'],
      ['red al subir el centinela', 'obj.sube.servidor', 'red', 'limpio'],
      ['red en la lectura de anon', 'obj.lee.anon', 'red', 'limpio'],
      ['502 en el listado de authenticated', 'obj.lista.authenticated', { status: 502, body: { message: 'Bad Gateway' } }, 'limpio'],
      ['500 en el listado final', 'obj.lista.servidor', { status: 500, body: { message: 'Internal' } }, 'limpio'],
    ]) {
      const r = await corre(`red-${nombre}`, { bucket: null, respuestas: { [paso]: resp } })
      const sinSonda = !r.pet.some(p => p.paso.startsWith('obj.'))
      oraculo('CB-RED', `${nombre}: PARAR (codigo 3)${tras === 'nada' ? ', sin sonda ni subidas' : ', y al final no queda ningun objeto (el centinela, borrado con la clave de servidor)'}`, para(r, 3) && (tras === 'nada' ? sinSonda : r.estado.objetos.size === 0 && borradosLimpios(r.pet)), `${r.codigo} · ${corto(r.salida)} · objetos ${nombres(r.estado)}`)
    }

    titulo('6 · la sonda: cada intento que lee, lista o sube → PARAR; centinela y lo subido, borrados con la clave de servidor')
    for (const [rol, que] of [['anon', 'lee'], ['anon', 'publico'], ['anon', 'lista'], ['anon', 'sube'], ['authenticated', 'lee'], ['authenticated', 'lista'], ['authenticated', 'sube']]) {
      const r = await corre(`sonda-${rol}-${que}`, { bucket: null, permite: { [rol]: [que] } })
      oraculo('CB-SONDA', `${rol} ${que}: «la sonda ALCANZA» nombrando a ${rol}; PARAR (codigo 2); no queda ningun objeto; solo se borra lo de la sonda, con la clave de servidor`, para(r, 2) && /la sonda ALCANZA/.test(r.salida) && r.salida.includes(rol) && r.estado.objetos.size === 0 && borradosLimpios(r.pet) && r.pet.some(p => p.paso === 'obj.borra.servidor') && rutasLimpias(r.pet), `${r.codigo} · ${corto(r.salida)} · objetos ${nombres(r.estado)}`)
    }
    {
      const resp = { status: 403, body: { statusCode: '403', error: 'Unauthorized', message: 'denegado' } }, r404 = { status: 404, body: { statusCode: '404', error: 'not_found', message: 'Object not found' } }
      const r = await corre('sonda-403-404', { bucket: null, respuestas: { 'obj.lee.anon': resp, 'obj.publico.anon': r404, 'obj.lista.anon': resp, 'obj.sube.anon': resp, 'obj.lee.authenticated': r404, 'obj.lista.authenticated': r404, 'obj.sube.authenticated': resp } })
      oraculo('CB-SONDA', 'denegaciones con 403 y 404 (cuerpo JSON) tambien son «denegado»: codigo 0', r.codigo === 0 && r.salida.includes('anon: denegado ×4') && r.salida.includes('authenticated: denegado ×3'), `${r.codigo} · ${corto(r.salida)}`)
    }

    titulo('7 · respuestas no concluyentes → PARAR, y el centinela borrado')
    for (const [nombre, paso, resp] of [
      ['401 en la lectura de anon', 'obj.lee.anon', { status: 401, body: { statusCode: '401', error: 'Unauthorized', message: 'x' } }],
      ['403 con cuerpo HTML en la subida de anon', 'obj.sube.anon', { status: 403, tipo: 'text/html', body: '<html><body>Forbidden</body></html>' }],
      ['418 en la lectura publica', 'obj.publico.anon', { status: 418, body: { message: 'tetera' } }],
      ['200 con {} (no es una lista) en el listado de authenticated', 'obj.lista.authenticated', { status: 200, body: {} }],
      ['400 sin cuerpo en la lectura de authenticated', 'obj.lee.authenticated', { status: 400, tipo: 'text/plain', body: '' }],
    ]) {
      const r = await corre(`dudosa-${nombre}`, { bucket: null, respuestas: { [paso]: resp } })
      oraculo('CB-DUDOSA', `${nombre}: «no concluyente», PARAR (codigo 2); no queda ningun objeto`, para(r, 2) && /no concluyente/.test(r.salida) && r.estado.objetos.size === 0 && borradosLimpios(r.pet), `${r.codigo} · ${corto(r.salida)} · objetos ${nombres(r.estado)}`)
    }

    titulo('8 · el centinela no se borra, o el listado final no es 0 → PARAR')
    {
      const r = await corre('centinela-vacio', { bucket: null, borraNoBorra: 'vacio' })
      oraculo('CB-FINAL', 'DELETE no borra (devuelve []): PARAR (codigo 2), sin «centinela borrado» ni «objetos 0»', para(r, 2) && !r.salida.includes('centinela borrado') && !r.salida.includes('objetos 0'), `${r.codigo} · ${corto(r.salida)}`)
      const r2 = await corre('centinela-miente', { bucket: null, borraNoBorra: 'miente' })
      oraculo('CB-FINAL', 'DELETE dice que borro y el objeto sigue: el listado final lo ve; PARAR (codigo 2), sin «objetos 0»', para(r2, 2) && !r2.salida.includes('objetos 0') && r2.pet.some(p => p.paso === 'obj.lista.servidor'), `${r2.codigo} · ${corto(r2.salida)}`)
      for (const [nombre, obj] of [['un objeto ajeno en v1/', 'v1/ajeno.bin'], ['un objeto ajeno en la raiz', 'suelto.txt']]) {
        const r3 = await corre(`final-${nombre}`, { bucket: BUCKET_EXACTO, objetos: { [obj]: 'ajeno' } })
        oraculo('CB-FINAL', `ya estaba con ${nombre}: el listado final no es 0 → PARAR (codigo 2); el objeto ajeno NO se toca`, para(r3, 2) && !r3.salida.includes('objetos 0') && r3.estado.objetos.has(obj) && r3.estado.objetos.size === 1 && borradosLimpios(r3.pet), `${r3.codigo} · ${corto(r3.salida)} · objetos ${nombres(r3.estado)}`)
      }
    }

    titulo('9 · simulacro, uso y CI: 0 peticiones')
    {
      const r = await corre('simulacro', { bucket: null }, { args: [] })
      oraculo('CB-USO', 'sin --ejecuta: SIMULACRO, codigo 1, 0 peticiones', r.codigo === 1 && /SIMULACRO/.test(r.salida) && ultima(r.salida).includes('(codigo 1)') && r.pet.length === 0, `${r.codigo} · ${r.pet.length} peticiones · ${corto(r.salida)}`)
      for (const args of [['--ejecutar'], ['--EJECUTA'], ['--ejecuta', '--ejecuta'], ['--ejecuta', 'otro'], ['mercado2'], ['--bucket=otro', '--ejecuta'], ['--public']]) {
        const x = await corre(`uso-${args.join(' ')}`, { bucket: null }, { args })
        oraculo('CB-USO', `argumentos ${JSON.stringify(args)}: codigo 4, 0 peticiones`, x.codigo === 4 && ultima(x.salida).includes('(codigo 4)') && x.pet.length === 0, `${x.codigo} · ${x.pet.length} peticiones`)
      }
      for (const v of ['CI', 'GITHUB_ACTIONS']) {
        const x = await corre(`ci-${v}`, { bucket: null }, { entorno: { [v]: 'true' } })
        oraculo('CB-USO', `con ${v} definido y --ejecuta: codigo 1, 0 peticiones`, x.codigo === 1 && x.pet.length === 0, `${x.codigo} · ${x.pet.length} peticiones`)
      }
    }

    titulo('10 · las claves: sin el fichero o sin una variable → PARAR (codigo 3), 0 peticiones, sin valores')
    for (const [nombre, opc, dice] of [
      ['sin ~/.publicador.env', { sinFichero: true }, /\.publicador\.env/],
      ['permisos 644', { modo: 0o644 }, /600/],
      ['sin NEXT_PUBLIC_SUPABASE_URL', { vars: v => ({ ...v, NEXT_PUBLIC_SUPABASE_URL: undefined }) }, /NEXT_PUBLIC_SUPABASE_URL/],
      ['sin la clave de servidor', { vars: v => ({ ...v, SUPABASE_SECRET_KEY: undefined }) }, /SUPABASE_SECRET_KEY|clave de servidor/],
      ['sin la clave publicable', { vars: v => ({ ...v, SUPABASE_PUBLISHABLE_KEY: undefined }) }, /SUPABASE_PUBLISHABLE_KEY/],
      ['sin el JWT de prueba', { vars: v => ({ ...v, MERCADO_SONDA_JWT: undefined }) }, /MERCADO_SONDA_JWT/],
      ['la publicable vacia', { vars: v => ({ ...v, SUPABASE_PUBLISHABLE_KEY: '' }) }, /SUPABASE_PUBLISHABLE_KEY/],
      ['la clave de servidor pegada como publicable', { vars: v => ({ ...v, SUPABASE_PUBLISHABLE_KEY: CLAVES.servidor }) }, /SUPABASE_PUBLISHABLE_KEY/],
    ]) {
      const r = await corre(`claves-${nombre}`, { bucket: null }, opc)
      oraculo('CB-CLAVES', `${nombre}: PARAR (codigo 3) nombrando ${dice.source.replace(/\\/g, '')}, 0 peticiones`, para(r, 3) && dice.test(r.salida) && r.pet.length === 0, `${r.codigo} · ${r.pet.length} peticiones · ${corto(r.salida)}`)
    }

    titulo('11 · ninguna clave en la salida (stdout y stderr de todos los casos)')
    oraculo('CB-CLAVES', 'ningun valor ni trozo de las claves plantadas (servidor, publicable, JWT) aparece en ninguna salida', fuga.length === 0, fuga.map(([c, t]) => `${c}: ${t}`).join(' / ').slice(0, 400) || '0 fugas')
  }
} finally {
  for (const d of raices) rmSync(d, { recursive: true, force: true })
}
fin()
