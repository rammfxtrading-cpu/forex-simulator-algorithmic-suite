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
// ORDEN 1-354 (H2): los tramos como mucho al seguir una comparacion cortada por reloj (cada uno avanza al menos un trozo)
export const TRAMOS_COMPARA = 60
const activa = e => (e?.esquema === 'reto@1' ? e.estado === 'en_curso' : e?.estado === 'activo')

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
    // ORDEN 1-354 (H2, PLAYLOCAL1): solo se compara EL MISMO HORIZONTE. Un calculo cortado por el presupuesto de reloj
    // (cortado, sin detencion y la cartera aun activa) no es una divergencia: se sigue por tramos desde donde quedo (avanzar
    // por trozos da lo mismo que de un tiron, § 3.8) hasta `hasta`; si no se llega en TRAMOS_COMPARA, indeterminado (null)
    compara: async ({ fila, hasta, estado }) => {
      let f = fila
      for (let i = 0; i < TRAMOS_COMPARA; i++) {
        const r = await motor.calcula({ fila: f, intencion: avanzar(hasta) })
        if (r.faltan || r.otraVersion || r.rechazo) return { igual: null, ...r }
        const res = r.resumen ?? {}, alc = res.alcanzado ?? null
        const porReloj = res.cortado === true && res.detencion == null && alc != null && alc < hasta && activa(r.estado)
        if (!porReloj) return { igual: canon(r.estado) === canon(estado), alcanzado: alc }
        if (f !== fila && alc <= (f.alcanzado ?? -Infinity)) break
        f = { ...fila, estado: r.estado, alcanzado: alc }
      }
      return { igual: null, motivo: 'indeterminado' }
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
