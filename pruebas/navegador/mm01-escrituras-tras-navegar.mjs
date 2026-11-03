/**
 * MM01 · TRAS NAVEGAR DE A A B SIN DESMONTAR LA PAGINA, LO QUE SE HACE EN B SE GUARDA EN B (orden 1-198 del CTO: SOLO MEDIR).
 * Lo visto en 1-197 y no arreglado: la tecla del marco vive en un useEffect(…, []) de _SessionInner.js que captura el `id`
 * de la PRIMERA carga; y saveSessionDrawings toma el sid de router.query AL PEDIRSE, con lo que haya en el grafico en ese
 * momento. Aqui se mide en Chrome si eso hace que el marco o los dibujos acaben en la sesion equivocada.
 * PESADA: Chrome, `next dev` y PostgreSQL (el motor v1 real de la practica A, motor-v1-real.mjs). SIEMPRE con el turno:
 *   revisiones-suite/con-turno --si-libre node pruebas/navegador/mm01-escrituras-tras-navegar.mjs
 * La pagina real (bandera v1 encendida; Supabase interceptado: cada escritura REST se apunta con su URL y su cuerpo).
 * A = la practica v1 del servidor real; B = una sesion v0 del doble. router.push de A a B (la pagina no se desmonta):
 *   1 · en B, el marco por TECLADO (3, 0, Enter) → el PATCH de sim_sessions debe ir a B
 *   2 · en B, el marco por la BARRA (H1) → a B (control: este usa el id del render)
 *   3 · en B, un dibujo → session_drawings de B
 *   4 · en B, un dibujo y, sin esperar al guardado (sale a los 100 ms), router.push a A → ninguna escritura de
 *       session_drawings a A con lo dibujado en B; y ese ultimo dibujo SE GUARDA EN B (orden 1-201: el «no se guarda» de
 *       r4j era de esta prueba, que solo miraba los 120 primeros caracteres de data; ahora mira los id de todos)
 * Codigo 0 verde (no hay fallo), 1 rojo (el fallo existe; se apunta a donde fue cada escritura), 2 control roto.
 */
import { setTimeout as espera } from 'node:timers/promises'
import { montaPagina } from './sesion-comun.mjs'
import { arrancaNext } from './app.mjs'
import { motorV1Real, sesionDelDoble } from './motor-v1-real.mjs'

let rojos = 0, verdes = 0, rotos = 0
const oraculo = (d, ok, extra = '') => { ok ? verdes++ : rojos++; console.log(`  ${ok ? '🟢 VERDE' : '🔴 ROJO '} [MM01] ${d}${extra ? '  · ' + extra : ''}`) }
const control = (d, ok, extra = '') => { if (!ok) rotos++; console.log(`  ${ok ? '✓' : '✗ CONTROL ROTO'} ${d}${extra ? '  · ' + extra : ''}`) }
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
  control('la practica v1 A creada en el servidor real', f0?.estado?.reloj?.cursor === HASTA)
  app = await arrancaNext({ env: { NEXT_PUBLIC_SIM_V1_PANTALLA: 'encendido' } })
  g = await montaPagina({ app, sesion: sesionDelDoble(f0), api: m.api })
  await espera(2500)
  control('la pagina real de A montada con el grafico', await g.E(`!!${g.CR}?.plugin`))
  const A = g.doble.tablas.sim_sessions[0]
  const B = { ...A, id: '5e5e5e5e-0000-4000-8000-000000000099', name: 'V0 destino', motor_version: 0, estado: null, mercado: null, creada_por_rpc: false, epoca: 0, version: 0, timeframe: 'M15' }
  g.doble.tablas.sim_sessions.push(B)

  // cada escritura REST, con su destino: el id de la URL (PATCH/DELETE) o el del cuerpo (POST)
  const original = g.doble.responde, esc = []
  g.doble.responde = req => {
    if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method) && req.url.includes('/rest/v1/')) {
      const u = new URL(req.url), tabla = u.pathname.slice(9), cuerpo = req.postData ? JSON.parse(req.postData) : null
      const destino = (u.searchParams.get('id') ?? u.searchParams.get('session_id') ?? '').replace(/^eq\./, '') || (Array.isArray(cuerpo) ? cuerpo[0] : cuerpo)?.session_id || null
      // orden 1-201: de session_drawings, los id de TODOS sus dibujos (antes se apuntaban solo los 120 primeros caracteres de
      // data y el paso 4 no veia un segundo dibujo: falso «no guardado», el R4j-1 que no existia)
      const ids = (() => { try { return JSON.parse(JSON.parse(cuerpo?.data ?? '{}').v || '[]').map(t => t.id) } catch { return ['(ilegible)'] } })()
      esc.push({ metodo: req.method, tabla, destino, cuerpo: tabla === 'session_drawings' ? { ids } : cuerpo })
    }
    return original(req)
  }
  const a = id => id === A.id ? 'A' : id === B.id ? 'B' : id
  const desde = k => esc.slice(k).map(e => ({ ...e, destino: a(e.destino) }))

  // a B con el router real (la pagina no se desmonta)
  await g.E(`window.next.router.push('/session/${B.id}')`)
  await espera(4000)
  const enB = await g.E('({ ruta: location.pathname, texto: document.body.innerText.slice(0, 300) })')
  control('en B: la ruta es la de B y se ve «V0 destino»', enB?.ruta === `/session/${B.id}` && /V0 destino/.test(enB?.texto ?? ''), JSON.stringify(enB).slice(0, 200))
  control('en B: el grafico de B esta montado', await g.E(`!!${g.CR}?.plugin`))

  // 1 · el marco por teclado
  let k = esc.length
  await g.E(`for (const key of ['3','0','Enter']) window.dispatchEvent(new KeyboardEvent('keydown', { key }))`)
  await espera(2000)
  const tecla = desde(k).filter(e => e.tabla === 'sim_sessions' && e.metodo === 'PATCH')
  control('1 · la tecla produce un PATCH de sim_sessions con timeframe M30', tecla.some(e => e.cuerpo?.timeframe === 'M30'), JSON.stringify(desde(k)))
  oraculo('1 · el marco por TECLADO en B se guarda en B', tecla.length > 0 && tecla.every(e => e.destino === 'B'), JSON.stringify(tecla))

  // 2 · el marco por la barra
  k = esc.length
  control('2 · clic en H1 de la barra', await g.boton('H1'))
  await espera(2000)
  const barra = desde(k).filter(e => e.tabla === 'sim_sessions' && e.metodo === 'PATCH')
  oraculo('2 · el marco por la BARRA en B se guarda en B (control: id del render)', barra.length > 0 && barra.every(e => e.destino === 'B'), JSON.stringify(barra))

  // 3 · un dibujo en B
  const d = await g.datos()
  const p1 = await g.px(d.ultima - 12 * d.iv, d.close + 0.0010), p2 = await g.px(d.ultima - 4 * d.iv, d.close - 0.0005)
  k = esc.length
  control('3 · el dibujo «Long / Short» esta en el grafico de B', !!(await g.dibuja(p1, p2)))
  await espera(2500)
  const dibB = desde(k).filter(e => e.tabla === 'session_drawings')
  oraculo('3 · el dibujo hecho en B se guarda en B', dibB.length > 0 && dibB.every(e => e.destino === 'B'), JSON.stringify(dibB))

  // 4 · un dibujo en B y a A sin esperar al guardado
  const q1 = await g.px(d.ultima - 20 * d.iv, d.close + 0.0015), q2 = await g.px(d.ultima - 15 * d.iv, d.close - 0.0010)
  k = esc.length
  await g.E(`[...document.querySelectorAll('button')].find(x=>x.title==='Long / Short').click()`); await espera(200)
  await g.b.clic(q1.x, q1.y); await espera(150); await g.b.clic(q2.x, q2.y)
  const ultimo = await g.E(`(()=>{try{return JSON.parse(${g.CR}.plugin.exportLineTools()).at(-1)?.id??null}catch{return null}})()`)
  await g.E(`window.next.router.push('/session/${A.id}')`)
  await espera(4000)
  const enA = await g.E('location.pathname')
  control('4 · la ruta vuelve a ser la de A', enA === `/session/${A.id}`, enA)
  const carrera = desde(k).filter(e => e.tabla === 'session_drawings')
  console.log(`    (medido) 4 · escrituras de session_drawings tras dibujar en B y saltar a A: ${JSON.stringify(carrera)}`)
  oraculo('4 · ninguna escritura de session_drawings a A con lo dibujado en B (el guardado sale tras el salto)', carrera.every(e => e.destino !== 'A'), JSON.stringify(carrera.filter(e => e.destino === 'A')))
  // orden 1-199: lo dibujado en B justo antes de salir, nunca en silencio: o se guarda en B o la pantalla lo avisa
  const enB4 = carrera.some(e => e.destino === 'B' && ultimo && e.cuerpo?.ids?.includes(ultimo))
  const avisado = /era de otra sesión/.test(await g.E('document.body.innerText'))
  control('4 · el ultimo dibujo de B tiene id', !!ultimo, String(ultimo))
  // orden 1-201: con los id completos (control positivo: el primer dibujo se ve en las escrituras del paso 3)
  control('4 · control positivo: el detector de id ve el dibujo del paso 3 en sus escrituras', dibB.some(e => e.cuerpo?.ids?.length > 0), JSON.stringify(dibB.map(e => e.cuerpo?.ids)))
  oraculo('4 · lo dibujado en B justo antes de salir se guarda en B (o, si no, se avisa: nunca en silencio)', enB4 || avisado, JSON.stringify({ ultimo, enB4, avisado }))
  console.log(`    (informativo) todas las escrituras REST desde la llegada a B: ${JSON.stringify(esc.map(e => ({ ...e, destino: a(e.destino) })))}`.slice(0, 3000))
} catch (e) { control('la prueba corrio entera', false, e.stack) }
sale()
