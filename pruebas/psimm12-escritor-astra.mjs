/**
 * PSIMM12b-01/03/04 · LOS CASOS DEL ESCRITOR DE ASTRA, ADAPTADOS A r4m (orden 1-226). El literal es
 * revisiones-suite/2026-11-05-psimm12-astra-evidencias/propia-psimm12-dibujos.mjs: extrae `escribeDibujos` de _SessionInner.js y le
 * pasa un doble que compara updated_at. En r4m ese escritor ya no existe (es lib/sim/fila-rev.js escribeConRev con la red de
 * lib/sim/cola-dibujos.js y lib/sim/version-config.js) y la version es la rev del servidor: el literal NO SIRVE TAL CUAL (su doble
 * no tiene rev y no hay funcion que extraer). Aqui, LOS MISMOS ESCENARIOS Y LOS MISMOS ORACULOS (los nombres de Astra), con:
 *   · la base: el doble con la semantica de la sim-010 (pruebas/base-rev-falsa.mjs) y, ademas, PostgreSQL con la sim-010;
 *   · «cargar» = adoptar la fila leida en el almacen de la pestaña (y en la pagina, alCargar); «guardar» = escribeConRev con la base
 *     de la pagina; «pagina nueva que no ha cargado» y «salida sin cargar» = la pantalla de dibujos REAL (creaPantallaDibujos);
 *   · el reloj del cliente (el parametro de tiempo de Astra) ya no entra en nada: las variantes «token repetido» y «version
 *     distinta» son el mismo caso (se conservan las dos).
 */
import { titulo, ver, oraculo, fin, importa, REPO } from './lib.mjs'
import { hayPostgres } from './pg-ensayo.mjs'
import { baseRevFalsa, clientePg, montaPgSim010 } from './base-rev-falsa.mjs'
const FR = await importa('lib/sim/fila-rev.js'), CD = await importa('lib/sim/cola-dibujos.js'), VC = await importa('lib/sim/version-config.js')
const U = '00000000-0000-4000-8000-0000000000aa', P = 'EURUSD'
const scene = (v, c = [], tfMap) => JSON.stringify({ v: JSON.stringify(v.map(id => typeof id === 'string' ? { id, rev: 1 } : id)), c: JSON.stringify(c), ...(tfMap ? { tfMap } : {}) })
const ids = s => JSON.parse(JSON.parse(s).v).map(x => x.id).sort()
const sinFirma = (s, h) => h()

async function casos(nombre, nueva) {
  // nueva(filasIniciales) → { sb, sid, fila(), pone(…) }: una base nueva por caso
  const tab = (B) => { const almacen = FR.creaAlmacen(), clave = `${B.sid}|${P}`
    return { almacen,
      load(row) { return almacen.adopta(clave, row ? { rev: row.rev, valor: row.data } : null)?.valor ?? null },
      save(value, base) { return FR.escribeConRev({ almacen, clave, base: base ?? CD.ESCENA_VACIA, local: value, fusiona: CD.fusionaEscenas, igual: CD.igualEscenas, red: CD.redDibujos({ supabase: B.sb, escribeFirmada: sinFirma, sid: B.sid, pair: P, uid: U }) }) } } }
  const pantalla = (B, almacen) => { const pg = { v: '[]', cerrada: false }
    const p = CD.creaPantallaDibujos({ almacen, sid: B.sid, uid: () => U, supabase: B.sb, escribeFirmada: sinFirma, vista: () => pg.cerrada ? null : { v: pg.v, c: '[]', tfMap: {} }, aplica: (pair, e, { plugin }) => { if (plugin) { const m = new Map(JSON.parse(pg.v).map(x => [x.id, x])); for (const x of JSON.parse(e.v)) m.set(x.id, x); pg.v = JSON.stringify([...m.values()]) } } })
    return { p, pg } }
  titulo(`${nombre} · PSIMM12b-03: dos pestañas con la misma base (token repetido / version distinta), lectura vieja, configuracion`)
  for (const repeated of [false, true]) {
    const B = await nueva(scene(['D1'])), a = tab(B), b = tab(B), ini = await B.fila()
    const ba = a.load(ini), bb = b.load(ini)
    await a.save(scene(['D1', 'D2']), ba); await b.save(scene(['D1', 'D3']), bb)
    oraculo('A12', `${nombre} · ${repeated ? 'token-repetido-dos-pestanas' : 'version-distinta-dos-pestanas'}: D1+D2+D3`, JSON.stringify(ids((await B.fila()).data)) === '["D1","D2","D3"]', ids((await B.fila()).data).join(','))
  }
  for (const repeated of [false, true]) {
    const B = await nueva(scene(['D1'])), a = tab(B), ini = await B.fila()
    const base = a.load(ini); await a.save(scene(['D1', 'D2']), base)
    const stale = a.load(ini)          // la MISMA fila de antes (rev menor): se descarta, vale la conocida
    await a.save(scene([...ids(stale), 'D3']), stale)
    oraculo('A12', `${nombre} · ${repeated ? 'token-repetido-lectura-vieja' : 'version-distinta-lectura-vieja'}: la lectura vieja no se acepta y queda D1+D2+D3`, JSON.stringify(ids((await B.fila()).data)) === '["D1","D2","D3"]' && JSON.stringify(ids(stale)) === '["D1","D2"]', `${ids((await B.fila()).data)} · lectura usada ${ids(stale)}`)
  }
  for (const repeated of [false, true]) {
    const B = await nueva(null, { bgColor: '#000000', grid: false }), sb = B.sb
    const pa = VC.creaPantallaConfig({ almacen: FR.creaAlmacen(), sid: B.sid, uid: U, supabase: sb, escribeFirmada: sinFirma, porDefecto: {} })
    const pb = VC.creaPantallaConfig({ almacen: FR.creaAlmacen(), sid: B.sid, uid: U, supabase: sb, escribeFirmada: sinFirma, porDefecto: {} })
    await pa.carga(); await pb.carga()
    await pa.guarda({ bgColor: '#112233', grid: false }); await pb.guarda({ bgColor: '#000000', grid: true })
    const c = await B.config()
    oraculo('A12', `${nombre} · ${repeated ? 'token-repetido-config-dos-pestanas' : 'version-distinta-config-dos-pestanas'}: bgColor de una y grid de la otra`, c?.bgColor === '#112233' && c?.grid === true, JSON.stringify(c))
  }
  for (const kind of ['vendor', 'custom']) {
    const d1 = { id: 'D1', rev: 1 }, d2 = { id: 'D2', rev: 1 }, d3 = { id: 'D3', rev: 1 }, s = l => kind === 'vendor' ? scene(l) : scene([], l)
    const B = await nueva(s([d1, d2])), a = tab(B), b = tab(B), ini = await B.fila()
    const ba = a.load(ini), bb = b.load(ini); await a.save(s([d1]), ba); await b.save(s([{ ...d1, rev: 2 }, d2, d3]), bb)
    const parsed = JSON.parse(JSON.parse((await B.fila()).data)[kind === 'vendor' ? 'v' : 'c'])
    oraculo('A12', `${nombre} · delete-edit-independent-${kind}: D1 editado y D3 nuevo; D2 borrado por la otra`, JSON.stringify(parsed) === JSON.stringify([{ id: 'D1', rev: 2 }, d3]), JSON.stringify(parsed))
  }
  {
    const B = await nueva(scene(['D1'], [], { D1: ['H1'] })), a = tab(B), b = tab(B), ini = await B.fila()
    const ba = a.load(ini), bb = b.load(ini)
    await a.save(scene(['D1'], [], { D1: ['H4'] }), ba); await b.save(scene(['D1', 'D2'], [], { D1: ['H1'], D2: ['H1'] }), bb)
    const t = JSON.parse((await B.fila()).data).tfMap
    oraculo('A12', `${nombre} · PSIMM12b-04 tfmap-remoto-no-modificado-localmente: D1:[H4] (de la otra) y D2:[H1]`, JSON.stringify(t) === JSON.stringify({ D1: ['H4'], D2: ['H1'] }), JSON.stringify(t))
  }
  {
    const B = await nueva(scene(['D1', 'D2'])), a = tab(B), b = tab(B), ini = await B.fila()
    const ba = a.load(ini), bb = b.load(ini); await a.save(scene(['D1']), ba); await b.save(scene(['D1', 'D2']), bb)
    oraculo('A12', `${nombre} · borrado-remoto-guardado-sin-cambios: queda D1`, JSON.stringify(ids((await B.fila()).data)) === '["D1"]', ids((await B.fila()).data).join(','))
  }
  {
    const B = await nueva(scene(['D1'])), a = tab(B), b = tab(B), ini = await B.fila()
    const ba = a.load(ini), bb = b.load(ini); await a.save(scene(['D1', 'D2']), ba); await b.save(scene(['D1', 'D3']), bb)
    const fresh = await B.fila(), used = a.load(fresh)
    oraculo('A12', `${nombre} · lectura-fresca-reloj-otra-pestana-atrasado: la fila fresca (rev mayor) se acepta`, JSON.stringify(ids(used)) === JSON.stringify(ids(fresh.data)), `${ids(used)} · ${ids(fresh.data)}`)
  }
  {
    const B = await nueva(null), a = tab(B), b = tab(B), ba = a.load(null), bb = b.load(null)
    await Promise.all([a.save(scene(['D1']), ba), b.save(scene(['D2']), bb)])
    oraculo('A12', `${nombre} · alta-simultanea-23505: D1+D2`, JSON.stringify(ids((await B.fila()).data)) === '["D1","D2"]', ids((await B.fila()).data).join(','))
  }
  {
    const B = await nueva(scene(['D1'])), a = tab(B), b = tab(B), ini = await B.fila(), ba = a.load(ini), bb = b.load(ini)
    let release, entered = 0
    const gate = new Promise(r => { release = r }), dispatch = async el => { entered++; if (entered === 1) await gate; return a.save(el.local, el.base) }
    const s2 = scene(['D1', 'D2']), s3 = scene(['D1', 'D2', 'D3']), s4 = scene(['D1', 'D2', 'D3', 'D4'])
    const p1 = a.almacen.pide(`${B.sid}|${P}`, { base: ba, local: s2 }, dispatch, CD.fusionaEscenas)
    const p2 = a.almacen.pide(`${B.sid}|${P}`, { base: s2, local: s3 }, dispatch, CD.fusionaEscenas)
    const p3 = a.almacen.pide(`${B.sid}|${P}`, { base: s3, local: s4 }, dispatch, CD.fusionaEscenas)
    await b.save(scene(['D1', 'Dremote']), bb); release(); await Promise.all([p1, p2, p3])
    oraculo('A12', `${nombre} · cola-agrupa-pendientes-base-mas-antigua: D1..D4 y Dremote, en 2 escrituras`, JSON.stringify(ids((await B.fila()).data)) === '["D1","D2","D3","D4","Dremote"]' && entered === 2, `${ids((await B.fila()).data)} · ${entered}`)
  }
  titulo(`${nombre} · PSIMM12b-01: una pagina que aun no ha cargado`)
  {
    // la pagina nueva (A2) con la escena vacia guarda D2 antes de cargar: no escribe; al cargar se fusiona y queda D1+D2
    const B = await nueva(scene(['D1'])), alm = FR.creaAlmacen(); tab(B).load(await B.fila())
    alm.adopta(`${B.sid}|${P}`, { rev: (await B.fila()).rev, valor: (await B.fila()).data })   // la pestaña ya conocia la fila (A1)
    const { p, pg } = pantalla(B, alm); p.activa(P)
    pg.v = JSON.stringify([{ id: 'D2', rev: 1 }]); const pedido = p.guarda(P)
    const sinEscribir = (await B.fila()).rev
    await p.carga(P); await alm.enCola(`${B.sid}|${P}`)
    oraculo('A12', `${nombre} · nueva-pagina-guarda-antes-de-carga: no escribe sin cargar; al cargar, D1+D2`, pedido === null && sinEscribir === 1 && JSON.stringify(ids((await B.fila()).data)) === '["D1","D2"]', `${ids((await B.fila()).data)} · rev antes de cargar ${sinEscribir}`)
  }
  for (const warm of [false, true]) {
    const B = await nueva(scene(['D1'])), alm = FR.creaAlmacen()
    if (warm) alm.adopta(`${B.sid}|${P}`, { rev: (await B.fila()).rev, valor: (await B.fila()).data })
    const { p } = pantalla(B, alm); p.activa(P)
    const r = p.sale(P)              // la salida con la escena aun vacia (sin cargar)
    await alm.enCola(`${B.sid}|${P}`)
    oraculo('A12', `${nombre} · ${warm ? 'salida-sin-cargar-con-cache' : 'salida-sin-cargar-sin-cache'}: la salida sin cargar no escribe y D1 sigue`, r === null && JSON.stringify(ids((await B.fila()).data)) === '["D1"]' && (await B.fila()).rev === 1, `${ids((await B.fila()).data)} rev ${(await B.fila()).rev}`)
  }
}

// la base: el doble con la sim-010
let k = 0
await casos('doble', async (escena, config) => {
  const d = baseRevFalsa(), sid = `30000000-0000-4000-8000-${String(++k).padStart(12, '0')}`
  if (escena != null) { d.aplica({ tabla: 'session_drawings', tipo: 'insert', cuerpo: { session_id: sid, user_id: U, pair: P, data: escena }, filtros: [] }) }
  if (config != null) d.aplica({ tabla: 'session_chart_config', tipo: 'insert', cuerpo: { session_id: sid, user_id: U, config }, filtros: [] })
  return { sb: d.supabase, sid, fila: async () => d.filas('session_drawings').find(f => f.session_id === sid) ?? null, config: async () => d.filas('session_chart_config').find(f => f.session_id === sid)?.config ?? null }
})
if (process.env.SIN_PG_DEPURA) fin()
if (!hayPostgres()) { ver('PostgreSQL 17 local: NO hay', false); fin() }
const PG = await montaPgSim010({ REPO, alumnos: [U] })
const psql = PG.conecta(U)
try {
  const sb = clientePg(psql).supabase
  await casos('PostgreSQL', async (escena, config) => {
    const sid = `40000000-0000-4000-8000-${String(++k).padStart(12, '0')}`
    PG.sesion(sid, U)
    if (escena != null) await sb.from('session_drawings').insert({ session_id: sid, user_id: U, pair: P, data: escena }).select('rev')
    if (config != null) await sb.from('session_chart_config').insert({ session_id: sid, user_id: U, config }).select('rev')
    return { sb, sid, fila: async () => (await sb.from('session_drawings').select('data,rev').eq('session_id', sid).eq('pair', P).maybeSingle()).data, config: async () => (await sb.from('session_chart_config').select('config').eq('session_id', sid).maybeSingle()).data?.config ?? null }
  })
} finally { psql.cierra(); PG.cierra() }
fin()
