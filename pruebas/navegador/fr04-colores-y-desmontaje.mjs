/**
 * FR04 · LOS COLORES DE LAS VELAS DESDE EL PRIMER PINTADO, Y EL CAMINO QUE REHACE EL GRAFICO (orden 1-329, FR-04; P4)
 * PESADA: Chrome y `next dev`. SIEMPRE con el turno:  revisiones-suite/con-turno node pruebas/navegador/fr04-colores-y-desmontaje.mjs
 * La pagina real (sesion-comun.mjs: Supabase y /api/* interceptados, nada sale de la maquina), M15, sin configuracion
 * guardada del alumno (la de por defecto: velas verdes #26a69a y rojas #ef5350).
 *   A (P4) · el grafico se monta DESPUES de que la configuracion ya este cargada (espera al import de lightweight-charts):
 *       las velas salen con los colores de la configuracion, no con el azul y blanco del montaje (#2962FF / #ffffff). En
 *       2edafaf (y en produccion f5b713b) el efecto que aplica la configuracion no encontraba grafico: azul y blanco
 *       hasta el siguiente cambio. Contra 2edafaf, en ROJO: la prueba fuerza la carrera (el chunk de lightweight-charts llega 4 s tarde; control)
 *   B (reproduccion del desmontaje, no un arreglo) · pages/session/[id].js cambia la pagina por «SOLO ESCRITORIO» con la
 *       ventana por debajo de 768 px (p. ej. las herramientas de desarrollo acopladas a un lado) y la vuelve a montar al
 *       ensancharla: el grafico es OTRO (nuevo montaje), en el marco de la sesion (M15) y, con A, con los colores de la
 *       configuracion. Es el unico camino del codigo, junto con quitar el par, que destruye el grafico. Que fuera el de
 *       Ramon a las 12:08 NO lo prueba esta prueba: lo dice el informe
 */
import { setTimeout as espera } from 'node:timers/promises'
import { montaPagina } from './sesion-comun.mjs'
let rojos = 0, verdes = 0, rotos = 0
const oraculo = (d, ok, extra = '') => { ok ? verdes++ : rojos++; console.log(`  ${ok ? '🟢 VERDE' : '🔴 ROJO '} [FR04] ${d}${extra ? '  · ' + extra : ''}`) }
const control = (d, ok, extra = '') => { if (!ok) rotos++; console.log(`  ${ok ? '✓' : '✗ CONTROL ROTO'} ${d}${extra ? '  · ' + extra : ''}`) }
const VERDE = '#26a69a', ROJA = '#ef5350'

let g = null
try {
  // la carrera forzada: el chunk de lightweight-charts llega 4 s tarde, asi la configuracion (Supabase doble, inmediata) ya
  // esta cargada cuando se monta el grafico (lo que pasa en produccion cuando el import tarda)
  const retrasados = []
  g = await montaPagina({ retrasaPropio: u => (/lightweight-charts/.test(u.pathname) ? (retrasados.push(u.pathname), 4000) : 0) })
  control('el chunk de lightweight-charts se retraso (la carrera forzada)', retrasados.length > 0, JSON.stringify(retrasados.slice(0, 2)))
  control('pagina real montada con el grafico', await g.E(`!!${g.CR}?.series`))
  await espera(3000)   // la carga termina (velas, configuracion, dibujos)
  const colores = () => g.E(`(()=>{const o=${g.CR}.series.options();return {up:o.upColor,down:o.downColor,wickUp:o.wickUpColor,borderDown:o.borderDownColor}})()`)
  const c1 = await colores()
  oraculo('A · desde el primer pintado, las velas llevan los colores de la configuracion (verde y rojo por defecto), no el azul y blanco del montaje',
    c1.up === VERDE && c1.down === ROJA && c1.wickUp === VERDE && c1.borderDown === ROJA, JSON.stringify(c1))

  await g.E(`${g.CR}.chart.__fr04 = 'primer montaje'`)
  await g.b.cdp('Emulation.setDeviceMetricsOverride', { width: 700, height: 900, deviceScaleFactor: 1, mobile: false })
  // hasta 15 s: el resize llega a la pagina y React desmonta (en next dev puede tardar mas de un segundo)
  for (let t = Date.now(); Date.now() - t < 15000; await espera(200)) if (await g.E(`/SOLO ESCRITORIO/.test(document.body.innerText)`).catch(() => false)) break
  await espera(500)
  const estrecha = await g.E(`({aviso:/SOLO ESCRITORIO/.test(document.body.innerText),graficos:Object.keys(window.__chartMap?.current??{}).length})`)
  oraculo('B · con la ventana a 700 px la sesion se desmonta: «SOLO ESCRITORIO» y ningun grafico vivo', estrecha.aviso && estrecha.graficos === 0, JSON.stringify(estrecha))
  await g.b.cdp('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false })
  for (let t = Date.now(); Date.now() - t < 120000; await espera(200)) if (await g.E(`!!${g.CR}?.series`).catch(() => false)) break
  await espera(3000)
  const otro = await g.E(`${g.CR}?.chart?.__fr04 ?? 'nuevo'`)
  const c2 = await colores()
  oraculo('B · al ensancharla, la pagina se vuelve a montar con un grafico NUEVO, y con los colores de la configuracion', otro === 'nuevo' && c2.up === VERDE && c2.down === ROJA, JSON.stringify({ grafico: otro, ...c2 }))
  control('sin peticiones fuera de la maquina salvo la fuente de Google (bloqueada)', g.fuera.every(u => u.startsWith('https://fonts.googleapis.com/')), JSON.stringify(g.fuera.slice(0, 3)))
} catch (e) {
  rotos++; console.log('  ✗ EXCEPCION', e?.stack || e)
} finally {
  try { g?.cierraPagina?.() } catch {}
  try { g?.app?.mata() } catch {}
}
console.log(`\nFR04: ${verdes} verdes, ${rojos} rojos, ${rotos} controles rotos`)
process.exit(rotos ? 2 : rojos ? 1 : 0)
