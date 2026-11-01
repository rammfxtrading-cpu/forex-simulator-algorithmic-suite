/**
 * V1A01 · CON LA PANTALLA V1 APAGADA, UNA SESION V1 QUEDA CERRADA A ESCRITURA (orden 1-193, P7, del CTO). PESADA: Chrome y
 * `next dev` SIN NEXT_PUBLIC_SIM_V1_PANTALLA (la bandera apagada, como tras apagar). SIEMPRE con el turno:
 *   revisiones-suite/con-turno node pruebas/navegador/v1a01-sesion-v1-apagada.mjs
 * El doble de Supabase de app.mjs (nada sale de la maquina) con mantenimiento = false: lo que se prueba es la pantalla, no
 * el mantenimiento (que ya bloqueaba las escrituras economicas). Una pagina nueva por caso, el mismo servidor.
 *   1 · /session/<id> de una sesion motor_version = 1: la pagina dice «Esta sesión es del simulador nuevo… desactivado…»
 *       (ErrorCarga), no monta el grafico y NO escribe nada en Supabase (ni PATCH, ni POST, ni DELETE, ni RPC)
 *   2 · control: la misma pagina con una sesion v0 abre el grafico como siempre
 * El ✕ del dashboard (no borrar una sesion v1 con la pantalla apagada) lo prueba pruebas/aceptacion/v1c21-sesion-v1-apagada.mjs
 * (el dashboard real con React falso). Capturas en CAPTURAS (por defecto .pruebas/): v1a01-1-sesion-v1.png. Codigo 0 verde, 1 rojo, 2 control roto.
 */
import fs from 'node:fs'
import path from 'node:path'
import { setTimeout as espera } from 'node:timers/promises'
import { arrancaNext, abreSesion, dobleSupabase, SESION } from './app.mjs'
import { REPO } from './cdp.mjs'

let rojos = 0, verdes = 0, rotos = 0
const oraculo = (d, ok, extra = '') => { ok ? verdes++ : rojos++; console.log(`  ${ok ? '🟢 VERDE' : '🔴 ROJO '} [V1A01] ${d}${extra ? '  · ' + extra : ''}`) }
const control = (d, ok, extra = '') => { if (!ok) rotos++; console.log(`  ${ok ? '✓' : '✗ CONTROL ROTO'} ${d}${extra ? '  · ' + extra : ''}`) }
const CAPTURAS = process.env.CAPTURAS || path.join(REPO, '.pruebas')
fs.mkdirSync(CAPTURAS, { recursive: true })
let app = null
const abiertas = []
const sale = () => { console.log(`\n${rojos} en rojo · ${verdes} en verde · ${rotos} controles rotos`); for (const b of abiertas) { try { b.cierra() } catch {} } ; app?.mata(); process.exit(rotos ? 2 : rojos ? 1 : 0) }
const captura = async (b, nombre) => { const r = await b.cdp('Page.captureScreenshot', { format: 'png' }); const f = path.join(CAPTURAS, nombre); fs.writeFileSync(f, Buffer.from(r.result.data, 'base64')); console.log(`    captura: ${f}`) }
// las escrituras que la pagina pide a Supabase: todo lo que no es GET/HEAD/OPTIONS de /rest/v1 (las RPC son POST)
const escrituras = doble => doble.log.filter(l => /^(POST|PATCH|PUT|DELETE) \/rest\/v1\//.test(l))
const V1 = { motor_version: 1, creada_por_rpc: true, epoca: 1, version: 1, estado: { reloj: { cursor: 1772625600 } }, mercado: { version: 'v1.1' } }
const RE_MENSAJE = /Esta sesión es del simulador nuevo, que ahora mismo está desactivado/

try {
  app = await arrancaNext()   // sin NEXT_PUBLIC_SIM_V1_PANTALLA: la bandera de la pantalla, apagada

  console.log('\n── 1 · la pagina de una sesion v1, con la pantalla v1 apagada')
  {
    const doble = dobleSupabase({ sesion: V1 })
    const { b, fuera } = await abreSesion(app, { doble, listo: `/simulador nuevo/.test(document.body.innerText) || !!window.__chartMap?.current?.['EUR/USD']?.series` })
    abiertas.push(b)
    await espera(3000)   // lo que tarde en pedir algo mas, si lo pidiera
    const txt = await b.evalua('document.body.innerText')
    await captura(b, 'v1a01-1-sesion-v1.png')
    // lo de fuera (p. ej. las fuentes de Google) se BLOQUEA en el arnes: nada sale de la maquina
    control('el doble de Supabase sirvio la sesion (la pagina la pidio); lo de fuera, bloqueado y solo fuentes', doble.log.some(l => /^GET \/rest\/v1\/sim_sessions/.test(l)) && fuera.every(u => /^https:\/\/fonts\.(googleapis|gstatic)\.com\//.test(u)), fuera.join(' '))
    oraculo('la pagina dice que la sesion es del simulador nuevo, desactivado, y que no se ha cambiado nada', RE_MENSAJE.test(txt), txt.slice(0, 200).replace(/\s+/g, ' '))
    oraculo('no monta el grafico (la pantalla de hoy no abre la sesion v1)', !(await b.evalua(`!!window.__chartMap?.current?.['EUR/USD']?.series`).catch(() => false)))
    oraculo('NINGUNA escritura en Supabase (ni PATCH, ni POST, ni DELETE, ni RPC)', escrituras(doble).length === 0, escrituras(doble).join(' · '))
    b.cierra()
  }

  console.log('\n── 2 · control: la misma pagina con una sesion v0')
  {
    const doble = dobleSupabase({ sesion: { motor_version: 0 } })
    const { b } = await abreSesion(app, { doble })
    abiertas.push(b)
    const ok = await b.evalua(`!!window.__chartMap?.current?.['EUR/USD']?.series`).catch(() => false)
    control('una sesion v0 abre el grafico como siempre (sin el mensaje)', ok && !RE_MENSAJE.test(await b.evalua('document.body.innerText')))
    b.cierra()
  }

} catch (e) { console.log(`✗ FALLO DE LA PRUEBA: ${e.stack}`); rotos++ }
sale()
