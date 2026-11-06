// Lapidas y legado en el cliente de la etapa 1 (diseño sim-004, d1–d3, h.9, o.8).
// Hoy no hay ninguna: llegan con el corte (sim-004) y las RPC de sim-003.
//   lapida  terminal = 'borrada' → fuera de listados, contadores y metricas (d1).
//           Solo 'borrada': 'revocada' y, despues, 'superado' siguen visibles.
//   legado  legado = true → «Simulador anterior», solo lectura, borrar por
//           POST /api/sim/borrar (d2, d3)
export const esLapida = s => s?.terminal === 'borrada'
export const sinLapidas = lista => (lista || []).filter(s => !esLapida(s))
export const esLegado = s => s?.legado === true
export const ETIQUETA_LEGADO = 'Simulador anterior'
// ORDEN 1-233 (D-14): el aviso de solo lectura, el ya aprobado (1-127 (2)) y el mismo que usan los cierres y el paso de fase
export const TEXTO_SOLO_LECTURA = 'Esta sesión es del Simulador anterior: solo lectura.'
// ORDEN 1-233 (D-14): con una sesion «Simulador anterior» la pagina no avanza (ni Play, ni Step, ni Go to) ni guarda nada de la
// sesion (dibujos, configuracion del grafico, marco, progreso). Si el alumno lo intenta, se le dice; la base (sql/sim-011) lo
// rechaza igual si algo se escapara. Devuelve true si hay que parar.
export function paraSiLegado(soloLecturaRef, avisa) {
  if (!soloLecturaRef?.current) return false
  if (avisa) avisa(TEXTO_SOLO_LECTURA)
  return true
}
