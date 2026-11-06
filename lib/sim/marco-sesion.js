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
        if (c.pendiente == null && c.elegido === t) { c.estado = ok ? 'confirmado' : 'fallido'; if (ok) c.en = ++est.reloj }
      }
    } finally { c.enVuelo = null }
  })()
  return c.enVuelo
}
  // el marco que enseñar al cargar: el leido, o la eleccion de esta pestaña si es mas nueva que la lectura (pedida en `marca`)
  function marcoAlCargar(sid, leido, marca) {
  const c = est.porSesion.get(String(sid))
  if (c?.elegido && (c.estado === 'pendiente' || (c.estado === 'confirmado' && c.en > marca))) return c.elegido
  return leido
}
  // ORDEN 1-229 (r4n, PSIMM13-01): lo que la pantalla tiene por publicado al cargar la sesion (la fila, o la eleccion de esta pestaña
  // mas nueva); y el marco del par que pasa a verse por un cambio de par del alumno: si no es el publicado, se elige (el mismo escritor)
  function apuntaPublicado(sid, tf) { de(sid).publicado = tf ?? null }
  function marcoDelPar(sid, tf, escribe) {
    const c = de(sid)
    if (!tf || tf === (c.elegido ?? c.publicado ?? null)) return null
    return eligeMarco(sid, tf, escribe)
  }
  const eleccionMarco = sid => { const c = est.porSesion.get(String(sid)); return c ? { elegido: c.elegido, estado: c.estado } : null }
  return { marcaMarco, eligeMarco, marcoAlCargar, eleccionMarco, apuntaPublicado, marcoDelPar }
}
export const MARCOS = creaMarcos(globalThis.__simMarcoSesion ??= { porSesion: new Map(), reloj: 0 })
export const { marcaMarco, eligeMarco, marcoAlCargar, eleccionMarco, apuntaPublicado, marcoDelPar } = MARCOS
