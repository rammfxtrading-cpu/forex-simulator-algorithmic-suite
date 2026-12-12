// LAS OPERACIONES DEL WORKER DEL MOTOR (orden 1-334/1-335, bloque 4). Las usa lib/sim/v1/motor.worker.js (el navegador) y,
// en proceso, las pruebas (el mismo codigo sin el hilo). SOLO las importa el Worker (pruebas/web-sin-motor.mjs): importan
// el motor (motor-navegador.mjs → lib/motor y lib/servidor/calculo.mjs) y la valoracion del servidor (lib/servidor/estado.mjs
// valoracionDe: la misma con la que /api/sim/estado valora lo confirmado).
//   inicia  { fijados, manifiestos }                     → undefined
//   anade   { trozos, faltan }                           → undefined
//   faltan  { desde, hasta }                             → [{ dia }]
//   calcula { fila, intencion }                          → el resultado del comando (como el servidor) | { rechazo } | { faltan } | { otraVersion }
//   provisional { fila, hasta }                          → EL ESTADO PROVISIONAL: el avanzar «segundo_plano» de `fila` hasta `hasta`,
//                                                          { estado, valoracion, resumen, trades } (lo que pinta la pantalla: el
//                                                          mismo sobre que /api/sim/estado, y las filas de sim_trades de sus
//                                                          cierres, las mismas que guardaria el servidor) | { faltan } | ...
//   compara { fila, hasta, estado }                      → D1: ¿el servidor confirmo lo mismo? recalcula el avanzar de `fila` hasta
//                                                          `hasta` (su alcanzado) y compara, byte a byte (CA.serializa), con su
//                                                          estado: { igual, faltan? }
import * as CA from '../../motor/cartera.mjs'
import { creaMotorNavegador } from './motor-navegador.mjs'
import { valoracionDe } from '../../servidor/estado.mjs'

const canon = e => CA.serializa(CA.deserializa(JSON.stringify(e)))

export function creaOps() {
  let motor = null
  const avanzar = hasta => ({ tipo: 'avanzar', carga: { hasta, motivo: 'segundo_plano' } })
  const ops = {
    inicia: ({ fijados, manifiestos }) => { motor = creaMotorNavegador({ fijados, manifiestos }) },
    anade: ({ trozos, faltan }) => motor.anade({ trozos, faltan }),
    faltan: ({ desde, hasta }) => motor.faltanDias({ desde, hasta }),
    calcula: ({ fila, intencion }) => motor.calcula({ fila, intencion }),
    provisional: async ({ fila, hasta }) => {
      const r = await motor.calcula({ fila, intencion: avanzar(hasta) })
      if (r.faltan || r.otraVersion || r.rechazo) return r
      return { estado: r.estado, valoracion: valoracionDe(r.estado), resumen: r.resumen, eventos: r.eventos?.length ?? 0, trades: r.trades ?? [] }
    },
    compara: async ({ fila, hasta, estado }) => {
      const r = await motor.calcula({ fila, intencion: avanzar(hasta) })
      if (r.faltan || r.otraVersion || r.rechazo) return { igual: null, ...r }
      return { igual: canon(r.estado) === canon(estado), alcanzado: r.resumen?.alcanzado ?? null }
    },
  }
  // un mensaje { id, op, ...arg } → { id, ok, valor | error }
  return async function atiende(data) {
    const { id, op, ...arg } = data ?? {}
    try {
      if (!ops[op]) throw new Error(`op desconocida: ${op}`)
      if (op !== 'inicia' && !motor) throw new Error('el motor no esta iniciado')
      const valor = await ops[op](arg)
      return { id, ok: true, ...(valor === undefined ? {} : { valor }) }
    } catch (e) {
      return { id, ok: false, error: String(e?.message ?? e) }
    }
  }
}
