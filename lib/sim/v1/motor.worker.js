// EL WORKER DEL MOTOR (orden 1-334, bloque 2): el unico sitio de la web que importa el motor (lib/sim/v1/motor-navegador.mjs
// → lib/motor y lib/servidor/calculo.mjs). Fuera del hilo de la pagina: el calculo no le quita fotogramas a la animacion
// del Play. La pagina lo crea con new Worker(new URL('./motor.worker.js', import.meta.url)) y le habla por mensajes:
//   { id, op: 'inicia', fijados, manifiestos }      → { id, ok: true }
//   { id, op: 'anade', trozos, faltan }             → { id, ok: true }
//   { id, op: 'faltan', desde, hasta }              → { id, ok: true, valor: [{ dia }] }
//   { id, op: 'calcula', fila, intencion }          → { id, ok: true, valor: resultado | { rechazo } | { faltan } | { otraVersion } }
//   un error                                        → { id, ok: false, error: '…' } (solo el mensaje)
// El resultado lleva BigInt dentro del estado ya serializado (JSON con {"$b"}) y en los eventos: postMessage los copia
// (structured clone admite BigInt).
import { creaMotorNavegador } from './motor-navegador.mjs'

let motor = null
const ops = {
  inicia: ({ fijados, manifiestos }) => { motor = creaMotorNavegador({ fijados, manifiestos }) },
  anade: ({ trozos, faltan }) => motor.anade({ trozos, faltan }),
  faltan: ({ desde, hasta }) => motor.faltanDias({ desde, hasta }),
  calcula: ({ fila, intencion }) => motor.calcula({ fila, intencion }),
}
self.onmessage = async ({ data }) => {
  const { id, op, ...arg } = data ?? {}
  try {
    if (!ops[op]) throw new Error(`op desconocida: ${op}`)
    if (op !== 'inicia' && !motor) throw new Error('el motor no esta iniciado')
    const valor = await ops[op](arg)
    self.postMessage({ id, ok: true, ...(valor === undefined ? {} : { valor }) })
  } catch (e) {
    self.postMessage({ id, ok: false, error: String(e?.message ?? e) })
  }
}
