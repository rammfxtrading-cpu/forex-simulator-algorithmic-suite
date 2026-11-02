/**
 * V1A02 · LA PANTALLA V1 REAL FIRMA SUS ESCRITURAS DIRECTAS (orden 1-195 del CTO, H8, r4h). La base (sql/sim-008) rechaza
 * SIEMPRE una escritura de alumno sobre una sesion v1 sin x-sim-cliente = v1/<n>; aqui, en Chrome, que la pagina real con la
 * bandera v1 ENCENDIDA la manda de verdad en la red (la prueba de nodo es pruebas/sim-008-cabecera-v1.mjs; la base con esa
 * cabecera, pruebas/sim-008.mjs 5b).
 * PESADA: Chrome, `next dev` y PostgreSQL. SIEMPRE con el turno:
 *   revisiones-suite/con-turno --si-libre node pruebas/navegador/v1a02-cabecera-pantalla-v1.mjs
 * La pagina real (NEXT_PUBLIC_SIM_V1_PANTALLA=encendido; Supabase interceptado; /api/sim/* con lib/servidor REAL contra un
 * PostgreSQL desechable, motor-v1-real.mjs). Practica v1 en EUR/USD M15. Con clics de verdad:
 *   1 · el boton M5 de la barra de marcos → PATCH sim_sessions (el marco) con x-sim-cliente v1/1
 *   2 · un dibujo «Long / Short» → la escritura de session_drawings con x-sim-cliente v1/1
 *   3 · NINGUNA escritura REST de la pagina sobre sim_sessions, sim_trades, session_drawings o session_chart_config sale sin
 *       ella (la global etapa1-1 es la de la pestaña vieja)
 * Contra r4g (60803e5) sale en ROJO (codigo 1): alli salen con etapa1-1. Codigo 0 verde, 1 rojo, 2 control roto.
 */
import { setTimeout as espera } from 'node:timers/promises'
import { montaPagina } from './sesion-comun.mjs'
import { arrancaNext } from './app.mjs'
import { motorV1Real, sesionDelDoble } from './motor-v1-real.mjs'

let rojos = 0, verdes = 0, rotos = 0
const oraculo = (d, ok, extra = '') => { ok ? verdes++ : rojos++; console.log(`  ${ok ? '🟢 VERDE' : '🔴 ROJO '} [V1A02] ${d}${extra ? '  · ' + extra : ''}`) }
const control = (d, ok, extra = '') => { if (!ok) rotos++; console.log(`  ${ok ? '✓' : '✗ CONTROL ROTO'} ${d}${extra ? '  · ' + extra : ''}`) }
const HASTA = Date.parse('2026-03-03T10:00:00Z') / 1000
const DE_SESION = /^(sim_sessions|sim_trades|session_drawings|session_chart_config)$/

const m = await motorV1Real()
let app = null, g = null
const sale = () => {
  console.log(`\n${rojos} en rojo · ${verdes} en verde · ${rotos} controles rotos`)
  try { g?.cierraPagina() } catch {}
  app?.mata(); m.cierra(); process.exit(rotos ? 2 : rojos ? 1 : 0)
}
try {
  const f0 = await m.prepara({ hasta: HASTA })
  control('la practica v1 creada en el servidor real', f0?.estado?.reloj?.cursor === HASTA)
  app = await arrancaNext({ env: { NEXT_PUBLIC_SIM_V1_PANTALLA: 'encendido' } })
  g = await montaPagina({ app, sesion: sesionDelDoble(f0), api: m.api })
  await espera(4000)
  const esc = () => g.doble.escrituras
  control('la pagina real montada con el grafico', await g.E(`!!${g.CR}?.plugin`))
  control('modo v1: la pagina tomo el escritor y leyo el estado del servidor real (200)', m.llamadas.some(l => l.ruta === '/api/sim/tomar' && l.http === 200) && m.llamadas.some(l => l.ruta === '/api/sim/estado' && l.http === 200), JSON.stringify(m.llamadas.slice(0, 4)))

  // 1 · el marco
  const n1 = esc().length
  control('1 · clic en M5 de la barra de marcos', await g.boton('M5'))
  await espera(2500)
  const marco = esc().slice(n1).filter(e => e.ruta === 'sim_sessions' && e.metodo === 'PATCH')
  oraculo('1 · el cambio de marco sale como PATCH sim_sessions con x-sim-cliente v1/1', marco.length >= 1 && marco.every(e => e.x === 'v1/1'), JSON.stringify(esc().slice(n1)))

  // 2 · un dibujo
  const d = await g.datos()
  const a = await g.px(d.ultima - 12 * d.iv, d.close + 0.0010), c = await g.px(d.ultima - 4 * d.iv, d.close - 0.0005)
  const n2 = esc().length
  const dib = await g.dibuja(a, c)
  control('2 · el dibujo «Long / Short» esta en el grafico', !!dib, JSON.stringify(dib))
  await espera(3000)
  const dibujos = esc().slice(n2).filter(e => e.ruta === 'session_drawings')
  oraculo('2 · el dibujo se guarda en session_drawings con x-sim-cliente v1/1', dibujos.length >= 1 && dibujos.every(e => e.x === 'v1/1'), JSON.stringify(esc().slice(n2)))

  // 3 · todas
  const deSesion = esc().filter(e => DE_SESION.test(e.ruta))
  oraculo('3 · NINGUNA escritura REST sobre las tablas de una sesion sale sin x-sim-cliente v1/1', deSesion.length >= 2 && deSesion.every(e => e.x === 'v1/1'), JSON.stringify(deSesion))
  console.log(`    (informativo) escrituras REST de la pagina: ${JSON.stringify(esc())}`)
  control('la pagina no ha pedido nada fuera de la maquina salvo la fuente de Google (bloqueada)', g.fuera.every(u => u.startsWith('https://fonts.googleapis.com/')), JSON.stringify(g.fuera))
} catch (e) { control('la prueba corrio entera', false, e.stack) }
sale()
