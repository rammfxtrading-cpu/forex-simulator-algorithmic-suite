/**
 * V1A03 · UN GUARDADO PENDIENTE DE DIBUJOS DE UNA SESION V1 SE FIRMA CON ESA SESION AUNQUE SE NAVEGUE A UNA V0 (orden 1-197 del
 * CTO; PSIMM8-01 de Astra, su caso de navegador). En r4h la firma salia de la sesion CARGADA (sessionRef): con el PATCH de los
 * dibujos de A (v1) retenido, el router pasa a B (v0); al soltarlo, el INSERT de A salia con etapa1-1 y sql/sim-008 lo
 * rechazaba (dibujo perdido). La prueba de nodo de la familia entera: pruebas/psimm8-firma-de-la-sesion.mjs.
 * PESADA: Chrome, `next dev` y PostgreSQL. SIEMPRE con el turno:
 *   revisiones-suite/con-turno --si-libre node pruebas/navegador/v1a03-firma-guardado-pendiente.mjs
 * La pagina real (NEXT_PUBLIC_SIM_V1_PANTALLA=encendido; Supabase interceptado; /api/sim/* con lib/servidor REAL contra un
 * PostgreSQL desechable, motor-v1-real.mjs). Las escrituras de session_drawings van a ESA base, como el alumno y con las
 * cabeceras que mando la pagina, con sim-008 aplicada (motor-v1-hijo.mjs, dibujoReal):
 *   1 · un dibujo en la practica v1 A; el primer PATCH de session_drawings se retiene (sale con v1/1)
 *   2 · router.push a una sesion v0 B (la ruta cambia y se ve «V0 destino»)
 *   3 · se suelta el PATCH: TODAS las escrituras de A salen con x-sim-cliente v1/1, ninguna rechazada por la base
 *   4 · el dibujo de A queda guardado en PostgreSQL
 * Contra r4h (2f6f6fd) sale en ROJO (codigo 1). Codigo 0 verde, 1 rojo, 2 control roto.
 */
import { setTimeout as espera } from 'node:timers/promises'
import { montaPagina } from './sesion-comun.mjs'
import { arrancaNext } from './app.mjs'
import { motorV1Real, sesionDelDoble } from './motor-v1-real.mjs'

let rojos = 0, verdes = 0, rotos = 0
const oraculo = (d, ok, extra = '') => { ok ? verdes++ : rojos++; console.log(`  ${ok ? '🟢 VERDE' : '🔴 ROJO '} [V1A03] ${d}${extra ? '  · ' + extra : ''}`) }
const control = (d, ok, extra = '') => { if (!ok) rotos++; console.log(`  ${ok ? '✓' : '✗ CONTROL ROTO'} ${d}${extra ? '  · ' + extra : ''}`) }
const HASTA = Date.parse('2026-03-03T10:00:00Z') / 1000
const xsim = h => Object.entries(h ?? {}).find(([k]) => k.toLowerCase() === 'x-sim-cliente')?.[1] ?? null

const m = await motorV1Real()
let app = null, g = null, suelta = null
const sale = () => {
  console.log(`\n${rojos} en rojo · ${verdes} en verde · ${rotos} controles rotos`)
  try { suelta?.() } catch {}
  try { g?.cierraPagina() } catch {}
  app?.mata(); m.cierra(); process.exit(rotos ? 2 : rojos ? 1 : 0)
}
try {
  const f0 = await m.prepara({ hasta: HASTA })
  control('la practica v1 creada en el servidor real', f0?.estado?.reloj?.cursor === HASTA)
  app = await arrancaNext({ env: { NEXT_PUBLIC_SIM_V1_PANTALLA: 'encendido' } })
  g = await montaPagina({ app, sesion: sesionDelDoble(f0), api: m.api })
  await espera(2500)
  control('la pagina real montada con el grafico', await g.E(`!!${g.CR}?.plugin`))
  const A = g.doble.tablas.sim_sessions[0]
  const B = { ...A, id: '5e5e5e5e-0000-4000-8000-000000000099', name: 'V0 destino', motor_version: 0, estado: null, mercado: null, creada_por_rpc: false, epoca: 0, version: 0 }
  g.doble.tablas.sim_sessions.push(B)
  control('A es v1 y B es v0', A.motor_version === 1 && B.motor_version === 0)

  // las escrituras de session_drawings: a la base real (sim-008) con sus cabeceras; la primera PATCH, retenida
  const original = g.doble.responde, envios = []
  let retenida = false
  g.doble.responde = async req => {
    if (!(req.url.includes('/rest/v1/session_drawings') && ['PATCH', 'POST'].includes(req.method))) return original(req)
    const u = new URL(req.url), body = JSON.parse(req.postData)
    const sid = req.method === 'POST' ? body.session_id : u.searchParams.get('session_id')?.replace(/^eq\./, '')
    const e = { metodo: req.method, sid, x: xsim(req.headers) }
    envios.push(e)
    // orden 1-226 (r4m): se retiene la PRIMERA escritura, sea PATCH o POST (con la rev del servidor, sin fila la pagina ya sabe que
    // no hay fila y su primera escritura es el alta); y el filtro rev=eq.<n> pasa a la base
    if (!retenida) { retenida = true; await new Promise(r => { suelta = r }) }
    const r = await m.dibujoReal({ metodo: req.method, body, sid, pair: (u.searchParams.get('pair') ?? '').replace(/^eq\./, '') || body.pair, cab: e.x, rev: u.searchParams.get('rev')?.replace(/^eq\./, '') ?? null })
    e.http = r.estado; e.error = r.estado >= 400 ? r.cuerpo?.message ?? r.cuerpo : null
    return r
  }

  // 1 · un dibujo en A; su primer PATCH, retenido
  const d = await g.datos()
  const dib = await g.dibuja(await g.px(d.ultima - 12 * d.iv, d.close + 0.0010), await g.px(d.ultima - 4 * d.iv, d.close - 0.0005))
  control('1 · el dibujo «Long / Short» esta en el grafico de A', !!dib, JSON.stringify(dib))
  for (let k = 0; k < 50 && !suelta; k++) await espera(100)
  control('1 · la primera escritura de los dibujos de A, retenida', !!suelta && envios[0]?.sid === A.id, JSON.stringify(envios))

  // 2 · a la v0 B con el router real
  control('2 · el router de Next en la pagina', await g.E('!!window.next?.router'))
  await g.E(`window.next.router.push('/session/${B.id}')`)
  await espera(4000)
  const destino = await g.E('({ ruta: location.pathname, texto: document.body.innerText.slice(0, 400) })')
  control('2 · la ruta es la de B y se ve «V0 destino»', destino?.ruta === `/session/${B.id}` && /V0 destino/.test(destino?.texto ?? ''), JSON.stringify(destino))

  // 3 · se suelta
  suelta(); suelta = null
  await espera(4000)
  const deA = envios.filter(e => e.sid === A.id)
  console.log(`    (medido) escrituras de session_drawings: ${JSON.stringify(envios)}`)
  oraculo('3 · TODAS las escrituras de session_drawings de A (la retenida y lo que siga) con x-sim-cliente v1/1', deA.length >= 1 && deA.every(e => e.x === 'v1/1'), JSON.stringify(deA))
  oraculo('3 · ninguna rechazada por la base (sim-008: «no viene de su pantalla»)', deA.length >= 1 && deA.every(e => e.http === 200), JSON.stringify(deA.filter(e => e.http !== 200)))

  // 4 · en la base
  const enPG = await m.leeDibujos()
  oraculo('4 · el dibujo de A esta guardado en PostgreSQL', enPG.some(r => r.session_id === A.id), JSON.stringify(enPG))
  control('la pagina no ha pedido nada fuera de la maquina salvo la fuente de Google (bloqueada)', g.fuera.every(u => u.startsWith('https://fonts.googleapis.com/')), JSON.stringify(g.fuera))
} catch (e) { control('la prueba corrio entera', false, e.stack) }
sale()
