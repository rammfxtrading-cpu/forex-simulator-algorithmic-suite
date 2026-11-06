// ORDEN 1-226 (r4m, PSIMM12b-01..04): UNA FILA DE LA BASE CON REVISION DEL SERVIDOR. Lo comun de los dibujos de una sesion y par
// (session_drawings) y de la configuracion del grafico de una sesion (session_chart_config). La familia que se cierra aqui: un
// estado local que no es la verdad confirmada NO pisa la verdad confirmada.
//   · LA VERDAD es la fila de la base con su `rev` (sql/sim-010): la pone el servidor (+1 en cada UPDATE, 1 en el alta), nunca el
//     cliente. El cliente no genera ni updated_at ni tokens.
//   · CONOCIDA: por clave, la ultima fila de la base que esta pestaña conoce ({ existe, rev, valor }), por lectura o por escritura
//     confirmada (la rev que DEVUELVE el servidor). Una lectura con una rev MENOR que la conocida se descarta (adopta).
//   · ESCRITURA: `UPDATE … WHERE … AND rev = <la conocida> RETURNING rev` (o el alta si no hay fila). 0 filas (otra pestaña
//     escribio) o 23505 en el alta: se relee, se FUSIONA a tres vias sobre lo releido y se reintenta.
//   · COLA por clave: de una en una y, de las pendientes, solo la ultima (con la base de la mas antigua). Si una escritura falla,
//     su base pasa a la siguiente (lo que no llego a la base no se da por hecho).
//   · ESTADO DE CARGA por pagina y clave: `sin-cargar | cargada`. Nada se escribe sin carga: lo que el alumno hace antes de cargar
//     se apunta como CAMBIOS CON BASE DESCONOCIDA (la escena que la pantalla enseñaba al empezar y la de ahora) y se fusiona al
//     cargar. Ninguna salida, desmontaje ni cambio de par escribe sin carga.
// El estado vive en un almacen por pestaña (globalThis en la app: sobrevive a los remontajes de la pagina). Las pruebas crean uno
// por pestaña con creaAlmacen().

export function creaAlmacen(mapa = new Map()) {
  const de = clave => {
    let c = mapa.get(clave)
    if (!c) { c = { conocida: null, pendientes: [], actual: null, fallido: null, enVuelo: null, sinBase: new Map() }; mapa.set(clave, c) }
    return c
  }
  return {
    conocida: clave => mapa.get(clave)?.conocida ?? null,
    // una fila LEIDA ({ rev, valor } o null = no hay fila): la conocida pasa a ser la mas nueva de las dos. Una lectura con rev menor
    // que la conocida es vieja (se pidio antes de una escritura ya confirmada): no cambia nada. «No hay fila» no borra una conocida
    // que existe (las filas no se borran mientras la sesion vive; si la sesion se borra, no hay a quien escribir)
    adopta(clave, fila) {
      const c = de(clave)
      if (fila) {
        const rev = Number(fila.rev)
        if (!Number.isFinite(rev)) throw new Error('fila sin rev (sim-010 no aplicada)')
        if (!c.conocida || !c.conocida.existe || rev >= c.conocida.rev) c.conocida = { existe: true, rev, valor: fila.valor }
      } else if (!c.conocida) c.conocida = { existe: false, rev: null, valor: null }
      return c.conocida
    },
    // una escritura CONFIRMADA por el servidor, con la rev que devolvio
    confirma(clave, rev, valor) {
      const c = de(clave), n = Number(rev)
      if (!c.conocida || !c.conocida.existe || n >= c.conocida.rev) c.conocida = { existe: true, rev: n, valor }
    },
    // la cola: item = { base, local, ... }. escribe(item) → true (confirmado) | false (fallo, ya avisado). fusiona: la de esa fila.
    // Dos pedidos seguidos de la MISMA cadena (la base del nuevo es lo local del anterior: la misma pagina) se juntan en uno (la base
    // del primero, lo local del ultimo); los de otra cadena (otra pagina) salen en su orden. Si una escritura falla, lo que pedia no
    // esta en la base: el siguiente pedido se rebasa sobre su base de antes (deshaciendo en su base lo que el fallido cambiaba), para
    // que vuelva a mandarse
    pide(clave, item, escribe, fusiona) {
      const c = de(clave)
      const ult = c.pendientes.at(-1)
      if (ult && item.base === ult.local) c.pendientes[c.pendientes.length - 1] = { ...item, base: ult.base }
      else c.pendientes.push(item)
      if (c.enVuelo) return c.enVuelo
      c.enVuelo = (async () => {
        try {
          while (c.pendientes.length) {
            let v = c.pendientes.shift()
            if (c.fallido) v = { ...v, base: v.base === c.fallido.local ? c.fallido.base : fusiona(c.fallido.local, c.fallido.base, v.base) }
            c.actual = v
            let ok = false
            try { ok = await escribe(v) } catch { ok = false }
            c.actual = null
            c.fallido = ok ? null : v
          }
        } finally { c.enVuelo = null }
      })()
      return c.enVuelo
    },
    enCola: clave => mapa.get(clave)?.enVuelo ?? null,
    // lo pedido que la base aun no tiene confirmado, en orden (el fallido, el que esta saliendo y los pendientes)
    enCurso: clave => { const c = mapa.get(clave); return c ? [c.actual, ...c.pendientes].filter(Boolean) : [] },
    fallido: clave => mapa.get(clave)?.fallido ?? null,
    sinConfirmar: clave => { const c = mapa.get(clave); return c ? [c.fallido, c.actual, ...c.pendientes].filter(Boolean) : [] },
    // los cambios con base desconocida (de cada pagina que aun no habia cargado esa clave)
    apuntaSinBase(clave, pagina, base, local) { de(clave).sinBase.set(pagina, { base, local }) },
    // los cambios sin base de esa pagina quedan apuntados aparte (la pagina olvida la clave y lo que apunte despues es otra cosa)
    sueltaSinBase(clave, pagina) { const c = de(clave), e = c.sinBase.get(pagina); if (e) { c.sinBase.delete(pagina); c.sinBase.set({}, e) } },
    tomaSinBase(clave) { const c = de(clave), l = [...c.sinBase.values()]; c.sinBase.clear(); return l },
    _estado: clave => mapa.get(clave),
  }
}

// LA ESCRITURA CON REVISION. red = { lee() → { data: { rev, valor } | null, error }, actualiza(valor, rev) → { rev | null, error },
// inserta(valor) → { rev | null, error } } (rev null en actualiza = 0 filas; error.code '23505' en inserta = ya habia fila).
// fusiona(base, local, remota) → valor. base: de donde parte `local` (la escena que la pantalla enseñaba).
export async function escribeConRev({ almacen, clave, base, local, red, fusiona, igual = (a, b) => a === b, intentos = 8 }) {
  let k = almacen.conocida(clave)
  if (!k) {
    const r = await red.lee()
    if (r.error) return false
    k = almacen.adopta(clave, r.data)
  }
  // lo que la pantalla cambio respecto de SU base, sobre la verdad conocida (lo que otras pestañas guardaron no se pisa)
  let escena = k.existe ? fusiona(base, local, k.valor) : local
  let sobre = k
  for (let n = 0; n < intentos; n++) {
    if (sobre.existe) {
      const r = await red.actualiza(escena, sobre.rev)
      if (r.error) return false
      if (r.rev != null) { almacen.confirma(clave, r.rev, escena); return true }
    } else {
      const r = await red.inserta(escena)
      if (!r.error && r.rev != null) { almacen.confirma(clave, r.rev, escena); return true }
      if (r.error?.code !== '23505') return false
    }
    // otra escritura por medio: releer y fusionar sobre lo releido (la base es aquello sobre lo que se habia fusionado)
    const f = await red.lee()
    if (f.error) return false
    const nueva = almacen.adopta(clave, f.data)
    if (nueva.existe && !(sobre.existe && nueva.rev === sobre.rev && igual(nueva.valor, sobre.valor))) escena = fusiona(sobre.existe ? sobre.valor : base, escena, nueva.valor)
    sobre = nueva
  }
  return false
}

// EL ESTADO DE CARGA DE UNA PAGINA (una instancia montada). Por clave: sin entrada o { cargada: false, base0 } = SIN CARGAR;
// { cargada: true, base } = CARGADA (base: la escena de la que parte lo que la pantalla enseña). Una pagina cerrada (desmontada)
// ya no escribe ni consume nada.
export function creaEstadoDePagina({ almacen, fusiona, igual = (a, b) => a === b }) {
  const yo = {}               // la marca de esta pagina en el almacen (sus cambios sin base)
  const estado = new Map()
  let cerrada = false
  return {
    yo,
    cerrada: () => cerrada,
    cargada: clave => !!estado.get(clave)?.cargada,
    base: clave => estado.get(clave)?.base,
    // lo ultimo que esta pagina enseño de esa clave (cargada: su base; sin cargar: lo ultimo apuntado, o lo del principio)
    ultima: clave => { const e = estado.get(clave); return !e ? undefined : e.cargada ? e.base : (e.local ?? e.base0) },
    conoce: clave => estado.has(clave),
    // la pantalla empieza a enseñar esa clave SIN CARGAR: base0 = lo que enseña ahora (lo que se haga despues es lo «nuevo»)
    empieza(clave, base0) { if (!cerrada && !estado.has(clave)) estado.set(clave, { cargada: false, base0 }) },
    // el alumno cambio algo: → { base, local } que escribir, o null (sin carga: apuntado como cambio sin base; o nada cambio)
    guarda(clave, local, base0SiNoHay) {
      if (cerrada || local == null) return null
      let e = estado.get(clave)
      if (!e) { e = { cargada: false, base0: base0SiNoHay }; estado.set(clave, e) }
      if (!e.cargada) { e.local = local; almacen.apuntaSinBase(clave, yo, e.base0, local); return null }
      // REV2-V4b (revisor interno): si en la cola hay una escritura FALLIDA de esa clave, se manda aunque la pantalla no haya
      // cambiado (lo fallido puede estar ya en su base: la cola lo rebasa y lo vuelve a mandar)
      if (igual(local, e.base) && !almacen.fallido(clave)) return null
      const base = e.base; e.base = local
      return { base, local }
    },
    // la lectura de la fila ha llegado (fila: { rev, valor } o null). → { vista, guardar } o null (pagina cerrada).
    // vista = la verdad, mas lo pedido en esta pestaña que la base aun no tiene, mas los cambios sin base; si vista no es la verdad,
    // hay que guardarla (guardar). siNoHay: lo que la pantalla enseña cuando no hay fila
    alCargar(clave, fila, siNoHay) {
      const k = almacen.adopta(clave, fila)
      if (cerrada) return null
      // la base de la pagina: la verdad mas lo que ya esta pedido en la cola (va a llegar a la base; si falla, la cola le pasa su
      // base a la siguiente escritura y se vuelve a mandar). Los cambios sin base NO estan en ninguna cola: van en la vista, encima
      // de la base, y por eso se guardan (guardar)
      // REV-V4 (revisor interno): lo que FALLO no esta en ninguna cola (no va a llegar a la base): como los cambios sin base, va en la
      // vista y no en la base, y asi se reenvia
      let base = k.existe ? k.valor : siNoHay
      for (const p of almacen.enCurso(clave)) base = fusiona(p.base, p.local, base)
      let vista = base
      // (r4n) solo si la cola esta parada: con pedidos en la cola, el siguiente ya va rebasado sobre la base del fallido (lleva sus
      // cambios), y aplicar el fallido otra vez resucitaria lo que un pedido posterior ya quito
      const enCola = almacen.enCurso(clave).length > 0
      const f = almacen.fallido(clave); if (f && !enCola) vista = fusiona(f.base, f.local, vista)
      for (const s of almacen.tomaSinBase(clave)) vista = fusiona(s.base, s.local, vista)
      estado.set(clave, { cargada: true, base })
      return { vista, guardar: !igual(vista, base) }
    },
    // la pantalla deja de tener esa clave (p. ej. se quita el par y su grafico se destruye): vuelve a SIN CARGAR; si vuelve a verse,
    // se lee otra vez (lo que enseñe un grafico nuevo no se compara con la base del viejo)
    olvida(clave) { estado.delete(clave); almacen.sueltaSinBase(clave, yo) },
    cierra() { cerrada = true },
  }
}
