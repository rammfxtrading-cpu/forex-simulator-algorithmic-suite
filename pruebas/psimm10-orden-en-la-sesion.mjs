/**
 * EN UNA MISMA SESION, LO ULTIMO QUE SE PIDE ES LO QUE QUEDA (orden 1-203 del CTO; PSIMM10-01/02 de Astra, r4k). Desde r4j la
 * pagina se monta una vez por sesion; dos intenciones de la MISMA sesion se pisaban por orden:
 *   · PSIMM10-01: al ir A → B → A, la cola de dibujos de la primera pagina de A enviaba su escena vieja despues de que la nueva
 *     guardara una mas reciente (y la borraba). Ahora la cola es UNA por sesion y par (lib/sim/cola-dibujos.js);
 *   · PSIMM10-02: un progreso pendiente de A volvia a escribir el marco tomado al pedirlo despues de que el alumno eligiera
 *     otro en A. Ahora, si su sesion sigue montada, el marco se lee al enviar; si no, el tomado al pedirlo (PSIMM9-04).
 *   A · lib/sim/cola-dibujos.js: de uno en uno por clave; de los pendientes, solo el ULTIMO; la escena pedida y no confirmada
 *       se ofrece a quien cargue (y deja de ofrecerse al confirmarse); si la escritura falla, sigue ofreciendose
 *   B · el caso de Astra con usePairData REAL, en sus dos variantes (su propia-psimm10-marco-pendiente): «misma» (el progreso
 *       de A retenido; en A se elige M5 y se guarda) → el progreso sale con M5; «otra» (la pantalla pasa a B, montada B, M5)
 *       → el progreso de A sale con M15 (PSIMM9-04 sigue cerrado)
 *   C · el texto: saveSessionDrawings encola en la cola por sesion y par; la carga adopta la escena pendiente
 * Codigo REAL del repo sobre los dobles. Sin red. Datos inventados. Contra r4j (5a071e3): ROJO.
 */
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { titulo, ver, oraculo, fin, escenario, sesionSim, db, importa, sonda, asienta, A, REPO } from './lib.mjs'
const opcional = async p => { try { return await importa(p) } catch { return null } }
const CD = await opcional('lib/sim/cola-dibujos.js')
const FS = await importa('lib/sim/v1/firma-sesion.js')
const SM = await importa('lib/sim/sesion-montada.js')
const { supabase } = await importa('lib/supabase.js')
const usePairData = (await importa('components/usePairData.js')).default
const tx = x => JSON.stringify(x)
const puertaManual = () => { let abrir; const p = new Promise(r => { abrir = r }); return { p, abrir } }

titulo('A · lib/sim/cola-dibujos.js')
if (!CD) oraculo('PS10', 'A · existe lib/sim/cola-dibujos.js (una cola por sesion y par)', false, 'no existe')
else {
  const escritas = [], g1 = puertaManual()
  let primera = true
  const escribe = async v => { escritas.push(v.combined); if (primera) { primera = false; await g1.p } return true }
  const p1 = CD.pideGuardadoDibujos('sX|EURUSD', { combined: 'escena-1' }, escribe)
  await asienta(5)
  CD.pideGuardadoDibujos('sX|EURUSD', { combined: 'escena-2-salida-vieja' }, escribe)
  CD.pideGuardadoDibujos('sX|EURUSD', { combined: 'escena-3-pagina-nueva' }, escribe)
  oraculo('PS10', 'A · con la 1 en vuelo, la escena pendiente que se ofrece al cargar es la ULTIMA pedida (3)', CD.escenaPendienteDibujos('sX|EURUSD') === 'escena-3-pagina-nueva', String(CD.escenaPendienteDibujos('sX|EURUSD')))
  g1.abrir(); await p1; await asienta(10)
  oraculo('PS10', 'A · salen de una en una y de las pendientes solo la ultima: 1 y 3 (la 2 nunca sale)', tx(escritas) === tx(['escena-1', 'escena-3-pagina-nueva']), tx(escritas))
  oraculo('PS10', 'A · confirmada la ultima, ya no se ofrece (la base la tiene)', CD.escenaPendienteDibujos('sX|EURUSD') === null, String(CD.escenaPendienteDibujos('sX|EURUSD')))
  await CD.pideGuardadoDibujos('sY|EURUSD', { combined: 'falla' }, async () => false)
  oraculo('PS10', 'A · si la escritura falla, la escena sigue ofreciendose a quien cargue (no se pierde)', CD.escenaPendienteDibujos('sY|EURUSD') === 'falla', String(CD.escenaPendienteDibujos('sY|EURUSD')))
  const otras = []
  await Promise.all([CD.pideGuardadoDibujos('sZ|EURUSD', { combined: 'z' }, async v => { otras.push(v.combined); return true }), CD.pideGuardadoDibujos('sZ|GBPUSD', { combined: 'g' }, async v => { otras.push(v.combined); return true })])
  ver('control: claves distintas (otro par) no se pisan', tx(otras.sort()) === tx(['g', 'z']), tx(otras))
}

titulo('B · PSIMM10-02 (y PSIMM9-04): el caso de Astra con usePairData real')
for (const destino of ['misma', 'otra']) {
  const a = sesionSim({ motor_version: 0, timeframe: 'M15' }), b = sesionSim({ motor_version: 0, timeframe: 'M5' })
  escenario({ sim_sessions: [a, b] }); FS.anotaSesion(a); FS.anotaSesion(b); SM.fijaSesionMontada(a.id)
  const refs = { pairState: { current: {} }, chartMap: { current: {} }, sessionRef: { current: a }, activePairRef: { current: 'EUR/USD' },
    pairTfRef: { current: { 'EUR/USD': 'M15' } }, speedRef: { current: 1 }, checkSLTPRef: { current: null }, checkLimitOrdersRef: { current: null },
    checkChallengeBreachRef: { current: null }, v1Ref: { current: null } }
  const nada = () => {}
  const caja = sonda(() => usePairData({ id: a.id, session: null, activePair: null, ...refs, setIsPlaying: nada, setCurrentTime: nada, setProgress: nada,
    setCurrentPrice: nada, setDataReady: nada, setTick: nada, exportTools: () => '[]', refrescaReto: nada }))
  await asienta(30)
  let soltar = null
  db.pausa = c => c.tabla === 'sim_servicio' && c.op === 'select' ? new Promise(r => { soltar = r }) : undefined
  db.log.length = 0
  const tarea = caja.valor.saveProgress(1772532000); await asienta(30)
  ver(`control (${destino}): el progreso de A, retenido`, !!soltar)
  refs.pairTfRef.current = { 'EUR/USD': 'M5' }
  if (destino === 'otra') { refs.sessionRef.current = b; SM.fijaSesionMontada(b.id) }
  const id = destino === 'misma' ? a.id : b.id
  await FS.escribeFirmada(id, () => supabase.from('sim_sessions').update({ timeframe: 'M5' }).eq('id', id))
  soltar?.(); await tarea; await asienta(30)
  const avance = db.log.filter(x => x.tabla === 'sim_sessions' && x.op === 'update').find(x => 'last_timestamp' in x.payload)
  const espera = destino === 'misma' ? 'M5' : 'M15'
  oraculo('PS10', `B · ${destino === 'misma' ? 'misma sesion: tras elegir M5 en A, su progreso pendiente sale con M5 (no revierte a M15)' : 'otra sesion (montada B, M5): el progreso de A sale con el marco de A (M15)'}`,
    avance?.payload.timeframe === espera, tx(avance?.payload))
  caja.raiz.desmonta?.(); db.pausa = null; SM.fijaSesionMontada(null)
}

titulo('C · el texto: la cola por sesion y par en el guardado y en la carga')
{
  const si = readFileSync(path.join(REPO, 'components/_SessionInner.js'), 'utf8')
  oraculo('PS10', 'C · saveSessionDrawings encola con pideGuardadoDibujos(`${sid}|${pair}`, …) y ya no hay una cola por pagina (guardadoDibujosRef)', /return pideGuardadoDibujos\((`\$\{sid\}\|\$\{pair\}`|claveD), \{ uid, sid, pair, combined, (base: baseD, )?sesionGuardado: sesionDe\(sid\) \}, escribeDibujos\)/.test(si) && /const claveD = `\$\{sid\}\|\$\{pair\}`|`\$\{sid\}\|\$\{pair\}`, \{/.test(si) && !/guardadoDibujosRef/.test(si), '')
  oraculo('PS10', 'C · la carga de dibujos adopta la escena pendiente de esa sesion y par antes que la de la base (desde r4l, por lecturaDibujos, que ademas descarta una lectura mas vieja que la version conocida)', /const escena = (escenaPendienteDibujos\(`\$\{id\}\|\$\{loadPairKey\}`\) \?\? data\?\.data|lecturaDibujos\(`\$\{id\}\|\$\{loadPairKey\}`, data\))/.test(si), '')
}
fin()
