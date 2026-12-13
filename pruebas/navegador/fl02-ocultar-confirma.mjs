/**
 * FL02 · AL OCULTARSE LA PESTAÑA, SE CONFIRMA LO VISIBLE (orden 1-345: `visibilitychange` con el evento REAL del navegador).
 * PESADA: Chrome, `next dev` y PostgreSQL. SIEMPRE con el turno:
 *   revisiones-suite/con-turno node pruebas/navegador/fl02-ocultar-confirma.mjs
 * La pagina real de FL01 (v1 encendido, lib/servidor REAL + PostgreSQL desechable, 300 ms en cada /api/sim/* salvo velas).
 * Play a 60× unos 3 s y, sonando, se OCULTA la pestaña de verdad: se abre otra al frente (Target.createTarget; Chrome da
 * visibilitychange → hidden, como al cambiar de pestaña) y 50 ms despues se CONGELA la pagina (Page.setWebLifecycleState
 * frozen: sin temporizadores, como un movil que la duerme). Lo unico que puede confirmar lo visible es lo que salga en el
 * propio evento (lib/sim/v1/pantalla.js, alSalir en visibilitychange). Tras 3 s congelada, el cursor del servidor.
 * ORACULO: el cursor del servidor = el minuto visible al ocultarse, y lo pidio un avanzar que llego ≤ 300 ms tras ocultar.
 * Rojo previo: sin el listener de visibilitychange (medidas/fr07/fl02-*-ROJO.log). Codigo 0 verde, 1 rojo, 2 control roto.
 * Datos inventados.
 */
import { setTimeout as espera } from 'node:timers/promises'
import { montaPagina } from './sesion-comun.mjs'
import { arrancaNext } from './app.mjs'
import { motorV1Real, sesionDelDoble } from './motor-v1-real.mjs'

let rojos = 0, verdes = 0, rotos = 0
const oraculo = (d, ok, extra = '') => { ok ? verdes++ : rojos++; console.log(`  ${ok ? '🟢 VERDE' : '🔴 ROJO '} [FL02] ${d}${extra ? '  · ' + extra : ''}`) }
const control = (d, ok, extra = '') => { if (!ok) rotos++; console.log(`  ${ok ? '✓' : '✗ CONTROL ROTO'} ${d}${extra ? '  · ' + extra : ''}`) }
const HASTA = Date.parse('2026-03-03T10:00:00Z') / 1000
const L = 300

async function clicBoton(g, f) {
  const p = await g.E(`(()=>{const x=[...document.querySelectorAll('button')].find(b=>${f});if(!x||x.disabled)return null;const r=x.getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2}})()`)
  if (p) await g.b.clic(p.x, p.y)
  return !!p
}
const clicPlay = g => clicBoton(g, `(()=>{const all=[...document.querySelectorAll('button')];const st=all.find(t=>t.title==='Avanzar vela');return b===all[all.indexOf(st)-1]})()`)

let app = null
try {
  app = await arrancaNext({ env: { NEXT_PUBLIC_SIM_V1_PANTALLA: 'encendido' } })
  const m = await motorV1Real()
  try {
    const f0 = await m.prepara({ hasta: HASTA })
    control('la practica creada en el servidor real con el cursor el 3-mar 10:00', f0?.estado?.reloj?.cursor === HASTA)
    // cada avanzar con su hora de llegada (reloj de la prueba) y su hasta
    const avanzar = []
    const api = async (u, request) => {
      if (u.pathname === '/api/sim/comando') { try { const c = JSON.parse(request.postData || '{}'); if (c.tipo === 'avanzar') avanzar.push({ ms: Date.now(), hasta: c.hasta ?? null }) } catch {} }
      if (u.pathname.startsWith('/api/sim/') && u.pathname !== '/api/sim/velas') await espera(L)
      return m.api(u, request)
    }
    const g = await montaPagina({ app, sesion: sesionDelDoble(await m.fila()), api, velasCaidas: [2025] })
    await espera(5000 + 2 * L)
    control('la pagina monto el grafico y tomo el escritor', !!(await g.E(`!!${g.CR}?.series`)) && m.llamadas.some(l => l.ruta === '/api/sim/tomar' && l.http === 200))
    await g.E(`(window.__vis=[],document.addEventListener('visibilitychange',()=>window.__vis.push(document.visibilityState)),true)`)
    control('velocidad 60× elegida', await clicBoton(g, `b.innerText.trim()==='60×'`))
    await espera(400)
    control('Play pulsado', await clicPlay(g))
    await espera(2700)
    const antes = await g.E(`window.__algSuiteCurrentTime ?? null`)
    await espera(300)
    const sonaba = await g.E(`window.__algSuiteCurrentTime ?? null`)
    // OCULTAR de verdad y congelar
    const tOculta = Date.now()
    const t = await g.b.cdp('Target.createTarget', { url: 'about:blank' })
    await espera(50)
    await g.b.cdp('Page.setWebLifecycleState', { state: 'frozen' })
    await espera(3000)
    const cursor = (await m.fila())?.estado?.reloj?.cursor ?? null
    await g.b.cdp('Page.setWebLifecycleState', { state: 'active' })
    // oculta y sin requestAnimationFrame, lo visible no se ha movido desde que se oculto
    const visible = await g.E(`window.__algSuiteCurrentTime ?? null`)
    const vis = await g.E(`window.__vis`)
    const tras = avanzar.filter(a => a.ms >= tOculta).map(a => ({ ms: a.ms - tOculta, hasta: a.hasta }))
    console.log(`    (informativo) 300 ms antes ${antes} · sonaba ${sonaba} · visible al ocultarse ${visible} · cursor del servidor ${cursor} (faltan ${visible != null && cursor != null ? (visible - cursor) / 60 : '—'} min) · visibilidad ${JSON.stringify(vis)} · avanzar tras ocultar ${JSON.stringify(tras)} · nueva pestaña ${t?.result?.targetId ? 'si' : 'no'}`)
    control('el Play SONABA al ocultar (lo visible se movio en los 300 ms de antes); el navegador dio visibilitychange → hidden', antes != null && sonaba > antes && visible != null && visible > HASTA && Array.isArray(vis) && vis[0] === 'hidden', JSON.stringify({ antes, sonaba, visible, vis }))
    oraculo('al ocultarse (evento real, pagina congelada a los 50 ms), lo confirmado en el servidor = lo visible', cursor === visible, `visible ${visible} · cursor ${cursor}`)
    oraculo('y lo pidio un avanzar que llego ≤ 300 ms tras ocultar, con hasta = lo visible', tras.some(a => a.ms <= 300 && a.hasta === visible), JSON.stringify(tras))
    try { g.cierraPagina() } catch {}
  } finally { m.cierra() }
} catch (e) { control('la prueba corrio entera', false, e?.stack || String(e)) }
try { app?.mata() } catch {}
console.log(`\nFL02: ${verdes} verdes, ${rojos} rojos, ${rotos} controles rotos`)
process.exit(rotos ? 2 : rojos ? 1 : 0)
