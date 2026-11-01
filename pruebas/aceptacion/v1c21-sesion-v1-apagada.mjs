/**
 * V1C21 · CON LA PANTALLA V1 APAGADA, UNA SESION V1 NO SE BORRA DESDE EL DASHBOARD DE HOY (orden 1-193, P7, del CTO).
 * Apagar = sim_servicio.mantenimiento = true + bandera de la pantalla apagada; las sesiones v1 quedan cerradas a escritura
 * hasta volver a encender y nunca se escriben por v0. Aqui el mantenimiento esta en FALSE a proposito (lo que se prueba es
 * la pantalla: con mantenimiento ya bloqueaba puedeEscribir). El dashboard REAL con React falso y la base falsa.
 *   A · bandera apagada, sesion v1 (motor_version = 1): el ✕ no hace ningun DELETE, la tarjeta sigue y se dice por que
 *   B · control: bandera apagada, sesion v0: el ✕ la borra como siempre (un DELETE)
 * La pagina de la sesion (no se abre, mensaje claro, ninguna escritura) la prueba pruebas/navegador/v1a01-sesion-v1-apagada.mjs
 * (Chrome); el cierre por la base, pruebas/sim-007.mjs. Contra el codigo auditado (c470c8f) sale en ROJO: alli el ✕ borra.
 */
import { titulo, ver, oraculo, fin, escenario, sesionSim, db, importa, monta } from '../lib.mjs'
delete process.env.NEXT_PUBLIC_SIM_V1_PANTALLA   // la bandera de la pantalla, apagada (como tras apagar)
const Dashboard = (await importa('pages/dashboard.js')).default

titulo('A · bandera apagada: el ✕ de una sesion v1 no la borra')
const v1 = sesionSim({ name: 'Sesion-v1', motor_version: 1, creada_por_rpc: true, epoca: 1, version: 1, estado: {}, mercado: {} })
escenario({ sim_sessions: [v1] })
const p = monta(Dashboard, {}); await p.asienta()
ver('control: la tarjeta de la sesion v1 en pantalla, con su ✕', p.texto().includes('Sesion-v1') && !!p.busca(x => x.tipo === 'button' && p.texto(x) === '✕'))
p.pulsa(p.busca(x => x.tipo === 'button' && p.texto(x) === '✕')); await p.asienta()
const borrados = db.log.filter(l => l.op === 'delete')
oraculo('V1C21', 'A: ningun DELETE (ni ninguna otra escritura) y la sesion sigue en la base', borrados.length === 0 && !db.log.some(l => ['insert', 'update', 'upsert'].includes(l.op)) && db.tablas.sim_sessions.length === 1, JSON.stringify(borrados))
oraculo('V1C21', 'A: la tarjeta sigue y se dice por que: «No se ha borrado «Sesion-v1»: Esta sesión es del simulador nuevo…»',
  p.texto().includes('Sesion-v1') && /No se ha borrado «Sesion-v1»: Esta sesión es del simulador nuevo, que ahora mismo está desactivado/.test(p.texto()), p.texto().slice(0, 300))
p.desmonta()

titulo('B · control: bandera apagada, una sesion v0 se borra como siempre')
const v0 = sesionSim({ name: 'Sesion-v0', motor_version: 0 })
escenario({ sim_sessions: [v0] })
db.cascadas = { sim_sessions: [['sim_trades', 'session_id'], ['session_drawings', 'session_id'], ['session_chart_config', 'session_id']] }
const p2 = monta(Dashboard, {}); await p2.asienta()
p2.pulsa(p2.busca(x => x.tipo === 'button' && p2.texto(x) === '✕')); await p2.asienta()
ver('control: se borra (algun DELETE), la base sin la sesion y la tarjeta fuera', db.log.some(l => l.op === 'delete') && db.tablas.sim_sessions.length === 0 && !p2.texto().includes('Sesion-v0'))
p2.desmonta()
fin()
