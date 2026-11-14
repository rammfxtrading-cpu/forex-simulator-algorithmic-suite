// EL CORTE DE RED de los procesos hijo de pruebas/mercado-v1-crea-bucket.mjs: el script real habla HTTP con el doble de la
// Storage API (pruebas/storage-api-falsa.mjs), que escucha en 127.0.0.1. Se carga con --import antes que el script:
//   · fetch, net.connect y net.Socket.connect: SOLO a 127.0.0.1 (o a un socket Unix); cualquier otro destino lanza
//     «RED BLOQUEADA (solo 127.0.0.1)»;
//   · http(s).request, tls, http2, dgram y dns: cortados (el fetch de Node no los usa para una IP literal).
// ⚠️ Capa JS, como pruebas/sin-red.mjs. La barrera de sistema (aislar.sh) corta tambien 127.0.0.1: esta prueba no entra
//    en la tanda hasta pasar el doble a un socket Unix.
import net from 'node:net'
import tls from 'node:tls'
import http from 'node:http'
import https from 'node:https'
import http2 from 'node:http2'
import dgram from 'node:dgram'
import dns from 'node:dns'
import { syncBuiltinESMExports } from 'node:module'

const corta = q => () => { throw new Error('RED BLOQUEADA (solo 127.0.0.1): ' + q) }
const local = h => h === '127.0.0.1'
const conecta = net.connect
// (net.connect llama a socket.connect con sus argumentos ya normalizados, en un array: se mira dentro)
const destino = a => { if (Array.isArray(a[0])) return destino(a[0]); const o = a[0]; if (o && typeof o === 'object') return o.path ? { unix: true } : { host: o.host ?? 'localhost' }; if (typeof o === 'string' && isNaN(Number(o))) return { unix: true }; return { host: typeof a[1] === 'string' ? a[1] : 'localhost' } }
net.connect = net.createConnection = (...a) => { const d = destino(a); if (d.unix || local(d.host)) return conecta(...a); throw new Error('RED BLOQUEADA (solo 127.0.0.1): net.connect ' + d.host) }
const conectaSocket = net.Socket.prototype.connect
net.Socket.prototype.connect = function (...a) { const d = destino(a); if (d.unix || local(d.host)) return conectaSocket.apply(this, a); throw new Error('RED BLOQUEADA (solo 127.0.0.1): net.Socket.connect ' + d.host) }
const fetchOriginal = globalThis.fetch
globalThis.fetch = async (u, o) => {
  let host
  try { host = new URL(u instanceof Request ? u.url : String(u)).hostname } catch { throw new Error('RED BLOQUEADA (solo 127.0.0.1): fetch sin URL valida') }
  if (!local(host)) throw new Error('RED BLOQUEADA (solo 127.0.0.1): fetch ' + host)
  return fetchOriginal(u, o)
}
tls.connect = corta('tls.connect')
http.request = http.get = corta('http.request')
https.request = https.get = corta('https.request')
http2.connect = corta('http2.connect')
dgram.createSocket = corta('dgram.createSocket')
for (const k of ['lookup', 'lookupService', 'resolve', 'resolve4', 'resolve6', 'resolveAny']) {
  if (typeof dns[k] === 'function') dns[k] = corta('dns.' + k)
  if (dns.promises && typeof dns.promises[k] === 'function') dns.promises[k] = corta('dns.promises.' + k)
}
syncBuiltinESMExports()
