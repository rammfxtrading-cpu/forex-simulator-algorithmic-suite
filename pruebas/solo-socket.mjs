// EL CORTE DE RED del proceso hijo de pruebas/mercado-v1-crea-bucket.mjs (contrato r5 del corte-storage, ronda 4). Se carga
// con --import antes que el script real:
//   · fetch: cualquier URL (https://<ref>.supabase.co/…) va al SOCKET UNIX del doble (PRUEBA_SOCKET), con su ruta y sus
//     cabeceras; respeta el AbortSignal (el plazo del script). El script no sabe que habla con un doble.
//   · net (salvo sockets Unix), tls, https, http2, dgram y dns: cortados.
import net from 'node:net'
import tls from 'node:tls'
import http from 'node:http'
import https from 'node:https'
import http2 from 'node:http2'
import dgram from 'node:dgram'
import dns from 'node:dns'
import { syncBuiltinESMExports } from 'node:module'

const SOCKET = process.env.PRUEBA_SOCKET
const pide = http.request
const corta = q => () => { throw new Error('RED BLOQUEADA (solo el socket del doble): ' + q) }
const esUnix = a => { const o = Array.isArray(a[0]) ? a[0][0] : a[0]; return (o && typeof o === 'object' && typeof o.path === 'string') || (typeof o === 'string' && isNaN(Number(o))) }
const conecta = net.connect
net.connect = net.createConnection = (...a) => { if (esUnix(a)) return conecta(...a); throw new Error('RED BLOQUEADA (solo el socket del doble): net.connect') }
const conectaSocket = net.Socket.prototype.connect
net.Socket.prototype.connect = function (...a) { if (esUnix(a)) return conectaSocket.apply(this, a); throw new Error('RED BLOQUEADA (solo el socket del doble): net.Socket.connect') }
tls.connect = corta('tls.connect')
https.request = https.get = corta('https.request')
http2.connect = corta('http2.connect')
dgram.createSocket = corta('dgram.createSocket')
for (const k of ['lookup', 'lookupService', 'resolve', 'resolve4', 'resolve6', 'resolveAny']) {
  if (typeof dns[k] === 'function') dns[k] = corta('dns.' + k)
  if (dns.promises && typeof dns.promises[k] === 'function') dns.promises[k] = corta('dns.promises.' + k)
}
http.request = http.get = corta('http.request')
syncBuiltinESMExports()

globalThis.fetch = (u, o = {}) => new Promise((ok, mal) => {
  if (!SOCKET) return mal(new Error('RED BLOQUEADA: sin PRUEBA_SOCKET'))
  const url = new URL(String(u))
  const s = o.signal
  if (s?.aborted) return mal(s.reason)
  const cuerpo = o.body === undefined ? null : Buffer.from(o.body)
  // con content-length siempre: http.request no usa «chunked» en DELETE y el cuerpo llegaria malformado
  const q = pide({ socketPath: SOCKET, method: o.method ?? 'GET', path: url.pathname + url.search, headers: { ...(o.headers ?? {}), host: url.host, ...(cuerpo ? { 'content-length': String(cuerpo.length) } : {}) } }, r => {
    const trozos = []
    r.on('data', x => trozos.push(x))
    r.on('end', () => { s?.removeEventListener?.('abort', aborta); ok(new Response(r.statusCode === 204 ? null : Buffer.concat(trozos), { status: r.statusCode, headers: r.headers })) })
    r.on('error', e => mal(e))
  })
  const aborta = () => { q.destroy(); mal(s.reason) }
  s?.addEventListener?.('abort', aborta, { once: true })
  q.on('error', e => { if (!s?.aborted) mal(new TypeError('fetch failed')) })
  if (cuerpo) q.write(cuerpo)
  q.end()
})
