// UN DOBLE DE LA STORAGE API Y DE AUTH DE SUPABASE para pruebas/mercado-v1-crea-bucket.mjs (contrato r5 del corte-storage,
// ronda 4, § 2 y § 3). Escucha en un SOCKET UNIX (la tanda corta todo el TCP; los sockets Unix siguen abiertos: sin-red.sb).
// Datos y claves INVENTADOS. Las respuestas de denegacion son SUPUESTAS (las reales se miden en P0): la prueba usa una
// referencia de ensayo con estas mismas formas.
//
// escenario: {
//   claves: { servidor, publicable, jwt }, cuenta: { id },          el /auth/v1/user del JWT
//   jwtCaducado: bool,                                              /auth/v1/user → 401
//   bucket: null | fila, objetos: { ruta: Buffer|texto },           el estado inicial
//   permite: { anon: [op…], authenticated: [op…] },                 lo que la «RLS» concede (por defecto, nada)
//   forzar: { '<rol>.<op>' | '<rol>.<op>#n': { status, body } | 'red' | 'aplica-y-corta' },
//   retener: [ '<rol>.<op>' | '<rol>.<op>#n' ],                      la peticion no responde; su efecto, al soltar
//   borraNoBorra: bool,                                             el DELETE del servidor devuelve [] y no borra
//   formaExtra: { campo: valor }, formaQuita: [campo]               la forma del bucket que devuelve el GET
//   aparece: { k: '<rol>.<op>#n', ruta }                            tras esa peticion, aparece un objeto en otra ruta
// }
// ops: settings, user, buckets, bucket.get, bucket.post, lee, lee-autenticado, publico, firma, lista, sube, put, upsert,
//      mover, copiar, borra. Rol: servidor (apikey de servidor), anon (publicable), authenticated (publicable + Bearer JWT).
import http from 'node:http'

export const DENEGADO = {
  lee: { status: 400, body: { statusCode: '404', error: 'not_found', message: 'Object not found' } },
  firma: { status: 400, body: { statusCode: '404', error: 'not_found', message: 'Object not found' } },
  escritura: { status: 400, body: { statusCode: '403', error: 'Unauthorized', message: 'new row violates row-level security policy' } },
  mover: { status: 400, body: { statusCode: '404', error: 'not_found', message: 'Object not found' } },
}
export const FORMA = { id: 'mercado', name: 'mercado', owner: null, public: false, type: 'STANDARD', file_size_limit: 5242880, allowed_mime_types: null, created_at: '2026-11-14T09:00:00.000Z', updated_at: '2026-11-14T09:00:00.000Z' }

export function creaDoble(esc) {
  const e = { permite: {}, forzar: {}, retener: [], objetos: {}, ...esc }
  const estado = { bucket: e.bucket ? { ...e.bucket } : null, objetos: new Map(Object.entries(e.objetos).map(([k, v]) => [k, Buffer.from(v)])) }
  const peticiones = [], vistas = {}, retenidas = []
  const forma = () => { const f = { ...FORMA, ...(e.formaExtra ?? {}) }; for (const k of e.formaQuita ?? []) delete f[k]; return f }
  const rolDe = h => {
    const api = h.apikey, au = h.authorization, bearer = typeof au === 'string' && au.startsWith('Bearer ') ? au.slice(7) : null
    if (api === e.claves.servidor && !bearer) return 'servidor'
    if (api === e.claves.publicable && !bearer) return 'anon'
    if (api === e.claves.publicable && bearer === e.claves.jwt) return 'authenticated'
    return 'desconocido'
  }
  const puede = (rol, op) => rol === 'servidor' ? ['lee', 'lee-autenticado', 'lista', 'sube', 'upsert', 'borra', 'bucket.get', 'bucket.post', 'buckets'].includes(op) : (e.permite[rol] ?? []).includes(op)
  const json = (status, body) => ({ status, body: Buffer.from(JSON.stringify(body)) })
  const listado = (prefijo, buscar = '') => {
    const p = prefijo, vistos = new Map()
    for (const n of [...estado.objetos.keys()].sort()) {
      if (!n.startsWith(p)) continue
      const resto = n.slice(p.length), barra = resto.indexOf('/')
      const nombre = barra >= 0 ? resto.slice(0, barra) : resto
      if (buscar && !nombre.includes(buscar)) continue
      if (!vistos.has(nombre)) vistos.set(nombre, { name: nombre, id: barra >= 0 ? null : 'id-' + nombre })
    }
    return [...vistos.values()]
  }

  // → { op, rol, efecto: () => respuesta }. El efecto se aplica al responder (o al soltar una retenida)
  function clasifica(metodo, ruta, h, cuerpo, consulta = new URLSearchParams()) {
    const rol = rolDe(h)
    let j = null; try { j = cuerpo.length ? JSON.parse(cuerpo.toString('utf8')) : null } catch { j = null }
    let m
    const R = (op, efecto) => ({ op, rol, efecto })
    // el LOGIN de la cuenta de prueba (grant_type=password): con la publicable y el email y la contraseña del escenario
    if (metodo === 'POST' && ruta === '/auth/v1/token') return R('token', () => rol === 'anon' && consulta.get('grant_type') === 'password' && j?.email === e.cuenta.email && j?.password === e.cuenta.password ? json(200, { access_token: e.claves.jwt, token_type: 'bearer', user: { id: e.cuenta.id } }) : json(400, { error: 'invalid_grant', error_description: 'Invalid login credentials' }))
    if (metodo === 'GET' && ruta === '/auth/v1/settings') return R('settings', () => rol === 'anon' ? json(200, { external: {} }) : json(401, { message: 'Invalid API key' }))
    if (metodo === 'GET' && ruta === '/auth/v1/user') return R('user', () => rol === 'authenticated' && !e.jwtCaducado ? json(200, { id: e.cuenta.id, role: 'authenticated', email: 'prueba@ejemplo.test' }) : json(401, { code: 401, msg: 'invalid JWT' }))
    // una credencial que Storage no acepta: 401 en todo /storage (no se confunde con una denegacion de la RLS)
    if (ruta.startsWith('/storage/') && rol === 'desconocido') return R('credencial', () => json(401, { statusCode: '401', error: 'Unauthorized', message: 'invalid signature' }))
    if (metodo === 'GET' && ruta === '/storage/v1/bucket') return R('buckets', () => rol === 'servidor' ? json(200, [{ id: 'forex-data', name: 'forex-data' }, ...(estado.bucket ? [{ id: 'mercado', name: 'mercado' }] : [])]) : json(200, []))
    if (metodo === 'GET' && (m = ruta.match(/^\/storage\/v1\/bucket\/([^/]+)$/))) return R('bucket.get', () => rol === 'servidor' && estado.bucket && m[1] === 'mercado' ? json(200, estado.bucket) : json(400, { statusCode: '404', error: 'Bucket not found', message: 'Bucket not found' }))
    if (metodo === 'POST' && ruta === '/storage/v1/bucket') return R('bucket.post', () => {
      if (rol !== 'servidor') return json(400, { statusCode: '403', error: 'Unauthorized' })
      if (estado.bucket) return json(400, { statusCode: '409', error: 'Duplicate' })
      estado.bucket = forma(); return json(200, { name: j?.name })
    })
    if (metodo === 'GET' && (m = ruta.match(/^\/storage\/v1\/object\/(authenticated\/|public\/)?mercado\/(.+)$/))) {
      const op = m[1] === 'public/' ? 'publico' : m[1] ? 'lee-autenticado' : 'lee'
      return R(op, () => puede(rol, op) && estado.objetos.has(m[2]) ? { status: 200, body: estado.objetos.get(m[2]), tipo: 'application/octet-stream' } : json(DENEGADO.lee.status, DENEGADO.lee.body))
    }
    if (metodo === 'POST' && (m = ruta.match(/^\/storage\/v1\/object\/sign\/mercado\/(.+)$/))) return R('firma', () => puede(rol, 'firma') && estado.objetos.has(m[1]) ? json(200, { signedURL: '/object/sign/mercado/x?token=t' }) : json(DENEGADO.firma.status, DENEGADO.firma.body))
    if (metodo === 'POST' && ruta === '/storage/v1/object/list/mercado') return R('lista', () => puede(rol, 'lista') ? json(200, listado(String(j?.prefix ?? ''), String(j?.search ?? '')).slice(Number(j?.offset ?? 0), Number(j?.offset ?? 0) + Number(j?.limit ?? 100))) : json(200, []))
    if (metodo === 'POST' && (ruta === '/storage/v1/object/move' || ruta === '/storage/v1/object/copy')) {
      const op = ruta.endsWith('move') ? 'mover' : 'copiar'
      return R(op, () => {
        if (!puede(rol, op) || !estado.objetos.has(j?.sourceKey)) return json(DENEGADO.mover.status, DENEGADO.mover.body)
        estado.objetos.set(j.destinationKey, estado.objetos.get(j.sourceKey)); if (op === 'mover') estado.objetos.delete(j.sourceKey)
        return json(200, { message: 'Successfully' })
      })
    }
    if ((metodo === 'POST' || metodo === 'PUT') && (m = ruta.match(/^\/storage\/v1\/object\/mercado\/(.+)$/))) {
      const op = metodo === 'PUT' ? 'put' : h['x-upsert'] === 'true' ? 'upsert' : 'sube'
      return R(op, (forzado = false) => {
        if (!forzado && !puede(rol, op)) return json(DENEGADO.escritura.status, DENEGADO.escritura.body)
        if (!estado.bucket) return json(400, { statusCode: '404', error: 'Bucket not found' })
        // forzado (una escritura que llega TARDE o que corta tras aplicarse): se aplica tal cual, como en el modelo de Astra
        if (!forzado && op === 'sube' && estado.objetos.has(m[1])) return json(400, { statusCode: '409', error: 'Duplicate' })
        if (!forzado && op === 'put' && !estado.objetos.has(m[1])) return json(400, { statusCode: '404', error: 'not_found' })
        estado.objetos.set(m[1], Buffer.from(cuerpo)); return json(200, { Key: 'mercado/' + m[1] })
      })
    }
    if (metodo === 'DELETE' && ruta === '/storage/v1/object/mercado') return R('borra', () => {
      if (!puede(rol, 'borra')) return json(200, [])
      const hechos = []
      for (const n of Array.isArray(j?.prefixes) ? j.prefixes : []) if (estado.objetos.has(n)) { hechos.push({ name: n }); if (!(rol === 'servidor' && e.borraNoBorra)) estado.objetos.delete(n) }
      return json(200, rol === 'servidor' && e.borraNoBorra ? [] : hechos)
    })
    return R('otro', () => json(404, { statusCode: '404', error: 'ruta desconocida del doble' }))
  }

  function atiende(q, r) {
    const trozos = []
    q.on('data', x => trozos.push(x))
    q.on('end', () => {
      const cuerpo = Buffer.concat(trozos)
      const u = new URL(q.url, 'http://doble')
      const { op, rol, efecto } = clasifica(q.method, decodeURIComponent(u.pathname), q.headers, cuerpo, u.searchParams)
      const clave = `${rol}.${op}`
      vistas[clave] = (vistas[clave] ?? 0) + 1
      const k = `${clave}#${vistas[clave]}`
      peticiones.push({ clave, k, metodo: q.method, ruta: u.pathname, cabeceras: { ...q.headers }, cuerpo: cuerpo.toString('utf8') })
      const responde = x => { if (r.writableEnded || r.destroyed) return; r.writeHead(x.status, { 'content-type': x.tipo ?? 'application/json', connection: 'close' }); r.end(x.body) }
      if (e.retener.includes(k) || e.retener.includes(clave)) { retenidas.push({ k, suelta: () => { efecto(true); responde({ status: 200, body: Buffer.from('{}') }) } }); return }
      const f = e.forzar[k] ?? e.forzar[clave]
      if (f === 'red') { q.socket.destroy(); return }
      if (f === 'aplica-y-corta') { efecto(true); q.socket.destroy(); return }
      // aplica el efecto y responde como una denegacion: solo lo caza el oraculo de ESTADO
      if (f === 'aplica-y-deniega') { efecto(true); responde({ status: DENEGADO.escritura.status, body: Buffer.from(JSON.stringify(DENEGADO.escritura.body)) }); return }
      if (f) { responde({ status: f.status, body: Buffer.from(typeof f.body === 'string' ? f.body : JSON.stringify(f.body ?? {})) }); return }
      responde(efecto())
      // un objeto que aparece fuera de las rutas del run (lo que solo caza el listado del bucket entero)
      if (e.aparece && e.aparece.k === k) estado.objetos.set(e.aparece.enCarpeta ? decodeURIComponent(u.pathname).replace(/^\/storage\/v1\/object\/mercado\//, '').replace(/[^/]+$/, 'fantasma') : e.aparece.ruta, Buffer.from('x'))
    })
  }
  return { atiende, estado, peticiones, retenidas, cuenta: clave => peticiones.filter(p => p.clave === clave).length, suelta: () => { for (const x of retenidas.splice(0)) x.suelta() } }
}

// el servidor en un socket Unix (ruta corta: macOS admite ~104 bytes)
export async function sirve(doble, socket) {
  const srv = http.createServer((q, r) => doble.atiende(q, r))
  await new Promise((ok, mal) => { srv.once('error', mal); srv.listen(socket, ok) })
  return { cierra: () => new Promise(ok => { srv.closeAllConnections?.(); srv.close(() => ok()) }) }
}
