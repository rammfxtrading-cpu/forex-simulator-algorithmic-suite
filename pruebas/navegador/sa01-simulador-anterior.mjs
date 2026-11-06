/**
 * SA01 · «SIMULADOR ANTERIOR»: UNA SESION v0 MARCADA LEGADO SE VE Y SE BORRA, PERO NO SE AVANZA NI SE ESCRIBE (orden 1-233, D-14).
 * PESADA: Chrome (el de pruebas: cdp.mjs) y `next dev`. SIEMPRE con el turno:
 *   revisiones-suite/con-turno --si-libre node pruebas/navegador/sa01-simulador-anterior.mjs
 * El doble de Supabase de app.mjs (nada sale de la maquina). La pagina real de la sesion, una por caso, el mismo servidor:
 *   1 · la sesion legado: el grafico con sus velas y la etiqueta «Simulador anterior · solo lectura»
 *   2 · Play: el aviso «Esta sesión es del Simulador anterior: solo lectura.» y el replay NO avanza; Step y Go to, igual (cada
 *       gesto, con la lista de avisos vaciada antes: REV1233-04, el aviso de un gesto no cuenta para el siguiente)
 *   3 · un dibujo (Long / Short): se ve el aviso y NO se escribe session_drawings
 *   4 · otro marco (M5): se ve, y NO se escribe sim_sessions
 *   5 · en toda la pagina, NINGUNA escritura en Supabase (ni PATCH, ni POST, ni DELETE, ni RPC)
 *   6 · CONTROL (la misma sesion sin legado): Play avanza, el dibujo y el marco se escriben (los oraculos distinguen)
 *   7 · el dashboard: la tarjeta con la etiqueta «Simulador anterior» y su ✕ la borra por /api/sim/borrar (nunca un DELETE directo)
 * Codigo 0 verde, 1 rojo, 2 control roto.
 */
import fs from 'node:fs'
import path from 'node:path'
import { setTimeout as espera } from 'node:timers/promises'
import { arrancaNext, abreSesion, dobleSupabase, SESION } from './app.mjs'
import { REPO } from './cdp.mjs'
import { montaPagina } from './sesion-comun.mjs'

let rojos = 0, verdes = 0, rotos = 0
const oraculo = (d, ok, extra = '') => { ok ? verdes++ : rojos++; console.log(`  ${ok ? '🟢 VERDE' : '🔴 ROJO '} [SA01] ${d}${extra ? '  · ' + extra : ''}`) }
const control = (d, ok, extra = '') => { if (!ok) rotos++; console.log(`  ${ok ? '✓' : '✗ CONTROL ROTO'} ${d}${extra ? '  · ' + extra : ''}`) }
const CAPTURAS = process.env.CAPTURAS || path.join(REPO, '.pruebas')
fs.mkdirSync(CAPTURAS, { recursive: true })
let app = null
const abiertas = []
const sale = () => { console.log(`\n${rojos} en rojo · ${verdes} en verde · ${rotos} controles rotos`); for (const b of abiertas) { try { b.cierra() } catch {} } ; app?.mata(); process.exit(rotos ? 2 : rojos ? 1 : 0) }
const captura = async (b, nombre) => { const r = await b.cdp('Page.captureScreenshot', { format: 'png' }); const f = path.join(CAPTURAS, nombre); fs.writeFileSync(f, Buffer.from(r.result.data, 'base64')); console.log(`    captura: ${f}`) }
const escrituras = doble => doble.log.filter(l => /^(POST|PATCH|PUT|DELETE) \/rest\/v1\//.test(l))
const AVISO = 'Esta sesión es del Simulador anterior: solo lectura.'
// la lista de avisos de la pagina (lib/sim/avisos.js, globalThis.__simAvisos): se vacia antes de cada gesto y se mira despues
const VACIA = `(()=>{const e=globalThis.__simAvisos;if(e)e.lista=[];return !!e})()`
const AVISADO = `(globalThis.__simAvisos?.lista ?? []).some(a => a.texto === ${JSON.stringify(AVISO)})`

// una pagina de sesion (legado o no) con sus gestos; devuelve lo medido
async function recorre(legado) {
  const g = await montaPagina({ app, sesion: { legado, motor_version: 0 }, tope: 8 * 60000 })
  abiertas.push(g.b)
  const E = g.E
  await espera(2500)
  const r = { legado }
  r.velas = await E('window.__algSuiteRealDataLen ?? 0')
  r.etiqueta = await E(`document.querySelector('[data-aviso="legado"]')?.innerText ?? ''`)
  const antes = escrituras(g.doble).length
  r.inicial = escrituras(g.doble).slice()
  // Play (y pausa a los 3 s si arranco)
  const n0 = await E('window.__algSuiteRealDataLen ?? 0')
  r.lista = await E(VACIA)
  await g.play(); await espera(3000)
  r.avisoPlay = await E(AVISADO) && (await E('document.body.innerText')).includes(AVISO)
  r.avanzaPlay = (await E('window.__algSuiteRealDataLen ?? 0')) - n0
  if (!legado) { await g.play(); await espera(800) }
  // Step
  const n1 = await E('window.__algSuiteRealDataLen ?? 0')
  await E(VACIA)
  await g.boton('Avanzar vela'); await espera(1500)
  r.avanzaStep = (await E('window.__algSuiteRealDataLen ?? 0')) - n1
  r.avisoStep = await E(AVISADO)
  // Go to → Londres
  const n2 = await E('window.__algSuiteRealDataLen ?? 0')
  await E(VACIA)
  r.goto = await g.goTo('Londres')
  r.avanzaGoto = (await E('window.__algSuiteRealDataLen ?? 0')) - n2
  r.avisoGoto = await E(AVISADO)
  // un dibujo Long / Short
  const dt = await g.datos()
  const a = await g.px(dt.ultima - 12 * dt.iv, dt.close), c = await g.px(dt.ultima - 3 * dt.iv, dt.close * 1.002)
  const w0 = escrituras(g.doble).length
  await E(VACIA)
  r.dibujo = await g.dibuja(a, c)
  await espera(4000)
  r.escrDibujo = escrituras(g.doble).slice(w0).filter(l => /session_drawings/.test(l))
  r.avisoDibujo = await E(AVISADO)
  // otro marco
  const w1 = escrituras(g.doble).length
  r.marco = await g.boton('M5'); await espera(2500)
  r.escrMarco = escrituras(g.doble).slice(w1).filter(l => /sim_sessions/.test(l))
  r.todas = escrituras(g.doble).slice(antes)
  r.fuera = g.fuera
  await captura(g.b, `sa01-${legado ? 'legado' : 'control'}.png`)
  g.b.cierra()
  return r
}

try {
  app = await arrancaNext()

  console.log('\n── 1–5 · la sesion «Simulador anterior» (legado = true)')
  const L1 = await recorre(true)
  control('la pagina monto el grafico con velas; lo de fuera, bloqueado y solo fuentes', L1.velas > 0 && L1.fuera.every(u => /^https:\/\/fonts\.(googleapis|gstatic)\.com\//.test(u)), `${L1.velas} velas`)
  oraculo('se ve la etiqueta «Simulador anterior · solo lectura»', /Simulador anterior · solo lectura/.test(L1.etiqueta), L1.etiqueta)
  oraculo('Play: el aviso de solo lectura y el replay NO avanza', L1.avisoPlay && L1.avanzaPlay === 0, `aviso=${L1.avisoPlay} avanza=${L1.avanzaPlay}`)
  control('la lista de avisos de la pagina se pudo vaciar (globalThis.__simAvisos)', L1.lista === true)
  oraculo('Step: el aviso y NO avanza', L1.avisoStep && L1.avanzaStep === 0, `aviso=${L1.avisoStep} avanza=${L1.avanzaStep}`)
  control('Go to → Londres se pulso', L1.goto)
  oraculo('Go to: el aviso y NO avanza', L1.avisoGoto && L1.avanzaGoto === 0, `aviso=${L1.avisoGoto} avanza=${L1.avanzaGoto}`)
  control('el dibujo se hizo en la pantalla', !!L1.dibujo)
  oraculo('el dibujo: se ve el aviso y NO se escribe session_drawings', L1.avisoDibujo && L1.escrDibujo.length === 0, L1.escrDibujo.join(' · '))
  control('el boton M5 se pulso', L1.marco)
  oraculo('otro marco: NO se escribe sim_sessions', L1.escrMarco.length === 0, L1.escrMarco.join(' · '))
  oraculo('en toda la pagina, NINGUNA escritura en Supabase (ni PATCH, ni POST, ni DELETE, ni RPC), tampoco al cargar', L1.todas.length === 0 && L1.inicial.length === 0, [...L1.inicial, ...L1.todas].join(' · '))

  console.log('\n── 6 · control: la misma sesion SIN legado (los oraculos distinguen)')
  const L0 = await recorre(false)
  control('sin legado, Play avanza y sin el aviso', L0.avanzaPlay > 0 && !L0.avisoPlay, `avanza=${L0.avanzaPlay}`)
  control('sin legado, Step avanza (sin el aviso)', L0.avanzaStep > 0 && !L0.avisoStep, `avanza=${L0.avanzaStep}`)
  control('sin legado, Go to avanza (sin el aviso)', L0.avanzaGoto > 0 && !L0.avisoGoto, `avanza=${L0.avanzaGoto}`)
  control('sin legado, el dibujo no avisa de solo lectura', !L0.avisoDibujo)
  control('sin legado, el dibujo escribe session_drawings', L0.escrDibujo.length > 0, L0.escrDibujo.join(' · '))
  control('sin legado, otro marco escribe sim_sessions', L0.escrMarco.length > 0, L0.escrMarco.join(' · '))
  control('sin legado, no se ve la etiqueta', L0.etiqueta === '')

  console.log('\n── 7 · el dashboard: la tarjeta «Simulador anterior» y su ✕')
  {
    const doble = dobleSupabase({ sesion: { legado: true, motor_version: 0, name: 'Mi practica de antes' } })
    const borrados = []
    const { b } = await abreSesion(app, { doble, ruta: '/dashboard', listo: `/Mi practica de antes/.test(document.body.innerText)`,
      api: async (u, request) => { if (u.pathname === '/api/sim/borrar') { borrados.push(request.postData); return { estado: 200, cuerpo: { ok: true, http: 200, borrada: SESION, fases: [] } } } return null } })
    abiertas.push(b)
    await espera(1500)
    const etiqueta = await b.evalua(`(()=>{const e=document.querySelector('[data-etiqueta="legado"]');return e?e.innerText:''})()`)
    oraculo('la tarjeta lleva la etiqueta «Simulador anterior»', etiqueta === 'Simulador anterior', etiqueta)
    await b.evalua(`window.confirm = () => true`)
    const pulsado = await b.evalua(`(()=>{const t=document.querySelector('[data-etiqueta="legado"]')?.closest('div')?.parentElement;const x=t&&[...t.querySelectorAll('button')].find(b=>b.innerText.trim()==='✕');if(!x)return false;x.click();return true})()`)
    control('el ✕ de la tarjeta se pulso', pulsado)
    await espera(2500)
    const sigue = await b.evalua(`/Mi practica de antes/.test(document.body.innerText)`)
    oraculo('el ✕ la borra por /api/sim/borrar (sim_borrar_legacy) y sale de la lista; ningun DELETE directo a Supabase',
      borrados.length === 1 && JSON.parse(borrados[0]).session_id === SESION && !sigue && escrituras(doble).length === 0, `${borrados.length} · sigue=${sigue} · ${escrituras(doble).join(' · ')}`)
    await captura(b, 'sa01-dashboard.png')
    b.cierra()
  }
} catch (e) { console.log(`✗ FALLO DE LA PRUEBA: ${e.stack}`); rotos++ }
sale()
