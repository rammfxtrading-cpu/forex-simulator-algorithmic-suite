// EL PLAY LOCAL EN LAS PRUEBAS (orden 1-335, bloque 4: las aceptaciones del Play viejo, adaptadas). Desde el bloque 3 el
// Play de v1 es el bucle de v0 (lib/replayEngine.js play: requestAnimationFrame) y el servidor confirma por detras. En Node,
// pruebas/entorno.mjs deja un requestAnimationFrame que no llama nunca: aqui, uno CONTROLADO (los fotogramas los da la
// prueba, con su marca de tiempo), para animar el motor REAL vela a vela hasta una vela y pausar ahi, como el alumno.
//   const raf = rafControlado()            instala requestAnimationFrame/cancelAnimationFrame (globales)
//   raf.frame(ms)                          un fotograma, ms despues del anterior
//   await raf.hasta(engine, t)             fotogramas de 1000/speed ms (una vela por fotograma) hasta que lo visible
//                                          llegue a t (o el Play deje de sonar); devuelve lo visible. NO pausa
//   motorReal(velas, desde)                un ReplayEngine real cargado (el de la pagina)
//   workerEnProceso()                      el Worker del motor en proceso (lib/sim/v1/motor-ops.mjs, el mismo codigo sin el
//                                          hilo): para creaPantallaV1({ creaWorker }) (el provisional, D1)
//   await raf.hasta(engine, t, { cadaVela })  cadaVela: async () => {} tras cada vela (un testigo, o esperar al provisional)
import { importa } from './lib.mjs'

export function rafControlado() {
  let cola = [], ahora = 1000, n = 0
  globalThis.requestAnimationFrame = cb => { cola.push(cb); return ++n }
  globalThis.cancelAnimationFrame = () => {}
  const frame = (ms = 16) => { ahora += ms; const c = cola; cola = []; for (const f of c) f(ahora) }
  return {
    frame,
    pendientes: () => cola.length,
    async hasta(engine, t, { max = 200000, cadaVela = null } = {}) {
      // el primer fotograma solo fija la marca (lib/replayEngine.js _tickFrame); despues, una vela por fotograma
      const dt = 1000 / (engine.speed || 1) * 1.0000001
      for (let i = 0; i < max && engine.isPlaying && (engine.currentTime == null || engine.currentTime < t); i++) {
        const antes = engine.currentTime
        frame(dt)
        await Promise.resolve()
        if (cadaVela && engine.currentTime !== antes) await cadaVela()
      }
      return engine.currentTime
    },
  }
}

let RE = null
export async function motorReal(velas, desde = null) {
  RE ??= (await importa('lib/replayEngine.js')).default
  const e = new RE()
  e.load(velas, desde)
  return e
}

let OPS = null
export async function cargaOps() { OPS ??= await importa('lib/sim/v1/motor-ops.mjs'); return OPS }
export function workerEnProceso() {
  if (!OPS) throw new Error('play-controlado: await cargaOps() antes')
  const atiende = OPS.creaOps()
  const w = { onmessage: null, postMessage(m) { Promise.resolve().then(() => atiende(m)).then(res => w.onmessage?.({ data: res })) }, terminate() {} }
  return w
}
// espera (reloj real) a que el provisional de la pantalla alcance lo visible (o no haya nada por delante)
export async function provisionalAlDia(av, engine, ms = 5000) {
  const t0 = Date.now()
  while (Date.now() - t0 < ms) {
    if (!av.adelantado() || av.provisional === engine.currentTime) return true
    await new Promise(r => setTimeout(r, 5))
  }
  return false
}
