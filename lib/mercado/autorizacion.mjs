// lib/mercado/autorizacion.mjs — HASTA CUANDO VALE --descarga-autorizada (orden 1-193, P5, del CTO).
// --descarga-autorizada (scripts/mercado-v1-publica.mjs, -verifica.mjs y -descarga.mjs) lee los 27 anuales del bucket
// forex-data de PRODUCCION (9 pares × 2024…año en curso; solo lectura, con la clave de servidor) en lugar de la copia
// local. La regla del CTO del 5-oct: ningun anual sin su si; el si valia hasta el 2-nov y SOLO estaba escrito en
// comentarios. Desde r4f la fecha la COMPRUEBA el codigo: fuera de ella (o sin ella) la opcion PARA con el codigo 4
// sin pedir nada.
// Renovacion (orden 1-193, P5): hasta 7 dias despues del corte previsto. El dia del corte NO esta fijado: la fecha es un
// ⟦HUECO P5⟧ y, mientras lo sea, --descarga-autorizada no vale. Se rellena aqui (AAAA-MM-DD, el ULTIMO dia que vale, en
// UTC), por commit, cuando el CTO fije el corte. Nunca se inventa.
export const DESCARGA_AUTORIZADA_HASTA = null   // ⟦HUECO P5: AAAA-MM-DD = dia del corte + 7, lo fija el CTO⟧

// → { ok: true } | { ok: false, motivo }. ahora: ISO; hasta: AAAA-MM-DD o null
export function descargaAutorizada(ahora, hasta = DESCARGA_AUTORIZADA_HASTA) {
  if (hasta == null) return { ok: false, motivo: '--descarga-autorizada no tiene fecha de autorizacion (⟦HUECO P5⟧ en lib/mercado/autorizacion.mjs: la fija el CTO, corte + 7 dias): no se descarga nada' }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(hasta)) || Number.isNaN(Date.parse(hasta + 'T00:00:00Z'))) return { ok: false, motivo: `--descarga-autorizada: la fecha de autorizacion «${hasta}» no es AAAA-MM-DD: no se descarga nada` }
  const hoy = String(ahora).slice(0, 10)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(hoy)) return { ok: false, motivo: '--descarga-autorizada: no se sabe que dia es hoy: no se descarga nada' }
  if (hoy > hasta) return { ok: false, motivo: `--descarga-autorizada vencio el ${hasta} (hoy ${hoy}, UTC): hace falta un si nuevo del CTO; no se descarga nada` }
  return { ok: true }
}
