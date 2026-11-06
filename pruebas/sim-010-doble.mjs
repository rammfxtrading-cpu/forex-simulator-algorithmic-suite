/**
 * LOS DOBLES REPLICAN LA sim-010 (orden 1-226, r4m). La generativa (pruebas/carreras-generativas-dibujos.mjs) y las pruebas de
 * nodo corren sobre dobles: aqui se mide que hacen EXACTAMENTE lo que hace PostgreSQL 17 con la sim-010 aplicada (el montaje de
 * produccion, sim-004b…010, como authenticated: RLS, permisos, el disparador de verdad). Secuencias aleatorias con semilla de las
 * operaciones que manda el cliente (y de las que no deberia mandar: rev y updated_at inventados en el cuerpo; UPDATE sin la rev;
 * con una rev vieja, la de ahora o una futura; altas repetidas) sobre session_drawings y session_chart_config, las mismas en:
 *   · PostgreSQL (la verdad),  · pruebas/base-rev-falsa.mjs (el doble de la generativa),  · pruebas/supabase-falso.mjs (el de las
 *     pruebas de nodo con la pagina real).
 * En cada paso se compara la respuesta (filas devueltas con su rev, o el codigo de error) y, despues, la fila entera (rev y datos).
 * El updated_at no se compara por su valor (es la hora de cada base) sino por quien lo pone: nunca el que manda el cliente.
 * CONTROL POSITIVO: un doble sin el disparador (la rev la pone el cliente) TIENE que discrepar de PostgreSQL.
 */
import { titulo, ver, oraculo, fin, REPO, importa } from './lib.mjs'
import { hayPostgres } from './pg-ensayo.mjs'
import { baseRevFalsa, clientePg, montaPgSim010, CON_REV } from './base-rev-falsa.mjs'
import { db as dbFalso, reset as resetFalso } from './supabase-falso.mjs'
const SECUENCIAS = 40, PASOS = 30, SEMILLA = 1226
const azar = semilla => () => { semilla |= 0; semilla = (semilla + 0x6D2B79F5) | 0; let t = Math.imul(semilla ^ (semilla >>> 15), 1 | semilla); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
const A = '00000000-0000-4000-8000-0000000000aa'
const { supabase: sbFalso } = await importa('lib/supabase.js')
if (!hayPostgres()) { ver('PostgreSQL 17 local: NO hay', false); fin() }
const PG = await montaPgSim010({ REPO, alumnos: [A] })
const psql = PG.conecta(A)
const pgsb = clientePg(psql).supabase
// el doble «sin disparador» (control positivo): el cliente fija la rev y el updated_at
function dobleSinDisparador() {
  const filas = { session_drawings: [], session_chart_config: [] }
  const q = tabla => { const op = { f: [], cuerpo: null, tipo: 'select', cols: null }
    const b = { select(c) { if (op.tipo === 'select') op.cols = c; else op.dev = c; return b }, update(x) { op.tipo = 'update'; op.cuerpo = x; return b }, insert(x) { op.tipo = 'insert'; op.cuerpo = x; return b },
      eq(c, v) { op.f.push([c, v]); return b }, maybeSingle() { op.maybe = true; return b },
      then(ok, ko) { const fs = filas[tabla], casa = r => op.f.every(([c, v]) => String(r[c]) === String(v)); let res
        if (op.tipo === 'select') { const s = fs.filter(casa); res = { data: op.maybe ? s[0] ?? null : s, error: null } }
        else if (op.tipo === 'insert') { if (fs.some(r => r.session_id === op.cuerpo.session_id && (tabla !== 'session_drawings' || r.pair === op.cuerpo.pair))) res = { data: null, error: { code: '23505' } }; else { const n = { rev: 0, ...op.cuerpo }; fs.push(n); res = { data: [n], error: null } } }
        else { const s = fs.filter(casa); for (const r of s) Object.assign(r, op.cuerpo); res = { data: s, error: null } }
        return Promise.resolve(res).then(ok, ko) } }
    return b }
  return { from: q }
}
// la respuesta, normalizada: lo que el cliente usa (rev y valor; el codigo de error)
// (jsonb ordena las claves a su manera: la configuracion se compara con las claves ordenadas)
const ordena = o => o && typeof o === 'object' ? Object.fromEntries(Object.keys(o).sort().map(k => [k, o[k]])) : o
const valor = (t, f) => f == null ? null : { rev: Number(f.rev), v: t === 'session_drawings' ? f.data : JSON.stringify(ordena(f.config)) }
const norma = (t, r) => r.error ? { error: r.error.code } : Array.isArray(r.data) ? r.data.map(f => Number(f.rev)) : valor(t, r.data)
const lee = async (sb, t, sid) => { let q = sb.from(t).select(t === 'session_drawings' ? 'data,rev,updated_at' : 'config,rev,updated_at').eq('session_id', sid); if (t === 'session_drawings') q = q.eq('pair', 'EURUSD'); return (await q.maybeSingle()).data }
const vistos = { choque23505: 0, ceroFilas: 0, unaFila: 0, lecturas: 0 }
let pasos = 0, discrepancias = [], updatedCliente = 0, discrepanciasSinDisparador = 0
const INVENTADO = '2000-01-01T00:00:00.000Z'
try {
  titulo(`${SECUENCIAS} secuencias de ${PASOS} operaciones: PostgreSQL con la sim-010 · base-rev-falsa · supabase-falso`)
  for (let n = 0; n < SECUENCIAS; n++) {
    const r = azar(SEMILLA + n), sid = `20000000-0000-4000-8000-${String(n).padStart(12, '0')}`
    PG.sesion(sid, A)
    const doble = baseRevFalsa(); resetFalso(); dbFalso.tablas = { sim_sessions: [{ id: sid, user_id: A }] }; dbFalso.sesion = { access_token: 't', user: { id: A } }
    const sinD = dobleSinDisparador()
    const bases = [['pg', pgsb], ['base-rev-falsa', doble.supabase], ['supabase-falso', sbFalso]]
    for (let p = 0; p < PASOS; p++) {
      const t = r() < 0.6 ? 'session_drawings' : 'session_chart_config', x = r()
      const cuerpo = () => { const c = t === 'session_drawings' ? { data: `escena-${n}-${p}` } : { config: { bgColor: `#${p}`, grid: r() < 0.5 } }; if (r() < 0.3) c.rev = Math.floor(r() * 9); if (r() < 0.3) c.updated_at = INVENTADO; return c }
      const ahoraPg = await lee(pgsb, t, sid)
      let op
      if (x < 0.25) op = sb => lee(sb, t, sid).then(d => ({ data: d, error: null }))
      else if (x < 0.45) { const c = { session_id: sid, user_id: A, ...(t === 'session_drawings' ? { pair: 'EURUSD' } : {}), ...cuerpo() }; op = sb => sb.from(t).insert(c).select('rev') }
      else {
        const c = { user_id: A, ...cuerpo() }, cur = ahoraPg ? Number(ahoraPg.rev) : 0
        const modo = r(), esperada = modo < 0.5 ? cur : modo < 0.75 ? Math.max(0, cur - 1 - Math.floor(r() * 2)) : modo < 0.9 ? cur + 1 : null
        op = sb => { let q = sb.from(t).update(c).eq('session_id', sid); if (t === 'session_drawings') q = q.eq('pair', 'EURUSD'); if (esperada != null) q = q.eq('rev', esperada); return q.select('rev') }
      }
      const res = []
      for (const [nombre, sb] of bases) res.push([nombre, norma(t, await op(sb))])
      const rs = norma(t, await op(sinD))
      const filas = []
      for (const [nombre, sb] of bases) { const f = await lee(sb, t, sid); filas.push([nombre, valor(t, f), f?.updated_at === INVENTADO]); if (f?.updated_at === INVENTADO) updatedCliente++ }
      pasos++
      { const x0 = res[0][1]; if (x0?.error === '23505') vistos.choque23505++; else if (Array.isArray(x0)) (x0.length ? vistos.unaFila++ : vistos.ceroFilas++); else vistos.lecturas++ }
      const ref = JSON.stringify(res[0][1]), refF = JSON.stringify(filas[0][1])
      for (let i = 1; i < bases.length; i++) if (JSON.stringify(res[i][1]) !== ref || JSON.stringify(filas[i][1]) !== refF) discrepancias.push({ n, p, t, base: res[i][0], pg: [res[0][1], filas[0][1]], ella: [res[i][1], filas[i][1]] })
      const fSin = await lee(sinD, t, sid)
      if (JSON.stringify(rs) !== ref || JSON.stringify(valor(t, fSin)) !== refF) discrepanciasSinDisparador++
    }
  }
  console.log(`  (medido) ${pasos} pasos; discrepancias: ${discrepancias.length}; el doble sin disparador discrepa en ${discrepanciasSinDisparador}`)
  oraculo('S10D', 'base-rev-falsa y supabase-falso responden y dejan la fila EXACTAMENTE como PostgreSQL con la sim-010 (rev, datos, filas devueltas, 23505)', discrepancias.length === 0, JSON.stringify(discrepancias.slice(0, 3)))
  oraculo('S10D', 'en ninguna de las tres queda el updated_at que inventa el cliente', updatedCliente === 0, String(updatedCliente))
  ver('control positivo: un doble SIN el disparador (la rev la pone el cliente) discrepa de PostgreSQL', discrepanciasSinDisparador > 10, String(discrepanciasSinDisparador))
  ver('control: hubo de todo (lecturas, altas que chocan, escrituras con 0 filas y con 1)', pasos === SECUENCIAS * PASOS && Object.values(vistos).every(v => v > 30), JSON.stringify(vistos))
} finally { psql.cierra(); PG.cierra() }
fin()
