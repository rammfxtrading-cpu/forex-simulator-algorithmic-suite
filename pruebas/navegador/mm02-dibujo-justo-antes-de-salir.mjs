/**
 * MM02 · UN DIBUJO TERMINADO JUSTO ANTES DE SALIR DE LA SESION SE GUARDA EN ELLA (orden 1-201 del CTO; R4j-1). En r4j (y antes)
 * un dibujo terminado menos de ~100 ms antes de saltar a otra sesion no se guardaba en ninguna y no se avisaba (mm01, paso 4,
 * «LIMITE»). Ahora, al desmontar la pagina de la sesion, sus guardados pendientes salen con el id (y la firma) de SU sesion;
 * si alguno no puede salir, se avisa y se reintenta al volver a esa sesion.
 * PESADA: Chrome, `next dev` y PostgreSQL (el motor v1 real de la practica A). SIEMPRE con el turno:
 *   revisiones-suite/con-turno --si-libre node pruebas/navegador/mm02-dibujo-justo-antes-de-salir.mjs
 * A = la practica v1 del servidor real; B = una sesion v0 del doble.
 *   1 · en B, un primer dibujo, guardado (control)
 *   2 · en B, un segundo dibujo y, sin esperar, router.push a A: el segundo acaba guardado en B (una escritura de
 *       session_drawings a B que lo lleva), sin ninguna escritura a A con dibujos de B, y SIN vaciar los de B
 *   3 · (si no pudo salir) la pantalla lo avisa — nunca en silencio
 * Se apunta todo: cada escritura (destino y los id de los dibujos que lleva), los avisos y los errores de la pagina.
 * Codigo 0 verde, 1 rojo, 2 control roto.
 */
import { setTimeout as espera } from 'node:timers/promises'
import { montaPagina } from './sesion-comun.mjs'
import { arrancaNext } from './app.mjs'
import { motorV1Real, sesionDelDoble } from './motor-v1-real.mjs'

let rojos = 0, verdes = 0, rotos = 0
const oraculo = (d, ok, extra = '') => { ok ? verdes++ : rojos++; console.log(`  ${ok ? '🟢 VERDE' : '🔴 ROJO '} [MM02] ${d}${extra ? '  · ' + extra : ''}`) }
const control = (d, ok, extra = '') => { if (!ok) rotos++; console.log(`  ${ok ? '✓' : '✗ CONTROL ROTO'} ${d}${extra ? '  · ' + extra : ''}`) }
const HASTA = Date.parse('2026-03-03T10:00:00Z') / 1000
const idsDe = data => { try { const o = JSON.parse(data); return JSON.parse(o.v || '[]').map(t => t.id) } catch { return ['(ilegible)'] } }

const m = await motorV1Real()
let app = null, g = null
const sale = () => {
  console.log(`\n${rojos} en rojo · ${verdes} en verde · ${rotos} controles rotos`)
  try { g?.cierraPagina() } catch {}
  app?.mata(); m.cierra(); process.exit(rotos ? 2 : rojos ? 1 : 0)
}
try {
  const f0 = await m.prepara({ hasta: HASTA })
  control('la practica v1 A creada en el servidor real', f0?.estado?.reloj?.cursor === HASTA)
  app = await arrancaNext({ env: { NEXT_PUBLIC_SIM_V1_PANTALLA: 'encendido' } })
  g = await montaPagina({ app, sesion: sesionDelDoble(f0), api: m.api })
  await espera(2500)
  const A = g.doble.tablas.sim_sessions[0]
  const B = { ...A, id: '5e5e5e5e-0000-4000-8000-000000000099', name: 'V0 destino', motor_version: 0, estado: null, mercado: null, creada_por_rpc: false, epoca: 0, version: 0, timeframe: 'M15' }
  g.doble.tablas.sim_sessions.push(B)
  const original = g.doble.responde, esc = []
  g.doble.responde = req => {
    if (req.url.includes('/rest/v1/session_drawings') && ['PATCH', 'POST'].includes(req.method)) {
      const u = new URL(req.url), cuerpo = req.postData ? JSON.parse(req.postData) : null
      const sid = (u.searchParams.get('session_id') ?? '').replace(/^eq\./, '') || cuerpo?.session_id
      esc.push({ t: Date.now(), metodo: req.method, destino: sid === A.id ? 'A' : sid === B.id ? 'B' : sid, ids: idsDe(cuerpo?.data) })
    }
    return original(req)
  }
  await g.E(`window.next.router.push('/session/${B.id}')`)
  await espera(4000)
  control('en B: la ruta es la de B y el grafico esta montado', (await g.E('location.pathname')) === `/session/${B.id}` && await g.E(`!!${g.CR}?.plugin`))

  // 1 · un primer dibujo en B, guardado
  const d = await g.datos()
  await g.dibuja(await g.px(d.ultima - 12 * d.iv, d.close + 0.0010), await g.px(d.ultima - 4 * d.iv, d.close - 0.0005))
  await espera(2500)
  const primero = await g.E(`(()=>{try{return JSON.parse(${g.CR}.plugin.exportLineTools()).at(-1)?.id??null}catch{return null}})()`)
  control('1 · el primer dibujo de B guardado en B', esc.some(e => e.destino === 'B' && e.ids.includes(primero)), JSON.stringify({ primero, esc }))

  // 2 · un segundo dibujo y a A sin esperar
  const q1 = await g.px(d.ultima - 20 * d.iv, d.close + 0.0015), q2 = await g.px(d.ultima - 15 * d.iv, d.close - 0.0010)
  const k = esc.length
  await g.E(`[...document.querySelectorAll('button')].find(x=>x.title==='Long / Short').click()`); await espera(200)
  await g.b.clic(q1.x, q1.y); await espera(150); await g.b.clic(q2.x, q2.y)
  const segundo = await g.E(`(()=>{try{return JSON.parse(${g.CR}.plugin.exportLineTools()).at(-1)?.id??null}catch{return null}})()`)
  control('2 · el segundo dibujo existe en el grafico de B antes del salto', !!segundo && segundo !== primero, JSON.stringify({ primero, segundo }))
  await g.E(`window.next.router.push('/session/${A.id}')`)
  await espera(5000)
  const tras = esc.slice(k)
  const avisos = await g.E('(globalThis.__simAvisos?.lista ?? []).map(a => a.texto)')
  console.log(`    (medido) escrituras de session_drawings tras el salto: ${JSON.stringify(tras)}`)
  console.log(`    (medido) avisos: ${JSON.stringify(avisos)} · errores de la pagina: ${JSON.stringify(g.b.errores.slice(-6)).slice(0, 800)}`)
  const ultimaB = [...esc].reverse().find(e => e.destino === 'B')
  oraculo('2 · el segundo dibujo (terminado justo antes de salir) acaba guardado en B', tras.some(e => e.destino === 'B' && e.ids.includes(segundo)), JSON.stringify(tras))
  oraculo('2 · ninguna escritura de session_drawings a A con dibujos de B', tras.every(e => e.destino !== 'A'), JSON.stringify(tras.filter(e => e.destino === 'A')))
  oraculo('2 · la ultima escritura de B no vacia sus dibujos (lleva el primero)', !!ultimaB && ultimaB.ids.includes(primero), JSON.stringify(ultimaB))
  // 3 · nunca en silencio: o se guardo, o hay aviso
  const guardado = tras.some(e => e.destino === 'B' && e.ids.includes(segundo))
  oraculo('3 · nunca en silencio: el segundo se guardo en B o la pantalla lo avisa', guardado || avisos.some(t => /dibujos/.test(t)), JSON.stringify({ guardado, avisos }))
} catch (e) { control('la prueba corrio entera', false, e.stack) }
sale()
