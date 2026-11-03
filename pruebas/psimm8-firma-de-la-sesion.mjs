/**
 * LA FIRMA SALE DE LA SESION A LA QUE VA LA ESCRITURA (orden 1-197 del CTO; PSIMM8-01 de Astra, r4i). La pagina /session/[id]
 * sigue montada al cambiar de sesion con el router: sessionRef, el estado `session` y v1Ref van por detras (o por delante) de
 * la escritura que sale. En r4h la firma (x-sim-cliente v1/<n>) se calculaba con la sesion CARGADA: un guardado pendiente de
 * una sesion v1 que salia con una v0 cargada iba sin firma y sql/sim-008 lo rechazaba (dibujos perdidos). Ahora toda escritura
 * se firma con la sesion de SU id, capturada al pedirla (lib/sim/v1/firma-sesion.js). La familia, un caso por miembro:
 *   A · lib/sim/v1/firma-sesion.js: el registro por id; lo que no conoce lo lee de la base; un rechazo por la firma
 *       («no viene de su pantalla») relee la version de ESA sesion y repite UNA vez si era otra; si no, devuelve el error
 *       (quien llama avisa: nunca en silencio); un error que no es de la firma no se repite
 *   B · la cola de dibujos (_SessionInner.js, escribeDibujos, el cuerpo REAL): UPDATE vacio → INSERT 23505 → UPDATE, con la
 *       sesion cargada cambiando a una v0 tras el 1er o el 2º await: los tres envios con v1/1 (el caso de Astra, sin navegador)
 *   C · la cola de dibujos: lo que se encola lleva la sesion de SU sid (sesionDe(sid)), no la cargada
 *   D · la configuracion del grafico (useChartConfig REAL): la pagina aun con la sesion v0 en su estado y sessionId = una v1
 *       → session_chart_config con v1/1; al reves (v1 en el estado, sessionId v0) → sin ella
 *   E · el progreso (usePairData REAL, saveProgress): la pantalla v1 montada (v1Ref) y el id de una v0 → se guarda (en r4h se
 *       perdia sin aviso); la pantalla v0 (v1Ref null) y el id de una v1 → no se escribe (en r4h salia sin firma y la base lo
 *       rechazaba)
 *   F · el marco temporal (_SessionInner.js, tecla y barra): por escribeFirmada con el MISMO id del .eq('id', …), nunca con
 *       sessionRef (inventario del texto; la tecla y la barra no se montan fuera de la pagina entera)
 *   G · inventario: ninguna firma del cliente sale de sessionRef ni del estado `session` de la pagina
 * La carrera en el navegador real (Chrome + PostgreSQL), en pruebas/navegador/v1a03-firma-guardado-pendiente.mjs.
 * Codigo REAL del repo sobre los dobles (supabase-falso con setHeader, react-falso). Sin red. Datos inventados.
 * Contra r4h (2f6f6fd) sale en ROJO (revisiones-suite/2026-11-03-simulador-r4i-evidencias/).
 */
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { titulo, ver, oraculo, fin, escenario, sesionSim, db, importa, sonda, asienta, A, REPO } from './lib.mjs'
const opcional = async p => { try { return await importa(p) } catch { return null } }
const FS = await opcional('lib/sim/v1/firma-sesion.js')
const BA = await importa('lib/sim/v1/bandera.js')
const V1 = (await importa('lib/sim/version.js')).CABECERA_PANTALLA_V1
const tx = x => JSON.stringify(x)
const cab = l => l?.cabeceras?.['x-sim-cliente'] ?? null
process.env.NEXT_PUBLIC_SIM_V1_PANTALLA = 'encendido'
const sv1 = () => sesionSim({ motor_version: 1, creada_por_rpc: true, epoca: 1, version: 1, estado: {}, mercado: {} })
const sv0 = () => sesionSim({ motor_version: 0 })
// una consulta falsa de PostgREST: apunta su cabecera y responde lo que diga `responde`
const consultaFalsa = (envios, responde) => () => {
  const q = { h: 'etapa1-1', setHeader(k, v) { if (k === 'x-sim-cliente') q.h = v; return q },
    then(ok, ko) { envios.push(q.h); return Promise.resolve(responde(envios.length, q.h)).then(ok, ko) } }
  return q
}
const RECHAZO = { data: null, error: { code: 'P0001', message: 'sim_v1_cerrada: la sesion x es del simulador nuevo y esta escritura no viene de su pantalla (…)' } }

titulo('A · lib/sim/v1/firma-sesion.js')
if (!FS) oraculo('PS8', 'A · existe lib/sim/v1/firma-sesion.js (registro por id + escribeFirmada)', false, 'no existe')
else {
  const a = sv1(), b = sv0(), c = sv1()
  escenario({ sim_sessions: [a, b, c] })
  FS.anotaSesion(a); FS.anotaSesion(b)
  oraculo('PS8', 'A · el registro por id: sesionDe(a) = v1, sesionDe(b) = v0, una que no se ha leido = null',
    FS.sesionDe(a.id)?.motor_version === 1 && FS.sesionDe(b.id)?.motor_version === 0 && FS.sesionDe(c.id) === null, tx([FS.sesionDe(a.id), FS.sesionDe(b.id), FS.sesionDe(c.id)]))
  db.log.length = 0
  const rc = await FS.resuelveSesion(c.id)
  oraculo('PS8', 'A · lo que no conoce lo lee de la base (un select de sim_sessions, id y motor_version) y lo anota',
    rc?.motor_version === 1 && FS.sesionDe(c.id)?.motor_version === 1 && db.log.filter(l => l.tabla === 'sim_sessions' && l.op === 'select').length === 1, tx({ rc, log: db.log.map(l => [l.op, l.tabla]) }))
  // sesion capturada equivocada (v0) para una v1: rechazo por la firma → relee → repite con v1/1
  let env = []
  let r = await FS.escribeFirmada(a.id, consultaFalsa(env, (n, h) => h === V1 ? { data: [{}], error: null } : RECHAZO), { id: a.id, motor_version: 0 })
  oraculo('PS8', 'A · rechazo por la firma con una version capturada equivocada: relee la de ESA sesion y repite UNA vez con v1/1',
    tx(env) === tx(['etapa1-1', V1]) && !r.error, tx({ env, r }))
  env = []
  r = await FS.escribeFirmada(a.id, consultaFalsa(env, () => RECHAZO), { id: a.id, motor_version: 1 })
  oraculo('PS8', 'A · rechazo por la firma con la version correcta (p. ej. otra causa): no repite y devuelve el error (quien llama avisa)',
    tx(env) === tx([V1]) && r.error?.code === 'P0001', tx({ env, r }))
  env = []
  r = await FS.escribeFirmada(b.id, consultaFalsa(env, () => ({ data: null, error: { code: '42501', message: 'otro' } })), { id: b.id, motor_version: 0 })
  oraculo('PS8', 'A · un error que no es de la firma: una sola peticion y el error tal cual', tx(env) === tx(['etapa1-1']) && r.error?.code === '42501', tx({ env, r }))
  env = []
  r = await FS.escribeFirmada(a.id, consultaFalsa(env, () => ({ data: [], error: null })))
  oraculo('PS8', 'A · sin sesion capturada: la del registro por su id (v1 → v1/1)', tx(env) === tx([V1]), tx(env))
}

titulo('B · la cola de dibujos: el cuerpo REAL de escribeDibujos con la sesion cargada cambiando en mitad')
{
  const src = readFileSync(path.join(REPO, 'components/_SessionInner.js'), 'utf8')
  const i = src.indexOf('  const escribeDibujos = '), j = src.indexOf('  const saveSessionDrawings =', i)
  ver('control: el cuerpo de escribeDibujos esta en _SessionInner.js', i > 0 && j > i)
  const cuerpo = src.slice(i, j)
  // orden 1-204 (r4l): escribeDibujos con concurrencia optimista; si el cuerpo es el de antes de r4l (sin versionDibujos), la
  // secuencia de antes (UPDATE vacio → INSERT 23505 → UPDATE); si no, los dos caminos nuevos: CONFLICTO (UPDATE con el
  // updated_at esperado → 0 filas → relectura → UPDATE) y FILA YA EXISTENTE (INSERT → 23505 → relectura → UPDATE)
  const CD = await opcional('lib/sim/cola-dibujos.js')
  const optimista = /versionDibujos\(/.test(cuerpo) && CD?.versionDibujos
  const caminos = optimista ? [['conflicto', k => CD.confirmaDibujos(k, '{"v":"[]"}', '2026-11-03T08:00:00.000Z')], ['fila-existente', k => CD.marcaAusenteDibujos(k)]] : [['antes', () => {}]]
  for (const [camino, prepara] of caminos) for (const etapa of [0, 1, 2]) {
    const envios = [], avisos = [], sessionRef = { current: { id: 'sA', motor_version: 1 } }, sid = `sA-${camino}-${etapa}`
    prepara(`${sid}|EURUSD`)
    let n = 0, escrituras = 0
    const sb = { from() {
      const q = { op: null, h: 'etapa1-1', update() { q.op = 'update'; return q }, insert() { q.op = 'insert'; return q }, eq() { return q }, select() { return q }, maybeSingle() { return q },
        setHeader(k, v) { if (k === 'x-sim-cliente') q.h = v; return q },
        then(ok, ko) {
          let r
          if (q.op === null) r = { data: { data: '{"v":"[]"}', updated_at: '2026-11-03T08:00:01.000Z' }, error: null }          // la relectura
          else {
            escrituras++; envios.push([q.op, q.h]); if (etapa === escrituras) sessionRef.current = { id: 'sB', motor_version: 0 }
            if (!optimista) r = escrituras === 1 ? { data: [], error: null } : escrituras === 2 ? { data: null, error: { code: '23505' } } : { data: [{ session_id: sid }], error: null }
            else if (q.op === 'insert') r = { data: null, error: { code: '23505' } }
            else r = escrituras === 1 && camino === 'conflicto' ? { data: [], error: null } : { data: [{ session_id: sid, updated_at: '2026-11-03T08:00:02.000Z' }], error: null }
          }
          n++; return Promise.resolve(r).then(ok, ko) } }
      return q } }
    const fun = new Function('supabase', 'firmaV1', 'sessionRef', 'avisa', 'escribeFirmada', 'resuelveSesion', 'versionDibujos', 'confirmaDibujos', 'marcaAusenteDibujos', 'fusionaEscenas', cuerpo + ';return escribeDibujos')(
      sb, BA.firmaV1, sessionRef, x => avisos.push(x), FS?.escribeFirmada, FS?.resuelveSesion, CD?.versionDibujos, CD?.confirmaDibujos, CD?.marcaAusenteDibujos, CD?.fusionaEscenas)
    const ok = await fun({ uid: A, sid, pair: 'EURUSD', combined: '{"v":"[]"}', sesionGuardado: { id: sid, motor_version: 1 } })
    const espera = optimista ? 2 : 3
    oraculo('PS8', `B · ${camino === 'antes' ? 'UPDATE vacio → INSERT 23505 → UPDATE' : camino === 'conflicto' ? 'UPDATE con version → 0 filas → relectura → UPDATE' : 'INSERT → 23505 → relectura → UPDATE'}, la cargada pasa a una v0 ${etapa ? `tras la escritura ${etapa}` : '(sin cambio: control)'}: las ${espera} escrituras con v1/1, guardado y sin aviso`,
      envios.length === espera && envios.every(e => e[1] === V1) && avisos.length === 0 && ok !== false, tx({ envios, avisos, ok }))
  }
}

titulo('C · la cola de dibujos: lo encolado lleva la sesion de SU sid')
{
  const src = readFileSync(path.join(REPO, 'components/_SessionInner.js'), 'utf8')
  // orden 1-203: la cola es una por sesion y par (pideGuardadoDibujos); antes, g.pendientes.set de la pagina
  const set = (src.match(/(?:g\.pendientes\.set|pideGuardadoDibujos)\((?:`\$\{sid\}\|\$\{pair\}`|claveD),\s*\{[^}]*\}/) ?? [''])[0]
  oraculo('PS8', 'C · lo encolado (g.pendientes.set o pideGuardadoDibujos) captura sesionGuardado: sesionDe(sid) (por el id del guardado, no sessionRef)',
    /sesionGuardado:\s*sesionDe\(sid\)/.test(set) && !/sessionRef/.test(set), set)
  const load = src.indexOf("supabase.from('sim_sessions').select(COLUMNAS_SESION).eq('id',id)")
  oraculo('PS8', 'C · la carga de la sesion la anota en el registro (anotaSesion(data)) junto a sessionRef.current=data',
    load > 0 && /sessionRef\.current=data\s*\n\s*anotaSesion\(data\)/.test(src.slice(load, load + 1500)), '')
}

titulo('D · useChartConfig real: la sesion de sessionId, no la del estado de la pagina')
{
  const CP = await importa('components/ChartConfigPanel.js')
  for (const [destino, estado, que, espera] of [[sv1(), sv0(), 'sessionId v1, estado de la pagina aun v0', V1], [sv0(), sv1(), 'sessionId v0, estado de la pagina aun v1', null]]) {
    escenario({ sim_sessions: [destino, estado] })
    if (FS) { FS.anotaSesion(destino); FS.anotaSesion(estado) }
    const caja = sonda(a => CP.useChartConfig(a), { sessionId: destino.id, userId: A, sesion: estado })
    await asienta(40)
    db.log.length = 0
    await caja.valor.saveConfig({ bgColor: '#000000' })
    await asienta(40)
    const sc = db.log.filter(l => l.tabla === 'session_chart_config' && (l.op === 'upsert' || l.op === 'update' || l.op === 'insert'))
    oraculo('PS8', `D · ${que}: session_chart_config de sessionId ${espera ? `con ${espera}` : 'sin cabecera propia'}`,
      sc.length === 1 && cab(sc[0]) === espera, tx(sc.map(l => [l.op, cab(l)])))
    caja.raiz.desmonta?.()
  }
}

titulo('E · el progreso (usePairData real): se decide por la sesion del id, no por la pantalla montada')
{
  const usePairData = (await importa('components/usePairData.js')).default
  for (const [sesion, pantallaV1Montada, que, debe, anotada = true] of [[sv0(), true, 'id de una v0 con la pantalla v1 aun montada (v1Ref)', true], [sv1(), false, 'id de una v1 con la pantalla v0 ya montada (v1Ref null)', false],
    [sv1(), false, 'id de una v1 que aun no se habia leido (sin anotar) y la pantalla v0 montada', false, false]]) {
    escenario({ sim_sessions: [sesion] })
    if (FS && anotada) FS.anotaSesion(sesion)
    const refs = { pairState: { current: {} }, chartMap: { current: {} }, sessionRef: { current: sesion }, activePairRef: { current: 'EUR/USD' },
      pairTfRef: { current: { 'EUR/USD': 'M1' } }, speedRef: { current: 1 }, checkSLTPRef: { current: null }, checkLimitOrdersRef: { current: null },
      checkChallengeBreachRef: { current: null }, v1Ref: { current: pantallaV1Montada ? { pantalla: 'v1' } : null } }
    const nada = () => {}
    const caja = sonda(() => usePairData({ id: sesion.id, session: null, activePair: null, ...refs, setIsPlaying: nada, setCurrentTime: nada, setProgress: nada,
      setCurrentPrice: nada, setDataReady: nada, setTick: nada, exportTools: () => '[]', refrescaReto: nada }))
    await asienta(20)
    db.log.length = 0
    await caja.valor.saveProgress(Date.parse('2025-03-04T10:00:00Z') / 1000)
    await asienta(60)
    const up = db.log.filter(l => l.tabla === 'sim_sessions' && l.op === 'update')
    oraculo('PS8', `E · ${que}: ${debe ? 'se guarda el avance (un UPDATE, sin firma: es v0)' : 'no se escribe last_timestamp (lo guarda el servidor)'}`,
      debe ? up.length === 1 && cab(up[0]) === null : up.length === 0, tx(up.map(l => [l.op, cab(l)])))
    caja.raiz.desmonta?.()
  }
}

titulo('F y G · inventario del texto: el marco por escribeFirmada con su id; ninguna firma desde sessionRef ni `session`')
{
  const src = readFileSync(path.join(REPO, 'components/_SessionInner.js'), 'utf8')
  const marco = [...src.matchAll(/escribeFirmada\((\w+),\s*\(\)=>supabase\.from\("sim_sessions"\)\.update\(\{timeframe:tf\}\)\.eq\("id",(\w+)\)\)/g)]
  oraculo('PS8', 'F · las dos escrituras del marco (tecla y barra) van por escribeFirmada con el MISMO id del .eq',
    marco.length === 2 && marco.every(m => m[1] === m[2]), tx(marco.map(m => m[0])))
  const cliente = ['components/_SessionInner.js', 'components/ChartConfigPanel.js', 'components/usePairData.js', 'pages/dashboard.js']
  const malas = []
  for (const f of cliente) {
    const t = readFileSync(path.join(REPO, f), 'utf8')
    for (const m of t.matchAll(/firmaV1\(/g)) {
      // el segundo argumento de firmaV1: lo que va tras la coma de nivel 0 hasta el parentesis que cierra
      let k = m.index + m[0].length, nivel = 0, coma = -1
      for (; k < t.length; k++) { const ch = t[k]; if ('([{'.includes(ch)) nivel++; else if (')]}'.includes(ch)) { if (nivel === 0) break; nivel-- } else if (ch === ',' && nivel === 0) coma = k }
      const arg = coma > 0 ? t.slice(coma + 1, k).trim() : ''
      // en el dashboard, `session` es la FILA que se borra (sid = session.id), no el estado de una pagina de sesion
      if (/sessionRef/.test(arg) || (arg === 'session' && f !== 'pages/dashboard.js')) malas.push(`${f}: firmaV1(…, ${arg})`)
    }
    if (/escribeFirmada\([^)]*sessionRef/.test(t)) malas.push(`${f}: escribeFirmada con sessionRef`)
  }
  oraculo('PS8', 'G · ninguna firma del cliente sale de sessionRef ni del estado `session` de la pagina (el ✕ del dashboard firma con la fila que borra)',
    malas.length === 0, tx(malas))
}
delete process.env.NEXT_PUBLIC_SIM_V1_PANTALLA
fin()
