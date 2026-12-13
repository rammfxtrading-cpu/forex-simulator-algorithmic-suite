/**
 * FL01 · LA FLUIDEZ DEL PLAY: V1 CONTRA V0 (PRODUCCION), CON LA RED LENTA (orden 1-333 y su addenda de las 14:08; FR-07)
 * PESADA: Chrome, `next dev` y PostgreSQL. SIEMPRE con el turno:
 *   revisiones-suite/con-turno node pruebas/navegador/fl01-fluidez-play.mjs [latencias ms, p. ej. 300,2000]
 * La pagina real (sesion-comun.mjs: nada sale de la maquina), practica EUR/USD M15 con el cursor el 3-mar-2026 10:00 UTC.
 *   v0 · la bandera v1 apagada: el Play de produccion (lib/replayEngine.js, local); latApi = la latencia (sus /api/*)
 *   v1 · la bandera v1 encendida y /api/sim/* en lib/servidor REAL + PostgreSQL desechable (motor-v1-real.mjs), con la
 *        latencia en cada /api/sim/* salvo /api/sim/velas (la carga del grafico no es lo que se mide)
 * Por velocidad (1×, 15×, 60× e ∞) y por latencia: clic de verdad en Play, 8 s, clic en Pausa, y se mira despues.
 * Lo que se mide, en la pagina (requestAnimationFrame; un «pintado» es un fotograma en que cambia el grafico: la ultima vela
 * o el reloj del replay):
 *   primer   ms del clic en Play al primer pintado
 *   pausa    ms del clic en Pausa al ultimo pintado que llega despues (0: se para en el acto), y cuantos llegan despues
 *   p50/p95/max  ms entre pintados mientras suena, contando el hueco del clic en Play al primero
 *   min/s    minutos de mercado por segundo en toda la ventana Play→Pausa (el reloj del replay)
 * ORACULOS (el requisito de Ramon, orden 1-333: con v1 y la red lenta, la animacion IGUAL que v0): por velocidad y latencia,
 *   v1 MAX entre pintados ≤ max(1,5 × v0 max, v0 max + 50 ms) (el maximo: un solo paron de 4 s entre muchos pintados rapidos
 *   no sube el p95 —el verde falso de la primera linea base, orden 1-333—) · v1 min/s ≥ 0,9 × v0 min/s ·
 *   v1 pausa ≤ v0 pausa + 100 ms · v1 primer ≤ v0 primer + 100 ms
 * Contra 255272a (el v1 de hoy) sale en ROJO, codigo 1: es la linea base de FR-07. Codigo 0 verde, 1 rojo, 2 control roto.
 * Datos inventados.
 */
import { setTimeout as espera } from 'node:timers/promises'
import { montaPagina } from './sesion-comun.mjs'
import { arrancaNext } from './app.mjs'
import { motorV1Real, sesionDelDoble } from './motor-v1-real.mjs'

let rojos = 0, verdes = 0, rotos = 0
const oraculo = (d, ok, extra = '') => { ok ? verdes++ : rojos++; console.log(`  ${ok ? '🟢 VERDE' : '🔴 ROJO '} [FL01] ${d}${extra ? '  · ' + extra : ''}`) }
const control = (d, ok, extra = '') => { if (!ok) rotos++; console.log(`  ${ok ? '✓' : '✗ CONTROL ROTO'} ${d}${extra ? '  · ' + extra : ''}`) }

const HASTA = Date.parse('2026-03-03T10:00:00Z') / 1000
const LATENCIAS = (process.argv[2] ?? '300,2000').split(',').map(Number)
const VELOCIDADES = ['1×', '15×', '60×', '∞']
const SUENA_MS = 8000

// el muestreador de la pagina: un evento por fotograma en que cambia lo pintado; y la hora de cada clic (fase de captura)
const MUESTREADOR = `(()=>{if(window.__fl)return true;const fl=window.__fl={ev:[],clics:[],sig:null};
document.addEventListener('pointerdown',()=>fl.clics.push(performance.now()),true);
const lee=()=>{const d=window.__algSuiteSeriesData,n=window.__algSuiteRealDataLen;const u=d&&n?d[n-1]:null;return [window.__algSuiteCurrentTime??null,n??null,u?u.time:null,u?u.close:null,u?u.high:null,u?u.low:null]};
(function bucle(){const v=lee(),s=JSON.stringify(v);if(s!==fl.sig){fl.sig=s;fl.ev.push([performance.now(),v[0],v[2]])}requestAnimationFrame(bucle)})();return true})()`

const pct = (xs, p) => { if (!xs.length) return null; const s = [...xs].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor(p * (s.length - 1) + 0.5))] }
const r0 = x => (x == null ? null : Math.round(x))

async function clicBoton(g, f) {
  const p = await g.E(`(()=>{const x=[...document.querySelectorAll('button')].find(b=>${f});if(!x||x.disabled)return null;const r=x.getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2}})()`)
  if (p) await g.b.clic(p.x, p.y)
  return !!p
}
const clicPlay = g => clicBoton(g, `(()=>{const all=[...document.querySelectorAll('button')];const st=all.find(t=>t.title==='Avanzar vela');return b===all[all.indexOf(st)-1]})()`)

// una velocidad: Play, SUENA_MS, Pausa, y `tras` ms mirando
async function mide(g, vel, tras) {
  control(`velocidad ${vel} elegida`, await clicBoton(g, `b.innerText.trim()===${JSON.stringify(vel)}`))
  await espera(400)
  // el reloj de partida: el del grafico justo antes del Play (el ultimo pintado)
  const r0reloj = await g.E(`window.__algSuiteCurrentTime ?? null`)
  await g.E(`(window.__fl.ev=[],window.__fl.clics=[],true)`)
  control(`Play pulsado (${vel})`, await clicPlay(g))
  await espera(SUENA_MS)
  control(`Pausa pulsada (${vel})`, await clicPlay(g))
  await espera(tras)
  const { ev, clics } = await g.E(`({ev:window.__fl.ev,clics:window.__fl.clics})`)
  const [tPlay, tPausa] = [clics[0], clics.at(-1)]
  if (clics.length < 2) return { vel, roto: `clics ${clics.length}` }
  const sonando = ev.filter(e => e[0] > tPlay && e[0] <= tPausa)
  const despues = ev.filter(e => e[0] > tPausa)
  // entre pintados, CONTANDO el hueco del clic al primero (sin el, un v1 que espera 4 s y luego anima una rafaga sale «fluido»)
  const marcas = [tPlay, ...sonando.map(e => e[0])]
  const iv = marcas.slice(1).map((t, i) => t - marcas[i])
  // minutos de mercado por segundo en TODA la ventana del clic en Play al clic en Pausa (no solo en las rafagas)
  const relojFin = [...sonando].reverse().find(e => e[1] != null)?.[1] ?? null
  // sin reloj de partida (aun no puesto antes del primer Play), desde el primer pintado con reloj (y su hora)
  const primerReloj = sonando.find(e => e[1] != null)
  const minS = r0reloj != null && relojFin != null ? (relojFin - r0reloj) / 60 / ((tPausa - tPlay) / 1000)
    : primerReloj && relojFin != null && primerReloj[0] < tPausa - 500 ? (relojFin - primerReloj[1]) / 60 / ((tPausa - primerReloj[0]) / 1000) : (r0reloj != null ? 0 : null)
  return {
    vel, pintados: sonando.length,
    primer: sonando.length ? r0(sonando[0][0] - tPlay) : null,
    p50: r0(pct(iv, 0.5)), p95: r0(pct(iv, 0.95)), max: r0(iv.length ? Math.max(...iv) : null),
    minS: minS == null ? null : Math.round(minS * 100) / 100,
    pausa: despues.length ? r0(despues.at(-1)[0] - tPausa) : 0, trasPausa: despues.length,
  }
}

// confirmado (opcional, v1): async () => el cursor que tiene el servidor. ORDEN 1-335: tras cada pausa, lo confirmado (por
// detras, segundo_plano) llega al minuto visible
async function caso(nombre, g, L, confirmado = null) {
  await g.E(MUESTREADOR)
  const fila = []
  for (const vel of VELOCIDADES) {
    const m = await mide(g, vel, nombre === 'v1' ? Math.max(4000, 3 * L + 2000) : 3000)
    if (confirmado) {
      // lo visible es el reloj del replay; se espera a que lo confirmado lo alcance (hasta 3 cadencias + 2 viajes)
      const visible = await g.E('window.__algSuiteCurrentTime ?? null')
      let c = await confirmado()
      for (let t = Date.now(); Date.now() - t < 6000 + 4 * L && (c == null || c < visible); await espera(250)) c = await confirmado()
      m.confirmadoAlcanza = visible != null && c === visible
      m.atras = visible != null && c != null ? (visible - c) / 60 : null
    }
    console.log(`    ${nombre} · ${L} ms · ${JSON.stringify(m)}`)
    fila.push(m)
  }
  return fila
}

const res = {}
let app0 = null, app1 = null
try {
  app0 = await arrancaNext()
  for (const L of LATENCIAS) {
    const g = await montaPagina({ app: app0, sesion: { last_timestamp: HASTA }, latApi: L })
    await espera(4000)
    control(`v0 · ${L} ms · la pagina monto el grafico`, !!(await g.E(`!!${g.CR}?.series`)))
    res[`v0|${L}`] = await caso('v0', g, L)
    try { g.cierraPagina() } catch {}
  }
  app0.mata(); app0 = null

  app1 = await arrancaNext({ env: { NEXT_PUBLIC_SIM_V1_PANTALLA: 'encendido' } })
  for (const L of LATENCIAS) {
    const m = await motorV1Real()
    try {
      const f0 = await m.prepara({ hasta: HASTA })
      control(`v1 · ${L} ms · la practica creada en el servidor real con el cursor el 3-mar 10:00`, f0?.estado?.reloj?.cursor === HASTA)
      const api = async (u, request) => { if (u.pathname.startsWith('/api/sim/') && u.pathname !== '/api/sim/velas') await espera(L); return m.api(u, request) }
      const g = await montaPagina({ app: app1, sesion: sesionDelDoble(await m.fila()), api, velasCaidas: [2025] })
      await espera(5000 + 2 * L)
      control(`v1 · ${L} ms · la pagina monto el grafico y tomo el escritor`, !!(await g.E(`!!${g.CR}?.series`)) && m.llamadas.some(l => l.ruta === '/api/sim/tomar' && l.http === 200))
      res[`v1|${L}`] = await caso('v1', g, L, async () => (await m.fila())?.estado?.reloj?.cursor ?? null)
      const motivos = m.llamadas.filter(l => l.ruta === '/api/sim/comando').map(l => l.tipo)
      for (const x of res[`v1|${L}`]) oraculo(`${x.vel} · ${L} ms · tras la pausa, lo confirmado (segundo_plano, por detras) llega al minuto visible`, x.confirmadoAlcanza === true, `faltan ${x.atras} min`)
      const avisos = await g.E(`[...document.querySelectorAll('div')].filter(x=>/No se ha podido|otra pestaña|tardando|PENDIENTE-RAMON|corregido|no confirma|Hemos vuelto|Sin conexión/.test(x.innerText||'')&&x.children.length===0).map(x=>x.innerText.slice(0,80))`)
      console.log(`    (informativo) v1 · ${L} ms · avisos en pantalla: ${JSON.stringify(avisos)} · /api/sim/comando: ${m.llamadas.filter(l => l.ruta === '/api/sim/comando').length} · estado: ${m.llamadas.filter(l => l.ruta === '/api/sim/estado').length} · trozos: ${m.llamadas.filter(l => l.ruta === '/api/sim/trozos').length}`)
      oraculo(`${L} ms · v1 sin ningun aviso en pantalla (ni «No se ha podido…», ni divergencia, ni G1)`, avisos.length === 0, JSON.stringify(avisos))
      try { g.cierraPagina() } catch {}
    } finally { m.cierra() }
  }

  console.log('\n  TABLA (ms; min/s = minutos de mercado por segundo)')
  console.log('  motor | latencia | vel | primer | p50 | p95 | max | min/s | pausa | tras la pausa')
  for (const [k, fila] of Object.entries(res)) for (const m of fila) { const [mo, L] = k.split('|'); console.log(`  ${mo} | ${L} | ${m.vel} | ${m.primer} | ${m.p50} | ${m.p95} | ${m.max} | ${m.minS} | ${m.pausa} | ${m.trasPausa}`) }
  console.log('')
  for (const L of LATENCIAS) for (let i = 0; i < VELOCIDADES.length; i++) {
    const a = res[`v0|${L}`]?.[i], b = res[`v1|${L}`]?.[i]
    if (!a || !b || a.roto || b.roto || a.max == null) { control(`${VELOCIDADES[i]} · ${L} ms · medidas completas`, false, JSON.stringify({ a, b })); continue }
    const v = VELOCIDADES[i]
    oraculo(`${v} · ${L} ms · entre pintados, v1 como v0 (el hueco MAXIMO)`, b.max != null && b.max <= Math.max(1.5 * a.max, a.max + 50), `v0 ${a.max} · v1 ${b.max} (p95 v0 ${a.p95} · v1 ${b.p95})`)
    oraculo(`${v} · ${L} ms · minutos por segundo, v1 como v0`, b.minS != null && a.minS != null && b.minS >= 0.9 * a.minS, `v0 ${a.minS} · v1 ${b.minS}`)
    oraculo(`${v} · ${L} ms · la pausa, v1 como v0`, b.pausa <= a.pausa + 100, `v0 ${a.pausa} ms · v1 ${b.pausa} ms (${b.trasPausa} pintados tras la pausa)`)
    oraculo(`${v} · ${L} ms · el primer pintado tras Play, v1 como v0`, b.primer != null && b.primer <= a.primer + 100, `v0 ${a.primer} · v1 ${b.primer}`)
  }
} catch (e) { control('la prueba corrio entera', false, e?.stack || String(e)) }
try { app0?.mata() } catch {}
try { app1?.mata() } catch {}
console.log(`\nFL01: ${verdes} verdes, ${rojos} rojos, ${rotos} controles rotos`)
process.exit(rotos ? 2 : rojos ? 1 : 0)
