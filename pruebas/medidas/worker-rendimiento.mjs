// MEDIDA (orden 1-334, bloque 2): ¿le da al Worker del motor para el Play a ∞ (500 minutos de mercado por segundo) en un
// equipo modesto (CPU ×4 en Chrome)? PESADA: Chrome. Con el turno:
//   revisiones-suite/con-turno node pruebas/medidas/worker-rendimiento.mjs <carpeta PAR_AAAA.json> [AAAA-MM-DD lunes]
// 1. Empaqueta lib/sim/v1/motor.worker.js con el webpack de Next (5.90, el de la app) y los MISMOS polyfills que Next pone
//    en el navegador (crypto → crypto-browserify, buffer): lo que correria la pagina, salvo la minificacion.
// 2. El mercado REAL de los 9 pares de una semana (las copias, solo lectura), publicado en memoria como lo publica el
//    publicador; la sesion v1 creada como crear.mjs (estadoInicial) y, con el MISMO motor en Node, avanzada hasta el lunes
//    10:00 con posiciones abiertas en 4 pares (BUY/SELL con SL y TP lejos, y dos pendientes): lo que mas calcula el motor.
// 3. En Chrome (headless, el de pruebas), el Worker: inicia, añade la ventana de trozos y calcula avances «play» de 100
//    minutos (el lote de ∞, uno detras de otro, desde el estado que devuelve el anterior) durante 1.500 minutos de mercado.
//    Con la CPU a ×1 y a ×4 (Emulation.setCPUThrottlingRate: si a ×4 no tarda mas, el freno no llega al Worker y se dice).
// Salida: ms por 100 minutos (p50, p95, max) y minutos de mercado por segundo de calculo; ∞ pide 500 min/s.
import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'
import { abre } from '../navegador/cdp.mjs'
const REPO = path.resolve(import.meta.dirname, '..', '..')
const require = createRequire(import.meta.url)
const importa = p => import(pathToFileURL(path.join(REPO, p)).href)
const [dir, lunes = '2025-09-08'] = process.argv.slice(2)
if (!dir) { console.error('uso: worker-rendimiento.mjs <carpeta> [lunes]'); process.exit(2) }

// 1 · el paquete del Worker
const wp = require('next/dist/compiled/webpack/webpack'); wp.init()
const salida = path.join(REPO, '.pruebas', 'worker-medida')
fs.mkdirSync(salida, { recursive: true })
await new Promise((ok, mal) => wp.webpack({
  mode: 'production', target: 'webworker', entry: path.join(REPO, 'lib/sim/v1/motor.worker.js'), devtool: false,
  output: { path: salida, filename: 'motor.worker.js' }, optimization: { minimize: false },
  // la lista de Next 14.2 para el navegador (node_modules/next/dist/build/webpack-config.js, fallbackNodePolyfills), tal cual
  resolve: { fallback: Object.fromEntries(Object.entries({ assert: 'next/dist/compiled/assert', buffer: 'next/dist/compiled/buffer/', constants: 'next/dist/compiled/constants-browserify', crypto: 'next/dist/compiled/crypto-browserify', domain: 'next/dist/compiled/domain-browser', http: 'next/dist/compiled/stream-http', https: 'next/dist/compiled/https-browserify', os: 'next/dist/compiled/os-browserify', path: 'next/dist/compiled/path-browserify', punycode: 'next/dist/compiled/punycode', process: 'next/dist/build/polyfills/process', querystring: 'next/dist/compiled/querystring-es3', stream: 'next/dist/compiled/stream-browserify', string_decoder: 'next/dist/compiled/string_decoder', sys: 'next/dist/compiled/util/', timers: 'next/dist/compiled/timers-browserify', tty: 'next/dist/compiled/tty-browserify', util: 'next/dist/compiled/util/', vm: 'next/dist/compiled/vm-browserify', zlib: 'next/dist/compiled/browserify-zlib', events: 'next/dist/compiled/events/', setImmediate: 'next/dist/compiled/setimmediate' }).map(([k, v]) => [k, require.resolve(v)])) },
  plugins: [new wp.webpack.ProvidePlugin({ Buffer: [require.resolve('next/dist/compiled/buffer/'), 'Buffer'], process: [require.resolve('next/dist/build/polyfills/process')] })],
}, (e, st) => (e || st.hasErrors() ? mal(e ?? new Error(st.toString({ all: false, errors: true }))) : ok())))
const codigo = fs.readFileSync(path.join(salida, 'motor.worker.js'), 'utf8')
console.log(`paquete del Worker: ${(codigo.length / 1024).toFixed(0)} KB (sin minificar)`)

// 2 · el mercado real y la sesion
const P = await importa('lib/mercado/publicador-v1.mjs'), PV = await importa('lib/mercado/publica-v1.mjs')
const ME = await importa('lib/servidor/mercado.mjs'), CR = await importa('lib/servidor/crear.mjs'), TZ = await importa('lib/servidor/trozos.mjs')
const CA = await importa('lib/motor/cartera.mjs'), IN = await importa('lib/motor/instrumentos.mjs')
const { cerrojoEnMemoria } = await import('../cerrojo-falso.mjs')
const { anclados } = await import('../mercado-ancla.mjs')
const D = d => Date.parse(d + 'T00:00:00Z') / 1000
const anio = lunes.slice(0, 4), ini = D(lunes) - 10 * 86400, fin = D(lunes) + 12 * 86400
const lee = par => { const f = path.join(dir, `${par}_${anio}.json`), g = f + '.gz'; const t = fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : zlib.gunzipSync(fs.readFileSync(g)).toString('utf8'); return JSON.parse(t).filter(v => v.time >= ini && v.time < fin) }
const almacen = (() => { const o = new Map(); return { async lee(r) { return o.has(r) ? Buffer.from(o.get(r)) : null }, async sube(r, b, { upsert = false } = {}) { if (!upsert && o.has(r)) return 'existe'; o.set(r, Buffer.from(b)); return 'ok' }, async borra(r) { o.delete(r); return 'ok' }, async lista() { return [...o.keys()] } } })()
await PV.publica({ cerrojo: cerrojoEnMemoria(), almacen, planes: anclados(ME.PARES.map(par => P.planificaPar({ par, velas: lee(par), texto: '', anterior: null, diasAceptados: new Map() })), `${anio}-12-31`), dueno: 'mercado-v1-publica', ahora: '2026-10-14T09:00:00.000Z' })
const { fijados, manifiestos } = await ME.manifiestosVigentes(almacen, ME.PARES)
let est = CR.estadoInicial({ capital: '100000', challenge_type: null, date_from: ymdDe(D(lunes) - 3 * 86400) }, fijados).estado
function ymdDe(s) { return new Date(s * 1000).toISOString().slice(0, 10) }
const T0 = D(lunes) + 10 * 3600
const fS = await ME.creaLector({ almacen }).fuentes(manifiestos, { desde: D(lunes) - 3 * 86400, hasta: T0 + 2000 * 60 })
est = CA.avanza(est, T0, fS, { desde: D(lunes) - 3 * 86400 }).estado
const bid = par => Number(IN.deTicks(par, est.cotizaciones[par].bid))
for (const [par, lado, k] of [['EURUSD', 'BUY', 1], ['GBPUSD', 'SELL', -1], ['USDJPY', 'BUY', 1], ['GBPJPY', 'SELL', -1]]) {
  const d = IN.instrumento(par).digitos, pip = 10 ** -(d - 1), p = bid(par)
  const r = CA.aplica(est, { tipo: 'abrir', par, lado, orden: 'mercado', lotes: '1', sl: (p - k * 400 * pip).toFixed(d), tp: (p + k * 400 * pip).toFixed(d), cotizadoEn: est.reloj.cursor }, {})
  est = r.estado
}
for (const [par, lado, k] of [['AUDUSD', 'BUY', -1], ['USDCAD', 'SELL', 1]]) {
  const d = IN.instrumento(par).digitos, pip = 10 ** -(d - 1), p = bid(par)
  est = CA.aplica(est, { tipo: 'abrir', par, lado, orden: 'limit', lotes: '0.5', precio: (p + k * 300 * pip).toFixed(d), sl: null, tp: null }, {}).estado
}
console.log(`sesion: cursor ${new Date(est.reloj.cursor * 1000).toISOString()} · ${est.posiciones.length} posiciones · ${est.ordenes.length} pendientes`)
const filaJSON = JSON.stringify({ estado: JSON.parse(CA.serializa(est)), date_from: ymdDe(D(lunes) - 3 * 86400) })
const m0 = await TZ.ordenTrozos({ actor: 'yo', cuerpo: { session_id: '00000000-0000-4000-8000-000000000001' }, puertos: { almacen, leeSesion: async () => ({ user_id: 'yo', motor_version: 1, terminal: null, estado: JSON.parse(CA.serializa(est)) }) } })
// la fuente mira de cursor − 7 d a hasta + 7 d: dos ventanas de ≤ 15 dias (como las pedira la pantalla)
const ventanas = []
for (const [a, z] of [[-8, 0], [1, 10]]) { const w = await TZ.trozosDeVentana({ manifiestos, desde: ymdDe(D(lunes) + a * 86400), hasta: ymdDe(D(lunes) + z * 86400), almacen }); ventanas.push(JSON.stringify({ trozos: TZ.cuerpoDeTrozos(w.trozos), faltan: w.faltan })) }
const ventana = ventanas[0]
console.log(`ventanas: ${ventanas.map(v => (v.length / 1024).toFixed(0)).join(' + ')} KB · manifiestos ${(JSON.stringify(m0.cuerpo).length / 1024).toFixed(0)} KB`)

// 3 · Chrome
const b = await abre('about:blank', { tope: 600000, listo: 'true', esperaListo: 100 })
const E = b.evalua
await E(`window.__w = new Worker(URL.createObjectURL(new Blob([${JSON.stringify(codigo)}], { type: 'text/javascript' }))); window.__n = 0; window.__pide = (msg) => new Promise((ok, mal) => { const id = ++window.__n; const f = ({ data }) => { if (data.id !== id) return; window.__w.removeEventListener('message', f); data.ok ? ok(data.valor) : mal(new Error(data.error)) }; window.__w.addEventListener('message', f); window.__w.postMessage({ id, ...msg }) }); true`)
await E(`__pide({ op: 'inicia', ...${JSON.stringify(m0.cuerpo)} }).then(() => true)`)
for (const v of ventanas) await E(`__pide({ op: 'anade', ...${v} }).then(() => true)`)
async function corre(rate) {
  await b.cdp('Emulation.setCPUThrottlingRate', { rate })
  return E(`(async () => {
    let fila = ${filaJSON}; const ms = []; const T = fila.estado.reloj.cursor; let c = T
    for (let k = 0; k < 15; k++) {
      const t0 = performance.now()
      const r = await __pide({ op: 'calcula', fila, intencion: { tipo: 'avanzar', carga: { hasta: c + 100 * 60, motivo: 'play' } } })
      ms.push(performance.now() - t0)
      if (r.faltan || r.rechazo || r.otraVersion) return { error: JSON.stringify(r).slice(0, 200), ms }
      fila = { ...fila, estado: r.estado }; c = r.resumen.alcanzado
    }
    return { ms, minutos: (c - T) / 60, eventos: 0 }
  })()`)
}
// EL MISMO paquete en el hilo de la pagina (donde Emulation.setCPUThrottlingRate SI frena): un «self» falso con postMessage
await E(`(() => { const pend = new Map(); let h = null; let n = 0
  const falso = { postMessage: d => { const f = pend.get(d.id); pend.delete(d.id); d.ok ? f.ok(d.valor) : f.mal(new Error(d.error)) }, set onmessage(f) { h = f }, get onmessage() { return h } }
  new Function('self', ${JSON.stringify(codigo)})(falso)
  window.__pideHilo = msg => new Promise((ok, mal) => { const id = ++n; pend.set(id, { ok, mal }); h({ data: { id, ...msg } }) })
  return true })()`)
await E(`__pideHilo({ op: 'inicia', ...${JSON.stringify(m0.cuerpo)} }).then(() => true)`)
for (const v of ventanas) await E(`__pideHilo({ op: 'anade', ...${v} }).then(() => true)`)
async function correHilo(rate) {
  await b.cdp('Emulation.setCPUThrottlingRate', { rate })
  return E(`(async () => {
    let fila = ${filaJSON}; const ms = []; const T = fila.estado.reloj.cursor; let c = T
    for (let k = 0; k < 15; k++) {
      const t0 = performance.now()
      const r = await __pideHilo({ op: 'calcula', fila, intencion: { tipo: 'avanzar', carga: { hasta: c + 100 * 60, motivo: 'play' } } })
      ms.push(performance.now() - t0)
      if (r.faltan || r.rechazo || r.otraVersion) return { error: JSON.stringify(r).slice(0, 200), ms }
      fila = { ...fila, estado: r.estado }; c = r.resumen.alcanzado
    }
    return { ms, minutos: (c - T) / 60 }
  })()`)
}
const pct = (xs, p) => [...xs].sort((a, b) => a - b)[Math.min(xs.length - 1, Math.floor(p * (xs.length - 1) + 0.5))]
for (const rate of [1, 4]) {
  const r = await corre(rate)
  if (r.error) { console.log(`CPU ×${rate}: ERROR ${r.error}`); continue }
  const tot = r.ms.reduce((s, x) => s + x, 0)
  console.log(`CPU ×${rate}: ${r.minutos} min de mercado en ${tot.toFixed(0)} ms · por 100 min: p50 ${pct(r.ms, 0.5).toFixed(0)} ms, p95 ${pct(r.ms, 0.95).toFixed(0)} ms, max ${Math.max(...r.ms).toFixed(0)} ms · ${(r.minutos / (tot / 1000)).toFixed(0)} min/s (∞ pide 500)`)
}
for (const rate of [1, 4]) {
  const r = await correHilo(rate)
  if (r.error) { console.log(`HILO CPU ×${rate}: ERROR ${r.error}`); continue }
  const tot = r.ms.reduce((s, x) => s + x, 0)
  console.log(`HILO de la pagina, CPU ×${rate}: ${r.minutos} min en ${tot.toFixed(0)} ms · por 100 min: p50 ${pct(r.ms, 0.5).toFixed(0)} ms, p95 ${pct(r.ms, 0.95).toFixed(0)} ms, max ${Math.max(...r.ms).toFixed(0)} ms · ${(r.minutos / (tot / 1000)).toFixed(0)} min/s`)
}
await b.cdp('Emulation.setCPUThrottlingRate', { rate: 1 })
console.log(`errores de la pagina: ${JSON.stringify(b.errores.slice(0, 3))}`)
b.cierra(); process.exit(0)
