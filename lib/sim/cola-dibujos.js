// ORDEN 1-203 (PSIMM10-01): LA COLA DE DIBUJOS ES UNA POR SESION Y PAR, NO UNA POR PAGINA. Desde r4j la pagina se monta una
// vez por sesion (pages/session/[id].js, key=id): al ir A → B → A hay dos paginas de A (la que se fue y la nueva). Con una cola
// por pagina, la de la primera A seguia enviando su escena vieja DESPUES de que la nueva hubiera guardado una mas reciente, y la
// borraba. Aqui, en el modulo (sobrevive a los remontajes):
//   · los guardados de una misma sesion y par salen de uno en uno y, de los pendientes, solo el ULTIMO pedido (el de la pagina
//     nueva sustituye al de salida de la vieja si aun no habia salido);
//   · la ultima escena pedida y aun no confirmada se guarda en memoria: una pagina que carga esa sesion y par la adopta en
//     lugar de lo que diga la base (que todavia no la tiene), para no partir de una escena mas vieja.
const colas = globalThis.__simColaDibujos ??= new Map()
const de = clave => { let c = colas.get(clave); if (!c) { c = { pendiente: null, enVuelo: null, ultima: null }; colas.set(clave, c) } return c }
// escribe(elemento) → true si quedo guardado, false si no (y ya aviso)
export function pideGuardadoDibujos(clave, elemento, escribe) {
  const c = de(clave)
  c.pendiente = elemento
  c.ultima = { combined: elemento.combined, confirmada: false }
  if (c.enVuelo) return c.enVuelo
  c.enVuelo = (async () => {
    try {
      while (c.pendiente) {
        const v = c.pendiente; c.pendiente = null
        const ok = await escribe(v)
        if (ok && !c.pendiente && c.ultima?.combined === v.combined) c.ultima.confirmada = true
      }
    } finally { c.enVuelo = null }
  })()
  return c.enVuelo
}
// la escena pedida para esa sesion y par que la base aun no tiene confirmada (null si no hay)
export const escenaPendienteDibujos = clave => { const c = colas.get(clave); return c?.ultima && !c.ultima.confirmada ? c.ultima.combined : null }
