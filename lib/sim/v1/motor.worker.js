// EL WORKER DEL MOTOR (orden 1-334, bloque 2; 1-335, bloque 4): el unico sitio de la web que importa el motor (por
// lib/sim/v1/motor-ops.mjs). Fuera del hilo de la pagina: el calculo no le quita fotogramas a la animacion del Play.
// La pagina lo crea con new Worker(new URL('./motor.worker.js', import.meta.url)) (lib/sim/v1/motor-local.js) y le habla
// por mensajes { id, op, ... } → { id, ok, valor | error } (las operaciones: motor-ops.mjs). postMessage copia los BigInt
// (structured clone los admite).
import { creaOps } from './motor-ops.mjs'

const atiende = creaOps()
self.onmessage = async ({ data }) => { self.postMessage(await atiende(data)) }
