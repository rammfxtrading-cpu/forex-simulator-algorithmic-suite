// LA CONFIGURACION DEL GRAFICO DE UNA SESION (session_chart_config, una fila por sesion).
// ORDEN 1-226 (r4m, PSIMM12b-03): como los dibujos (lib/sim/cola-dibujos.js), con la REVISION DEL SERVIDOR (sql/sim-010), estado
// de carga por pagina (nada escribe antes de cargar) y fusion a tres vias POR CLAVE, mirando que lado cambio respecto de la base.
// Se fusiona sobre la configuracion EFECTIVA, la que la pantalla enseña: la de la sesion encima de la de por defecto o, si la de
// la sesion esta vacia, la del usuario (user_chart_config) encima de la de por defecto.
import { creaAlmacen, escribeConRev, creaEstadoDePagina } from './fila-rev'

export const CONFIGS = creaAlmacen(globalThis.__simConfigRev ??= new Map())

export function fusionaConfig(base, local, remota) {
  const b = base ?? {}, l = local ?? {}, r = remota ?? {}, salida = {}
  for (const k of new Set([...Object.keys(l), ...Object.keys(r), ...Object.keys(b)])) {
    const sb = JSON.stringify(b[k]), cambioL = JSON.stringify(l[k]) !== sb, cambioR = JSON.stringify(r[k]) !== sb
    const v = cambioL ? l[k] : cambioR ? r[k] : l[k]
    if (v !== undefined) salida[k] = v
  }
  return salida
}
const ordenado = o => o && typeof o === 'object' ? JSON.stringify(Object.keys(o).sort().map(k => [k, o[k]])) : JSON.stringify(o ?? null)
export const igualConfig = (a, b) => a === b || ordenado(a) === ordenado(b)

export function redConfig({ supabase, escribeFirmada, sid, uid }) {
  return {
    async lee() {
      const r = await supabase.from('session_chart_config').select('config,rev').eq('session_id', sid).maybeSingle()
      if (r?.error) return { error: r.error }
      return { data: r?.data ? { rev: r.data.rev, valor: r.data.config } : null }
    },
    async actualiza(valor, rev) {
      const r = await escribeFirmada(sid, () => supabase.from('session_chart_config').update({ user_id: uid, config: valor }).eq('session_id', sid).eq('rev', rev).select('rev'))
      if (r?.error) return { error: r.error }
      return { rev: Array.isArray(r?.data) && r.data.length ? r.data[0].rev : null }
    },
    async inserta(valor) {
      const r = await escribeFirmada(sid, () => supabase.from('session_chart_config').insert({ session_id: sid, user_id: uid, config: valor }).select('rev'))
      if (r?.error) return { error: r.error }
      const f = Array.isArray(r?.data) ? r.data[0] : r?.data
      return { rev: f?.rev ?? null }
    },
  }
}

// LA CONFIGURACION DE UNA PAGINA (una por montaje). porDefecto: la configuracion de por defecto. Da carga(), guarda(config) y
// cierra(). carga() → la configuracion que enseñar (o null si no carga: error, o la pagina ya se cerro)
export function creaPantallaConfig({ almacen = CONFIGS, sid, uid, supabase, escribeFirmada, avisa = () => {}, porDefecto = {}, soloLectura = () => false }) {
  let respaldo = { ...porDefecto }            // lo que se enseña si la de la sesion esta vacia (la del usuario, al cargar)
  const efectiva = v => v && typeof v === 'object' && Object.keys(v).length ? { ...porDefecto, ...v } : respaldo
  const fusiona = (b, l, r) => fusionaConfig(efectiva(b), efectiva(l), efectiva(r))
  const pagina = creaEstadoDePagina({ almacen, fusiona, igual: (a, b) => igualConfig(efectiva(a), efectiva(b)) })
  const falla = () => { avisa('No se ha podido guardar la configuración del gráfico. Comprueba tu conexión.'); return false }
  const escribe = item => escribeConRev({ almacen, clave: sid, base: item.base, local: item.local, fusiona, igual: (a, b) => igualConfig(efectiva(a), efectiva(b)),
    red: redConfig({ supabase, escribeFirmada, sid, uid }) }).then(ok => ok || falla())
  pagina.empieza(sid, { ...porDefecto })
  const p = {
    pagina,
    cargada: () => pagina.cargada(sid),
    async carga() {
      let r
      try { r = await redConfig({ supabase, escribeFirmada, sid, uid }).lee() } catch (e) { r = { error: e } }
      if (r.error || pagina.cerrada()) { if (r.error && !pagina.cerrada()) avisa('No se ha podido cargar la configuración del gráfico. Comprueba tu conexión.'); try { if (!r.error) almacen.adopta(sid, r.data) } catch {} ; return null }
      const propia = r.data?.valor
      if (!(propia && typeof propia === 'object' && Object.keys(propia).length)) {
        const u = await supabase.from('user_chart_config').select('config').eq('user_id', uid).maybeSingle()
        if (pagina.cerrada()) return null
        respaldo = u?.data?.config && Object.keys(u.data.config).length ? { ...porDefecto, ...u.data.config } : { ...porDefecto }
      }
      let c
      try { c = pagina.alCargar(sid, r.data, respaldo) } catch { avisa('No se ha podido cargar la configuración del gráfico. Comprueba tu conexión.'); return null }
      if (!c) return null
      const vista = efectiva(c.vista)
      if (c.guardar) p.guarda(vista)
      return vista
    },
    // → la promesa del guardado, o null (sin carga: apuntado; se fusiona al cargar)
    guarda(config) {
      // orden 1-233 (D-14): una sesion del Simulador anterior no escribe su configuracion (tampoco la fusion de la carga)
      if (soloLectura()) return null
      const it = pagina.guarda(sid, config, { ...porDefecto })
      if (!it) return null
      return almacen.pide(sid, it, escribe, fusiona)
    },
    cierra() { pagina.cierra() },
  }
  return p
}
