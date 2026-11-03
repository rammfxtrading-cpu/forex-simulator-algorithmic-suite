/**
 * D07 · AVANZAR DE FASE ES UNA TRANSACCION A MANO QUE PUEDE DEJAR UN ESTADO IMPOSIBLE
 *
 * Astra (4-oct): /api/challenge/advance marcaba la fase «passed_phase», insertaba la siguiente y, si el insert fallaba,
 * intentaba volver a «active» sin mirar si lo conseguia. A: insert y rollback fallan → responde «se ha revertido» y queda
 * una fase pasada sin hija. B: el insert entra pero su respuesta se pierde → el rollback reactiva el padre aunque la hija
 * existe. Orden 1-205 (PSIMM11-03): el arreglo es public.sim_avanzar_fase_v0 (sql/sim-009-avanzar-fase-v0.sql), las dos
 * escrituras en UNA transaccion, idempotente por la madre. El doble la emula (pruebas/supabase-falso.mjs: atomica en
 * memoria; db.falla antes, db.pierde despues); la funcion real la prueba pruebas/sim-009.mjs en PostgreSQL.
 *
 * Se ejecuta: el handler REAL con la base falsa (fallos y respuestas perdidas programados). Los fallos se programan a la
 * vez sobre las escrituras de antes (UPDATE/INSERT de sim_sessions) y sobre la RPC: el mismo escenario vale contra el
 * codigo de antes (ROJO) y contra el de ahora.
 *
 * ORACULOS: tras cualquier respuesta, (1) nunca hay una fase «passed_phase» sin hija ni una «active» con hija; (2) si la
 * respuesta dice «se ha revertido», el padre esta «active»; A: un fallo de la escritura no cambia nada; B: el reintento
 * no crea otra hija; C: dos avances a la vez → una sola hija y la misma para los dos.
 */
import { titulo, ver, oraculo, fin, escenario, sesionSim, tradeSim, db, A } from '../lib.mjs'
import { llama, createClient } from '../supabase-falso.mjs'
import { importa, tok, puerta, asienta } from '../lib.mjs'
const advance = (await importa('pages/api/challenge/advance.js')).default
const PADRE = 'padre-1'
function montaje() {
  escenario({ sim_sessions: [sesionSim({ id: PADRE, challenge_type: '2F', challenge_phase: 1, capital: 100000, balance: 110000 })],
    sim_trades: [tradeSim({ session_id: PADRE, pnl: 10000, result: 'WIN', closed_at: '2025-03-04T12:00:00Z' })] })
}
const pasa = () => llama(advance, { method: 'POST', token: tok(A), body: { session_id: PADRE, outcome: 'pass', end_timestamp: 1741100000 } })
const estado = () => {
  const padre = db.tablas.sim_sessions.find(s => s.id === PADRE)
  const hijas = db.tablas.sim_sessions.filter(s => s.challenge_parent_id === PADRE)
  return { padre: padre.status, hijas: hijas.length }
}
const posible = e => (e.padre === 'passed_phase' && e.hijas === 1) || (e.padre === 'active' && e.hijas === 0)

titulo('0 · control: el camino normal')
montaje()
const ok = await pasa()
ver('phase_passed, padre passed_phase y una hija en fase 2', ok.estado === 200 && ok.cuerpo.action === 'phase_passed' && estado().padre === 'passed_phase' && estado().hijas === 1, JSON.stringify(estado()))

const RPC = 'rpc:sim_avanzar_fase_v0'
const madre = () => { const p = db.tablas.sim_sessions.find(s => s.id === PADRE); return { status: p.status, balance: p.balance, last_timestamp: p.last_timestamp ?? null } }

titulo('A · la escritura falla: antes, el insert de la hija y el rollback; ahora, la transaccion entera')
montaje()
const m0 = madre()
let updates = 0
const caida = { message: 'connection reset', code: '08006' }
db.falla = c => c.tabla === RPC ? caida
  : c.tabla === 'sim_sessions' && c.op === 'insert' ? caida
  : c.tabla === 'sim_sessions' && c.op === 'update' && ++updates === 2 ? caida : null
const a = await pasa()
db.falla = null
const ea = estado()
ver('control: respondio 500', a.estado === 500, `${a.estado} · ${a.cuerpo?.error}`)
oraculo('D07', 'A: el estado queda posible (no hay fase pasada sin hija)', posible(ea), JSON.stringify(ea))
oraculo('D07', 'A: si dice «se ha revertido», el padre esta active', !/revertido/.test(a.cuerpo?.error ?? '') || ea.padre === 'active', `dice «${a.cuerpo?.error}» con el padre en ${ea.padre}`)
oraculo('D07', 'A: la escritura que falla no cambia nada (madre active con su saldo y su hora, sin hija)', ea.hijas === 0 && JSON.stringify(madre()) === JSON.stringify(m0), `${JSON.stringify(m0)} → ${JSON.stringify(madre())} · ${ea.hijas} hija(s)`)

titulo('B · la escritura entra pero su respuesta se pierde')
montaje()
db.pierde = c => c.tabla === RPC || (c.tabla === 'sim_sessions' && c.op === 'insert')
const b = await pasa()
db.pierde = null
const eb = estado()
ver('control: la escritura se ejecuto (la hija esta en la base)', eb.hijas >= 1, JSON.stringify(eb))
oraculo('D07', 'B: el estado queda posible (no hay padre active con hija)', posible(eb), `${JSON.stringify(eb)} · respuesta ${b.estado}: ${b.cuerpo?.error ?? b.cuerpo?.action}`)
oraculo('D07', 'B: la respuesta no promete nada que no sea («revertido»)', !/revertido/.test(b.cuerpo?.error ?? '') || eb.padre === 'active', `${b.estado} · ${b.cuerpo?.error ?? b.cuerpo?.action}`)
const hija1 = db.tablas.sim_sessions.find(s => s.challenge_parent_id === PADRE)?.id ?? null
const rb = await pasa()
const eb2 = estado()
oraculo('D07', 'B: el reintento (la API otra vez) no crea otra hija: 409 con la fase ya pasada, o 200 con la misma hija', eb2.hijas === 1 && posible(eb2)
  && ((rb.estado === 409 && rb.cuerpo?.currentStatus === 'passed_phase') || (rb.estado === 200 && rb.cuerpo?.next_session?.id === hija1)), `${rb.estado} ${rb.cuerpo?.currentStatus ?? rb.cuerpo?.action ?? rb.cuerpo?.error} · ${JSON.stringify(eb2)}`)
{ // la RPC repetida con los mismos argumentos (el reintento del servidor tras la respuesta perdida): la misma hija
  const pedida = db.log.filter(c => c.tabla === RPC)[0]?.payload
  if (pedida) {
    const r = await createClient('http://x', 'k').rpc('sim_avanzar_fase_v0', pedida)
    oraculo('D07', 'B: la RPC repetida con los mismos argumentos devuelve la MISMA hija (ya_avanzada) y no crea otra', !r.error && r.data?.resultado === 'ya_avanzada' && r.data?.next_session?.id === hija1 && estado().hijas === 1, JSON.stringify({ e: r.error?.message, res: r.data?.resultado, misma: r.data?.next_session?.id === hija1, hijas: estado().hijas }))
  }
}

titulo('C · dos avances a la vez (dos pestañas): una sola hija')
montaje()
{
  const g = puerta(); let retenidas = 0
  db.pausa = c => (c.tabla === RPC || (c.tabla === 'sim_sessions' && c.op === 'update')) ? (++retenidas, g.p) : null
  const p1 = pasa(), p2 = pasa()
  for (let k = 0; k < 200 && retenidas < 2; k++) await asienta(5)
  ver('control: las dos peticiones llegaron a la escritura antes de que ninguna escribiera', retenidas === 2, `${retenidas} retenidas`)
  g.abrir()
  const [r1, r2] = await Promise.all([p1, p2]); db.pausa = null
  const ec = estado()
  oraculo('D07', 'C: dos avances a la vez → una sola hija y el estado posible, sin 500', ec.hijas === 1 && posible(ec) && r1.estado !== 500 && r2.estado !== 500, `${r1.estado} · ${r2.estado} · ${JSON.stringify(ec)}`)
  oraculo('D07', 'C: las dos peticiones reciben phase_passed con la MISMA hija (idempotente por la madre)', r1.estado === 200 && r2.estado === 200 && r1.cuerpo?.next_session?.id && r1.cuerpo.next_session.id === r2.cuerpo?.next_session?.id,
    `${r1.estado} ${r1.cuerpo?.next_session?.id ?? r1.cuerpo?.code ?? ''} · ${r2.estado} ${r2.cuerpo?.next_session?.id ?? r2.cuerpo?.code ?? ''}`)
}
fin()
