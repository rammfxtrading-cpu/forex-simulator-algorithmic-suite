// ORDEN 1-226 (r4m, PSIMM12b-02): EL MARCO TEMPORAL DE UNA SESION, CON UN SOLO ESCRITOR. Una eleccion por sesion (la ultima que el
// alumno hizo en esta pestaña) con su estado; solo la escribe el selector (los botones y el atajo de teclado de la pagina) y por
// una cola por sesion: de una en una y, de las pendientes, solo la ultima. El progreso (usePairData.saveProgress) YA NO escribe
// el marco: antes lo mandaba con cada avance y podia publicar uno provisional (el H1 de una pagina aun sin cargar) o uno viejo
// (el de una peticion ya en vuelo). Nada provisional se publica: solo se escribe lo que el alumno elige.
// Al cargar la sesion, el marco que se enseña es el leido, salvo que en esta pestaña haya una eleccion sin confirmar o confirmada
// DESPUES de pedirse la lectura (la lectura es vieja frente a ella). El estado vive en el modulo: sobrevive a los remontajes.
// creaMarcos(estado): el de una pestaña (las pruebas crean uno por pestaña); la app usa el del modulo (globalThis)
export function creaMarcos(est = { porSesion: new Map(), reloj: 0 }) {
  const de = sid => { const k = String(sid); let c = est.porSesion.get(k); if (!c) { c = { elegido: null, estado: null, en: 0, pendiente: null, enVuelo: null }; est.porSesion.set(k, c) } return c }

  // la marca de «ahora» (antes de pedir una lectura de la sesion)
  const marcaMarco = () => est.reloj
  // el alumno elige `tf` en la sesion `sid`; escribe(tf) → { error } | algo (la escritura de sim_sessions.timeframe)
  function eligeMarco(sid, tf, escribe) {
  const c = de(sid)
  c.elegido = tf; c.estado = 'pendiente'; c.en = ++est.reloj
  c.pendiente = tf
  if (c.enVuelo) return c.enVuelo
  c.enVuelo = (async () => {
    try {
      while (c.pendiente != null) {
        const t = c.pendiente; c.pendiente = null
        let ok = false
        try { const r = await escribe(t); ok = !r?.error } catch { ok = false }
        if (ok) { c.publicado = t; c.confirmadoEn = ++est.reloj }   // (r4n) lo que la fila tiene de verdad: lo ultimo confirmado (o leido al cargar)
        if (c.pendiente == null && c.elegido === t) { c.estado = ok ? 'confirmado' : 'fallido'; if (ok) c.en = ++est.reloj }
      }
    } finally { c.enVuelo = null }
  })()
  return c.enVuelo
}
  // el marco que enseñar al cargar: el leido, o la eleccion de esta pestaña si es mas nueva que la lectura (pedida en `marca`)
  function marcoAlCargar(sid, leido, marca) {
  const c = est.porSesion.get(String(sid))
  // (r4n, contrato del marco v0 R4: CM11/CM30) una eleccion FALLIDA tampoco esta confirmada: sigue mandando sobre una fila
  // ANTERIOR, y la barrera del paso de fase (aseguraMarco) la vuelve a escribir antes de avanzar. Pero no sobre una fila mas NUEVA
  // (R5, REV-R5 del revisor interno): si lo leido no es lo que esta pestaña tenia por publicado, otra pestaña escribio despues y
  // manda la fila. Una lectura pedida antes de la ultima confirmacion de esta pestaña es vieja y no cuenta (R6)
  if (c?.elegido && c.estado === 'fallido') {
    const lecturaVieja = c.confirmadoEn > marca, filaSinCambios = c.publicado === undefined || (leido ?? null) === c.publicado
    // ORDEN 1-235 (PSIMM14-01): una eleccion fallida hecha DESPUES de pedir la lectura sobrevive a esa lectura
    if (lecturaVieja || filaSinCambios || c.en > marca) return c.elegido
    // la fila mas nueva se ADOPTA: una lectura valida adoptada RETIRA la intencion fallida anterior a ella. Si no, la barrera del
    // paso de fase (aseguraMarco) la volvia a escribir y la hija la heredaba, y al volver otra vez se pintaba (la fila sin cambios
    // frente a lo adoptado la privilegiaba). Solo sobrevive una eleccion hecha despues
    c.elegido = null; c.estado = null
    return leido
  }
  if (c?.elegido && (c.estado === 'pendiente' || (c.estado === 'confirmado' && c.en > marca))) return c.elegido
  return leido
}
  // ORDEN 1-229 (r4n, PSIMM13-01): lo que la pantalla tiene por publicado al cargar la sesion (la fila, o la eleccion de esta pestaña
  // mas nueva); y el marco del par que pasa a verse por un cambio de par del alumno: si no es el publicado, se elige (el mismo escritor)
  // lo leido al cargar: lo que la fila TIENE; salvo que una escritura de esta pestaña se haya confirmado DESPUES de pedir la lectura
  // (marca): entonces la lectura es vieja y lo publicado es lo confirmado
  function apuntaPublicado(sid, tf, marca = Infinity) { const c = de(sid); if (c.publicado !== undefined && c.confirmadoEn > marca) return; c.publicado = tf ?? null }
  function marcoDelPar(sid, tf, escribe) {
    const c = de(sid)
    // a donde va a quedar la fila: la eleccion que aun esta en la cola (pendiente) o, si no hay, lo ultimo CONFIRMADO o LEIDO (una
    // eleccion fallida no cuenta: REV-R1 de r4n; una vieja tampoco tapa lo leido al volver a cargar la sesion: REV-R2 de r4n)
    const destino = c.estado === 'pendiente' ? c.elegido : (c.publicado ?? null)
    if (!tf) return null
    if (tf === destino) {
      // ORDEN 1-235 (revisor, misma familia que PSIMM14-01): pasar a ver un par cuyo marco es el que la fila ya tiene es una
      // eleccion mas nueva y explicita: retira la fallida anterior (si no, la barrera del paso de fase la reescribia y la hija
      // nacia en un marco que no se ve). No escribe nada
      if (c.estado === 'fallido') { c.elegido = null; c.estado = null }
      return null
    }
    return eligeMarco(sid, tf, escribe)
  }
  // ORDEN 1-229 (r4n, contrato del marco v0 R4/R8: CM05/CM06): la barrera del paso de fase. Antes de avanzar, el marco de la
  // sesion tiene que estar guardado: se espera a la cola y, si la ultima eleccion fallo, se vuelve a escribir (la ULTIMA intencion,
  // no una captura). true = sin eleccion en esta pestaña o la ultima confirmada; false = no se ha podido guardar (no se avanza)
  async function aseguraMarco(sid, escribe) {
    const c = est.porSesion.get(String(sid))
    if (!c?.elegido) return true
    while (c.enVuelo) await c.enVuelo
    if (c.estado === 'fallido') { await eligeMarco(sid, c.elegido, escribe); while (c.enVuelo) await c.enVuelo }
    return c.estado === 'confirmado'
  }
  const eleccionMarco = sid => { const c = est.porSesion.get(String(sid)); return c ? { elegido: c.elegido, estado: c.estado } : null }
  return { marcaMarco, eligeMarco, marcoAlCargar, eleccionMarco, apuntaPublicado, marcoDelPar, aseguraMarco }
}
export const MARCOS = creaMarcos(globalThis.__simMarcoSesion ??= { porSesion: new Map(), reloj: 0 })
export const { marcaMarco, eligeMarco, marcoAlCargar, eleccionMarco, apuntaPublicado, marcoDelPar, aseguraMarco } = MARCOS
