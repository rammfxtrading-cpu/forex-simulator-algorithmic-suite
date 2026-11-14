// UN DOBLE DE LA STORAGE API DE SUPABASE (contrato r5 del corte-storage, revisiones-suite/2026-11-14-corte-storage-r5-contrato.md,
// § 1, § 3 y § 5), para pruebas/mercado-v1-crea-bucket.mjs. Datos y claves INVENTADOS; no describe produccion: los codigos y
// cuerpos de las denegaciones son los supuestos del contrato (400/403/404) hasta medirlos en el ensayo.
//
// Dos capas, y no se mezclan:
//   · creaStorageFalso(escenario) → { atiende(peticion), estado, peticiones }: la LOGICA, una funcion pura sobre una peticion
//     { method, url, headers, body }. Las pruebas la llaman directamente para sus controles (el proceso de la prueba lleva
//     sin-red.mjs y no puede abrir sockets TCP).
//   · sirve(doble) → { url, cierra }: la envuelve en un servidor HTTP en 127.0.0.1 con puerto efimero, para el script real,
//     que corre en un proceso hijo (con pruebas/solo-local.mjs: solo puede hablar con 127.0.0.1).
//     ⚠️ La tanda (pruebas/aislar.sh, sin-red.sb) corta TODO el TCP, tambien 127.0.0.1 (cx01 lo dice). Para entrar en la
//     tanda hara falta un socket Unix (como cx01); hoy la orden es 127.0.0.1 y la prueba no esta en la tanda.
//
// Rutas que entiende (todo lo demas: 404 y queda apuntado como «otro», que las pruebas cuentan como fallo):
//   GET    /storage/v1/bucket/<id>              bucket.get
//   POST   /storage/v1/bucket                   bucket.post
//   POST   /storage/v1/object/<b>/<nombre>      obj.sube.<rol>
//   GET    /storage/v1/object/<b>/<nombre>      obj.lee.<rol>
//   GET    /storage/v1/object/public/<b>/<n>    obj.publico.<rol>
//   POST   /storage/v1/object/list/<b>          obj.lista.<rol>
//   DELETE /storage/v1/object/<b>               obj.borra.<rol>   (cuerpo { prefixes: [...] })
// El ROL sale de las cabeceras apikey y Authorization, comparadas con las claves del escenario:
//   servidor (la clave de servidor en apikey o en el Bearer), authenticated (publicable + Bearer del JWT de prueba),
//   anon (publicable, sin Bearer o con el Bearer de la publicable); cualquier otra combinacion, «desconocido» (401).
//
// escenario: {
//   claves: { servidor, publicable, jwt },
//   bucket: null | { ...la fila tal cual la devolveria GET },      // el estado inicial
//   formaTrasPost(cuerpo) → fila                                   // lo que guarda un POST (por defecto, FORMA_API(cuerpo))
//   objetos: { nombre: texto }                                     // objetos que ya estaban
//   permite: { anon: [...], authenticated: [...] }                 // de 'lee', 'publico', 'lista', 'sube': lo que la RLS deja
//   respuestas: { '<paso>' | '<paso>#<n>': { status, body, tipo } | 'red' }   // fuerza la respuesta (la n-esima, desde 1)
//   borraNoBorra: 'vacio' | 'miente'                               // DELETE no borra: devuelve [] o dice que si
// }
export const BUCKET = 'mercado'
export const LIMITE = 5242880
export const FORMA_POST = { id: 'mercado', name: 'mercado', public: false, file_size_limit: LIMITE, allowed_mime_types: null }
// lo que devuelve GET de un bucket creado con ese cuerpo (los campos por defecto: SUPUESTOS hasta medirlos)
export const FORMA_API = c => ({ id: c.id, name: c.name, owner: null, public: c.public, type: 'STANDARD', file_size_limit: c.file_size_limit,
  allowed_mime_types: c.allowed_mime_types, created_at: '2026-11-14T09:00:00.000Z', updated_at: '2026-11-14T09:00:00.000Z' })
export const NO_ENCONTRADO = { status: 400, body: { statusCode: '404', error: 'not_found', message: 'Object not found' } }
export const SUBIDA_DENEGADA = { status: 400, body: { statusCode: '403', error: 'Unauthorized', message: 'new row violates row-level security policy' } }

export function creaStorageFalso(esc) {
  const e = { objetos: {}, permite: {}, respuestas: {}, ...esc }
  const estado = { bucket: e.bucket ? structuredClone(e.bucket) : null, objetos: new Map(Object.entries(e.objetos).map(([k, v]) => [k, Buffer.from(v)])) }
  const peticiones = []
  const vistas = {}
  const json = (status, body) => ({ status, tipo: 'application/json', body: JSON.stringify(body) })
  const rolDe = h => {
    const api = h.apikey ?? null
    const auth = h.authorization ?? null
    const bearer = typeof auth === 'string' && auth.startsWith('Bearer ') ? auth.slice(7) : null
    const { servidor, publicable, jwt } = e.claves
    const todos = [api, bearer].filter(x => x != null)
    if (todos.includes(servidor)) return todos.every(x => x === servidor) ? 'servidor' : 'mezcla'
    if (api === publicable && bearer === jwt) return 'authenticated'
    if (api === publicable && (bearer === null || bearer === publicable)) return 'anon'
    return 'desconocido'
  }
  const permitido = (rol, que) => (e.permite[rol] ?? []).includes(que)
  const listado = prefijo => {
    const p = prefijo.replace(/^\/+/, '')
    const vistos = new Map()
    for (const nombre of [...estado.objetos.keys()].sort()) {
      if (!nombre.startsWith(p)) continue
      const resto = nombre.slice(p.length)
      const barra = resto.indexOf('/')
      if (barra >= 0) { const carpeta = resto.slice(0, barra); if (!vistos.has(carpeta)) vistos.set(carpeta, { name: carpeta, id: null, updated_at: null, created_at: null, last_accessed_at: null, metadata: null }) }
      else vistos.set(resto, { name: resto, id: 'ffffffff-0000-4000-8000-' + String(vistos.size).padStart(12, '0'), updated_at: '2026-11-14T09:00:00.000Z', created_at: '2026-11-14T09:00:00.000Z', last_accessed_at: null, metadata: { size: estado.objetos.get(nombre).length, mimetype: 'text/plain' } })
    }
    return [...vistos.values()]
  }

  function atiende({ method, url, headers = {}, body = '' }) {
    const h = Object.fromEntries(Object.entries(headers).map(([k, v]) => [k.toLowerCase(), v]))
    const u = new URL(url, 'http://storage.falso')
    const ruta = decodeURIComponent(u.pathname)
    const rol = rolDe(h)
    let paso = 'otro', m
    if (method === 'GET' && (m = ruta.match(/^\/storage\/v1\/bucket\/([^/]+)$/))) paso = 'bucket.get'
    else if (method === 'POST' && ruta === '/storage/v1/bucket') paso = 'bucket.post'
    else if (method === 'GET' && (m = ruta.match(/^\/storage\/v1\/object\/public\/([^/]+)\/(.+)$/))) paso = `obj.publico.${rol}`
    else if (method === 'POST' && (m = ruta.match(/^\/storage\/v1\/object\/list\/([^/]+)$/))) paso = `obj.lista.${rol}`
    else if (method === 'GET' && (m = ruta.match(/^\/storage\/v1\/object\/(?!public\/|list\/)([^/]+)\/(.+)$/))) paso = `obj.lee.${rol}`
    else if (method === 'POST' && (m = ruta.match(/^\/storage\/v1\/object\/(?!public\/|list\/)([^/]+)\/(.+)$/))) paso = `obj.sube.${rol}`
    else if (method === 'DELETE' && (m = ruta.match(/^\/storage\/v1\/object\/([^/]+)$/))) paso = `obj.borra.${rol}`
    vistas[paso] = (vistas[paso] ?? 0) + 1
    const p = { n: peticiones.length + 1, method, ruta, paso, rol, apikey: h.apikey ?? null, authorization: h.authorization ?? null, body: String(body) }
    peticiones.push(p)
    const forzada = e.respuestas[`${paso}#${vistas[paso]}`] ?? e.respuestas[paso]
    if (forzada === 'red') return { red: true }
    if (forzada) return { status: forzada.status, tipo: forzada.tipo ?? 'application/json', body: typeof forzada.body === 'string' ? forzada.body : JSON.stringify(forzada.body ?? {}) }
    if (rol === 'desconocido' || rol === 'mezcla') return json(401, { statusCode: '401', error: 'Unauthorized', message: 'Invalid key' })
    const bucketDe = () => m?.[1]
    switch (paso.split('.').slice(0, 2).join('.')) {
      case 'bucket.get': {
        if (rol !== 'servidor') return json(400, { statusCode: '404', error: 'Bucket not found', message: 'Bucket not found' })
        if (!estado.bucket || estado.bucket.id !== bucketDe()) return json(404, { statusCode: '404', error: 'Bucket not found', message: 'Bucket not found' })
        return json(200, estado.bucket)
      }
      case 'bucket.post': {
        if (rol !== 'servidor') return json(403, { statusCode: '403', error: 'Unauthorized', message: 'new row violates row-level security policy' })
        let c; try { c = JSON.parse(String(body)) } catch { return json(400, { statusCode: '400', error: 'Bad Request', message: 'body' }) }
        if (estado.bucket) return json(409, { statusCode: '409', error: 'Duplicate', message: 'The resource already exists' })
        estado.bucket = (e.formaTrasPost ?? FORMA_API)(c)
        return json(200, { name: c.name })
      }
      case 'obj.sube': {
        const nombre = m[2]
        if (m[1] !== BUCKET || !estado.bucket) return json(400, { statusCode: '404', error: 'Bucket not found', message: 'Bucket not found' })
        if (rol !== 'servidor' && !permitido(rol, 'sube')) return json(SUBIDA_DENEGADA.status, SUBIDA_DENEGADA.body)
        if (estado.objetos.has(nombre)) return json(400, { statusCode: '409', error: 'Duplicate', message: 'The resource already exists' })
        estado.objetos.set(nombre, Buffer.from(String(body)))
        return json(200, { Key: `${BUCKET}/${nombre}`, Id: 'eeeeeeee-0000-4000-8000-000000000001' })
      }
      case 'obj.lee':
      case 'obj.publico': {
        const nombre = m[2]
        const abierto = rol === 'servidor' ? paso.startsWith('obj.lee') : permitido(rol, paso.startsWith('obj.lee') ? 'lee' : 'publico')
        if (m[1] !== BUCKET || !abierto || !estado.objetos.has(nombre)) return json(NO_ENCONTRADO.status, NO_ENCONTRADO.body)
        return { status: 200, tipo: 'text/plain', body: estado.objetos.get(nombre).toString() }
      }
      case 'obj.lista': {
        let c = {}; try { c = JSON.parse(String(body) || '{}') } catch { return json(400, { statusCode: '400', error: 'Bad Request', message: 'body' }) }
        if (m[1] !== BUCKET || !estado.bucket) return json(400, { statusCode: '404', error: 'Bucket not found', message: 'Bucket not found' })
        if (rol !== 'servidor' && !permitido(rol, 'lista')) return json(200, [])
        return json(200, listado(String(c.prefix ?? '')))
      }
      case 'obj.borra': {
        let c = {}; try { c = JSON.parse(String(body) || '{}') } catch { return json(400, { statusCode: '400', error: 'Bad Request', message: 'body' }) }
        if (rol !== 'servidor') return json(200, [])
        const borrados = []
        for (const n of Array.isArray(c.prefixes) ? c.prefixes : []) {
          if (!estado.objetos.has(n)) continue
          if (e.borraNoBorra === 'vacio') continue
          borrados.push({ name: n, bucket_id: BUCKET })
          if (e.borraNoBorra !== 'miente') estado.objetos.delete(n)
        }
        return json(200, borrados)
      }
    }
    return json(404, { statusCode: '404', error: 'not_found', message: 'ruta desconocida del doble' })
  }
  return { atiende, estado, peticiones }
}

// el servidor HTTP del doble: 127.0.0.1, puerto efimero. 'red' corta el socket sin responder
export async function sirve(doble) {
  const http = await import('node:http')
  const srv = http.createServer((q, r) => {
    const trozos = []
    q.on('data', x => trozos.push(x))
    q.on('end', () => {
      const out = doble.atiende({ method: q.method, url: q.url, headers: q.headers, body: Buffer.concat(trozos).toString() })
      if (out.red) { q.socket.destroy(); return }
      r.writeHead(out.status, { 'Content-Type': out.tipo ?? 'application/json', Connection: 'close' })
      r.end(out.body)
    })
  })
  // net.Server.listen pasa por dns.lookup aunque el host sea una IP literal, y sin-red.mjs (cargado en la prueba) lo corta:
  // mientras dura el listen, un lookup que SOLO resuelve '127.0.0.1' a si mismo; cualquier otro nombre sigue cortado
  const dns = (await import('node:dns')).default
  const cortado = dns.lookup
  dns.lookup = (h, o, cb) => { const f = typeof o === 'function' ? o : cb; if (h !== '127.0.0.1') return cortado(h, o, cb); return (typeof o === 'object' && o?.all) ? f(null, [{ address: h, family: 4 }]) : f(null, h, 4) }
  try { await new Promise((ok, mal) => { srv.once('error', mal); srv.listen(0, '127.0.0.1', ok) }) } finally { dns.lookup = cortado }
  const { port } = srv.address()
  return { url: `http://127.0.0.1:${port}`, puerto: port, cierra: () => new Promise(ok => { srv.closeAllConnections?.(); srv.close(() => ok()) }) }
}
