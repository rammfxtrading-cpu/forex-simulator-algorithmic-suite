/**
 * V1L01 · EL PLAY LOCAL A ∞ DURANTE 10 MINUTOS DE RELOJ, CON 300 ms Y CON 2 s DE RED, SIN AUTOPAUSA (orden 1-335 del CTO: «G1
 * no debe alcanzarse a ninguna velocidad, ∞ incluida: demuestralo con una prueba»). LARGA (no va en la tanda: minutos de CPU).
 *   revisiones-suite/con-turno sh <corre-una.sh> pruebas/largas/v1l01-play-local-diez-minutos.mjs 1500
 * RELOJ SIMULADO: setTimeout, setInterval, Date.now y performance.now son de la prueba; el tiempo avanza de temporizador en
 * temporizador (10 minutos de reloj en lo que tarde la CPU). Lo REAL: la pantalla v1 (lib/sim/v1/pantalla.js creaPantallaV1:
 * el Play local con el bucle de v0 de lib/replayEngine.js, la confirmacion por detras cada 2 s, el provisional, D1 y G1), el
 * cliente (cola, relectura, 429), el motor local (lib/sim/v1/motor-ops.mjs, en proceso: el mismo codigo que el Worker) y el
 * servidor (lib/servidor: comando, estado, tomar, trozos, el calculo). DOBLE: la RPC sim_comando (en memoria: CAS de version,
 * recibo idempotente y las reglas de sim-012 —2.400 minutos y 1 s— sobre el reloj simulado) y la red: cada peticion tarda la
 * latencia L y, un avanzar, ademas su calculo en el servidor MODELADO con la medida de la etapa 3 (1,2 ms por minuto de
 * mercado con 9 pares: 2026-10-22-sim-paso-motor-v1-decision.md). La sesion tiene SOLO EURUSD (la CPU de la prueba); el coste
 * del calculo de los 9 pares entra por el modelo. Mercado inventado (un paseo al azar con semilla). Sin red, sin base.
 * ORACULOS, por latencia: el Play suena los 10 minutos sin pararse (ni G1 ni el fin de datos); ninguna divergencia (D1);
 * con 300 ms, lo confirmado va acotado por detras (≤ 3.000 minutos) y al pausar alcanza lo visible en ≤ 10 s. INFORMATIVO (no
 * es oraculo): lo que se queda atras con 2 s y lo que tarda en alcanzar lo visible al pausar.
 */
// ── el reloj simulado (antes de importar nada que lo use) ────────────────────
const realSetImmediate = setImmediate
let vt = 0, nid = 0, colas = []
const BASE_MS = Date.parse('2026-12-12T10:00:00Z')
const nuevo = (fn, ms, every, args) => { const id = ++nid; colas.push({ id, at: vt + Math.max(0, Number(ms) || 0), fn, every, args }); return { id, unref() { return this }, ref() { return this }, hasRef: () => false, [Symbol.toPrimitive]: () => id } }
globalThis.setTimeout = (fn, ms, ...a) => nuevo(fn, ms, null, a)
globalThis.setInterval = (fn, ms, ...a) => nuevo(fn, ms, Math.max(1, Number(ms) || 1), a)
globalThis.clearTimeout = globalThis.clearInterval = h => { const id = typeof h === 'object' ? h?.id : h; colas = colas.filter(x => x.id !== id) }
const realNow = Date.now
Date.now = () => BASE_MS + vt
Object.defineProperty(globalThis.performance, 'now', { value: () => vt, configurable: true, writable: true })
async function corre(hasta, cada = null) {
  let proximo = cada ? vt + cada.ms : Infinity
  for (;;) {
    for (let i = 0; i < 3; i++) await new Promise(r => realSetImmediate(r))
    colas.sort((a, b) => a.at - b.at || a.id - b.id)
    const x = colas[0]
    const sig = Math.min(x ? x.at : Infinity, proximo, hasta)
    if (sig === proximo && proximo <= hasta) { vt = proximo; proximo += cada.ms; await cada.fn(); continue }
    if (!x || x.at > hasta) { vt = hasta; return }
    vt = x.at
    if (x.every) x.at += x.every; else colas.shift()
    try { await x.fn(...(x.args || [])) } catch (e) { console.log('  (temporizador) ' + (e?.stack || e)) }
  }
}
const vsleep = ms => new Promise(r => globalThis.setTimeout(r, ms))

import { anclados } from '../mercado-ancla.mjs'
const { titulo, ver, oraculo, fin, importa } = await import('../lib.mjs')
const P = await importa('lib/mercado/publicador-v1.mjs'), PV = await importa('lib/mercado/publica-v1.mjs')
const { minutoCerrado } = await importa('lib/mercado/calidad.mjs')
const ME = await importa('lib/servidor/mercado.mjs'), CO = await importa('lib/servidor/comando.mjs'), ES = await importa('lib/servidor/estado.mjs')
const TO = await importa('lib/servidor/tomar.mjs'), TZ = await importa('lib/servidor/trozos.mjs')
const CA = await importa('lib/motor/cartera.mjs'), { COSTES_1 } = await importa('lib/motor/costes.mjs')
const PA = await importa('lib/sim/v1/pantalla.js'), OPS = await importa('lib/sim/v1/motor-ops.mjs')
const RE = (await importa('lib/replayEngine.js')).default
const { cerrojoEnMemoria } = await import('../cerrojo-falso.mjs')
const tx = x => JSON.stringify(x)
// pruebas/entorno.mjs (lo carga lib.mjs) deja un requestAnimationFrame que no llama nunca: aqui, uno sobre el reloj simulado
// (cada 16 ms, como el respaldo de lib/replayEngine.js), para que el bucle de v0 avance
globalThis.requestAnimationFrame = cb => globalThis.setTimeout(() => cb(globalThis.performance.now()), 16)
globalThis.cancelAnimationFrame = h => globalThis.clearTimeout(h)

const D = d => Date.parse(d + 'T00:00:00Z') / 1000
const M0 = D('2025-01-06'), FIN = D('2025-12-20')
const C_MS = 1.2           // ms de calculo del servidor por minuto de mercado (9 pares; medido en la etapa 3)
const SEGUNDOS = 600       // 10 minutos de reloj
const AL = '00000000-0000-4000-8000-000000000001', SID = '00000000-0000-4000-8000-000000000101'
function azar(s) { let a = s >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296 } }
const r = azar(20261212)
const velas = []
for (let t = M0, p = 1.1; t < FIN; t += 60) {
  if (minutoCerrado(t)) continue
  const o = p, c = Number((o + (r() - 0.5) * 0.0004).toFixed(5)), h = Number((Math.max(o, c) + r() * 0.0002).toFixed(5)), l = Number((Math.min(o, c) - r() * 0.0002).toFixed(5))
  velas.push({ time: t, open: Number(o.toFixed(5)), high: h, low: l, close: c, volume: 1 }); p = c
}
const t0 = realNow()
const almacen = (() => { const o = new Map(); return { async lee(k) { return o.has(k) ? Buffer.from(o.get(k)) : null }, async sube(k, b, { upsert = false } = {}) { if (!upsert && o.has(k)) return 'existe'; o.set(k, Buffer.from(b)); return 'ok' }, async borra(k) { o.delete(k); return 'ok' }, async lista() { return [...o.keys()] } } })()
await PV.publica({ cerrojo: cerrojoEnMemoria(), almacen, planes: anclados([P.planificaPar({ par: 'EURUSD', velas, texto: '', anterior: null, diasAceptados: new Map() })], '2025-12-31'), dueno: 'mercado-v1-publica', ahora: '2026-10-14T09:00:00.000Z' })
const fijados = (await ME.manifiestosVigentes(almacen, ['EURUSD'])).fijados
console.log(`  mercado: ${velas.length} velas M1 de EURUSD publicadas (${((realNow() - t0) / 1000).toFixed(1)} s)`)

async function caso(L) {
  titulo(`∞ durante ${SEGUNDOS / 60} minutos de reloj con ${L} ms de red`)
  vt = 0; colas = []
  const estado0 = CA.crea({ pares: ['EURUSD'], costes: COSTES_1, capital: '100000', mercado: fijados })
  const fila = { id: SID, user_id: AL, motor_version: 1, version: 1, epoca: 1, terminal: null, legado: false, escritor: null, date_from: '2025-01-06', estado: JSON.parse(CA.serializa(estado0)) }
  const recibos = new Map()
  let spDesde = -Infinity, comandos = 0, r429 = 0
  const rpc = async (nombre, a) => {
    if (nombre === 'sim_tomar_escritor') return { data: { ok: true, http: 200, testigo: 'a'.repeat(64), hasta: new Date(Date.now() + 60000).toISOString() } }
    if (nombre !== 'sim_comando') return { data: { ok: false, http: 500, motivo: 'sin_doble' } }
    const rep = recibos.get(a.p_command_id)
    if (rep) return { data: { ok: true, http: 200, recibo: rep, repetido: true, version: fila.version } }
    if (Number(a.p_version_esperada) !== fila.version) return { data: { ok: false, http: 409, motivo: 'conflicto', version: fila.version } }
    const sobre = JSON.parse(a.p_sobre)
    if (a.p_tipo === 'avanzar' && sobre.payload?.motivo === 'segundo_plano') {
      const mins = a.p_resultado?.resumen?.minutos
      if (typeof mins !== 'number' || mins < 0 || mins > 2400) return { data: { ok: false, http: 422, motivo: 'avance_demasiado_grande' } }
      if (Date.now() < spDesde + 1000) { r429++; return { data: { ok: false, http: 429, motivo: 'demasiados_segundo_plano', reintentar_en_ms: Math.max(1, Math.ceil(spDesde + 1000 - Date.now())) } } }
      spDesde = Date.now()
    }
    const partida = fila.version
    if (JSON.stringify(a.p_resultado.estado) !== JSON.stringify(fila.estado)) { fila.estado = a.p_resultado.estado; fila.version++ }
    const recibo = { command_id: a.p_command_id, version_partida: partida, version_resultante: fila.version, resultado: a.p_resultado.resultado, motivo: a.p_resultado.motivo ?? null, resumen: a.p_resultado.resumen }
    recibos.set(a.p_command_id, recibo); comandos++
    return { data: { ok: true, http: 200, recibo, version: fila.version } }
  }
  const puertos = { almacen, rpc, leeSesion: async () => ({ ...fila }), ahora: () => Date.now(), parDeId: async () => null }
  const orden = { '/api/sim/tomar': TO.ordenTomar, '/api/sim/estado': ES.ordenEstado, '/api/sim/comando': CO.ordenComando, '/api/sim/trozos': TZ.ordenTrozos }
  const traza = []
  const llama = async (ruta, { cuerpo = {} } = {}) => {
    await vsleep(L)
    const x = await orden[ruta]({ actor: AL, cuerpo, puertos })
    if (traza.length < 12) traza.push([ruta.slice(9), cuerpo.tipo ?? '', cuerpo.motivo ?? '', x.http, x.cuerpo?.motivo ?? '', x.cuerpo?.en ?? ''])
    if (ruta === '/api/sim/comando' && cuerpo.tipo === 'avanzar') await vsleep(C_MS * (x.cuerpo?.recibo?.resumen?.minutos ?? 0))
    return { http: x.http, cuerpo: x.cuerpo }
  }
  const web = () => { const o = new Map(); return { getItem: k => (o.has(k) ? o.get(k) : null), setItem: (k, v) => o.set(k, String(v)), removeItem: k => o.delete(k) } }
  const workerEnProceso = () => { const atiende = OPS.creaOps(); const w = { onmessage: null, postMessage(m) { Promise.resolve().then(() => atiende(m)).then(res => w.onmessage?.({ data: res })) }, terminate() {} }; return w }
  const engine = new RE()
  engine.load(velas.map(v => ({ ...v })))
  engine.seekToTime(M0)
  engine.speed = 500
  let finDeDatos = false
  engine.onEnd = () => { finDeDatos = true }
  const pairState = { current: { 'EUR/USD': { engine, ready: true, positions: [], trades: [], orders: [] } } }
  const avisos = []
  let n = 0
  const p = PA.creaPantallaV1({ sessionId: SID, sesion: { date_from: '2025-01-06', epoca: 1, status: 'active' }, usuario: AL, llama, local: web(), almacenSesion: web(),
    nuevoId: () => `00000000-0000-4000-8000-${String(900000 + ++n).padStart(12, '0')}`, pairState, avisa: t => avisos.push(t), creaWorker: workerEnProceso, reloj: () => Date.now() })
  // un solo bucle de reloj a la vez: el arranque corre DENTRO de corre (un Promise.race dejaba un segundo bucle vivo)
  let arrancada = false
  p.arranca().then(() => { arrancada = true }, () => { arrancada = true })
  await corre(30000, { ms: 50, fn: () => { if (arrancada) throw Object.assign(new Error('arrancada'), { arrancada: true }) } }).catch(e => { if (!e?.arrancada) throw e })
  ver(`control (${L} ms): la pantalla arranca (toma, estado y trozos)`, arrancada)
  await corre(vt + 2000)
  const av = p.avance({ engine: () => engine, par: () => 'EUR/USD' })
  const cursor = () => p.cursor()
  // en MINUTOS DE MERCADO (velas): el indice de la vela visible menos el de la confirmada (el calendario cuenta los fines de semana)
  const idx = t => { let a = 0, b = velas.length; while (a < b) { const h = (a + b) >> 1; if (velas[h].time <= t) a = h + 1; else b = h } return a }
  const atras = () => idx(engine.currentTime) - idx(cursor() ?? M0 - 60)
  const muestras = []
  const rp = av.play({ lote: 100 })
  ver(`control (${L} ms): el Play local arranca a ∞`, rp.conclusion === 'reproduciendo' && engine.isPlaying, tx(rp))
  {
    const c0 = engine.currentTime
    await corre(vt + 2000)
    console.log(`    (traza) ${tx(traza)} · desincronizado ${p.cliente.desincronizado} · adelantado ${av.adelantado()}`)
    ver(`control (${L} ms): en 2 s de reloj el Play local avanza ~1.000 minutos`, (engine.currentTime - c0) / 60 > 800, tx({ minutos: (engine.currentTime - c0) / 60, suena: engine.isPlaying, cursor: cursor(), version: p.cliente.estado?.version ?? null, avisos, colas: colas.length }))
  }
  const tReal = realNow()
  const i0 = idx(engine.currentTime)
  await corre(vt + SEGUNDOS * 1000, { ms: 1000, fn: () => { muestras.push({ s: Math.round(vt / 1000), atras: atras(), suena: engine.isPlaying, g: p.guardando }) } })
  const sono = muestras.every(x => x.suena)
  const maxAtras = Math.max(...muestras.map(x => x.atras)), finAtras = muestras.at(-1)?.atras
  const estable = Math.max(...muestras.slice(60).map(x => x.atras))
  const avanzado = idx(engine.currentTime) - i0
  console.log(`    (informativo) ${L} ms: ${avanzado} minutos de mercado en ${SEGUNDOS} s (${(avanzado / SEGUNDOS).toFixed(0)} min/s) · comandos confirmados ${comandos} · 429 ${r429} · atras (minutos de mercado): max ${maxAtras}, tras el 1.er minuto ${estable}, al final ${finAtras} · CPU real ${((realNow() - tReal) / 1000).toFixed(0)} s`)
  console.log(`    (informativo) ${L} ms: atras cada minuto de reloj: ${muestras.filter((x, i) => i % 60 === 59).map(x => x.atras.toFixed(0)).join(' · ')}`)
  oraculo('V1L01', `${L} ms · el Play suena los ${SEGUNDOS / 60} minutos sin pararse (ni G1 ni el fin de datos) y ningun aviso de G1`, sono && !finDeDatos && !avisos.includes(PA.MENSAJE.sin_confirmar), tx({ sono, finDeDatos, avisos: avisos.slice(0, 3) }))
  oraculo('V1L01', `${L} ms · ninguna divergencia (D1): el servidor confirmo siempre lo que calculo el motor local`, !avisos.includes(PA.MENSAJE.divergencia), tx(avisos.slice(0, 3)))
  // la pausa: lo confirmado alcanza lo visible
  av.pausa()
  const tPausa = vt, visible = engine.currentTime
  // addenda 18:35: el indicador «guardando…» (pantalla.guardando) cada 250 ms de la pausa, hasta alcanzar
  const gs = []
  await corre(vt + 600000, { ms: 250, fn: () => { gs.push({ s: (vt - tPausa) / 1000, g: p.guardando, al: cursor() === visible }); if (cursor() === visible) throw Object.assign(new Error('alcanzado'), { alcanzado: true }) } }).catch(e => { if (!e?.alcanzado) throw e })
  const alcanza = (vt - tPausa) / 1000
  await corre(vt + 500)
  const gTras = p.guardando
  const enciende = gs.find(x => x.g)?.s ?? null, apagaAntes = gs.some((x, i) => i > 0 && gs[i - 1].g && !x.g && !x.al)
  const gPlay = muestras.filter(x => x.g).length
  console.log(`    (informativo) ${L} ms: «guardando…» durante el Play ${gPlay} veces; en la pausa se enciende a los ${enciende ?? '—'} s; tras alcanzar: ${gTras ?? 'apagado'}`)
  if (L === 2000)
    oraculo('V1L01', '2000 ms · «guardando…» (addenda 18:35): nunca con el Play sonando; al pausar con lo confirmado > 10 s por detras se enciende en ≤ 1 s, con su texto («Guardando…», de Ramon), sigue encendido hasta alcanzar y se apaga al alcanzar',
      gPlay === 0 && enciende != null && enciende <= 1 && gs.find(x => x.g)?.g === PA.MENSAJE.guardando && !apagaAntes && gTras === null && cursor() === visible, tx({ gPlay, enciende, apagaAntes, gTras, alcanza }))
  else
    oraculo('V1L01', `${L} ms · «guardando…» (addenda 18:35): nunca se enciende (lo confirmado va < 10 s por detras y alcanza en ≤ 10 s)`, gPlay === 0 && enciende === null && gTras === null, tx({ gPlay, enciende, gTras, alcanza }))
  console.log(`    (informativo) ${L} ms: tras la pausa, lo confirmado alcanza lo visible en ${alcanza.toFixed(1)} s de reloj (${cursor() === visible ? 'alcanzado' : 'NO alcanzado'})`)
  av.cierra?.()
  return { L, avanzado, maxAtras, estable, finAtras, alcanza, alcanzado: cursor() === visible, comandos, r429 }
}

const res = []
for (const L of [300, 2000]) res.push(await caso(L))
const a = res[0]
// la cota: al principio lo confirmado parte del inicio de la sesion y va en tramos de 2.400 (≤ 2 tramos por detras); despues,
// ≤ 2.000 minutos de mercado (la cadencia de 2 s a 500 min/s son 1.000, mas los viajes y el calculo)
oraculo('V1L01', '300 ms · ∞ de verdad (≈ 500 minutos de mercado por segundo); lo confirmado va acotado por detras (≤ 4.800 minutos siempre y ≤ 2.000 tras el primer minuto) y, al pausar, alcanza lo visible en ≤ 10 s',
  a.avanzado >= 0.98 * 500 * SEGUNDOS && a.maxAtras <= 4800 && a.estable <= 2000 && a.alcanzado && a.alcanza <= 10, tx(a))
console.log(`\n  RESUMEN: ${tx(res)}`)
fin()
