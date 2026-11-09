/**
 * VN01 · VERSION NUEVA CON UNA POSICION ABIERTA: EL AVISO NO PIDE CERRAR Y, AL RECARGAR, LA POSICION SIGUE ABIERTA DE VERDAD
 * (orden 1-234 del CTO, P12; requisito innegociable de Ramon del 22-oct: nada obliga a cerrar operaciones).
 * La prueba de nodo del texto es pruebas/aceptacion/p1112-textos-crear-y-version.mjs.
 * PESADA: Chrome, `next dev` y PostgreSQL. SIEMPRE con el turno:
 *   revisiones-suite/con-turno node pruebas/navegador/vn01-version-nueva-recarga.mjs
 * La pagina real con la bandera v1 ENCENDIDA y /api/sim/* en lib/servidor REAL + PostgreSQL desechable (motor-v1-real.mjs),
 * practica v1 EUR/USD M15, cursor el 3-mar-2026 10:00 UTC. Clics de verdad:
 *   1 · ▲ Buy → Ejecutar Buy: una posicion viva en el servidor y su linea BUY
 *   2 · el dueño sube sim_servicio.version_minima (en el doble de Supabase) por encima de VERSION_CLIENTE; el sondeo (30 s) lo
 *       lee. ORACULO: el aviso fijo de version NO pide cerrar nada y dice que las operaciones siguen como estaban; con la
 *       posicion abierta la pagina no se recarga sola
 *   3 · «Recargar ya» (clic de verdad). ORACULOS: la pagina se recargo de verdad (la marca puesta en window ya no esta); el
 *       servidor sigue con la MISMA posicion viva (mismo id) y no ha recibido ningun «cerrar»; la pagina recargada la enseña
 *       (una linea BUY)
 * Capturas: CAPTURAS (por defecto .pruebas/) vn01-1-aviso.png, vn01-2-recargada.png. Codigo 0 verde, 1 rojo, 2 control roto.
 * Contra e2cfc4f sale en ROJO el oraculo del texto («Cierra tus posiciones y órdenes…»).
 */
import fs from 'node:fs'
import path from 'node:path'
import { setTimeout as espera } from 'node:timers/promises'
import { montaPagina } from './sesion-comun.mjs'
import { arrancaNext } from './app.mjs'
import { REPO } from './cdp.mjs'
import { motorV1Real, sesionDelDoble } from './motor-v1-real.mjs'

let rojos = 0, verdes = 0, rotos = 0
const oraculo = (d, ok, extra = '') => { ok ? verdes++ : rojos++; console.log(`  ${ok ? '🟢 VERDE' : '🔴 ROJO '} [VN01] ${d}${extra ? '  · ' + extra : ''}`) }
const control = (d, ok, extra = '') => { if (!ok) rotos++; console.log(`  ${ok ? '✓' : '✗ CONTROL ROTO'} ${d}${extra ? '  · ' + extra : ''}`) }
const CAPTURAS = process.env.CAPTURAS || path.join(REPO, '.pruebas')
fs.mkdirSync(CAPTURAS, { recursive: true })
const HASTA = Date.parse('2026-03-03T10:00:00Z') / 1000

const m = await motorV1Real()
let app = null, g = null
const sale = () => {
  console.log(`\n${rojos} en rojo · ${verdes} en verde · ${rotos} controles rotos`)
  try { g?.cierraPagina() } catch {}
  app?.mata(); m.cierra(); process.exit(rotos ? 2 : rojos ? 1 : 0)
}
try {
  const f0 = await m.prepara({ hasta: HASTA })
  control('la practica v1 creada en el servidor real con el cursor el 3-mar 10:00 UTC', f0?.estado?.reloj?.cursor === HASTA)
  app = await arrancaNext({ env: { NEXT_PUBLIC_SIM_V1_PANTALLA: 'encendido' } })
  g = await montaPagina({ app, sesion: sesionDelDoble(f0), api: m.api })
  await espera(4000)
  const E = g.E
  const captura = async nombre => { const r = await g.b.cdp('Page.captureScreenshot', { format: 'png' }); const f = path.join(CAPTURAS, nombre); fs.writeFileSync(f, Buffer.from(r.result.data, 'base64')); console.log(`    captura: ${f}`) }
  const clicBoton = async f => { const p = await E(`(()=>{const x=[...document.querySelectorAll('button')].find(b=>${f});if(!x||x.disabled)return null;const r=x.getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2}})()`); if (p) await g.b.clic(p.x, p.y); return !!p }
  const lineasPos = () => E(`[...document.querySelectorAll('div')].filter(x=>x.style.zIndex==='5'&&x.style.position==='absolute').flatMap(x=>[...x.children].map(l=>l.innerText.replace(/\\s+/g,' ').trim())).filter(l=>/^(BUY|SELL)\\b/.test(l))`)
  const aviso = () => E(`document.querySelector('[data-aviso="version"]')?.innerText ?? null`)

  // 1 · una posicion abierta
  control('la pagina real montada (modo v1: tomar y estado 200)', await E(`!!${g.CR}?.plugin`) && m.llamadas.some(l => l.ruta === '/api/sim/tomar' && l.http === 200))
  const a = await clicBoton(`b.innerText.trim()==='▲ Buy'`); await espera(600)
  const e = await clicBoton(`/Ejecutar Buy/.test(b.innerText)`); await espera(2500)
  const f1 = await m.fila()
  const id = f1.estado.posiciones[0]?.id
  control('1 · ▲ Buy → Ejecutar Buy: 1 posicion viva en el servidor y 1 linea BUY en la pagina', a && e && f1.estado.posiciones.length === 1 && (await lineasPos()).length === 1, JSON.stringify({ srv: f1.estado.posiciones.length, lin: await lineasPos() }))

  // 2 · version nueva
  await E(`window.__marcaVN01 = 1`)
  g.doble.tablas.sim_servicio[0].version_minima = 999
  let t = null
  for (let k = 0; k < 90 && !(t = await aviso().catch(() => null)); k++) await espera(500)   // el sondeo es de 30 s
  control('2 · la pagina leyo la version nueva (sale el aviso fijo de version)', !!t, String(t))
  oraculo('2 · el aviso NO pide cerrar posiciones ni ordenes y dice que siguen como estaban', !!t && !/cierr|cerra/i.test(t) && /siguen como estaban/.test(t), String(t))
  control('2 · con la posicion abierta la pagina NO se ha recargado sola (la marca sigue)', (await E(`window.__marcaVN01 === 1`)) === true)
  await captura('vn01-1-aviso.png')

  // 3 · «Recargar ya»
  const cerrarAntes = m.llamadas.filter(l => l.tipo === 'cerrar').length
  control('3 · clic en «Recargar ya»', await clicBoton(`b.innerText.trim()==='Recargar ya'`))
  await espera(1500)
  for (let k = 0; k < 600 && !(await E(`!!(window.__chartMap?.current?.['EUR/USD']?.plugin && window.__chartMap.current['EUR/USD'].series)`).catch(() => false)); k++) await espera(200)
  await espera(4000)
  await E(`${g.CR}.chart.timeScale().scrollToRealTime()`).catch(() => {}); await espera(300)
  const recargada = (await E(`window.__marcaVN01 === undefined`).catch(() => false)) === true
  control('3 · la pagina se recargo de verdad (la marca de window ya no esta)', recargada)
  const f2 = await m.fila()
  oraculo('3 · tras recargar, el servidor sigue con la MISMA posicion viva y no ha recibido ningun «cerrar»',
    f2.estado.posiciones.length === 1 && f2.estado.posiciones[0].id === id && m.llamadas.filter(l => l.tipo === 'cerrar').length === cerrarAntes && cerrarAntes === 0,
    JSON.stringify({ srv: f2.estado.posiciones.map(p => p.id), id, cerrar: m.llamadas.filter(l => l.tipo === 'cerrar').length }))
  const lin = await lineasPos()
  oraculo('3 · la pagina recargada enseña la posicion (una linea BUY)', lin.length === 1 && /^BUY\b/.test(lin[0]), JSON.stringify(lin))
  await captura('vn01-2-recargada.png')
  control('la pagina no ha pedido nada fuera de la maquina salvo la fuente de Google (bloqueada)', g.fuera.every(u => u.startsWith('https://fonts.googleapis.com/')), JSON.stringify(g.fuera))
  console.log(`    (informativo) errores de consola: ${JSON.stringify(g.b.errores.slice(0, 5))}`)
  console.log(`    (informativo) /api/sim/*: ${JSON.stringify(m.llamadas.map(l => [l.ruta.slice(9), l.tipo, l.http]))}`)
} catch (err) { control('la prueba corrio entera', false, err.stack) }
sale()
