// lib/mercado/http429.mjs — el 429 de Storage: QUE SE APUNTA y CUANTO SE ESPERA
// (orden 1-321, opcion B de la Fase R; CTO 30-nov).
//
// 1 · Lo que se apunta, SIEMPRE (tambien en produccion; solo log, no cambia
//     nada): de cada 429, el campo `error` del cuerpo, su `message` y la
//     cabecera Retry-After. storage-js se queda solo con el mensaje y pierde
//     `error` y las cabeceras, asi que se recogen en el fetch del cliente
//     (registro429().envuelve) y el almacen los pega a su error (http429).
//     BF-02 (CTO 6-oct): nada ajeno sale tal cual si puede llevar una URL, una
//     clave o un trozo de contenido. Por eso:
//       · error: de una lista cerrada; si no, «otro» y los 16 hex de su sha256;
//       · message: tal cual SOLO si tiene forma de frase corta sin nada que
//         parezca una URL, una ruta, una clave o un token; si no, «(ajeno)» y
//         los 16 hex de su sha256 y su longitud;
//       · Retry-After: segundos enteros (o una fecha HTTP, pasada a segundos);
//         si no se entiende, «ilegible».
// 2 · Cuanto se espera: SOLO en la relectura de un trozo (lectura idempotente)
//     y SOLO con --proyecto rama (lib/mercado/publica-v1.mjs). Acotado: como
//     mucho ESPERA_RAMA.intentos esperas y ESPERA_RAMA.totalMs en total POR TROZO (B3-03, r3); cada
//     espera es el Retry-After (si llega y no pasa de maxUnaMs; nunca menos
//     que la tabla) o la de la tabla. Agotado: PARA como hoy. En produccion, ninguna espera: el primer
//     429 corta (MD-03).
import { createHash } from 'crypto'

export const ESPERA_RAMA = Object.freeze({ intentos: 3, esperasMs: Object.freeze([2000, 4000, 8000]), maxUnaMs: 15000, totalMs: 30000 })

// codigos documentados de Storage (pagina de codigos de error) y el del codigo abierto de supabase/storage
export const ERRORES_429 = new Set(['too_many_connections', 'TooManyRequests', 'SlowDown', 'DatabaseTimeout', 'DatabaseError', 'InternalError'])
const sha16 = s => createHash('sha256').update(String(s)).digest('hex').slice(0, 16)
const FRASE = /^[A-Za-z0-9 .,;:'()_-]{1,160}$/
const PELIGRO = /\bhttps?:|www\.|sb_|eyJ|bearer|apikey|token|key=|[A-Za-z0-9_-]{16,}|\d+\.\d+\.\d+|[0-9a-f]*:[0-9a-f]*:/i   // B1-03/B2-02: ni un ref (20 letras) ni una IP (v4 o v6). B4-06 (r4): «HTTP 429» no es una URL
// B3-04 (revisor r3): ni un host (palabra.palabra), ni un puerto, ni una direccion (@, (at)), ni una palabra de
// credencial, ni una tira de 8+ con letras Y cifras (un trozo de clave o de hex, aunque vaya partido)
const PELIGRO_R3 = /[A-Za-z0-9]\.[A-Za-z]{2,}|:\d{2,5}\b|@|\(at\)|\[at\]|\b(?:key|secret|password|passwd|pwd|user|usuario|host|credential)s?\b|(?<![A-Za-z0-9_])(?=[A-Za-z0-9_]*\d)(?=[A-Za-z0-9_]*[A-Za-z])[A-Za-z0-9_]{8,}(?![A-Za-z0-9_])/i   // B4-06 (r4): el _ no corta la tira

export function errorDe(v) {
  if (v == null || v === '') return 'sin error'
  return ERRORES_429.has(v) ? v : `otro ${sha16(v)}`
}
export function mensajeDe(v) {
  if (v == null || v === '') return 'sin message'
  const s = String(v)
  // B2-06: un codigo de la lista cerrada (p. ej. too_many_connections) dentro del texto no cuenta como tira larga.
  // B3-04 (r3): se quita SIN dejar hueco: si iba pegado a dos trozos, los trozos se juntan y cuentan como tira larga
  const sinCodigos = [...ERRORES_429].reduce((t, c) => t.split(c).join(''), s)
  return FRASE.test(s) && !PELIGRO.test(sinCodigos) && !PELIGRO_R3.test(sinCodigos) ? s : `(ajeno) ${sha16(s)} · ${s.length} caracteres`
}
// → segundos (entero ≥ 0) | null (sin cabecera) | 'ilegible'
export function retryAfterDe(v, ahoraMs = Date.now()) {
  if (v == null || String(v).trim() === '') return null
  const s = String(v).trim()
  if (/^\d{1,6}$/.test(s)) return Number(s)
  const t = Date.parse(s)
  if (/^[A-Z][a-z]{2}, \d{2} [A-Z][a-z]{2} \d{4} \d{2}:\d{2}:\d{2} GMT$/.test(s) && Number.isFinite(t)) return Math.max(0, Math.ceil((t - ahoraMs) / 1000))
  return 'ilegible'
}

// la ficha de un 429 (ya saneada): de su cuerpo crudo (texto, puede no ser JSON) y su Retry-After
export function ficha429({ cuerpo = null, retryAfter = null, ahoraMs = Date.now() } = {}) {
  let j = null
  try { j = cuerpo == null ? null : JSON.parse(cuerpo) } catch { j = null }
  const o = j && typeof j === 'object' && !Array.isArray(j) ? j : {}
  return {
    // B3-08 (r3): un cuerpo vacio es «sin cuerpo», no la huella del vacio
    error: cuerpo == null || cuerpo === '' ? 'sin cuerpo' : j == null ? `cuerpo no JSON ${sha16(cuerpo)}` : errorDe(typeof o.error === 'string' ? o.error : null),
    message: mensajeDe(typeof o.message === 'string' ? o.message : null),
    retryAfter: retryAfterDe(retryAfter, ahoraMs),
  }
}
export const SIN_FICHA = Object.freeze({ error: 'sin cuerpo (no recogido)', message: 'sin message', retryAfter: null })
export const describe429 = f => `error ${f.error} · message ${f.message} · Retry-After ${f.retryAfter == null ? 'sin cabecera' : f.retryAfter === 'ilegible' ? 'ilegible' : `${f.retryAfter} s`}`

// ¿es un 429? (storage-js: status HTTP o el statusCode del cuerpo)
export const es429 = e => e != null && (e.status === 429 || String(e.statusCode) === '429')

// el fetch del cliente de Storage, que apunta la ficha del ULTIMO 429. El
// publicador va en serie: el ultimo 429 es el de la peticion que acaba de
// fallar. toma() lo devuelve y lo borra (no se reutiliza para otro error).
export function registro429({ maxCuerpo = 4096, ahora = Date.now } = {}) {
  let ultimo = null
  return {
    // B1-02 (revisor r1): la ficha es la de la ULTIMA peticion, nunca una anterior (el cerrojo comparte el cliente):
    // se borra al empezar cada peticion; y el 429 se reconoce como lo hace storage-js (statusCode, si no code)
    envuelve: f => Object.assign(async (url, init) => {
      ultimo = null
      const res = await f(url, init)
      if (res.status >= 400) {
        let cuerpo = null
        try { cuerpo = (await res.clone().text()).slice(0, maxCuerpo) } catch { cuerpo = null }
        let sc = null
        try { const j = JSON.parse(cuerpo); sc = j?.statusCode || j?.code } catch { sc = null }
        if (res.status === 429 || String(sc) === '429') ultimo = ficha429({ cuerpo, retryAfter: res.headers.get('retry-after'), ahoraMs: ahora() })
      }
      return res
    }, f.conLimite != null ? { conLimite: f.conLimite } : {}),   // B1-06: la marca del plazo sigue a la vista
    toma() { const f = ultimo; ultimo = null; return f },
  }
}

// la espera del intento n (1, 2, 3...) de la rama, o null si ya no se espera
export function esperaRama(f, intento, esperado, politica = ESPERA_RAMA) {
  if (intento > politica.intentos) return null
  // B2-03 (revisor r2): un Retry-After que llega y no se entiende (7+ cifras, decimales, otra forma de fecha) no se espera: PARA
  if (f?.retryAfter === 'ilegible') return null
  const ra = typeof f?.retryAfter === 'number' ? f.retryAfter * 1000 : null
  const tabla = politica.esperasMs[Math.min(intento, politica.esperasMs.length) - 1]
  // B1-04 (revisor r1): un Retry-After de 0 o ya pasado no deja releer sin esperar: nunca menos que la tabla
  const ms = ra != null && ra <= politica.maxUnaMs ? Math.max(ra, tabla) : ra != null ? null : tabla
  if (ms == null || esperado + ms > politica.totalMs) return null
  return ms
}
