/**
 * r4n (orden 1-229): UNA LECTURA DE DIBUJOS QUE ESTABA EN VUELO AL QUITAR EL PAR NO PINTA EN EL GRAFICO NUEVO. Lo encontro la
 * generativa de r4n (1 de 3000 secuencias, semilla fija): la pagina carga el par (lectura retenida, con D5), el alumno quita el par
 * y lo vuelve a añadir, la carga nueva lee la fila de despues (D5 ya borrado por la otra pestaña) y, al llegar la lectura vieja, el
 * plugin nuevo recibia D5 (crea o actualiza; no quita): la pantalla enseñaba D5 sobre una base sin el y el siguiente guardado lo
 * resucitaba. Codigo real (lib/sim/cola-dibujos.js creaPantallaDibujos) sobre el doble con la semantica de sim-010.
 * Control positivo: con la anulacion de la lectura desactivada (_pruebaSinAnularLectura), ROJO.
 */
import { titulo, ver, oraculo, fin, importa } from './lib.mjs'
import { baseRevFalsa } from './base-rev-falsa.mjs'
const FR = await importa('lib/sim/fila-rev.js'), CD = await importa('lib/sim/cola-dibujos.js')
const U = '00000000-0000-4000-8000-0000000000aa', S = '50000000-0000-4000-8000-000000000001', P = 'EURUSD'
const esc = ids => JSON.stringify({ v: JSON.stringify(ids.map(id => ({ id, rev: 1 }))), c: '[]' })
async function caso(sinAnular) {
  const sueltas = []
  const d = baseRevFalsa({ retraso: async (fase, op) => { if (fase === 'vuelta' && op.tipo === 'select' && op.tabla === 'session_drawings') await new Promise(r => sueltas.push(r)) } })
  d.aplica({ tabla: 'session_drawings', tipo: 'insert', cuerpo: { session_id: S, user_id: U, pair: P, data: esc(['D1', 'D5']) }, filtros: [] })
  const pg = { plugin: new Map(), activo: true }
  const p = CD.creaPantallaDibujos({ almacen: FR.creaAlmacen(), sid: S, uid: () => U, supabase: d.supabase, escribeFirmada: (s, h) => h(), ...(sinAnular ? { _pruebaSinAnularLectura: true } : {}),
    vista: () => pg.activo ? { v: JSON.stringify([...pg.plugin.values()]), c: '[]', tfMap: {} } : null,
    aplica: (pair, e, { plugin }) => { if (plugin) for (const x of JSON.parse(e.v)) pg.plugin.set(x.id, x) }, esVigente: () => pg.activo })
  p.activa(P); const vieja = p.carga(P)                       // la lectura (con D1 y D5) queda retenida
  await new Promise(r => setImmediate(r))
  ver(`control${sinAnular ? ' (mutante)' : ''}: la lectura de la primera carga, retenida`, sueltas.length === 1)
  pg.activo = false; p.olvida(P)                               // se quita el par
  d.aplica({ tabla: 'session_drawings', tipo: 'update', cuerpo: { data: esc(['D1']) }, filtros: [['session_id', S], ['pair', P]] })   // la otra pestaña borra D5
  pg.plugin = new Map(); pg.activo = true; p.activa(P)         // se vuelve a añadir: grafico nuevo, vacio
  const nueva = p.carga(P); await new Promise(r => setImmediate(r))   // la carga nueva (lee D1), tambien retenida
  sueltas[0](); await vieja                                    // llega primero la lectura VIEJA (D1 y D5)
  await new Promise(r => setImmediate(r)); sueltas[1]?.(); await nueva   // y despues la nueva
  return { pantalla: [...pg.plugin.keys()].sort(), base: CD.leeEscena(p.pagina.base(`${S}|${P}`)).v.map(x => x.id).sort() }
}
titulo('una lectura vieja de un par quitado no pinta en su grafico nuevo')
const r = await caso(false)
oraculo('R4N', 'tras quitar y volver a añadir el par, la pantalla enseña solo D1 (lo de la base) y su base es D1', JSON.stringify(r) === JSON.stringify({ pantalla: ['D1'], base: ['D1'] }), JSON.stringify(r))
const m = await caso(true)
ver('control positivo: sin anular la lectura al quitar el par, la pantalla enseña D5 (borrado) sobre una base sin el', JSON.stringify(m.pantalla) === '["D1","D5"]' && JSON.stringify(m.base) === '["D1"]', JSON.stringify(m))
fin()
