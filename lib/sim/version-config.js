// ORDEN 1-204 (r4l): LA CONFIGURACION DEL GRAFICO DE UNA SESION, CON CONCURRENCIA OPTIMISTA (como los dibujos,
// lib/sim/cola-dibujos.js). Un estado por sesion en el modulo (sobrevive a los remontajes):
//   · version: la ultima fila conocida ({ config, updated_at }); una LECTURA mas vieja que ella se descarta;
//   · cola: de uno en uno y, de los pendientes, solo el ultimo pedido;
//   · cada escritura lleva el updated_at que espera; si la base tiene otro, se relee, se fusiona por clave (tres vias con la
//     version como base: gana lo que cambio cada lado; si cambiaron los dos, lo local) y se reintenta.
const est = globalThis.__simConfigSesion ??= new Map()
const ms = t => { const n = Date.parse(t ?? ''); return Number.isFinite(n) ? n : -Infinity }
const de = sid => { let c = est.get(sid); if (!c) { c = { version: null, pendiente: null, enVuelo: null }; est.set(sid, c) } return c }
export const versionConfig = sid => est.get(sid)?.version ?? null
export const confirmaConfig = (sid, config, updated_at) => { de(sid).version = { config, updated_at: updated_at ?? null, existe: true } }
export const ausenteConfig = sid => { de(sid).version = { config: null, updated_at: null, existe: false } }
// una LECTURA ({ config, updated_at } o null): la configuracion que vale (la conocida si es mas nueva que lo leido)
export function lecturaConfig(sid, fila) {
  const c = de(sid)
  if (fila && (!c.version || ms(fila.updated_at) >= ms(c.version.updated_at))) c.version = { config: fila.config ?? null, updated_at: fila.updated_at ?? null, existe: true }
  else if (!fila && !c.version) c.version = { config: null, updated_at: null, existe: false }
  return c.version?.config ?? null
}
export function fusionaConfig(base, local, remota) {
  const b = base ?? {}, l = local ?? {}, r = remota ?? {}, salida = {}
  for (const k of new Set([...Object.keys(b), ...Object.keys(l), ...Object.keys(r)])) {
    const cambioL = JSON.stringify(l[k]) !== JSON.stringify(b[k]), cambioR = JSON.stringify(r[k]) !== JSON.stringify(b[k])
    const v = cambioL ? l[k] : cambioR ? r[k] : l[k]
    if (v !== undefined) salida[k] = v
  }
  return salida
}
// cada guardado lleva su BASE (la configuracion de la que partia la pagina); al juntar pendientes, la del mas antiguo
export function pideGuardadoConfig(sid, config, escribe, base) {
  const c = de(sid)
  c.pendiente = c.pendiente ? { config, base: c.pendiente.base } : { config, base }
  if (c.enVuelo) return c.enVuelo
  c.enVuelo = (async () => { try { while (c.pendiente) { const v = c.pendiente; c.pendiente = null; await escribe(v.config, v.base) } } finally { c.enVuelo = null } })()
  return c.enVuelo
}
