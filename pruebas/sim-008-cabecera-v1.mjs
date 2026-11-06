/**
 * LA PANTALLA V1 FIRMA SUS ESCRITURAS DIRECTAS (orden 1-195 del CTO, H8, r4h). La base (sql/sim-008, sim_v1_cerrada) rechaza
 * SIEMPRE una escritura de alumno sobre una sesion motor_version = 1 sin la cabecera de la pantalla v1 (x-sim-cliente =
 * v1/<VERSION_CLIENTE>): eso para la pestaña vieja (pruebas/sim-008.mjs, 5a). Aqui, la otra mitad: que la pantalla v1 SANA
 * la manda en TODAS sus escrituras directas, para que siga escribiendo (la base con esa cabecera: pruebas/sim-008.mjs, 5b).
 * Codigo REAL del repo sobre los dobles (supabase-falso con setHeader, react-falso). Sin red. Datos inventados.
 *   0 · la libreria REAL (@supabase/postgrest-js, la de supabase-js): setHeader en un update/insert/upsert/delete pisa la
 *       cabecera global (etapa1-<n>) con v1/<n> en la peticion que sale; sin el, la global
 *   1 · lib/sim/version.js y lib/sim/v1/bandera.js: CABECERA_PANTALLA_V1 = v1/<VERSION_CLIENTE>; firmaV1 la pone SOLO en modo
 *       v1 (bandera encendida y sesion v1): v0, sesion nula o bandera apagada, la consulta tal cual
 *   2 · el dashboard REAL, bandera encendida: el ✕ de una sesion v1 borra con la cabecera de la pantalla v1; el de una v0, sin
 *       ella (la global, como hoy)
 *   3 · useChartConfig REAL (ChartConfigPanel.js): con una sesion v1 y la bandera encendida, session_chart_config se guarda con
 *       la cabecera; user_chart_config (no es de una sesion) y una sesion v0, sin ella
 *   4 · INVENTARIO (lo medido en 1-194 H8): toda escritura directa del cliente sobre sim_sessions, sim_trades, session_drawings
 *       o session_chart_config pasa por firmaV1(…) o, desde la orden 1-197 (PSIMM8-01), por escribeFirmada(<id>, () => …)
 *       (lib/sim/v1/firma-sesion.js: la firma de la sesion A LA QUE VA): las seis de la pantalla v1 y el progreso; sin firma
 *       solo el INSERT del dashboard (nace v0: solo sin bandera). El progreso conserva su guarda (en modo v1 no se escribe),
 *       ahora decidida por la sesion de su id. Lo de 1-197, entero, en pruebas/psimm8-firma-de-la-sesion.mjs
 * Contra r4g (60803e5) sale en ROJO: alli no hay cabecera propia (revisiones-suite/2026-11-02-simulador-r4h-evidencias/).
 */
import { readFileSync, readdirSync, statSync } from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { titulo, ver, oraculo, fin, escenario, sesionSim, db, importa, monta, sonda, asienta, A, REPO } from './lib.mjs'
const opcional = async p => { try { return await importa(p) } catch { return null } }
const VER = await importa('lib/sim/version.js')
const BA = await importa('lib/sim/v1/bandera.js')
const V1 = VER.CABECERA_PANTALLA_V1 ?? null
const firmaV1 = BA.firmaV1 ?? null
const tx = x => JSON.stringify(x)
const cab = l => l?.cabeceras?.['x-sim-cliente'] ?? null

titulo('0 · la libreria real: setHeader pisa la cabecera global en la peticion que sale')
{
  const { PostgrestClient } = await import(pathToFileURL(path.join(REPO, 'node_modules/@supabase/postgrest-js/dist/index.mjs')).href)
  const salidas = []
  const fetchFalso = async (url, o) => { salidas.push({ url: String(url), metodo: o.method, x: new Headers(o.headers).get('x-sim-cliente') }); return new Response('[]', { status: 200, headers: { 'content-type': 'application/json' } }) }
  const c = new PostgrestClient('http://supabase.prueba/rest/v1', { headers: { 'x-sim-cliente': VER.CABECERA_CLIENTE }, fetch: fetchFalso })
  await c.from('session_drawings').update({ data: {} }).eq('session_id', 's').eq('pair', 'EURUSD').select('session_id').setHeader('x-sim-cliente', 'v1/1')
  await c.from('session_drawings').insert({ data: {} }).setHeader('x-sim-cliente', 'v1/1')
  await c.from('session_chart_config').upsert({ config: {} }, { onConflict: 'session_id' }).setHeader('x-sim-cliente', 'v1/1')
  await c.from('sim_sessions').delete({ count: 'exact' }).eq('id', 's').setHeader('x-sim-cliente', 'v1/1')
  await c.from('sim_sessions').update({ timeframe: 'M5' }).eq('id', 's')
  oraculo('S8C', '0 · @supabase/postgrest-js real: update/insert/upsert/delete con setHeader salen con x-sim-cliente v1/1; sin el, con la global',
    salidas.length === 5 && salidas.slice(0, 4).every(s => s.x === 'v1/1') && salidas[4].x === VER.CABECERA_CLIENTE && salidas.map(s => s.metodo).join(',') === 'PATCH,POST,POST,DELETE,PATCH', tx(salidas))
}

titulo('1 · la cabecera y firmaV1')
oraculo('S8C', `1 · CABECERA_PANTALLA_V1 = v1/<VERSION_CLIENTE> (${V1}) y distinta de la global (${VER.CABECERA_CLIENTE})`, V1 === `v1/${VER.VERSION_CLIENTE}` && V1 !== VER.CABECERA_CLIENTE, String(V1))
{
  const consulta = () => { const q = { h: null, setHeader(k, v) { q.h = [k, v]; return q } }; return q }
  const casos = []
  delete process.env.NEXT_PUBLIC_SIM_V1_PANTALLA
  for (const [s, que] of [[{ motor_version: 1 }, 'v1, apagada'], [{ motor_version: 0 }, 'v0, apagada']]) { const q = consulta(); casos.push([que, firmaV1 ? firmaV1(q, s) === q && q.h : 'sin firmaV1']) }
  process.env.NEXT_PUBLIC_SIM_V1_PANTALLA = 'encendido'
  for (const [s, que] of [[{ motor_version: 1 }, 'v1, encendida'], [{ motor_version: 0 }, 'v0, encendida'], [null, 'sin sesion, encendida'], [{}, 'sin motor_version, encendida']]) { const q = consulta(); casos.push([que, firmaV1 ? firmaV1(q, s) === q && q.h : 'sin firmaV1']) }
  oraculo('S8C', '1 · firmaV1 pone x-sim-cliente = v1/<n> SOLO con la bandera encendida y una sesion v1; si no, la consulta tal cual',
    tx(casos) === tx([['v1, apagada', null], ['v0, apagada', null], ['v1, encendida', ['x-sim-cliente', V1]], ['v0, encendida', null], ['sin sesion, encendida', null], ['sin motor_version, encendida', null]]), tx(casos))
}

titulo('2 · el dashboard real, bandera encendida: el ✕')
{
  const Dashboard = (await importa('pages/dashboard.js')).default
  process.env.NEXT_PUBLIC_SIM_V1_PANTALLA = 'encendido'
  const v1 = sesionSim({ name: 'Sesion-v1', motor_version: 1, creada_por_rpc: true, epoca: 1, version: 1, estado: {}, mercado: {} })
  const v0 = sesionSim({ name: 'Sesion-v0', motor_version: 0 })
  for (const [s, que, espera] of [[v1, 'v1', V1], [v0, 'v0', null]]) {
    escenario({ sim_sessions: [s] })
    db.cascadas = { sim_sessions: [['sim_trades', 'session_id'], ['session_drawings', 'session_id'], ['session_chart_config', 'session_id']] }
    const p = monta(Dashboard, {}); await p.asienta()
    const x = p.busca(n => n.tipo === 'button' && p.texto(n) === '✕')
    ver(`control: la tarjeta de la sesion ${que} con su ✕`, !!x)
    if (x) { p.pulsa(x); await p.asienta() }
    const borrados = db.log.filter(l => l.op === 'delete' && l.tabla === 'sim_sessions')
    oraculo('S8C', `2 · sesion ${que}: el ✕ la borra (un DELETE) ${espera ? `con x-sim-cliente ${espera}` : 'sin cabecera propia (la global de hoy)'}`,
      borrados.length === 1 && cab(borrados[0]) === espera && db.tablas.sim_sessions.length === 0, tx(borrados))
    p.desmonta()
  }
}

titulo('3 · useChartConfig real (ChartConfigPanel.js)')
{
  const CP = await importa('components/ChartConfigPanel.js')
  process.env.NEXT_PUBLIC_SIM_V1_PANTALLA = 'encendido'
  for (const [mv, que, espera] of [[1, 'v1', V1], [0, 'v0', null]]) {
    const s = sesionSim({ motor_version: mv })
    escenario({ sim_sessions: [s] })
    const caja = sonda(a => CP.useChartConfig(a), { sessionId: s.id, userId: A, sesion: s })
    await asienta(40)
    db.log.length = 0
    await caja.valor.saveConfig({ bgColor: '#000000' })
    await asienta(40)
    const sc = db.log.filter(l => l.tabla === 'session_chart_config' && (l.op === 'upsert' || l.op === 'update' || l.op === 'insert')), uc = db.log.filter(l => l.tabla === 'user_chart_config' && l.op === 'upsert')
    oraculo('S8C', `3 · sesion ${que}: session_chart_config ${espera ? `con x-sim-cliente ${espera}` : 'sin cabecera propia'}; user_chart_config sin ella`,
      sc.length === 1 && cab(sc[0]) === espera && uc.length === 1 && cab(uc[0]) === null, tx({ sc, uc }))
    caja.raiz.desmonta?.()
  }
}
delete process.env.NEXT_PUBLIC_SIM_V1_PANTALLA

titulo('4 · inventario: toda escritura directa del cliente sobre las tablas de una sesion')
{
  const TABLAS = ['sim_sessions', 'sim_trades', 'session_drawings', 'session_chart_config']
  const ficheros = []
  const recorre = d => { for (const f of readdirSync(path.join(REPO, d))) { const r = path.join(d, f); if (statSync(path.join(REPO, r)).isDirectory()) recorre(r); else if (/\.(js|jsx|mjs)$/.test(f)) ficheros.push(r) } }
  // el cliente: components/, pages/ (sin pages/api, que es el servidor) y lib/ (sin lib/servidor ni lib/mercado, del servidor)
  for (const d of ['components', 'pages', 'lib']) recorre(d)
  const cliente = ficheros.filter(f => !/^pages\/api\//.test(f) && !/^lib\/(servidor|mercado|motor)\//.test(f))
  const re = new RegExp(String.raw`supabase\s*\.from\(\s*['"](${TABLAS.join('|')})['"]\s*\)\s*\.(insert|update|upsert|delete)\(`, 'g')
  const halladas = []
  for (const f of cliente) {
    const t = readFileSync(path.join(REPO, f), 'utf8')
    for (const m of t.matchAll(re)) {
      const linea = t.slice(0, m.index).split('\n').length
      const antes = t.slice(Math.max(0, m.index - 60), m.index).replace(/\s+/g, '')
      halladas.push({ f, linea, tabla: m[1], op: m[2], firmada: /(firmaV1\(|escribeFirmada\([\w.]+,\(\)=>(\{constq=)?)$/.test(antes) })
    }
  }
  const firmadas = halladas.filter(h => h.firmada).map(h => `${h.f} ${h.op} ${h.tabla}`)
  const sinFirma = halladas.filter(h => !h.firmada)
  console.log(`  (medido) ${halladas.length} escrituras directas: ${tx(halladas.map(h => `${h.f}:${h.linea} ${h.op} ${h.tabla}${h.firmada ? ' · firmada' : ''}`))}`)
  oraculo('S8C', '4 · las SEIS de la pantalla v1 y el progreso pasan por firmaV1/escribeFirmada: dibujos (update e insert), marco (2), configuracion, borrar del dashboard y el avance (1-197)',
    tx(firmadas.sort()) === tx([
      // orden 1-226 (r4m): las escrituras de dibujos y configuracion (con la rev del servidor) viven en lib/sim/cola-dibujos.js y
      // lib/sim/version-config.js (las redes de las pantallas); y el marco tiene UN escritor (guardaMarco: la tecla y la barra lo
      // llaman), asi que en _SessionInner.js queda un solo UPDATE de sim_sessions
      'components/_SessionInner.js update sim_sessions',
      'components/usePairData.js update sim_sessions',
      'lib/sim/cola-dibujos.js insert session_drawings',
      'lib/sim/cola-dibujos.js update session_drawings',
      'lib/sim/version-config.js insert session_chart_config',
      'lib/sim/version-config.js update session_chart_config',
      'pages/dashboard.js delete sim_sessions',
    ]), tx(firmadas))
  const pd = readFileSync(path.join(REPO, 'components/usePairData.js'), 'utf8'), da = readFileSync(path.join(REPO, 'pages/dashboard.js'), 'utf8')
  const iGuarda = pd.indexOf('if(sesDestino ? modoV1(sesDestino) : v1Ref?.current) return'), iProg = pd.indexOf(".from('sim_sessions').update({last_timestamp")
  const iV1 = da.indexOf('if (pantallaV1()) {'), iIns = da.indexOf(".from('sim_sessions').insert(")
  oraculo('S8C', '4 · sin firma, SOLO el INSERT del dashboard (con la bandera, /api/sim/crear y return); el progreso, con su guarda delante (en modo v1 de la sesion de su id no se escribe)',
    tx(sinFirma.map(h => `${h.f} ${h.op} ${h.tabla}`).sort()) === tx(['pages/dashboard.js insert sim_sessions'])
      && iGuarda > 0 && iProg > iGuarda && iV1 > 0 && iIns > iV1 && /creaSesionV1\(/.test(da.slice(iV1, iIns)) && /return\s*\n\s*}/.test(da.slice(iV1, iIns)), tx(sinFirma))
  // orden 1-226: ocho (el marco, una sola escritura: guardaMarco)
  ver('control: el inventario ve las de 1-194 H8 (y la del borrado), con dibujos y configuracion en dos cada una (update e insert) y el marco en una (orden 1-226): ocho', halladas.length === 8, String(halladas.length))
}
fin()
