/**
 * EL DESTINO DE TODA ESCRITURA ES LA SESION MONTADA (orden 1-199 del CTO; PSIMM9-01..04 de Astra, r4j). La pagina
 * /session/[id] seguia montada al navegar de A a B (router.push, p. ej. el paso de fase del reto): la tecla del marco, la
 * cola de dibujos, la carga de la configuracion y el progreso guardaban cosas de B en A (o de A en B). Ahora:
 *   · pages/session/[id].js monta la pagina con key={id} e idDeLaPagina={id}: al cambiar de sesion se desmonta entera;
 *   · dentro, el id es el de ESA pagina (idDeLaPagina), la tecla del marco se ata a el ([id]) y el guardado de dibujos lo usa
 *     (no router.query);
 *   · la configuracion cancela su lectura al cambiar de sesion; el progreso toma su marco al pedirse;
 *   · defensa: lib/sim/sesion-montada.js — una escritura pedida para otra sesion que la montada no sale y se avisa.
 * Un caso por miembro (la carrera en el navegador real: pruebas/navegador/mm01-escrituras-tras-navegar.mjs):
 *   A · lib/sim/sesion-montada.js: sin pagina montada no se comprueba; con A montada, A pasa y B no (con su aviso)
 *   B · PSIMM9-03, useChartConfig REAL (el caso de Astra): la lectura de A retenida, el hook pasa a B y B carga; al soltar A,
 *       la configuracion sigue siendo la de B y el guardado de B lleva el color de B
 *   C · PSIMM9-04, usePairData REAL (el caso de Astra): el progreso de A retenido antes de escribir; la pantalla pasa al marco
 *       de B; al soltar, el UPDATE de A lleva el marco de A
 *   D · la asercion en la configuracion y el progreso: con B montada, guardar para A no sale y avisa
 *   E · PSIMM9-01/02, el texto: la pagina con key={id}; el id de _SessionInner sale de idDeLaPagina; la tecla del marco con
 *       [id]; saveSessionDrawings usa el id de la pagina (no router.query) y lo tiene en sus dependencias, y comprueba la
 *       sesion montada antes de encolar
 * Codigo REAL del repo sobre los dobles (supabase-falso, react-falso). Sin red. Datos inventados.
 * Contra r4i (b5c0410) sale en ROJO (revisiones-suite/2026-11-03-simulador-r4j-evidencias/).
 */
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { titulo, ver, oraculo, fin, escenario, sesionSim, db, importa, sonda, asienta, A, REPO } from './lib.mjs'
const opcional = async p => { try { return await importa(p) } catch { return null } }
const SM = await opcional('lib/sim/sesion-montada.js')
const FS = await importa('lib/sim/v1/firma-sesion.js')
const AV = await importa('lib/sim/avisos.js')
const CP = await importa('components/ChartConfigPanel.js')
const usePairData = (await importa('components/usePairData.js')).default
const tx = x => JSON.stringify(x)
const leeAvisos = () => AV.avisos().map(a => a.texto)
const fija = id => SM?.fijaSesionMontada?.(id)

titulo('A · lib/sim/sesion-montada.js')
if (!SM) oraculo('PS9', 'A · existe lib/sim/sesion-montada.js (la sesion montada y su comprobacion)', false, 'no existe')
else {
  AV.vaciaAvisos(); fija(null)
  oraculo('PS9', 'A · sin pagina montada (null) no se comprueba: pasa y no avisa', SM.esDeLaSesionMontada('sX', 'algo') === true && leeAvisos().length === 0, tx(leeAvisos()))
  fija('sA')
  const okA = SM.esDeLaSesionMontada('sA', 'los dibujos'), okB = SM.esDeLaSesionMontada('sB', 'los dibujos')
  oraculo('PS9', 'A · con A montada: A pasa; B no pasa y avisa («No se ha guardado los dibujos: era de otra sesión …»)',
    okA === true && okB === false && leeAvisos().some(t => /^No se ha guardado los dibujos: era de otra sesión/.test(t)), tx({ okA, okB, avisos: leeAvisos() }))
  fija(null); AV.vaciaAvisos()
}

titulo('B · PSIMM9-03: useChartConfig real, la lectura tardia de A no pisa la configuracion de B')
{
  const a = sesionSim({ motor_version: 0 }), b = sesionSim({ motor_version: 0 })
  escenario({ sim_sessions: [a, b], otras: { session_chart_config: [{ session_id: a.id, user_id: A, config: { bgColor: '#aabbcc' } }, { session_id: b.id, user_id: A, config: { bgColor: '#112233' } }] } })
  FS.anotaSesion(a); FS.anotaSesion(b); fija(null)
  let soltar = null
  db.pausa = c => c.tabla === 'session_chart_config' && c.op === 'select' && c.filtros.includes('session_id=eq.' + a.id) ? new Promise(r => { soltar = r }) : undefined
  const caja = sonda(x => CP.useChartConfig(x), { sessionId: a.id, userId: A })
  await asienta(50)
  ver('control: la lectura de A, retenida', !!soltar)
  caja.args = { sessionId: b.id, userId: A }; caja.repinta(); await asienta(50)
  ver('control: B cargada (#112233)', caja.valor.config.bgColor === '#112233', tx(caja.valor.config))
  soltar?.(); await asienta(50)
  oraculo('PS9', 'B · al llegar tarde la lectura de A, la configuracion sigue siendo la de B (#112233)', caja.valor.config.bgColor === '#112233', tx(caja.valor.config))
  db.log.length = 0
  await caja.valor.saveConfig({ ...caja.valor.config, grid: true }); await asienta(50)
  const env = db.log.filter(x => x.tabla === 'session_chart_config' && (x.op === 'upsert' || x.op === 'update' || x.op === 'insert'))
  oraculo('PS9', 'B · el guardado de B (cuadricula) va a B con el color de B, no el de A', env.length === 1 && (env[0].payload.session_id ?? (env[0].filtros.find(f => f.startsWith('session_id=eq.')) ?? '').slice(14)) === b.id && env[0].payload.config.bgColor === '#112233' && env[0].payload.config.grid === true, tx(env.map(e => e.payload)))
  db.pausa = null; caja.raiz.desmonta?.()
}

const montaProgreso = (sesion, marco) => {
  const refs = { pairState: { current: {} }, chartMap: { current: {} }, sessionRef: { current: sesion }, activePairRef: { current: 'EUR/USD' },
    pairTfRef: { current: { 'EUR/USD': marco } }, speedRef: { current: 1 }, checkSLTPRef: { current: null }, checkLimitOrdersRef: { current: null },
    checkChallengeBreachRef: { current: null }, v1Ref: { current: null } }
  const nada = () => {}
  const caja = sonda(() => usePairData({ id: sesion.id, session: null, activePair: null, ...refs, setIsPlaying: nada, setCurrentTime: nada, setProgress: nada,
    setCurrentPrice: nada, setDataReady: nada, setTick: nada, exportTools: () => '[]', refrescaReto: nada }))
  return { caja, refs }
}

titulo('C · PSIMM9-04: usePairData real, el progreso pendiente de A conserva el marco de A')
{
  const a = sesionSim({ motor_version: 0 }), b = sesionSim({ motor_version: 0 })
  escenario({ sim_sessions: [a, b] }); FS.anotaSesion(a); FS.anotaSesion(b); fija(null)
  const { caja, refs } = montaProgreso(a, 'M15'); await asienta(30)
  let soltar = null
  db.pausa = c => c.tabla === 'sim_servicio' && c.op === 'select' ? new Promise(r => { soltar = r }) : undefined
  db.log.length = 0
  const tarea = caja.valor.saveProgress(1772532000); await asienta(30)
  ver('control: el avance de A, retenido antes de escribir', !!soltar)
  refs.sessionRef.current = b; refs.pairTfRef.current = { 'EUR/USD': 'M5' }
  soltar?.(); await tarea; await asienta(30)
  const env = db.log.filter(x => x.tabla === 'sim_sessions' && x.op === 'update')
  // orden 1-226 (r4m, PSIMM12b-02): el progreso ya no escribe el marco (un solo escritor, el selector): el de A queda el que era
  oraculo('PS9', 'C · el UPDATE de A sale con id A y SIN marco (el progreso no escribe el marco: el de A no cambia, ni al M5 de la pantalla de despues)', env.length === 1 && env[0].filtros.includes('id=eq.' + a.id) && !('timeframe' in env[0].payload) && db.tablas.sim_sessions.find(s => s.id === a.id)?.timeframe === a.timeframe, tx(env.map(e => e.payload)))
  db.pausa = null; caja.raiz.desmonta?.()
}

titulo('D · la aserción: con B montada, una escritura pedida para A no sale y avisa')
{
  const a = sesionSim({ motor_version: 0 }), b = sesionSim({ motor_version: 0 })
  escenario({ sim_sessions: [a, b], otras: { session_chart_config: [] } }); FS.anotaSesion(a); FS.anotaSesion(b)
  const cc = sonda(x => CP.useChartConfig(x), { sessionId: a.id, userId: A }); await asienta(40)
  const { caja } = montaProgreso(a, 'M15'); await asienta(30)
  fija(b.id); AV.vaciaAvisos(); db.log.length = 0
  await cc.valor.saveConfig({ bgColor: '#000000' }); await caja.valor.saveProgress(1772532000); await asienta(40)
  const sc = db.log.filter(x => x.tabla === 'session_chart_config' && (x.op === 'upsert' || x.op === 'update' || x.op === 'insert')), up = db.log.filter(x => x.tabla === 'sim_sessions' && x.op === 'update')
  oraculo('PS9', 'D · configuracion y progreso de A con B montada: ninguna escritura a session_chart_config ni a sim_sessions, y dos avisos',
    sc.length === 0 && up.length === 0 && leeAvisos().some(t => /la configuración del gráfico: era de otra sesión/.test(t)) && leeAvisos().some(t => /el avance de la sesión: era de otra sesión/.test(t)),
    tx({ sc: sc.length, up: up.length, avisos: leeAvisos() }))
  fija(null); AV.vaciaAvisos(); cc.raiz.desmonta?.(); caja.raiz.desmonta?.()
}

titulo('E · PSIMM9-01/02 en el texto: una pagina por sesion, el id de la pagina en la tecla y en los dibujos')
{
  const pg = readFileSync(path.join(REPO, 'pages/session/[id].js'), 'utf8'), si = readFileSync(path.join(REPO, 'components/_SessionInner.js'), 'utf8')
  oraculo('PS9', 'E · pages/session/[id].js: SessionPage({ id }) y <SessionInner key={id} idDeLaPagina={id} />', /export default function SessionPage\(\{ id \}\)/.test(pg) && /<SessionInner key=\{id\} idDeLaPagina=\{id\} \/>/.test(pg), '')
  oraculo('PS9', 'E · _SessionInner: el id es idDeLaPagina (router.query solo si no llega) y fija la sesion montada', /const id=idDeLaPagina\?\?router\.query\.id/.test(si) && /useEffect\(\(\)=>\{ fijaSesionMontada\(id(,\{.*\})?\) \},\[id\]\)/.test(si), '')
  const iK = si.indexOf("window.addEventListener('keydown',onKey)"), tras = si.slice(iK, iK + 400)
  oraculo('PS9', 'E · la tecla del marco: su efecto depende de [id] (antes [], con el id de la primera carga)', iK > 0 && /\n  \},\[id\]\)/.test(tras), tras.slice(0, 200))
  const i = si.indexOf('  const saveSessionDrawings = useCallback'), j = si.indexOf('  useEffect(() => { saveDrawingsRef.current = saveSessionDrawings }', i), cuerpo = si.slice(i, j).replace(/\/\/[^\n]*/g, '')   // sin comentarios
  oraculo('PS9', 'E · saveSessionDrawings: sid = id de la pagina (no router.query), comprueba la sesion montada antes de encolar y depende de [id]',
    i > 0 && /const sid = id\n/.test(cuerpo) && !/router\.query/.test(cuerpo) && /esDeLaSesionMontada\(sid, 'los dibujos'\)/.test(cuerpo) && /\}, \[exportTools, customDrawingsToJSON, id\]\)/.test(cuerpo), '')
  // orden 1-229 (r4n): y el cambio de par (marcoDelPar: pestaña, alta y cerrar el activo), la tercera via del marco
  oraculo('PS9', 'E · el marco (tecla, barra y cambio de par) comprueba la sesion montada antes de escribir', (si.match(/esDeLaSesionMontada\(id,'el marco temporal'\)/g) ?? []).length === 3, '')
}
fin()
