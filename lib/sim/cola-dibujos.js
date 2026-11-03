// ORDEN 1-203 (PSIMM10-01) y 1-204 (PSIMM11-01, r4l): LOS DIBUJOS DE UNA SESION Y PAR, CON CONCURRENCIA OPTIMISTA. Un estado por
// `${sid}|${pair}` en el modulo (sobrevive a los remontajes de la pagina, que desde r4j se monta una vez por sesion):
//   · version: la ultima fila de la base que se conoce ({ combined, updated_at }), por lectura o por escritura confirmada. Una
//     LECTURA que llega con un updated_at MAS VIEJO que esta version se descarta: se usa la conocida (PSIMM11-01: una lectura
//     pedida antes de que se confirmara una escritura no reconstruye una escena vieja);
//   · cola: los guardados de una misma sesion y par salen de uno en uno y, de los pendientes, solo el ULTIMO pedido;
//   · pendiente sin confirmar: la ultima escena pedida; quien cargue la adopta (la base aun no la tiene);
//   · cada escritura lleva el updated_at que espera (el de `version`): si la base ya tiene otro (otra pestaña), se relee, se
//     FUSIONA (tres vias por id de dibujo, con `version` como base: los cambios de cada lado se conservan) y se reintenta;
//   · cada guardado lleva su BASE (la escena de la que partia la pagina): antes de escribir se fusiona (base, escena de la
//     pagina, version conocida). Asi un guardado de una pagina que no ha visto lo que otra pestaña ya guardo no lo borra.
const estados = globalThis.__simColaDibujos ??= new Map()
const de = clave => { let c = estados.get(clave); if (!c) { c = { pendiente: null, enVuelo: null, ultima: null, version: null }; estados.set(clave, c) } return c }
const ms = t => { const n = Date.parse(t ?? ''); return Number.isFinite(n) ? n : -Infinity }

// escribe(elemento) → true si quedo guardado, false si no (y ya aviso)
export function pideGuardadoDibujos(clave, elemento, escribe) {
  const c = de(clave)
  // al juntar pendientes, la BASE es la del mas antiguo (la escena de la que partian los cambios que aun no han salido)
  c.pendiente = c.pendiente ? { ...elemento, base: c.pendiente.base } : elemento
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
export const escenaPendienteDibujos = clave => { const c = estados.get(clave); return c?.ultima && !c.ultima.confirmada ? c.ultima.combined : null }
// la version conocida de la base (o null)
export const versionDibujos = clave => estados.get(clave)?.version ?? null
// sin fila en la base (se sabe)
export const marcaAusenteDibujos = clave => { de(clave).version = { combined: null, updated_at: null, existe: false } }
// una escritura confirmada: esa es ahora la version conocida
export const confirmaDibujos = (clave, combined, updated_at) => { de(clave).version = { combined, updated_at: updated_at ?? null, existe: true } }
// una LECTURA de la base ({ data, updated_at } o null): devuelve la escena que vale. Si hay una pendiente sin confirmar, esa; si
// la conocida es MAS NUEVA que lo leido, la conocida (lo leido se descarta); si no, lo leido (y pasa a ser la version conocida)
export function lecturaDibujos(clave, fila) {
  const c = de(clave), pend = escenaPendienteDibujos(clave)
  if (fila && (!c.version || ms(fila.updated_at) >= ms(c.version.updated_at))) c.version = { combined: fila.data ?? null, updated_at: fila.updated_at ?? null, existe: true }
  else if (!fila && !c.version) c.version = { combined: null, updated_at: null, existe: false }
  if (pend) return pend
  return c.version?.combined ?? null
}

// FUSION A TRES VIAS de dos escenas ({ v, c, tfMap }, como se guardan) con una base comun, por id de dibujo. Para cada id: si un
// lado lo cambio respecto de la base y el otro no, gana el cambio (tambien un borrado); si los dos lo cambiaron, gana lo local;
// lo nuevo de cada lado entra. Lo que no tiene id se toma de lo local.
const parsea = s => { try { const o = JSON.parse(s ?? '{}'); return o && typeof o === 'object' && !Array.isArray(o) ? o : {} } catch { return {} } }
const lista = s => { try { const a = JSON.parse(s ?? '[]'); return Array.isArray(a) ? a : [] } catch { return [] } }
function fusionaListas(base, local, remota) {
  const porId = a => new Map(a.filter(x => x && x.id != null).map(x => [String(x.id), JSON.stringify(x)]))
  const B = porId(base), L = porId(local), R = porId(remota), ids = new Set([...L.keys(), ...R.keys(), ...B.keys()]), salida = []
  for (const id of ids) {
    const b = B.get(id), l = L.get(id), r = R.get(id)
    const cambioL = l !== b, cambioR = r !== b
    const queda = cambioL ? l : cambioR ? r : l
    if (queda !== undefined) salida.push(JSON.parse(queda))
  }
  return [...salida, ...local.filter(x => !x || x.id == null)]
}
export function fusionaEscenas(baseTxt, localTxt, remotaTxt) {
  const b = parsea(baseTxt), l = parsea(localTxt), r = parsea(remotaTxt)
  const tfMap = { ...(b.tfMap ?? {}), ...(r.tfMap ?? {}), ...(l.tfMap ?? {}) }
  return JSON.stringify({
    v: JSON.stringify(fusionaListas(lista(b.v), lista(l.v), lista(r.v))),
    c: JSON.stringify(fusionaListas(lista(b.c), lista(l.c), lista(r.c))),
    tfMap: Object.keys(tfMap).length ? tfMap : undefined,
  })
}
