import { avisa } from './avisos'
// ORDEN 1-199 (PSIMM9-01..04): LA SESION MONTADA. Toda escritura de la pagina de una sesion se pide para la sesion que esta
// montada EN ESE MOMENTO. La pagina (components/_SessionInner.js) se monta una vez por sesion (pages/session/[id].js, key=id)
// y fija aqui su id al montarse; no lo quita al desmontarse: asi el guardado de salida de A (que se pide en el desmontaje de
// A, antes de que B se monte) sigue siendo de la sesion montada. Defensa: si algo (un temporizador o una respuesta tardia de
// la sesion anterior) pide escribir en otra, no se escribe y se avisa. Se comprueba AL PEDIR, no al enviar: lo que ya se
// encolo para A sale para A.
let montada = null, instancia = null
// ORDEN 1-204 (r4l, PSIMM11-02): ademas del id, la INSTANCIA de pagina montada (gen: una marca unica por montaje) y como leer su
// marco (marco()): un guardado pedido por una pagina ya desmontada de la MISMA sesion usa el marco de la que esta montada
export const fijaSesionMontada = (id, { gen, marco } = {}) => { montada = id == null ? null : String(id); instancia = montada == null ? null : { id: montada, gen, marco } }
export const instanciaMontada = () => instancia
export const sesionMontada = () => montada
// Sin pagina de sesion montada todavia (montada = null: los hooks fuera de la pagina, p. ej. en las pruebas de nodo) no hay
// con que comparar y no se comprueba; la pagina la fija en su primer efecto, antes que cualquier escritura suya
export function esDeLaSesionMontada(sid, que) {
  if (montada == null) return true
  if (sid != null && String(sid) === montada) return true
  avisa(`No se ha guardado ${que}: era de otra sesión (ya no está abierta). No se ha cambiado nada.`)
  return false
}
