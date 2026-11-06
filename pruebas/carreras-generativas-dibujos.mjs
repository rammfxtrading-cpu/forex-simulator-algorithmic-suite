/**
 * CARRERAS GENERATIVAS: DIBUJOS, CONFIGURACION Y MARCO (orden 1-226 del CTO, r4m; antes, la de la r4l). Semilla fija.
 * LA FAMILIA: un estado local que no es la verdad confirmada no pisa la verdad confirmada. Lo que se ejercita es el codigo REAL:
 *   · lib/sim/cola-dibujos.js creaPantallaDibujos (la misma que monta _SessionInner.js: activa/deja/carga/guarda/sale), con su
 *     estado de carga por par, la cola por sesion y par, la escritura con la rev del servidor y la fusion a tres vias;
 *   · lib/sim/version-config.js creaPantallaConfig (la de ChartConfigPanel.useChartConfig);
 *   · lib/sim/marco-sesion.js (el escritor unico del marco y el marco al cargar, como _SessionInner.js).
 * LA BASE tiene la semantica REAL de la sim-010: un doble que la replica (pruebas/base-rev-falsa.mjs; la equivalencia con
 * PostgreSQL la mide pruebas/sim-010-doble.mjs) y, ademas, PostgreSQL 17 con la sim-010 aplicada (un psql por pestaña como
 * authenticated: RLS, permisos y el disparador de verdad). Cada peticion tiene un retraso aleatorio ANTES de llegar a la base y
 * otro DESPUES; una de cada diez respuestas se RETIENE mucho (lecturas tardias).
 * EL GENERADOR (por secuencia): dos PESTAÑAS (cada una con su almacen, como dos pestañas del navegador) y dos sesiones A y B de la
 * misma alumna, con dos pares. Paginas que se montan y desmontan (A → B → A → B, recargas) y SALEN o CAMBIAN DE PAR ANTES DE
 * CARGAR; altas antes de cargar; las dos pestañas sobre la misma sesion (base comun); ediciones PARCIALES: solo la visibilidad por
 * marco de un dibujo, solo el color de un dibujo propio, una clave de la configuracion; borrados; guardados inmediatos y con
 * temporizador (que leen el par activo al saltar, como la pagina); el marco que elige el alumno y el PROGRESO en vuelo.
 * Cada dibujo lo toca solo la pestaña que lo creo; cada clave de la configuracion, una pestaña; el marco de cada sesion, una
 * pestaña (asi lo esperado esta definido sin ambiguedad). Al final, cada pestaña vuelve a abrir cada sesion y par.
 * INVARIANTES: (1) en la base, cada sesion y par tiene EXACTAMENTE los dibujos que el alumno dejo (ultima version de cada uno, su
 * visibilidad por marco), nada de otra sesion o par; (2) la configuracion, la ultima eleccion de cada clave; (3) el marco, el
 * ultimo elegido (nunca uno provisional); (4) al cargar, la pantalla enseña todo lo que la base tenia confirmado al pedir la
 * lectura y siga vivo (una lectura vieja no esconde lo confirmado); (5) ningun aviso de guardado.
 * CONTROLES POSITIVOS (mutantes; el generador TIENE que cazarlos): fusion que gana siempre lo local; tfMap a dos vias; escritura
 * sin la rev; la salida sin carga como cambio sobre la version conocida (el C1 de Astra); lecturas viejas aceptadas; el
 * progreso que escribe el marco de la pagina (el C2); quitar un par sin olvidar su carga (al volver a añadirlo, su grafico nuevo y
 * vacio se compararia con la escena del viejo).
 * Sin red, sin Chrome. PostgreSQL desechable y local. Codigo 0 = todo en verde.
 */
import { titulo, ver, oraculo, fin, importa, REPO } from './lib.mjs'
import { hayPostgres } from './pg-ensayo.mjs'
import { baseRevFalsa, clientePg, montaPgSim010 } from './base-rev-falsa.mjs'
const FR = await importa('lib/sim/fila-rev.js')
const CD = await importa('lib/sim/cola-dibujos.js')
const VC = await importa('lib/sim/version-config.js')
const MS = await importa('lib/sim/marco-sesion.js')

const SECUENCIAS = Number(process.env.SECUENCIAS ?? 2000), SECUENCIAS_PG = Number(process.env.SECUENCIAS_PG ?? 300), SEMILLA = 20261106
const azar = semilla => () => { semilla |= 0; semilla = (semilla + 0x6D2B79F5) | 0; let t = Math.imul(semilla ^ (semilla >>> 15), 1 | semilla); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
// RELOJ VIRTUAL determinista (como la r4l): las esperas, en cola por (tiempo, orden); el conductor las suelta de una en una. Con
// PostgreSQL, mientras haya una peticion en la base (real.n > 0), el reloj no avanza: se espera a la base de verdad
let ahoraV = 0, ordenV = 0
const colaV = [], real = { n: 0 }
globalThis.__ahoraV = () => ahoraV
const espera = ms => new Promise(r => { colaV.push({ t: ahoraV + ms, o: ordenV++, r }); colaV.sort((a, b) => a.t - b.t || a.o - b.o) })
const microtareas = async () => { for (let k = 0; k < 40; k++) await Promise.resolve() }
async function conduce(promesa) {
  let hecho = false, valor, fallo
  promesa.then(v => { hecho = true; valor = v }, e => { hecho = true; fallo = e })
  for (let pasos = 0; !hecho && pasos < 5e6; pasos++) {
    await microtareas()
    if (hecho) break
    if (real.n > 0) { await new Promise(r => setImmediate(r)); continue }
    const sig = colaV.shift()
    if (!sig) { await new Promise(r => setImmediate(r)); if (!hecho && !colaV.length && real.n === 0) throw new Error('el reloj virtual se ha quedado sin esperas y la secuencia no termina'); continue }
    ahoraV = sig.t; sig.r()
  }
  if (fallo) throw fallo
  return valor
}

const A = '00000000-0000-4000-8000-0000000000aa'
const PARES = ['EURUSD', 'GBPUSD']
const DEF = { bgColor: '#040a18', grid: false, crosshair: true }
const TF = ['M1', 'M5', 'M15', 'M30', 'H1', 'H4', 'D1']
const ids = txt => { const e = CD.leeEscena(txt); return [...e.v, ...e.c].map(x => x.id) }

// los mutantes (controles positivos)
const MUTANTES = {
  'fusion-gana-local': { fusiona: (b, l) => l },
  'tfmap-dos-vias': { fusiona: (b, l, r) => { const o = CD.leeEscena(CD.fusionaEscenas(b, l, r)); o.tfMap = { ...CD.leeEscena(b).tfMap, ...CD.leeEscena(r).tfMap, ...CD.leeEscena(l).tfMap }; return CD.escribeEscena(o) } },
  'escritura-sin-rev': { sinRev: true },
  'salida-sin-carga': { sinCarga: true },
  'lectura-vieja-aceptada': { lecturaVieja: true },
  'progreso-escribe-marco': { progresoMarco: true },
  'quitar-par-sin-olvidar': { quitaSinOlvidar: true },
  'sin-carga-al-estar-el-plugin': { sinCargaAlEstarListo: true },
  'cambio-de-par-sin-marco': { sinMarcoAlCambiarDePar: true },
}

let NSESION = 0
const marcoMirado = { n: 0 }
const CON_REV_T = new Set(['session_drawings', 'session_chart_config'])
async function secuencia(n, { pg = null, mut = {} } = {}) {
  const r = azar(SEMILLA + n * 7919 + (pg ? 1 : 0)), avisos = [], fallos = [], tareas = [], traza = []
  const ns = String(++NSESION).padStart(10, '0'), S = { A: `10000000-0000-4000-8000-${pg ? 'b' : 'a'}${ns}a`, B: `10000000-0000-4000-8000-${pg ? 'b' : 'a'}${ns}b` }
  let finalSinFallos = false
  const lenta = new Map(), retener = new Map()   // `${pestaña}|${sid}` → cuantas lecturas de dibujos de esa sesion retener mucho (A → B → A con lectura retenida)
  const retraso = async (fase, op) => {
    if (mut.fallos && !finalSinFallos && fase === 'ida' && op?.tipo !== 'select' && CON_REV_T.has(op?.tabla) && r() < mut.fallos) throw new Error('red caida (inyectado)')
    const k = `${op?.marca}|${op?.filtros?.find(f => f[0] === 'session_id')?.[1] ?? op?.cuerpo?.session_id}`
    // la escritura de ese guardado llega TARDE a la base (despues de la lectura de A2): asi la lectura de A2 es vieja
    if (fase === 'ida' && op?.tipo !== 'select' && op?.tabla === 'session_drawings' && lenta.get(k) > 0) { lenta.set(k, lenta.get(k) - 1); return espera(25) }
    if (fase === 'ida') return espera(Math.floor(r() * 4))
    if (op?.tipo === 'select' && op.tabla === 'session_drawings' && retener.get(k) > 0) { retener.set(k, retener.get(k) - 1); return espera(150 + Math.floor(r() * 50)) }
    return espera(r() < (op?.tipo === 'select' ? 0.25 : 0.06) ? 40 + Math.floor(r() * 90) : Math.floor(r() * 4))   // lecturas tardias: una de cada cuatro
  }
  let doble = null
  if (pg) { for (const sid of Object.values(S)) pg.sesion(sid, A) }
  else { doble = baseRevFalsa({ retraso }); for (const sid of Object.values(S)) doble.pon('sim_sessions', { id: sid, user_id: A, timeframe: 'H1' }) }
  const dbDe = t => {
    let sb = pg ? clientePg(t.psql, { retraso, real, marca: t.p }).supabase : doble.supabaseDe(t.p)
    if (mut.sinRev) { const orig = sb; sb = { from(tb) { const q = orig.from(tb), eq = q.eq; let esUpdate = false; const u = q.update; q.update = b => { esUpdate = true; u(b); return q }; q.eq = (c, v) => (esUpdate && c === 'rev' ? q : eq(c, v)); return q } } }
    return sb
  }
  const pestanas = []
  for (const p of [1, 2]) {
    const mapa = new Map(), t = { p, almD: FR.creaAlmacen(mapa), almC: FR.creaAlmacen(), marcos: MS.creaMarcos(), pagina: null, cfgSin: {}, psql: pg ? pg.conecta(A) : null }
    if (mut.lecturaVieja) { const ad = t.almD.adopta; t.almD.adopta = (k, f) => { if (f) { const c = mapa.get(k); if (c) { if (c.conocida?.existe && Number(f.rev) < c.conocida.rev) globalThis.__viejas = (globalThis.__viejas ?? 0) + 1; c.conocida = { existe: true, rev: Number(f.rev), valor: f.valor }; return c.conocida } } return ad(k, f) } }
    t.sb = dbDe(t)
    if (mut.marcoComoB5162f0) { const m = t.marcos, pub = {}; const ap = m.apuntaPublicado; m.apuntaPublicado = (sid, tf) => { pub[sid] = tf; ap(sid, tf) }; m.marcoDelPar = (sid, tf, e) => { const el = m.eleccionMarco(sid)?.elegido; if (!tf || tf === (el ?? pub[sid] ?? null)) return null; return m.eligeMarco(sid, tf, e) } }
    if (mut.fallidoEnBase) for (const al of [t.almD, t.almC]) { al.enCurso = al.sinConfirmar; al.fallido = () => null }   // REV-V4 sin arreglar
    if (process.env.SOLO != null) { const pd = t.almD.pide, idsT = x => { try { const e = CD.leeEscena(x); return [...e.v, ...e.c].map(y => y.id).join(',') } catch { return '?' } }; t.almD.pide = (k, it, e, f) => { traza.push(`${ahoraV} PIDE-DIB P${p} ${k.slice(-9)} base=${idsT(it.base)} local=${idsT(it.local)} fallido=${!!t.almD.fallido(k)}`); return pd(k, it, async v => { const ok = await e(v); traza.push(`${ahoraV} ESCRIBIO P${p} ${k.slice(-9)} base=${idsT(v.base)} local=${idsT(v.local)} ok=${ok}`); return ok }, f) } }
    if (process.env.SOLO != null) { const pc = t.almC.pide; t.almC.pide = (k, it, e) => { traza.push(`${ahoraV} PIDE-CFG P${p} ${k.slice(-1)} base=${JSON.stringify(it.base)} local=${JSON.stringify(it.local)}`); return pc(k, it, e) } }
    pestanas.push(t)
  }
  // lo que el alumno ha dejado
  const esperado = {}, esperadoTf = {}, esperadoCfg = { [S.A]: {}, [S.B]: {} }, esperadoMarco = {}
  for (const sid of Object.values(S)) for (const pair of PARES) { esperado[`${sid}|${pair}`] = new Map(); esperadoTf[`${sid}|${pair}`] = {} }
  const muertos = new Set()
  let contador = 0
  const luego = (ms, f) => tareas.push(espera(ms).then(f))
  const filaDe = async (sid, pair) => (await (pestanas[0].sb.from('session_drawings').select('data,rev').eq('session_id', sid).eq('pair', pair).maybeSingle())).data
  // una pagina (el modelo de _SessionInner.js: los dibujos del plugin por par; los propios y la visibilidad, de la pagina)
  const monta = (t, sid) => {
    traza.push(`${ahoraV} MONTA P${t.p} ${sid.slice(-1)}`)
    const pgn = { sid, activo: PARES[0], plugins: Object.fromEntries(PARES.map(x => [x, new Map()])), customs: [], tfMap: {}, cerrada: false, cfgVista: { ...DEF }, marco: null, quitados: new Set(), listos: new Set(), tfPar: {}, marcoListo: false }
    pgn.pantalla = CD.creaPantallaDibujos({ almacen: t.almD, sid, uid: () => A, supabase: t.sb, escribeFirmada: (s, h) => h(), avisa: x => avisos.push(`P${t.p} ${x}`),
      ...(mut.fusiona ? { fusiona: mut.fusiona } : {}), ...(mut.sinAnularLectura ? { _pruebaSinAnularLectura: true } : {}),
      // como la pagina (REV-R1/R2 del revisor interno): solo hay vista del par ACTIVO y con su plugin ya creado
      vista: pair => pgn.cerrada || pgn.quitados.has(pair) || pgn.activo !== pair || !pgn.listos.has(pair) ? null : { v: JSON.stringify([...pgn.plugins[pair].values()]), c: JSON.stringify(pgn.customs), tfMap: { ...pgn.tfMap } },
      aplica: (pair, e, { plugin }) => { if (plugin) for (const x of JSON.parse(e.v)) pgn.plugins[pair].set(x.id, x); pgn.customs = JSON.parse(e.c); pgn.tfMap = { ...e.tfMap } },
      esVigente: pair => !pgn.cerrada && pgn.activo === pair && pgn.listos.has(pair) && !pgn.quitados.has(pair) })
    if (mut.sinCarga) { const pag = pgn.pantalla.pagina, g = pag.guarda; pag.guarda = (k, local, b0) => pag.cargada(k) ? g(k, local, b0) : { base: t.almD.conocida(k)?.valor ?? CD.ESCENA_VACIA, local } }
    // la invariante 4: al cargar, la pantalla enseña todo lo que ESTA pestaña sabe confirmado (o pedido) de ese par y sigue vivo: lo
    // suyo que la base tiene ahora (una lectura vieja no lo esconde)
    const carga = pair => {
      if (pgn.cerrada || pgn.pantalla.cargada(pair)) return
      tareas.push(pgn.pantalla.carga(pair).then(ok => {
        if (!ok || !doble || pgn.cerrada || pgn.activo !== pair) return
        const ahora = doble.filas('session_drawings').find(f => f.session_id === sid && f.pair === pair)?.data ?? null
        const e = CD.leeEscena(ahora), ve = new Set([...pgn.plugins[pair].keys(), ...pgn.customs.map(x => x.id)])
        const faltan = [...e.v, ...e.c].filter(x => x.de === t.p && esperado[`${sid}|${pair}`].has(x.id) && !ve.has(x.id)).map(x => x.id)
        if (faltan.length) fallos.push({ que: 'la pantalla no enseña lo confirmado (lectura vieja)', sid, pair, faltan })
      }))
    }
    pgn.carga = carga
    pgn.cfg = VC.creaPantallaConfig({ almacen: t.almC, sid, uid: A, supabase: t.sb, escribeFirmada: (s, h) => h(), avisa: x => avisos.push(`P${t.p} ${x}`), porDefecto: DEF })
    t.pagina = pgn
    pgn.pantalla.activa(pgn.activo)
    pgn.preparaPlugin = a => { carga(a); luego(Math.floor(r() * 8), () => { if (pgn.cerrada || pgn.quitados.has(a)) return; pgn.listos.add(a); if (pgn.activo === a && !mut.sinCargaAlEstarListo) carga(a) }) }
    pgn.preparaPlugin(pgn.activo)
    // lo esperado de los cambios hechos SIN CARGAR: cuentan al fusionarse (en la carga siguiente de esa sesion en la pestaña) y solo
    // lo que cambio respecto de lo que la pantalla enseñaba al empezar (la de por defecto); asi lo define la orden («cambios con base
    // desconocida»)
    tareas.push(pgn.cfg.carga().then(v => { traza.push(`${ahoraV} CARGA-CFG P${t.p} ${sid.slice(-1)} ${JSON.stringify(v)}`); if (!v) return
      for (const c of t.cfgSin[sid] ?? []) for (const [k, x] of Object.entries(c)) if (JSON.stringify(x) !== JSON.stringify(DEF[k])) esperadoCfg[sid][k] = x
      t.cfgSin[sid] = []; if (!pgn.cerrada) pgn.cfgVista = v }))
    // el marco, como la carga de la sesion: la marca antes de pedir, y el leido salvo una eleccion mas nueva de esta pestaña
    const marca = t.marcos.marcaMarco()
    tareas.push(Promise.resolve(t.sb.from('sim_sessions').select('timeframe').eq('id', sid).maybeSingle()).then(x => { if (pgn.cerrada) return
      // como la carga de la sesion en _SessionInner.js: el marco del par principal, H1 los demas; lo publicado, al almacen del marco
      const m = t.marcos.marcoAlCargar(sid, x.data?.timeframe, marca); t.marcos.apuntaPublicado(sid, mut.publicadoComoB8d2cc2b ? m : (x.data?.timeframe ?? null), marca)
      pgn.marco = m || 'H1'; pgn.tfPar = { [PARES[0]]: m || 'H1', [PARES[1]]: 'H1' }; pgn.marcoListo = true; traza.push(`${ahoraV} MARCO-CARGA P${t.p} ${sid.slice(-1)} leido=${x.data?.timeframe} m=${m}`) }))
    return pgn
  }
  // ORDEN 1-229 (r4n, PSIMM13-01): el marco que se ve. Cada gesto que cambia el marco visible (el selector, y el cambio de par del
  // alumno: pestaña, alta, cerrar el activo) lo apunta; lo esperado en la base es el ultimo que se vio (si solo lo toco su pestaña)
  const vistos = { [S.A]: [], [S.B]: [] }
  // con fallos de red tambien en el marco (mut.fallosMarco): una escritura que falla marca los vistos de antes (los excusa: R4n-2,
  // el marco fallido no se reintenta solo); lo que se vea DESPUES de un fallo tiene que llegar a la fila (REV-R1 de r4n)
  const marcoLento = new Set()
  const escribeMarco = (t, sid) => async v => { if (marcoLento.has(sid)) { marcoLento.delete(sid); await espera(60) }
    const res = (mut.fallosMarco && !finalSinFallos && r() < mut.fallosMarco) ? { error: { message: 'red caida (inyectado)' } } : await t.sb.from('sim_sessions').update({ timeframe: v }).eq('id', sid)
    if (res?.error) for (const e of vistos[sid]) e.excusado = true
    return res }
  const marcoDelPar = (t, pgn) => { if (!pgn.marcoListo) return; const tf = pgn.tfPar[pgn.activo] || 'H1'; vistos[pgn.sid].push({ p: t.p, tf })
    if (mut.sinMarcoAlCambiarDePar) return; const pr = t.marcos.marcoDelPar(pgn.sid, tf, escribeMarco(t, pgn.sid)); traza.push(`${ahoraV} MARCO-PAR P${t.p} ${pgn.sid.slice(-1)} ${pgn.activo} ${tf} escribe=${!!pr} ${JSON.stringify(t.marcos.eleccionMarco(pgn.sid))}`); if (pr) tareas.push(pr) }
  const desmonta = t => { const pgn = t.pagina; if (!pgn) return; traza.push(`${ahoraV} DESMONTA P${t.p} ${pgn.sid.slice(-1)}`); tareas.push(Promise.resolve(pgn.pantalla.deja(pgn.activo))); tareas.push(Promise.resolve(pgn.pantalla.sale(pgn.activo))); pgn.cfg.cierra(); pgn.cerrada = true; t.pagina = null }
  const cambiaPar = (t, a) => { const pgn = t.pagina; tareas.push(Promise.resolve(pgn.pantalla.deja(pgn.activo))); pgn.activo = a; pgn.pantalla.activa(a); marcoDelPar(t, pgn); if (!pgn.listos.has(a)) pgn.preparaPlugin(a); else luego(Math.floor(r() * 3), () => { if (!pgn.cerrada && pgn.activo === a) pgn.carga(a) }) }
  const guarda = (t, pgn) => { if (r() < 0.5) tareas.push(Promise.resolve(pgn.pantalla.guarda(pgn.activo))); else luego(1 + Math.floor(r() * 4), () => tareas.push(Promise.resolve(pgn.pantalla.guarda(pgn.activo)))) }

  for (const t of pestanas) monta(t, r() < 0.5 ? S.A : S.B)
  for (let paso = 0; paso < 30; paso++) {
    const t = pestanas[Math.floor(r() * 2)], x = r()
    if (!t.pagina) { monta(t, r() < 0.5 ? S.A : S.B); continue }
    const pgn = t.pagina, k = `${pgn.sid}|${pgn.activo}`
    const mios = [...pgn.plugins[pgn.activo].values()].filter(h => h.de === t.p), misC = pgn.customs.filter(h => h.de === t.p)
    if (x < 0.12) { desmonta(t); monta(t, r() < 0.5 ? S.A : S.B) }                                       // navegar o recargar (tambien antes de cargar)
    else if (x < 0.16 && pgn.pantalla.cargada(pgn.activo) && pgn.listos.has(pgn.activo)) {                                                   // A → B → A con la lectura de A2 retenida
      const sid = pgn.sid, otra = sid === S.A ? S.B : S.A
      const h = { id: `t${t.p}-${++contador}`, de: t.p, toolType: 'TrendLine', rev: 1 }; pgn.plugins[pgn.activo].set(h.id, h); esperado[k].set(h.id, JSON.stringify(h))
      tareas.push(Promise.resolve(pgn.pantalla.guarda(pgn.activo)))
      retener.set(`${t.p}|${sid}`, 1); lenta.set(`${t.p}|${sid}`, 1)
      // (r4n, REV-R3) a veces, justo antes de irse, el alumno elige un marco (queda en la cola al volver a cargar)
      if (pgn.marcoListo && (sid === S.A) === (t.p === 1) && r() < 0.6) { const otroPar = pgn.activo === PARES[0] ? PARES[1] : PARES[0], tf = r() < 0.7 ? (pgn.tfPar[otroPar] || 'H1') : TF[Math.floor(r() * TF.length)];   // el del otro par, casi siempre (la receta de REV-R3)
        pgn.tfPar = { ...pgn.tfPar, [pgn.activo]: tf }; vistos[sid].push({ p: t.p, tf }); marcoLento.add(sid); tareas.push(t.marcos.eligeMarco(sid, tf, escribeMarco(t, sid))) }
      desmonta(t); monta(t, otra); await espera(Math.floor(r() * 3)); desmonta(t); monta(t, sid)
      if (r() < 0.5) { await espera(5 + Math.floor(r() * 20)); desmonta(t); monta(t, otra) }                    // … → B otra vez antes de cargar
      else await espera(230)                                                                                    // … o esperar en A2 a su lectura tardia
    }
    else if (x < 0.25 && pgn.marcoListo) {                                                                    // quitar el par activo y volver a añadirlo (grafico nuevo, vacio)
      const pr = pgn.activo, otro = pr === PARES[0] ? PARES[1] : PARES[0]
      if (r() < 0.5) {                                                                                        // … el activo
        tareas.push(Promise.resolve(mut.quitaSinOlvidar ? pgn.pantalla.guarda(pr) : pgn.pantalla.quita(pr)))
        pgn.quitados.add(pr); pgn.plugins[pr] = new Map(); pgn.listos.delete(pr)
        cambiaPar(t, otro); await espera(Math.floor(r() * 6))
        if (!pgn.cerrada) { pgn.quitados.delete(pr); pgn.tfPar = { ...pgn.tfPar, [pr]: 'H1' }; cambiaPar(t, pr) }
      } else {                                                                                                 // … o el que NO se ve (REV-R1)
        cambiaPar(t, otro); await espera(Math.floor(r() * 4))
        if (!pgn.cerrada && pgn.activo === otro) {
          tareas.push(Promise.resolve(mut.quitaSinOlvidar ? pgn.pantalla.guarda(pr) : pgn.pantalla.olvida(pr)))
          pgn.quitados.add(pr); pgn.plugins[pr] = new Map(); pgn.listos.delete(pr)
          await espera(Math.floor(r() * 4))
          if (!pgn.cerrada) { pgn.quitados.delete(pr); pgn.tfPar = { ...pgn.tfPar, [pr]: 'H1' }; cambiaPar(t, pr) }
        }
      }
    }
    else if (x < 0.29) { if (pgn.marcoListo) cambiaPar(t, pgn.activo === PARES[0] ? PARES[1] : PARES[0]) }                        // cambiar de par (tambien antes de cargar)
    else if (x >= 0.29 && x < 0.78 && !pgn.listos.has(pgn.activo)) { await espera(2) }                          // sin plugin no se puede dibujar
    else if (x < 0.42) { const h = { id: `t${t.p}-${++contador}`, de: t.p, toolType: 'TrendLine', rev: 1 }; pgn.plugins[pgn.activo].set(h.id, h); esperado[k].set(h.id, JSON.stringify(h)); guarda(t, pgn) }
    else if (x < 0.5) { const h = { id: `c${t.p}-${++contador}`, de: t.p, type: 'text', metadata: { color: '#ffffff' } }; pgn.customs = [...pgn.customs, h]; esperado[k].set(h.id, JSON.stringify(h)); guarda(t, pgn) }
    else if (x < 0.58 && mios.length) { const h = mios[Math.floor(r() * mios.length)], nu = { ...h, rev: h.rev + 1 }; pgn.plugins[pgn.activo].set(h.id, nu); esperado[k].set(h.id, JSON.stringify(nu)); guarda(t, pgn) }
    else if (x < 0.64 && misC.length) { const h = misC[Math.floor(r() * misC.length)], nu = { ...h, metadata: { ...h.metadata, color: `#${Math.floor(r() * 0xffffff).toString(16).padStart(6, '0')}` } }; pgn.customs = pgn.customs.map(z => z.id === h.id ? nu : z); esperado[k].set(h.id, JSON.stringify(nu)); guarda(t, pgn) }
    else if (x < 0.72 && mios.length) { const h = mios[Math.floor(r() * mios.length)], tfs = TF.filter(() => r() < 0.5); if (JSON.stringify(tfs) === JSON.stringify(pgn.tfMap[h.id])) tfs.push('W1'); pgn.tfMap = { ...pgn.tfMap, [h.id]: tfs }; esperadoTf[k][h.id] = tfs; guarda(t, pgn) }
    else if (x < 0.78 && (mios.length || misC.length)) {
      const todos = [...mios, ...misC], h = todos[Math.floor(r() * todos.length)]
      pgn.plugins[pgn.activo].delete(h.id); pgn.customs = pgn.customs.filter(z => z.id !== h.id); const { [h.id]: _q, ...resto } = pgn.tfMap; pgn.tfMap = resto
      esperado[k].delete(h.id); delete esperadoTf[k][h.id]; muertos.add(h.id); guarda(t, pgn)
    }
    else if (x < 0.85) { const clave = t.p === 1 ? (r() < 0.5 ? 'bgColor' : 'crosshair') : 'grid', v = clave === 'bgColor' ? `#${Math.floor(r() * 0xffffff).toString(16).padStart(6, '0')}` : !pgn.cfgVista[clave]   // el alumno cambia lo que ve
      pgn.cfgVista = { ...pgn.cfgVista, [clave]: v }; if (pgn.cfg.cargada()) esperadoCfg[pgn.sid][clave] = v; else { pgn.cfgSinCarga ??= {}; if (!(t.cfgSin[pgn.sid] ??= []).includes(pgn.cfgSinCarga)) t.cfgSin[pgn.sid].push(pgn.cfgSinCarga); pgn.cfgSinCarga[clave] = v } const pr = pgn.cfg.guarda(pgn.cfgVista); traza.push(`${ahoraV} CFG P${t.p} ${pgn.sid.slice(-1)} ${clave}=${v} cargada=${pgn.cfg.cargada()} pide=${!!pr}`); if (pr) tareas.push(pr) }
    else if (x < 0.92 && pgn.marcoListo && (pgn.sid === S.A) === (t.p === 1)) { const tf = TF[Math.floor(r() * TF.length)]; pgn.marco = tf; pgn.tfPar = { ...pgn.tfPar, [pgn.activo]: tf }; esperadoMarco[pgn.sid] = tf; const sid = pgn.sid
      vistos[sid].push({ p: t.p, tf }); traza.push(`${ahoraV} MARCO-ELIGE P${t.p} ${sid.slice(-1)} ${pgn.activo} ${tf}`); tareas.push(t.marcos.eligeMarco(sid, tf, escribeMarco(t, sid))) }
    else { const sid = pgn.sid, marco = pgn.marcoListo ? (pgn.tfPar[pgn.activo] || 'H1') : 'H1'               // el progreso, en vuelo
      tareas.push(Promise.resolve(t.sb.from('sim_sessions').update(mut.progresoMarco ? { last_timestamp: 1000 + paso, timeframe: marco } : { last_timestamp: 1000 + paso }).eq('id', sid))) }
    traza.push(`${ahoraV} P${t.p} x=${x.toFixed(2)} ${t.pagina ? t.pagina.sid.slice(-1) + ' ' + t.pagina.activo + ' cargada=' + t.pagina.pantalla.cargada(t.pagina.activo) : '-'} tf=${JSON.stringify(t.pagina?.tfMap ?? null)}`)
    await espera(Math.floor(r() * 3))
  }
  for (const t of pestanas) desmonta(t)
  const drena = async () => { for (let k = 0; k < 60; k++) { await Promise.all(tareas); await espera(20) } }
  await drena()
  // al final, cada pestaña abre cada sesion y par (se fusiona lo que quedo apuntado sin carga)
  finalSinFallos = true
  // la invariante 3 (r4n): el marco guardado es el ultimo que se VIO en la sesion (el selector o un cambio de par), si solo lo toco
  // la pestaña que la «posee» (entre dos pestañas, el ultimo que llega: R4m-3)
  for (const sid of Object.values(S)) {
    const dueno = sid === S.A ? 1 : 2, ev = vistos[sid]
    if (!ev.length || ev.some(e => e.p !== dueno)) continue
    marcoMirado.n++
    const m = (await pestanas[0].sb.from('sim_sessions').select('timeframe').eq('id', sid).maybeSingle()).data?.timeframe
    if (m !== ev.at(-1).tf && !ev.at(-1).excusado) fallos.push({ que: 'marco: se ve uno y se guarda otro', sid, visto: ev.at(-1).tf, guardado: m, vistos: ev.map(e => e.tf).join(',') })
  }
  for (const t of pestanas) for (const sid of Object.values(S)) {
    const pgn = monta(t, sid); await drena()
    cambiaPar(t, PARES[1]); await drena()
    desmonta(t); await drena()
  }
  // las invariantes
  for (const sid of Object.values(S)) for (const pair of PARES) {
    const k = `${sid}|${pair}`, f = await filaDe(sid, pair)
    const e = CD.leeEscena(f?.data ?? null), hay = new Map([...e.v, ...e.c].map(x => [x.id, JSON.stringify(x)]))
    const quiere = [...esperado[k]].sort(), tiene = [...hay].sort()
    if (JSON.stringify(quiere) !== JSON.stringify(tiene)) fallos.push({ que: 'dibujos', k, quiere: quiere.map(x => x[0] + ' ' + x[1]), tiene: tiene.map(x => x[0] + ' ' + x[1]) })
    const tq = Object.fromEntries(Object.entries(esperadoTf[k]).filter(([id]) => esperado[k].has(id)).sort()), tt = Object.fromEntries(Object.entries(e.tfMap).sort())
    if (JSON.stringify(tq) !== JSON.stringify(tt)) fallos.push({ que: 'visibilidad', k, quiere: tq, tiene: tt })
  }
  for (const sid of Object.values(S)) {
    const f = (await pestanas[0].sb.from('session_chart_config').select('config,rev').eq('session_id', sid).maybeSingle()).data
    const cfg = { ...DEF, ...(f?.config ?? {}) }, q = { ...DEF, ...esperadoCfg[sid] }
    if (JSON.stringify(Object.keys(q).sort().map(x => [x, q[x]])) !== JSON.stringify(Object.keys(q).sort().map(x => [x, cfg[x]]))) fallos.push({ que: 'configuracion', sid, quiere: q, tiene: cfg })
  }
  for (const t of pestanas) t.psql?.cierra()
  if (doble) for (const l of doble.log) { if (l.op.tipo === 'select') EST.lecturas++; else if (CON_REV_T.has(l.op.tabla)) { EST.escrituras++; if (l.op.tipo === 'update' && Array.isArray(l.r.data) && !l.r.data.length) EST.ceroFilas++; if (l.r.error?.code === '23505') EST.choques23505++ } }
  if (process.env.SOLO != null && doble) for (const l of doble.log) if (new RegExp(process.env.TABLA ?? 'session_drawings').test(l.op.tabla)) console.log('LOG', l.t, (l.fallo ? 'FALLA-' : '') + l.op.tipo, JSON.stringify(l.op.filtros.map(f => String(f[1]).slice(-2))), l.op.cuerpo?.data ? (() => { const e = CD.leeEscena(l.op.cuerpo.data); return [...e.v, ...e.c].map(x => x.id + '@' + (x.rev ?? x.metadata?.color)).join(',') + ' tf=' + JSON.stringify(e.tfMap) })() : JSON.stringify(l.op.cuerpo?.config ?? ''), l.r.data && !Array.isArray(l.r.data) && l.r.data.data ? 'LEE ' + [...CD.leeEscena(l.r.data.data).v, ...CD.leeEscena(l.r.data.data).c].map(x => x.id + '@' + (x.rev ?? '')).join(',') + ' rev' + l.r.data.rev : JSON.stringify(l.r).slice(0, 100))
  if (process.env.SOLO != null) console.log('TRAZA\n' + traza.join('\n'))
  return { fallos, avisos }
}

async function tanda(nombre, cuantas, o) {
  let malas = 0, conAvisos = 0, primera = null, primeraConAviso = null
  const SOLO = process.env.SOLO != null ? Number(process.env.SOLO) : null
  for (let n = SOLO ?? 0; n < (SOLO != null ? SOLO + 1 : cuantas); n++) {
    const { fallos, avisos } = await conduce(secuencia(n, o))
    if (fallos.length) { malas++; primera ??= { n, fallos: fallos.slice(0, 2), avisos: avisos.slice(0, 2) } }
    if (avisos.length) { conAvisos++; primeraConAviso ??= { n, avisos: avisos.slice(0, 2) } }
  }
  if (process.env.SOLO != null && primera) console.log('DEPURA', JSON.stringify(primera, null, 1).slice(0, 4000))
  return { malas, conAvisos, primera: primera ?? primeraConAviso }
}
const EST = { escrituras: 0, ceroFilas: 0, choques23505: 0, lecturas: 0 }
const resumen = x => x ? JSON.stringify(x).slice(0, 700) : ''

titulo(`doble con la semantica de la sim-010: ${SECUENCIAS} secuencias, semilla ${SEMILLA}`)
const d = await tanda('doble', SECUENCIAS, {})
ver('control: la invariante del marco visible se mira en muchas sesiones (solo la toco su pestaña)', marcoMirado.n > 200, String(marcoMirado.n))
console.log(`  (medido) en el doble: ${EST.escrituras} escrituras de dibujos y configuracion, ${EST.ceroFilas} UPDATE con 0 filas por la rev esperada, ${EST.choques23505} altas con 23505, ${EST.lecturas} lecturas`)
ver('control: la prueba ejercita las carreras (escrituras que no casan por la rev, altas que chocan, relecturas)', EST.ceroFilas > 50 && EST.choques23505 > 10 && EST.lecturas > EST.ceroFilas, JSON.stringify(EST))
oraculo('CG', `doble · las ${SECUENCIAS} secuencias cumplen las invariantes (dibujos, visibilidad, configuracion, marco, lo confirmado a la vista)`, d.malas === 0, d.malas ? `${d.malas} mal; la primera: ${resumen(d.primera)}` : '')
oraculo('CG', 'doble · ningun guardado ni carga acaba en aviso', d.conAvisos === 0, d.conAvisos ? resumen(d.primera?.avisos) : '')
titulo('con FALLOS DE RED inyectados (5 % de las escrituras de dibujos y configuracion): 300 secuencias en el doble')
{
  const f = await tanda('fallos', Number(process.env.SECUENCIAS_FALLOS ?? 1000), { mut: { fallos: 0.05 } })
  oraculo('CG', 'con fallos de red, las invariantes 1–4 se cumplen al final (lo que fallo se vuelve a mandar al volver a cargar; los avisos son los de los fallos)', f.malas === 0, f.malas ? `${f.malas} mal; la primera: ${resumen(f.primera)}` : '')
  ver('control: hubo fallos de verdad (secuencias con aviso)', f.conAvisos > 30, String(f.conAvisos))
  const fmar = await tanda('fallos-marco', 1000, { mut: { fallosMarco: 0.3 } })
  oraculo('CG', 'con el 30 % de las escrituras del MARCO fallidas, lo que se ve despues de un fallo llega a la fila (REV-R1 de r4n)', fmar.malas === 0, fmar.malas ? `${fmar.malas} mal; la primera: ${resumen(fmar.primera)}` : '')
  // (REV-R3 de r4n, la eleccion pendiente al volver a cargar que despues falla: este generador no la alcanza de forma fiable; la
  // cubren pruebas/r4n-marco-publicado.mjs y el caso de Chrome pend-falla de pruebas/navegador/rev-marco-cambio-de-par.mjs)
  const fmm = await tanda('fallos-marco-mutante', 1000, { mut: { fallosMarco: 0.3, marcoComoB5162f0: true } })
  ver('control positivo: con la comparacion de b5162f0 (una eleccion fallida cuenta como publicada), se ve un marco y se guarda otro', fmm.malas > 0, `${fmm.malas} de 1000`)
  const fm = await tanda('fallos-mutante', 300, { mut: { fallos: 0.05, fallidoEnBase: true } })
  ver('control positivo: con lo fallido metido en la base al cargar (REV-V4 sin arreglar), alguna invariante se rompe', fm.malas > 0, `${fm.malas} de 300`)
}
if (process.env.SOLO == null) {
  titulo('controles positivos: cada mutante lo caza el generador (100 secuencias cada uno, en el doble)')
  for (const [nombre, mut] of Object.entries(MUTANTES)) {
    const x = await tanda(nombre, 100, { mut })
    if (nombre === 'lectura-vieja-aceptada') console.log('  (medido) lecturas viejas adoptadas por el mutante:', globalThis.__viejas ?? 0)
    ver(`control positivo: el mutante «${nombre}» rompe alguna invariante`, x.malas > 0, `${x.malas} de 100${x.primera ? ' · ' + resumen(x.primera.fallos[0]) : ''}`)
  }
}
if (process.env.SIN_PG_DEPURA) fin()
if (!hayPostgres()) { ver('PostgreSQL 17 local: NO hay', false); fin() }
titulo(`PostgreSQL 17 con la sim-010 (un psql por pestaña, authenticated): ${SECUENCIAS_PG} secuencias`)
const PG = await montaPgSim010({ REPO, alumnos: [A] })
try {
  const p = await tanda('pg', SECUENCIAS_PG, { pg: PG })
  oraculo('CG', `PostgreSQL · las ${SECUENCIAS_PG} secuencias cumplen las invariantes 1, 2, 3 y 5`, p.malas === 0 && p.conAvisos === 0, p.malas || p.conAvisos ? `${p.malas} mal, ${p.conAvisos} con aviso; la primera: ${resumen(p.primera)}` : '')
  const nEsc = Number(PG.uno(`select coalesce(sum(rev), 0) from public.session_drawings`)), nFilas = Number(PG.uno(`select count(*) from public.session_drawings`))
  ver('control: en PostgreSQL hubo escrituras de verdad (la suma de las rev de las filas de dibujos supera a las filas)', nEsc > nFilas && nFilas > 0, `${nFilas} filas, suma de rev ${nEsc}`)
  if (process.env.SOLO == null) {
    const x = await tanda('pg-sin-rev', 30, { pg: PG, mut: MUTANTES['escritura-sin-rev'] })
    ver('control positivo en PostgreSQL: la escritura sin la rev rompe alguna invariante', x.malas > 0, `${x.malas} de 30`)
  }
} finally { PG.cierra() }
fin()
