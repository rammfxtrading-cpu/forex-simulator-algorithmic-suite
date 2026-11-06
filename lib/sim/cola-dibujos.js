// LOS DIBUJOS DE UNA SESION Y PAR (session_drawings, una fila por `${sid}|${pair}`).
// ORDEN 1-226 (r4m, PSIMM12b-01/03/04): con la REVISION DEL SERVIDOR (sql/sim-010, lib/sim/fila-rev.js), no con el reloj del
// cliente; con ESTADO DE CARGA explicito por pagina y par (nada escribe una escena sin cargar); y con la FUSION A TRES VIAS por id
// (dibujos del plugin `v`, dibujos propios `c`) y por id en `tfMap` (la visibilidad por marco), mirando que lado cambio respecto
// de la base. «Gana local» solo si los dos lados cambiaron el mismo id.
// Lo que antes vivia en _SessionInner.js (el escritor y la carga) esta aqui, en creaPantallaDibujos: la pagina le da como leer y
// como pintar su pantalla, y las pruebas usan EL MISMO codigo con una pantalla de prueba.
import { creaAlmacen, escribeConRev, creaEstadoDePagina } from './fila-rev'

// el almacen de esta pestaña (sobrevive a los remontajes de la pagina)
export const DIBUJOS = creaAlmacen(globalThis.__simDibujosRev ??= new Map())

// ── la escena, como se guarda: JSON.stringify({ v: <json de los dibujos del plugin>, c: <json de los propios>, tfMap? }) ─────────
const lista = s => { try { const a = typeof s === 'string' ? JSON.parse(s) : s; return Array.isArray(a) ? a : [] } catch { return [] } }
// una escena guardada → { v: [], c: [], tfMap: {} }. El formato antiguo (un array de dibujos del plugin) vale como `v`
export function leeEscena(txt) {
  if (txt == null || txt === '') return { v: [], c: [], tfMap: {} }
  let o; try { o = typeof txt === 'string' ? JSON.parse(txt) : txt } catch { return { v: [], c: [], tfMap: {} } }
  if (Array.isArray(o)) return { v: o, c: [], tfMap: {} }
  if (!o || typeof o !== 'object') return { v: [], c: [], tfMap: {} }
  const t = o.tfMap && typeof o.tfMap === 'object' && !Array.isArray(o.tfMap) ? o.tfMap : {}
  return { v: lista(o.v), c: lista(o.c), tfMap: t }
}
export const escribeEscena = ({ v, c, tfMap }) => JSON.stringify({ v: JSON.stringify(v ?? []), c: JSON.stringify(c ?? []), tfMap: tfMap && Object.keys(tfMap).length ? tfMap : undefined })
// la escena de la pantalla ({ v: texto, c: texto, tfMap }) → como se guarda (lo de siempre de saveSessionDrawings)
export const textoDePantalla = ({ v, c, tfMap }) => JSON.stringify({ v: v || '[]', c: c || '[]', tfMap: tfMap && Object.keys(tfMap).length > 0 ? tfMap : undefined })
export const ESCENA_VACIA = textoDePantalla({ v: '[]', c: '[]', tfMap: {} })
// misma escena (mismo contenido por id, aunque el texto no sea identico)
const canon = txt => { const e = leeEscena(txt), orden = a => a.map(x => JSON.stringify(x)).sort()
  return JSON.stringify([orden(e.v), orden(e.c), Object.keys(e.tfMap).sort().map(k => [k, e.tfMap[k]])]) }
export const igualEscenas = (a, b) => a === b || canon(a) === canon(b)

const conId = x => x && typeof x === 'object' && x.id != null
function fusionaListas(base, local, remota) {
  const porId = a => new Map(a.filter(conId).map(x => [String(x.id), JSON.stringify(x)]))
  const B = porId(base), L = porId(local), R = porId(remota), salida = []
  for (const id of new Set([...L.keys(), ...R.keys(), ...B.keys()])) {
    const b = B.get(id), l = L.get(id), r = R.get(id)
    const cambioL = l !== b, cambioR = r !== b
    // un lado cambio (o borro, o creo) y el otro no: gana el cambio; los dos cambiaron: gana lo local
    const queda = cambioL ? l : cambioR ? r : l
    if (queda !== undefined) salida.push(JSON.parse(queda))
  }
  // lo que no tiene id (no deberia haber): lo de cada lado que no estaba en la base
  const sinId = a => a.filter(x => !conId(x)).map(x => JSON.stringify(x))
  const bS = new Set(sinId(base)), extra = [...new Set([...sinId(local), ...sinId(remota).filter(x => !bS.has(x))])].map(x => JSON.parse(x))
  return [...salida, ...extra]
}
function fusionaMapa(b, l, r) {
  const salida = {}
  for (const k of new Set([...Object.keys(l), ...Object.keys(r), ...Object.keys(b)])) {
    const sb = JSON.stringify(b[k]), sl = JSON.stringify(l[k]), sr = JSON.stringify(r[k])
    const v = sl !== sb ? l[k] : sr !== sb ? r[k] : l[k]
    if (v !== undefined) salida[k] = v
  }
  return salida
}
// FUSION A TRES VIAS de dos escenas con su base comun (textos como se guardan; null = sin escena)
export function fusionaEscenas(baseTxt, localTxt, remotaTxt) {
  if (remotaTxt === baseTxt || remotaTxt == null) return localTxt
  if (localTxt === baseTxt) return remotaTxt
  const b = leeEscena(baseTxt), l = leeEscena(localTxt), r = leeEscena(remotaTxt)
  const v = fusionaListas(b.v, l.v, r.v), c = fusionaListas(b.c, l.c, r.c)
  const tfMap = fusionaMapa(b.tfMap, l.tfMap, r.tfMap)
  // coherencia: la visibilidad de un dibujo que la fusion ha quitado (estaba en algun lado y no queda) se quita tambien
  const quedan = new Set([...v, ...c].filter(conId).map(x => String(x.id)))
  const habia = new Set([b, l, r].flatMap(e => [...e.v, ...e.c]).filter(conId).map(x => String(x.id)))
  for (const k of Object.keys(tfMap)) if (habia.has(k) && !quedan.has(k)) delete tfMap[k]
  return escribeEscena({ v, c, tfMap })
}

// ── la red de una sesion y par: lee / actualiza con la rev esperada / alta. NUNCA manda updated_at ni rev ────────────────────
export function redDibujos({ supabase, escribeFirmada, sid, pair, uid, ses }) {
  return {
    async lee() {
      const r = await supabase.from('session_drawings').select('data,rev').eq('session_id', sid).eq('pair', pair).maybeSingle()
      if (r?.error) return { error: r.error }
      return { data: r?.data ? { rev: r.data.rev, valor: r.data.data } : null }
    },
    async actualiza(valor, rev) {
      const r = await escribeFirmada(sid, () => supabase.from('session_drawings').update({ user_id: uid, data: valor })
        .eq('session_id', sid).eq('pair', pair).eq('rev', rev).select('rev'), ses)
      if (r?.error) return { error: r.error }
      return { rev: Array.isArray(r?.data) && r.data.length ? r.data[0].rev : null }
    },
    async inserta(valor) {
      const r = await escribeFirmada(sid, () => supabase.from('session_drawings').insert({ session_id: sid, user_id: uid, pair, data: valor }).select('rev'), ses)
      if (r?.error) return { error: r.error }
      const f = Array.isArray(r?.data) ? r.data[0] : r?.data
      return { rev: f?.rev ?? null }
    },
  }
}

// ── LA PANTALLA DE DIBUJOS DE UNA PAGINA (una por montaje de la pagina de una sesion) ───────────────────────────────────────────
// La pagina da:
//   vista(pair)  → { v, c, tfMap } de lo que enseña para ese par (v: el plugin de ESE par; c y tfMap: los de la pagina), o null si
//                  no se puede leer (grafico ya destruido): entonces no se guarda nada
//   aplica(pair, { v, c, tfMap }, { plugin }) → lo pinta (plugin: tambien los dibujos del plugin de ese par, crear o actualizar)
//   esVigente(pair) → la carga de ese par sigue valiendo (el par sigue activo)
//   uid()        → el usuario (sin usuario, nada)
// Y llama: activa(pair) cuando el par pasa a verse, deja(pair) cuando deja de verse, carga(pair) cuando el plugin esta listo,
// guarda(pair) tras cada cambio del alumno, sale(pair) al desmontar. Ninguna de ellas escribe sin carga.
export function creaPantallaDibujos({ almacen = DIBUJOS, sid, uid, supabase, escribeFirmada, sesionDe = () => null, avisa = () => {}, vista, aplica, esVigente = () => true, fusiona = fusionaEscenas, soloLectura = () => false, _pruebaSinAnularLectura = false }) {
  const pagina = creaEstadoDePagina({ almacen, fusiona, igual: igualEscenas })
  const clave = pair => `${sid}|${pair}`
  const cargando = new Map(), vuelta = new Map()
  const escribe = pair => item => escribeConRev({ almacen, clave: clave(pair), base: item.base, local: item.local, fusiona, igual: igualEscenas,
    red: redDibujos({ supabase, escribeFirmada, sid, pair, uid: item.uid, ses: item.ses }) })
      .then(ok => { if (!ok) avisa('No se han podido guardar los dibujos. Comprueba tu conexión.'); return ok })
  const texto = pair => { const vs = vista(pair); return vs ? textoDePantalla(vs) : null }
  const p = {
    pagina,
    cargada: pair => pagina.cargada(clave(pair)),
    // el par pasa a verse: si esta pagina ya lo cargo, se repinta su escena (los dibujos propios y la visibilidad son de la pagina,
    // no del par); si no, se enseña vacio (aun no se sabe que tiene) y eso es la base de lo que el alumno haga antes de cargar
    activa(pair) {
      if (!pair || pagina.cerrada()) return
      const k = clave(pair)
      if (pagina.conoce(k)) { const e = leeEscena(pagina.ultima(k)); aplica(pair, { v: JSON.stringify(e.v), c: JSON.stringify(e.c), tfMap: e.tfMap }, { plugin: false }); return }
      aplica(pair, { v: '[]', c: '[]', tfMap: {} }, { plugin: false })
      pagina.empieza(k, texto(pair) ?? ESCENA_VACIA)
    },
    // tras un cambio del alumno (o al dejar el par, o al salir): con carga, se pide el guardado; sin carga, se apunta como cambio
    // con base desconocida (se fusiona al cargar)
    guarda(pair) {
      if (!pair || pagina.cerrada()) return null
      // orden 1-233 (D-14): una sesion del Simulador anterior no escribe ninguna escena (ni tras un cambio, ni al dejar el par,
      // ni al salir, ni la fusion de la carga); lo que se ve se queda en la pantalla
      if (soloLectura()) return null
      const u = uid(); if (!u) return null
      const local = texto(pair); if (local == null) return null
      const it = pagina.guarda(clave(pair), local, ESCENA_VACIA)
      if (!it) return null
      return almacen.pide(clave(pair), { ...it, uid: u, ses: sesionDe(sid) }, escribe(pair), fusiona)
    },
    deja(pair) { return p.guarda(pair) },
    // se quita el par (su grafico se va a destruir): lo ultimo se guarda (con carga) y el par vuelve a SIN CARGAR
    quita(pair) { const r = p.guarda(pair); p.olvida(pair); return r },
    // el par vuelve a SIN CARGAR sin guardar nada (p. ej. se quita un par que no se esta viendo)
    // (r4n) y una lectura que ya estaba en vuelo de ese par deja de valer: si llegara despues de volver a añadirlo, pintaria en el
    // grafico nuevo una escena vieja que la carga nueva no quita (el plugin solo crea o actualiza)
    olvida(pair) { pagina.olvida(clave(pair)); cargando.delete(pair); if (!_pruebaSinAnularLectura) vuelta.set(pair, (vuelta.get(pair) ?? 0) + 1) },
    sale(pair) { const r = p.guarda(pair); pagina.cierra(); return r },
    // la lectura de la fila de ese par; si deja de valer (otro par) no carga nada y el par sigue SIN CARGAR
    carga(pair) {
      if (!pair || pagina.cerrada() || pagina.cargada(clave(pair))) return Promise.resolve(false)
      if (cargando.has(pair)) return cargando.get(pair)
      const mia = vuelta.get(pair) ?? 0
      const pr = (async () => {
        let r
        try { r = await redDibujos({ supabase, escribeFirmada, sid, pair }).lee() } catch (e) { r = { error: e } }
        if (r.error) { if (!pagina.cerrada()) avisa('No se han podido cargar los dibujos. Comprueba tu conexión.'); return false }
        if (!esVigente(pair) || (vuelta.get(pair) ?? 0) !== mia) { try { almacen.adopta(clave(pair), r.data) } catch {} ; return false }
        // lo que la pantalla enseña AHORA (puede haber un cambio cuyo guardado aun espera su temporizador) se apunta antes de
        // fusionar: la carga repinta los dibujos propios y la visibilidad, y no puede perderlo
        p.guarda(pair)
        let c
        try { c = pagina.alCargar(clave(pair), r.data, ESCENA_VACIA) } catch { avisa('No se han podido cargar los dibujos. Comprueba tu conexión.'); return false }
        if (!c) return false
        const e = leeEscena(c.vista)
        aplica(pair, { v: JSON.stringify(e.v), c: JSON.stringify(e.c), tfMap: e.tfMap }, { plugin: true })
        if (c.guardar) p.guarda(pair)
        return true
      })().finally(() => { if (cargando.get(pair) === pr) cargando.delete(pair) })
      cargando.set(pair, pr)
      return pr
    },
  }
  return p
}

// ── compatibilidad (pruebas de r4k/r4l: la cola por sesion y par) ──────────────────────────────────────────────────────────────
export const pideGuardadoDibujos = (clave, el, escribe) => DIBUJOS.pide(clave, { ...el, local: el.local ?? el.combined, combined: el.combined ?? el.local }, escribe, fusionaEscenas)
export const escenaPendienteDibujos = clave => { const l = DIBUJOS.sinConfirmar(clave); return l.length ? (l.at(-1).combined ?? l.at(-1).local) : null }
