/**
 * V1C25 · G1 SE REANUDA SOLO Y LOS TEXTOS DE RAMON (orden 1-335, addenda 13-dic 09:55: decisiones de Ramon).
 *   T · los textos, LITERALES: D1 «Hemos vuelto al último punto guardado. Pulsa Play para continuar.», el indicador
 *       «Guardando…» y G1 «Sin conexión. El Play se reanuda cuando vuelva.»; ninguno lleva PENDIENTE-RAMON
 *   A · sin red con el Play sonando: pasado sinRespuestaMs sin ningun avance confirmado, el Play se pausa con el aviso de G1
 *       (el literal) y queda EN ESPERA (la pagina sigue en «reproduciendo»: el boton dice Pausa)
 *   B · vuelve la red: lo confirmado alcanza lo visible y el Play se REANUDA SOLO, a la velocidad que tenia, y el aviso de G1
 *       se quita
 *   C · igual, pero el alumno pulsa Pausa durante la espera: al volver la red, lo confirmado alcanza y el Play NO se reanuda
 *       (el aviso se quita al cancelar: ya no seria verdad)
 *   D · igual, pero el alumno pone una orden (BUY a mercado) durante la espera: el Play NO se reanuda
 *   E · (orden 1-338) mientras G1 esta en espera el UNICO aviso es el de G1: ningun «No se ha podido confirmar el avance.»
 *       nuevo, por muchas confirmaciones que fallen; y el control: antes de G1 (el Play sonando, la red ya caida) un fallo
 *       suelto se sigue avisando como siempre
 *   F · (ronda 3 de la 1-338) otra pestaña se queda la sesion (el testigo de esta deja de valer: la pestaña duplicada, que
 *       comparte cliente_id) con el Play a ∞: la confirmacion por detras recibe 409 sin_arrendamiento (usar_aqui) y el Play
 *       local SE PARA con «Esta sesión está abierta en otra pestaña.»; nunca el «Sin conexión» de G1 (la red esta bien)
 *   G · (ronda 1 de la 1-338, montaje con sim-012) con la red BIEN y el Play a 60× durante 6 s (4 veces sinRespuestaMs): G1
 *       no salta (el 429 de segundo_plano se reintenta y confirma). Distingue «sin red» de «429 + espera» (con sim-006 sola
 *       salta: los 5 s de su barrera)
 * El Play es el local (fotogramas controlados: pruebas/play-controlado.mjs); la red se corta en el transporte (llama lanza,
 * como fetch sin conexion: ni comando ni estado contestan). G1 a 1,5 s y la confirmacion cada 200 ms para no esperar 30 s
 * (los parametros de creaPantallaV1; los de la pagina, 30 s y 2 s). Contra lib/servidor REAL y PostgreSQL desechable
 * (montaje-v1 + sim-004b + sim-006), con el banco de V1C09.
 */
// orden 1-179 (a): el dia ancla del mercado de la prueba (crear exige las fechas dentro de lo publicado)
import { anclados } from '../mercado-ancla.mjs'
import { register } from 'node:module'
register('../espias-vela.mjs', import.meta.url)
const { titulo, ver, oraculo, fin, importa, fuente, asienta, escenario } = await import('../lib.mjs')
const { hayPostgres } = await import('../pg-ensayo.mjs')
const { montajeV1, L, conUidDelMontaje } = await import('../montaje-v1.mjs')
const { cerrojoEnMemoria } = await import('../cerrojo-falso.mjs')
const N = 12
const HOOK = await importa('components/useSesionV1.js').catch(() => null)
if (!HOOK?.default) { for (let i = 0; i < N; i++) oraculo('V1C25', `caso ${i}: sin components/useSesionV1.js no se puede`, false, 'no esta'); fin() }
const OR = await importa('lib/sim/v1/ordenes.js'), PA = await importa('lib/sim/v1/pantalla.js')
const PC = await import('../play-controlado.mjs')
const raf = PC.rafControlado()
const dormir = ms => new Promise(r => setTimeout(r, ms))
const hastaQue = async (f, ms) => { const t0 = Date.now(); while (!f() && Date.now() - t0 < ms) await dormir(20); return f() }

if (!hayPostgres()) { ver('PostgreSQL 17 local: NO hay', false); fin() }
const { banco, velasEnStorage } = await import('../banco-motor.mjs')
const P = await importa('lib/mercado/publicador-v1.mjs'), PV = await importa('lib/mercado/publica-v1.mjs')
const { minutoCerrado } = await importa('lib/mercado/calidad.mjs')
const CR = await importa('lib/servidor/crear.mjs'), TO = await importa('lib/servidor/tomar.mjs'), SO = await importa('lib/servidor/sobre.mjs')
const CO = await importa('lib/servidor/comando.mjs'), ES = await importa('lib/servidor/estado.mjs')
const VE = await importa('lib/servidor/velas.mjs')   // orden 1-179 (d): el grafico v1 pide sus velas al servidor
// orden 1-193 (P1, r4f): sim-006 en v15; aqui, sin sus bloques de contexto (como la herramienta en la rama)
const { deEnsayoV15: deEnsayo } = await import('../montaje-v1.mjs')
const S4B = conUidDelMontaje(fuente('sql/sim-004b-contrato-v1.sql')), S6 = deEnsayo(fuente('sql/sim-006-tope-de-pasos.sql'))
// ronda 1 de la 1-338 (montaje): el servidor del Play local es el de sim-012 (segundo_plano: 1 s entre dos, sin los 5 s de sim-006)
const S12 = deEnsayo(fuente('sql/sim-012-segundo-plano.sql'))

const u = k => `00000000-0000-4000-8000-${String(k).padStart(12, '0')}`
const U = iso => Date.parse(iso) / 1000
const M0 = U('2025-01-06T00:00:00Z'), m = k => M0 + 60 * k
const tx = x => JSON.stringify(x, (k, v) => (typeof v === 'bigint' ? `${v}n` : v))
const PX = { AUDCAD: 0.9, AUDUSD: 0.65, EURUSD: 1.1, GBPJPY: 190.5, GBPUSD: 1.3, NZDUSD: 0.6, USDCAD: 1.37, USDCHF: 0.88, USDJPY: 150.2 }
// EURUSD: 1,1 + 0,1 pip por minuto desde el lunes 00:00 (cada vela tiene su precio); vuelve a 1,1 cada 1.000 minutos
const precioEn = (par, t) => (par === 'EURUSD' ? Number((1.1 + (((t - M0) / 60) % 1000) * 0.00001).toFixed(5)) : PX[par])
function velasDe(par) { const o = []; for (let t = M0; t < U('2025-01-11T00:00:00Z'); t += 60) if (!minutoCerrado(t)) { const p = precioEn(par, t); o.push({ time: t, open: p, high: p, low: p, close: p, volume: 1 }) } return o }
function almacen() { const o = new Map(); return { o, async lee(r) { return o.has(r) ? Buffer.from(o.get(r)) : null }, async sube(r, b, { upsert = false } = {}) { if (!upsert && o.has(r)) return 'existe'; o.set(r, Buffer.from(b)); return 'ok' }, async borra(r) { o.delete(r) }, async lista() { return [] } } }
const mercado = almacen()
await PV.publica({ cerrojo: cerrojoEnMemoria(), almacen: mercado, planes: anclados(SO.PARES.map(par => P.planificaPar({ par, velas: velasDe(par), texto: '', anterior: null, diasAceptados: new Map() })), '2025-12-31'), dueno: 'mercado-v1-publica', ahora: '2026-10-14T09:00:00.000Z' })
const web = () => { const o = new Map(); return { getItem: k => (o.has(k) ? o.get(k) : null), setItem: (k, v) => o.set(k, String(v)), removeItem: k => o.delete(k) } }
const AL = u(1)
let nId = 97000
const nuevoId = () => u(++nId)
const cuenta = {}
const espia = (n, f) => (typeof f !== 'function' ? f : (...a) => { cuenta[n] = (cuenta[n] ?? 0) + 1; return f(...a) })
const espias = () => ({ ...cuenta, ...(globalThis.__espiasVela ?? {}) })
const cero = () => { for (const k of Object.keys(cuenta)) delete cuenta[k]; globalThis.__espiasVela = {} }
const sinCierres = () => { const e = espias(); return ['checkSLTP', 'checkLimitOrders', 'checkChallengeBreach', 'rutaComun', 'cierreEnVela'].every(k => !e[k]) }
escenario({})
velasEnStorage('EUR/USD', velasDe('EURUSD'), [2024], { tramoAbierto: true })

const pg = montajeV1()
try {
  pg.arranca()
  const d = 'x9'
  pg.base(d)
  const a4 = pg.comoEjecutor(d, S4B), a6 = pg.comoEjecutor(d, S6), a12 = pg.comoEjecutor(d, S12)
  ver('control: sim-004b, sim-006 y sim-012 aplicadas', a4.ok && a6.ok && a12.ok && pg.uno(d, 'select (public.sim_tope_segundo_plano())::text') === '2400', (a4.err + a6.err + a12.err).slice(0, 300))
  pg.alumno(d, AL)
  const uno = q => pg.uno(d, q)
  const leeSesion = async id => { const t = uno(`select row_to_json(s)::text from public.sim_sessions s where id = ${L(id)}`); return t ? JSON.parse(t) : null }
  const puertos = { almacen: mercado, rpc: pg.rpc(d), parDeId: pg.parDeId(d), leeSesion, ahora: () => Date.parse('2026-10-14T10:00:00Z') }
  const orden = { '/api/sim/crear': CR.ordenCrear, '/api/sim/tomar': TO.ordenTomar, '/api/sim/comando': CO.ordenComando, '/api/sim/estado': ES.ordenEstado, '/api/sim/velas': VE.ordenVelas }
  const llamadas = []
  // SIN RED: mientras caido, ninguna ruta contesta (como fetch sin conexion: lanza); al volver, todo como siempre
  let caido = false, fallos = 0
  async function llama(ruta, { cuerpo }) {
    if (caido) { fallos++; throw new TypeError('Failed to fetch') }
    const r = await orden[ruta]({ actor: AL, cuerpo, puertos })
    llamadas.push({ tipo: cuerpo?.tipo ?? null, http: r.http, motivo: r.cuerpo?.motivo ?? null })
    if (r.http === 429 && r.cuerpo?.motivo === 'demasiados_avances') uno('update public.sim_alumnos set siguiente_avance_desde = null')
    return { http: r.http, cuerpo: r.cuerpo }
  }
  let ultimaCreacion = null, sesionWeb = null, ultimoSid = null
  const crea = async sid => (ultimaCreacion = await llama('/api/sim/crear', { cuerpo: { session_id: sid, command_id: nuevoId(), epoca: 1, name: 'S', pair: 'EUR/USD', timeframe: 'M1', date_from: '2025-01-06', date_to: '2025-12-31', capital: '100000', challenge_type: null } })).http === 201
  const cierraPestanas = () => uno("update public.sim_arrendamientos set hasta = now() - interval '1 minute'")
  let nS = 9100
  async function pagina() {
    const sid = u(++nS)
    const creada = await crea(sid)
    ultimoSid = sid
    ver(`control: practica creada (${sid.slice(-4)})`, creada, tx(ultimaCreacion))
    if (!creada) fin()
    cierraPestanas()
    process.env.NEXT_PUBLIC_SIM_V1_PANTALLA = 'encendido'
    const b = await banco({ sesion: await leeSesion(sid), userId: AL, espia, v1: { puertos: { llama, nuevoId, cadenciaMs: 200, sinRespuestaMs: 1500, local: web(), almacenSesion: (sesionWeb = web()), plazoMs: 5000, leeTrades: async () => [], buscaHija: async () => null } } })
    for (let k = 0; k < 50 && !b.ps()?.ready; k++) { await asienta(20); await b.repinta() }
    await b.refs.v1Ref.current?.arranca()
    await b.repinta()
    return b
  }

  const avisos = () => (globalThis.__simAvisos?.lista ?? []).map(a => a.texto)
  const vacia = () => { if (globalThis.__simAvisos) globalThis.__simAvisos.lista = [] }
  // el Play local a v velas/s hasta que la pantalla lo pare (G1) o pasen max velas; cortar: en la vela n se corta la red
  async function hastaG1(b, v, cortaEn) {
    const pv = b.refs.v1Ref.current, e = b.motor()
    e.speed = v
    const av = pv.avance({ engine: () => b.motor(), par: () => b.estado.activa })
    vacia()
    const r0 = av.play({ lote: 1 })
    let n = 0
    const t0 = Date.now()
    while (Date.now() - t0 < 15000 && e.isPlaying) {
      raf.frame(1000 / v * 1.0000001); await Promise.resolve()
      if (++n === cortaEn) caido = true
      await dormir(1000 / v)
    }
    return { av, pv, e, r0, n, ms: Date.now() - t0 }
  }
  // tras volver la red: fotogramas (por si se reanuda) mientras lo confirmado alcanza; devuelve si el Play volvio a sonar
  async function trasVolver(av, pv, e, ms = 30000) {
    caido = false
    const t0 = Date.now(); let sono = false, alcanzo = false
    while (Date.now() - t0 < ms) {
      if (pv.cursor() === e.currentTime) alcanzo = true
      if (e.isPlaying) { sono = true; break }
      raf.frame(50); await Promise.resolve(); await dormir(50)
    }
    return { sono, alcanzo, ms: Date.now() - t0 }
  }

  titulo('T · los textos de Ramon, literales')
  oraculo('V1C25', 'T · D1: «Hemos vuelto al último punto guardado. Pulsa Play para continuar.»', PA.MENSAJE.divergencia === 'Hemos vuelto al último punto guardado. Pulsa Play para continuar.', PA.MENSAJE.divergencia)
  oraculo('V1C25', 'T · indicador: «Guardando…»', PA.MENSAJE.guardando === 'Guardando…', PA.MENSAJE.guardando)
  oraculo('V1C25', 'T · G1: «Sin conexión. El Play se reanuda cuando vuelva.»', PA.MENSAJE.sin_confirmar === 'Sin conexión. El Play se reanuda cuando vuelva.', PA.MENSAJE.sin_confirmar)

  titulo('A y B · sin red, G1 pausa en espera; vuelve la red y el Play sigue solo')
  {
    const b = await pagina()
    const { av, pv, e, r0, n, ms } = await hastaG1(b, 60, 20)
    const enEspera = { sonando: e.isPlaying, reproduciendo: av.reproduciendo, espera: av.esperaReanudar, avisos: avisos(), fallos, r0: r0?.conclusion, n, ms }
    console.log('    (informativo) A:', tx(enEspera))
    oraculo('V1C25', 'A · sin red: el Play se pausa solo (G1) con el aviso literal y queda en espera (la pagina sigue en «reproduciendo»)',
      r0?.conclusion === 'reproduciendo' && !e.isPlaying && av.reproduciendo === true && av.esperaReanudar === true && avisos().includes(PA.MENSAJE.sin_confirmar), tx(enEspera))
    const vel = e.speed
    const nB = llamadas.length
    const t = await trasVolver(av, pv, e)
    console.log('    (informativo) B, tras volver la red: llamadas', tx(llamadas.slice(nB).slice(0, 12)), '· desincronizado', pv.cliente.desincronizado, '· visible', (e.currentTime - M0) / 60, '· cursor', (pv.cursor() - M0) / 60)
    const datos = { ...t, speed: e.speed, vel, espera: av.esperaReanudar, avisos: avisos() }
    console.log('    (informativo) B:', tx(datos))
    oraculo('V1C25', 'B · vuelve la red: lo confirmado alcanza lo visible, el Play se reanuda solo a la misma velocidad y el aviso de G1 se quita',
      t.alcanzo && t.sono && e.speed === vel && av.esperaReanudar === false && !avisos().includes(PA.MENSAJE.sin_confirmar), tx(datos))
    av.pausa(); av.cierra?.()
  }

  titulo('C · una Pausa del alumno durante la espera la cancela')
  {
    const b = await pagina()
    const { av, pv, e } = await hastaG1(b, 60, 20)
    const antes = { espera: av.esperaReanudar, avisos: avisos() }
    const sonaba = av.pausa()
    const t = await trasVolver(av, pv, e)
    await hastaQue(() => pv.cursor() === e.currentTime, 5000)
    for (let i = 0; i < 10; i++) { raf.frame(50); await dormir(50) }
    const datos = { antes, sonaba, ...t, sonandoAhora: e.isPlaying, reproduciendo: av.reproduciendo, espera: av.esperaReanudar, alcanzado: pv.cursor() === e.currentTime, avisos: avisos() }
    console.log('    (informativo) C:', tx(datos))
    oraculo('V1C25', 'C · Pausa durante la espera de G1: al volver la red lo confirmado alcanza y el Play NO se reanuda; el aviso de G1 se quita',
      antes.espera === true && sonaba === true && !t.sono && !e.isPlaying && av.reproduciendo === false && av.esperaReanudar === false && datos.alcanzado && !avisos().includes(PA.MENSAJE.sin_confirmar), tx(datos))
    av.cierra?.()
  }

  titulo('D · una orden durante la espera la cancela')
  {
    const b = await pagina()
    const { av, pv, e } = await hastaG1(b, 60, 20)
    const antes = { espera: av.esperaReanudar }
    // la orden sale con la red aun caida (el alumno no sabe que vuelve): la espera se cancela al enviarla
    const ro = pv.envia(OR.comandoAbrir({ pair: 'EUR/USD', side: 'BUY', lots: 1, cursor: pv.cursor() }), { entry: 1.1, openTime: e.currentTime }).catch(x => ({ error: String(x) }))
    await dormir(50)
    const tras = { espera: av.esperaReanudar }
    const t = await trasVolver(av, pv, e)
    await ro
    for (let i = 0; i < 10; i++) { raf.frame(50); await dormir(50) }
    const datos = { antes, tras, ...t, sonandoAhora: e.isPlaying, espera: av.esperaReanudar }
    console.log('    (informativo) D:', tx(datos))
    oraculo('V1C25', 'D · una orden (BUY a mercado) durante la espera de G1: la espera se cancela y al volver la red el Play NO se reanuda',
      antes.espera === true && tras.espera === false && !t.sono && !e.isPlaying && av.esperaReanudar === false, tx(datos))
    av.cierra?.()
  }

  titulo('E · durante la espera de G1 no se repite el aviso del avance (1-338)')
  {
    const b = await pagina()
    // cada aviso NUEVO (el ultimo de la lista cambia de id), con si G1 estaba en espera en ese momento
    // la espera EMPIEZA cuando sale el aviso de G1 (no cuando la prueba recibe el avance: el aviso repetido llega antes)
    const nuevos = []; let ultimoId = null, avE = null, vistoG1 = false
    const oye = lista => {
      const u = lista.at(-1)
      if (!u || u.id === ultimoId) return
      ultimoId = u.id
      nuevos.push({ texto: u.texto, fase: !vistoG1 ? 'antes' : (!avE || avE.esperaReanudar) ? 'espera' : 'despues' })
      if (u.texto === PA.MENSAJE.sin_confirmar) vistoG1 = true
    }
    globalThis.__simAvisos.oyentes.add(oye)
    try {
      const { av, pv, e } = await hastaG1(b, 60, 20)
      avE = av
      // la red sigue caida 3 s en la espera: unas 15 confirmaciones (cada 200 ms) que fallan
      const f0 = fallos
      await dormir(3000)
      const fallosEnEspera = fallos - f0
      const t = await trasVolver(av, pv, e)
      const avance = PA.MENSAJE.avance
      const enEspera = nuevos.filter(a => a.fase === 'espera' && a.texto === avance).length
      const antesDeG1 = nuevos.filter(a => a.fase === 'antes' && a.texto === avance).length
      const datos = { fallosEnEspera, enEspera, antesDeG1, sono: t.sono, nuevos: nuevos.slice(0, 12) }
      console.log('    (informativo) E:', tx(datos))
      ver('control E: en la espera fallaron confirmaciones de verdad', fallosEnEspera >= 3, String(fallosEnEspera))
      oraculo('V1C25', 'E · en la espera de G1 ningun aviso nuevo «No se ha podido confirmar el avance.» (el unico, el de G1)', enEspera === 0, tx(datos))
      oraculo('V1C25', 'E · antes de G1 (Play sonando, red caida) un fallo suelto se sigue avisando', antesDeG1 >= 1, tx(datos))
      av.pausa(); av.cierra?.()
    } finally { globalThis.__simAvisos.oyentes.delete(oye) }
  }
  titulo('F · otra pestaña se queda la sesion con el Play sonando: se para y lo dice (no G1)')
  {
    const b = await pagina()
    const pv = b.refs.v1Ref.current, e = b.motor()
    e.speed = 60
    const av = pv.avance({ engine: () => b.motor(), par: () => b.estado.activa })
    vacia()
    const r0 = av.play({ lote: 1 })
    // unas velas con el testigo bueno; despues el testigo de ESTA pestaña deja de valer (otra se lo ha quedado)
    for (let i = 0; i < 10; i++) { raf.frame(1000 / 60 * 1.0000001); await Promise.resolve(); await dormir(1000 / 60) }
    // la clave del testigo es la de lib/sim/v1/cliente.js (kTestigo); el control: habia uno que pisar
    const k = `sim-v1/testigo/${ultimoSid}`
    ver('control F: esta pestaña tenia testigo', typeof sesionWeb.getItem(k) === 'string', String(sesionWeb.getItem(k)).slice(0, 8))
    const nL = llamadas.length
    sesionWeb.setItem(k, 'f'.repeat(64))   // bien formado (comando.mjs: 64 hex), pero no es el de la fila
    const t0 = Date.now()
    while (Date.now() - t0 < 4000 && (e.isPlaying || av.esperaReanudar)) { raf.frame(1000 / 60 * 1.0000001); await Promise.resolve(); await dormir(1000 / 60) }
    for (let i = 0; i < 20; i++) { raf.frame(50); await dormir(50) }
    const tras = llamadas.slice(nL)
    const datos = { r0: r0?.conclusion, sonando: e.isPlaying, reproduciendo: av.reproduciendo, espera: av.esperaReanudar, avisos: avisos(), tras: tras.slice(0, 6), ms: Date.now() - t0 }
    console.log('    (informativo) F:', tx(datos))
    ver('control F: el servidor rechazo una confirmacion por el arrendamiento', tras.some(x => x.http === 409 && x.motivo === 'sin_arrendamiento'), tx(tras.slice(0, 6)))
    oraculo('V1C25', 'F · otra pestaña con la sesion: el Play local se para (ni sonando ni en espera) con «Esta sesión está abierta en otra pestaña.»',
      !e.isPlaying && av.reproduciendo === false && av.esperaReanudar === false && avisos().includes(PA.MENSAJE.usar_aqui), tx(datos))
    oraculo('V1C25', 'F · y nunca el aviso de G1 «Sin conexión…» (la red esta bien)', !avisos().includes(PA.MENSAJE.sin_confirmar), tx(datos))
    av.pausa(); av.cierra?.()
  }
  titulo('G · con la red bien G1 no salta (sim-012)')
  {
    const b = await pagina()
    const pv = b.refs.v1Ref.current, e = b.motor()
    e.speed = 60
    const av = pv.avance({ engine: () => b.motor(), par: () => b.estado.activa })
    vacia()
    const nL = llamadas.length
    const r0 = av.play({ lote: 1 })
    let g1 = false
    const t0 = Date.now()
    while (Date.now() - t0 < 6000) {
      raf.frame(1000 / 60 * 1.0000001); await Promise.resolve(); await dormir(1000 / 60)
      if (av.esperaReanudar || avisos().includes(PA.MENSAJE.sin_confirmar)) g1 = true
    }
    const tras = llamadas.slice(nL), n200 = tras.filter(x => x.tipo === 'avanzar' && x.http === 200).length
    const datos = { r0: r0?.conclusion, g1, sonando: e.isPlaying, confirmados: n200, r429: tras.filter(x => x.http === 429).map(x => x.motivo), avisos: avisos() }
    console.log('    (informativo) G:', tx(datos))
    const intentos = tras.filter(x => x.tipo === 'avanzar').length
    ver('control G: la confirmacion por detras pidio avances (>= 2)', intentos >= 2, String(intentos))
    oraculo('V1C25', 'G · red bien, Play a 60× 6 s: G1 no salta y el Play sigue sonando', !g1 && e.isPlaying, tx(datos))
    av.pausa(); av.cierra?.()
  }
  ver('control: la red se corto de verdad (llamadas que fallaron)', fallos > 0, String(fallos))
} finally { pg.cierra() }
fin()
