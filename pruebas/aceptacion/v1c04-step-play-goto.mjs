/**
 * V1C04 · STEP, PLAY Y GO TO COMO EL COMANDO AVANZAR (etapa 2 del motor, pieza 4; plan-etapa2.md; orden 1-122). Escrita
 * ANTES que el codigo: no hay lib/sim/v1/avance.js y el servidor no para el Play en la vela de un evento (en rojo).
 *   Step = avanzar 1 vela M1 del par visible (motivo paso); Go to = avanzar en tramos (motivo goto; LIMITES del
 *   servidor, aqui 7 minutos para forzar varios); Play = lotes de N velas por delante (motivo play), animadas en el
 *   navegador. ORDEN 1-125 (e): el Play NO se para en un fill, un cierre ni un breach; las paradas del recibo del lote
 *   sirven SOLO para pintar cada evento en su vela exacta (alParada, justo despues de animar esa vela), nunca para
 *   detener la reproduccion. Solo lo para el alumno (pausa) o el aviso del plazo de 12 s (el del cliente).
 *   A · Step = Play = Go to vela a vela: el mismo estado final, los mismos eventos y los mismos trades (practica con un
 *       SL que salta y una limit que se llena en el minuto 10, y un TP en el 20); el Play llega al 30 en UNA llamada,
 *       sin pararse, pinta el fill y el SL justo tras la vela 10 y el TP justo tras la 20, y anima cada vela una vez;
 *       el Go to no para en los eventos
 *   B · reto: el Play no se para en el breach: lo pinta en su vela (minuto 10) y acaba porque el servidor no confirma
 *       nada despues (la sesion termina con el breach: terminada, no parado); despues no avanza
 *   C · Step rapido (mas de 10/s, con el tope de sim-006 agotado): 429 demasiados_pasos, reintento con la MISMA clave
 *       tras reintentar_en_ms; ni se pierde ni se duplica un avance
 *   D · respuesta perdida (despues y antes de llegar) en el Step y en el Play: reintento con la misma clave, ni de mas
 *       ni de menos
 *   E · apagado: ninguna pagina ni componente importa lib/sim/v1/ (la pantalla de hoy no cambia). Desde la pieza 6 (orden
 *       1-125) la importan solo los ficheros del encendido, detras de la bandera de cliente (lib/sim/v1/bandera.js), que
 *       sin NEXT_PUBLIC_SIM_V1_PANTALLA esta apagada; la equivalencia con la bandera apagada la miden las pruebas de
 *       pantalla de siempre (sg01–sg21, m04, sv01, kz01, dp02, c02–c04) y v1c05 D
 *   F · ORDEN 1-125 (f), el tope de TAMAÑO del servidor (lib/sim/v1/topes.mjs; sim-006): un avanzar «paso» llega como
 *       mucho a 1 minuto de mercado y uno «play» a LOTE_PLAY_MAX (100): mas lejos, el servidor lo corta (cortado, como
 *       los tramos de S4-08). Un Go to marcado «paso» avanza 1 minuto y el siguiente goto sigue teniendo sus 5 s (429
 *       demasiados_avances). El cliente no pide un lote mayor que LOTE_PLAY_MAX
 * Contra el servidor REAL (lib/servidor) y sim_comando en PostgreSQL desechable (montaje-v1 + sim-004b + sim-006, con
 * el hueco de su guarda sustituido como en pruebas/sim-006.mjs). Lo unico doble es el transporte. Datos inventados.
 * Mercado: EURUSD 1,1 hasta el minuto 10 del 6-ene-2025; 1,09 del 10 al 19; 1,1 desde el 20. El resto, constante.
 *
 * NOTA (tras el rojo, antes del verde): la primera version esperaba que el SERVIDOR cortase el lote del Play en la vela
 * del evento. Hacerlo cambiaba el calculo de todo avanzar con motivo play, y servidor-tramos y motor/tramos-fuentes
 * (contrato S4-08/E3-02, que usan motivo play como avance grande) se ponian en rojo. Se cambio a parar la animacion
 * con las paradas del recibo; A mira ahora la vela MOSTRADA (av.mostrado), no el cursor confirmado.
 */
// orden 1-179 (a): el dia ancla del mercado de la prueba (crear exige las fechas dentro de lo publicado)
import { anclados } from '../mercado-ancla.mjs'
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs'
import path from 'node:path'
import { titulo, ver, oraculo, fin, importa, REPO } from '../lib.mjs'
import { hayPostgres } from '../pg-ensayo.mjs'
import { montajeV1, L, conUidDelMontaje } from '../montaje-v1.mjs'
import { cerrojoEnMemoria } from '../cerrojo-falso.mjs'
const AV = await importa('lib/sim/v1/avance.js').catch(() => null)
const N = 23
if (!AV?.creaAvance) { for (let i = 0; i < N; i++) oraculo('V1C04', `caso ${i}: sin lib/sim/v1/avance.js no se puede`, false, 'no esta'); fin() }
if (!hayPostgres()) { ver('PostgreSQL 17 local: NO hay', false); fin() }
const C = await importa('lib/sim/v1/cliente.js'), OR = await importa('lib/sim/v1/ordenes.js'), VI = await importa('lib/sim/v1/vista.js')
const P = await importa('lib/mercado/publicador-v1.mjs'), PV = await importa('lib/mercado/publica-v1.mjs')
const { minutoCerrado } = await importa('lib/mercado/calidad.mjs')
const CR = await importa('lib/servidor/crear.mjs'), TO = await importa('lib/servidor/tomar.mjs'), SO = await importa('lib/servidor/sobre.mjs')
const CO = await importa('lib/servidor/comando.mjs'), ES = await importa('lib/servidor/estado.mjs')
const VE = await importa('lib/servidor/velas.mjs')   // orden 1-179 (d): el grafico v1 pide sus velas al servidor
const lee = p => readFileSync(path.join(REPO, p), 'utf8')
const TO6 = await importa('lib/sim/v1/topes.mjs').catch(() => null)
// orden 1-193 (P1, r4f): sim-006 en v15; aqui, sin sus bloques de contexto (como la herramienta en la rama)
const { deEnsayoV15: deEnsayo } = await import('../montaje-v1.mjs')
const S4B = conUidDelMontaje(lee('sql/sim-004b-contrato-v1.sql')), S6 = deEnsayo(lee('sql/sim-006-tope-de-pasos.sql'))
// ronda 1 de la 1-338 (montaje): el servidor del Play local es el de sim-012 (segundo_plano), aplicada tras sim-006
const S12 = deEnsayo(lee('sql/sim-012-segundo-plano.sql'))

const u = k => `00000000-0000-4000-8000-${String(k).padStart(12, '0')}`
const U = iso => Date.parse(iso) / 1000
const M0 = U('2025-01-06T00:00:00Z'), m = k => M0 + 60 * k
const tx = x => JSON.stringify(x, (k, v) => (typeof v === 'bigint' ? `${v}n` : v))
const PX = { AUDCAD: 0.9, AUDUSD: 0.65, EURUSD: 1.1, GBPJPY: 190.5, GBPUSD: 1.3, NZDUSD: 0.6, USDCAD: 1.37, USDCHF: 0.88, USDJPY: 150.2 }
const precioEn = (par, t) => (par === 'EURUSD' && t >= m(10) && t < m(20) ? 1.09 : PX[par])
function velasDe(par) { const o = []; for (let t = M0; t < U('2025-01-11T00:00:00Z'); t += 60) if (!minutoCerrado(t)) { const p = precioEn(par, t); o.push({ time: t, open: p, high: p, low: p, close: p, volume: 1 }) } return o }
function almacen() { const o = new Map(); return { o, async lee(r) { return o.has(r) ? Buffer.from(o.get(r)) : null }, async sube(r, b, { upsert = false } = {}) { if (!upsert && o.has(r)) return 'existe'; o.set(r, Buffer.from(b)); return 'ok' }, async borra(r) { o.delete(r) }, async lista() { return [] } } }
const mercado = almacen()
await PV.publica({ cerrojo: cerrojoEnMemoria(), almacen: mercado, planes: anclados(SO.PARES.map(par => P.planificaPar({ par, velas: velasDe(par), texto: '', anterior: null, diasAceptados: new Map() })), '2025-12-31'), dueno: 'mercado-v1-publica', ahora: '2026-10-14T09:00:00.000Z' })
// las velas M1 del par visible, como las tiene cargadas la pantalla (solo sus tiempos)
const TIEMPOS = velasDe('EURUSD').map(v => v.time)
const web = () => { const o = new Map(); return { getItem: k => (o.has(k) ? o.get(k) : null), setItem: (k, v) => o.set(k, String(v)), removeItem: k => o.delete(k) } }
const AL = u(1)
let nId = 90000

const pg = montajeV1()
try {
  pg.arranca()
  // una base con sim-004b y sim-006, una sesion, su cliente y su avance; transporte doble con fallos a la carta
  async function sesion(d, sid, { reto = null, limites = null } = {}) {
    pg.base(d)
    const a4 = pg.comoEjecutor(d, S4B), a6 = ((r6, r12) => ({ ok: r6.ok && r12.ok, err: r6.err + r12.err }))(pg.comoEjecutor(d, S6), pg.comoEjecutor(d, S12))
    ver(`control (${d}): sim-004b y sim-006 aplicadas`, a4.ok && a6.ok, (a4.err + a6.err).slice(0, 200))
    pg.alumno(d, AL)
    const leeSesion = async id => { const t = pg.uno(d, `select row_to_json(s)::text from public.sim_sessions s where id = ${L(id)}`); return t ? JSON.parse(t) : null }
    const puertos = { almacen: mercado, rpc: pg.rpc(d), parDeId: pg.parDeId(d), leeSesion, ahora: () => Date.parse('2026-10-14T10:00:00Z'), ...(limites ? { limites } : {}) }
    const orden = { '/api/sim/tomar': TO.ordenTomar, '/api/sim/comando': CO.ordenComando, '/api/sim/estado': ES.ordenEstado, '/api/sim/velas': VE.ordenVelas }
    const fallos = [], vistos = []
    async function llama(ruta, { cuerpo }) {
      const f = fallos.length && ruta === '/api/sim/comando' && (!fallos[0].motivo || fallos[0].motivo === cuerpo?.motivo) ? fallos.shift() : null
      if (f?.pierde === 'antes') { vistos.push({ ruta, command_id: cuerpo?.command_id, motivo: cuerpo?.motivo, http: null }); throw new Error('red: la peticion no llego') }
      const r = await orden[ruta]({ actor: AL, cuerpo, puertos })
      if (ruta === '/api/sim/comando') vistos.push({ ruta, command_id: cuerpo.command_id, tipo: cuerpo.tipo, motivo: cuerpo.motivo ?? null, hasta: cuerpo.hasta ?? null, http: r.http, motivo_r: r.cuerpo?.motivo ?? null, repetido: r.cuerpo?.repetido === true, alcanzado: r.cuerpo?.alcanzado ?? null })
      // los 5 s del goto: pasa el tiempo (como v1c01); el tope de los pasos se espera de verdad (≤ 1 s)
      if (r.http === 429 && r.cuerpo?.motivo === 'demasiados_avances') pg.uno(d, 'update public.sim_alumnos set siguiente_avance_desde = null')
      if (f?.pierde === 'despues') throw new Error('red: la respuesta se perdio')
      return { http: r.http, cuerpo: r.cuerpo }
    }
    ver(`control (${d}): sesion creada`, (await CR.ordenCrear({ actor: AL, cuerpo: { session_id: sid, command_id: u(++nId), epoca: 1, name: 'S', pair: 'EUR/USD', timeframe: 'M1', date_from: '2025-01-06', date_to: '2025-12-31', capital: '100000', challenge_type: reto }, puertos })).http === 201)
    const c = C.creaCliente({ sessionId: sid, usuario: AL, epoca: 1, llama, local: web(), sesion: web(), nuevoId: () => u(++nId), plazoMs: 3000, espera429Ms: 5 })
    await c.toma(); await c.leeEstado()
    // linea: lo que la pantalla hace, en orden: cada vela animada (v@minuto) y cada evento pintado (p:tipos@minuto)
    const animadas = [], linea = []
    const av = AV.creaAvance({ cliente: c, tiempos: () => TIEMPOS, alAnimar: async velas => { animadas.push(...velas); for (const t of velas) linea.push(`v@${(t - M0) / 60}`) },
      alParada: async p => { linea.push(`p:${[...p.tipos].sort().join('+')}@${(p.t - M0) / 60}`) } })
    const uno = q => pg.uno(d, q)
    const eventos = () => JSON.parse(uno(`select coalesce(json_agg(json_build_object('tipo', tipo, 't', t_mercado, 'datos', datos) order by seq), '[]')::text from public.sim_eventos where session_id = ${L(sid)}`))
    const trades = () => JSON.parse(uno(`select coalesce(json_agg(json_build_object('pair', pair, 'side', side, 'entry', entry_price, 'exit', exit_price, 'pnl', pnl, 'neto', neto_micro, 'cerrado', closed_at) order by closed_at, evento_id), '[]')::text from public.sim_trades where session_id = ${L(sid)}`))
    const fila = async () => leeSesion(sid)
    return { c, av, fallos, vistos, animadas, linea, uno, eventos, trades, fila, envia: x => c.envia(x.tipo, x.carga) }
  }
  const cursorDe = e => (e?.estado?.esquema === 'reto@1' ? e.estado.horizonte : e?.estado?.reloj?.cursor) ?? null
  const velasEntre = (a, b) => TIEMPOS.filter(t => t > a && t <= b)
  // la misma practica en las tres sesiones: hasta el minuto 2, compra a mercado con SL 1,095 y una BUY LIMIT 1,0901 con TP 1,095
  async function prepara(s) {
    await s.av.irA(m(2))
    const a = await s.envia(OR.comandoAbrir({ pair: 'EUR/USD', side: 'BUY', lots: 1, sl: 1.095, cursor: m(2) }))
    const b = await s.envia(OR.comandoAbrir({ pair: 'EUR/USD', side: 'BUY_LIMIT', entry: 1.0901, lots: 1, tp: 1.095 }))
    return a.conclusion === 'confirmado' && b.conclusion === 'confirmado' && cursorDe(s.c.estado) === m(2)
  }

  titulo('A · Step = Play = Go to vela a vela')
  const sS = await sesion('p4s', u(1101)), sP = await sesion('p4p', u(1102)), sG = await sesion('p4g', u(1103), { limites: { minutos: 7 } })
  ver('control: las tres sesiones preparadas igual (minuto 2, una posicion y una limit)', (await prepara(sS)) && (await prepara(sP)) && (await prepara(sG)))
  const animadasAntes = { s: sS.animadas.length, p: sP.animadas.length, lp: sP.linea.length }
  let pasos = 0
  while ((cursorDe(sS.c.estado) ?? 0) < m(30) && pasos < 40) { const r = await sS.av.paso(); if (r.conclusion !== 'confirmado') break; pasos++ }
  oraculo('V1C04', 'A · Step: 28 pasos confirmados, uno por vela M1 (motivo paso), hasta el minuto 30', pasos === 28 && cursorDe(sS.c.estado) === m(30) && sS.vistos.filter(v => v.motivo === 'paso' && v.http === 200).length === 28, tx({ pasos, cursor: cursorDe(sS.c.estado) }))
  const min = x => (x == null ? null : (x - M0) / 60)
  // orden 1-125 (e): UNA llamada al Play, sin pausa del alumno; antes (de99b21) se paraba en el 10 y en el 20
  const nPlay0 = sP.vistos.length
  const rP = await sP.av.play({ lote: 10, hasta: m(30) })
  const lotesP = sP.vistos.slice(nPlay0).filter(v => v.motivo === 'play' && v.http === 200).map(v => min(v.alcanzado))
  oraculo('V1C04', 'A · Play (lotes de 10): llega al 30 en UNA llamada, sin pararse en el fill y el SL del 10 ni en el TP del 20 (lotes 12, 22, 30)',
    rP.conclusion === 'llegado' && rP.parada == null && sP.av.mostrado === m(30) && cursorDe(sP.c.estado) === m(30) && tx(lotesP) === tx([12, 22, 30]), tx({ c: rP.conclusion, parada: rP.parada ?? null, mostrado: min(sP.av.mostrado), lotes: lotesP }))
  const lP = sP.linea.slice(animadasAntes.lp)
  oraculo('V1C04', 'A · cada evento se pinta en su vela exacta (justo tras animarla) y la animacion sigue: fill+SL tras la vela 10, TP tras la 20',
    lP.indexOf('p:cierre+fill@10') === lP.indexOf('v@10') + 1 && lP.indexOf('v@11') === lP.indexOf('v@10') + 2 && lP.indexOf('p:cierre@20') === lP.indexOf('v@20') + 1 && lP.indexOf('v@21') === lP.indexOf('v@20') + 2 && lP.filter(x => x.startsWith('p:')).length === 2 && lP.at(-1) === 'v@30',
    tx(lP.filter((x, i) => x.startsWith('p:') || lP[i + 1]?.startsWith('p:') || lP[i - 1]?.startsWith('p:'))))
  const anP = sP.animadas.slice(animadasAntes.p)
  oraculo('V1C04', 'A · el Play anima cada vela del par visible UNA vez y en orden (minutos 3 a 30)', tx(anP) === tx(velasEntre(m(2), m(30))), tx(anP.map(t => (t - M0) / 60)))
  const rG = await sG.av.irA(m(30))
  const tramos = sG.vistos.filter(v => v.motivo === 'goto' && v.http === 200 && v.hasta === m(30)).map(v => (v.alcanzado - M0) / 60)
  oraculo('V1C04', 'A · Go to: llega al 30 en tramos de 7 minutos (9, 16, 23, 30), cada uno tras el 429 de los 5 s gestionado por el cliente, sin parar en los eventos del 10 y el 20', rG.conclusion === 'llegado' && cursorDe(sG.c.estado) === m(30) && tx(tramos) === tx([9, 16, 23, 30]) && sG.vistos.filter(v => v.motivo === 'goto' && v.http === 429).length >= 3, tx({ c: rG.conclusion, tramos, n429: sG.vistos.filter(v => v.http === 429).length }))
  const fS = await sS.fila(), fP = await sP.fila(), fG = await sG.fila()
  oraculo('V1C04', 'A · el mismo estado final en los tres modos (estado guardado entero)', tx(fS.estado) === tx(fP.estado) && tx(fS.estado) === tx(fG.estado), tx({ s: fS.estado?.saldo_µ, p: fP.estado?.saldo_µ, g: fG.estado?.saldo_µ }))
  const eS = sS.eventos(), eP = sP.eventos(), eG = sG.eventos()
  const tipos = eS.map(e => `${e.tipo}@${(e.t - M0) / 60}`)
  oraculo('V1C04', 'A · los mismos eventos en los tres (tipo, minuto y datos), con el fill y el SL en el 10 y el TP en el 20', tx(eS) === tx(eP) && tx(eS) === tx(eG) && tipos.filter(t => t === 'fill@10').length === 1 && tipos.filter(t => t === 'cierre@10').length === 1 && tipos.includes('cierre@20'), tx(tipos))
  oraculo('V1C04', 'A · los mismos trades en los tres (dos, con su neto)', tx(sS.trades()) === tx(sP.trades()) && tx(sS.trades()) === tx(sG.trades()) && sS.trades().length === 2, tx(sS.trades().map(t => t.neto)))
  const resP = JSON.parse(sP.uno(`select resumen::text from public.sim_recibos where session_id = ${L(u(1102))} and tipo = 'avanzar' and resumen ? 'paradas' order by id limit 1`) || 'null')
  // orden 1-182 (PSIMM3-02): Step, Play y Go to por el MISMO camino: el recibo de todo avance lleva sus paradas (antes, solo
  // el Play; el Go to confirmado sin relectura perdia el fill). Las de los tres modos, juntas, son los mismos eventos
  const paradasDe = sx => JSON.parse(sx.uno(`select coalesce(json_agg(p order by r.id, o.n), '[]')::text from public.sim_recibos r, jsonb_array_elements(r.resumen->'paradas') with ordinality o(p, n) where r.tipo = 'avanzar'`) || '[]').map(p => p.tipo + '@' + min(p.t))
  const pS = paradasDe(sS), pP = paradasDe(sP), pG = paradasDe(sG)
  oraculo('V1C04', 'A · el recibo del primer lote (2 → 12, sin cortar) lista sus paradas: el fill y el cierre del minuto 10; y (1-182) el Step y el Go to las llevan tambien: en los tres modos, las mismas', resP?.alcanzado === m(12) && resP.cortado === false && tx(resP.paradas.map(p => p.tipo + '@' + min(p.t)).sort()) === tx(['cierre@10', 'fill@10']) && tx([...pS].sort()) === tx([...pP].sort()) && tx([...pS].sort()) === tx([...pG].sort()) && tx([...pS].sort()) === tx(['cierre@10', 'cierre@20', 'fill@10']), tx({ primerLote: resP && { paradas: resP.paradas, alcanzado: min(resP.alcanzado), cortado: resP.cortado }, paso: pS, play: pP, goto: pG }))

  titulo('B · reto: el Play no se para en el breach (lo pinta en su vela)')
  const sR = await sesion('p4r', u(1201), { reto: '2F' })
  await sR.av.irA(m(5))
  ver('control: 6 lotes a mercado en el minuto 5', (await sR.envia(OR.comandoAbrir({ pair: 'EUR/USD', side: 'BUY', lots: 6, cursor: m(5) }))).conclusion === 'confirmado')
  const lR0 = sR.linea.length
  const pr = await sR.av.play({ lote: 10 })
  const lR = sR.linea.slice(lR0)
  oraculo('V1C04', 'B · el Play no se para en el breach: lo pinta (con el cierre que fuerza) justo tras la vela 10 y acaba porque la sesion termino (terminada, nunca parado), con el reto en breach',
    pr.conclusion === 'terminada' && pr.parada == null && lR.indexOf('p:breach+cierre@10') === lR.indexOf('v@10') + 1 && lR.at(-1) === 'p:breach+cierre@10' && sR.av.mostrado === m(10) && cursorDe(sR.c.estado) === m(10) && sR.c.estado.estado.estado === 'breach',
    tx({ c: pr.conclusion, p: pr.parada ?? null, en: (cursorDe(sR.c.estado) - M0) / 60, linea: lR.slice(-3) }))
  const n0 = sR.vistos.length, pr2 = await sR.av.play({ lote: 10 })
  oraculo('V1C04', 'B · tras el breach, otro Play no avanza: termina (como mucho un comando, sin progreso)', pr2.conclusion === 'terminada' && cursorDe(sR.c.estado) === m(10) && sR.vistos.length - n0 <= 1, tx({ c: pr2.conclusion, comandos: sR.vistos.length - n0 }))

  titulo('C · Step rapido: mas de 10 por segundo')
  const sQ = await sesion('p4q', u(1301))
  await sQ.av.irA(m(2))
  const c0 = cursorDe(sQ.c.estado), v0 = sQ.c.estado.version
  sQ.uno(`update public.sim_alumnos set pasos_ventana_desde = clock_timestamp(), pasos_en_ventana = 10 where user_id = ${L(AL)}`)
  const n1 = sQ.vistos.length
  const rs = await Promise.all(Array.from({ length: 15 }, () => sQ.av.paso()))
  const vq = sQ.vistos.slice(n1)
  const e429 = vq.filter(v => v.http === 429 && v.motivo_r === 'demasiados_pasos')
  oraculo('V1C04', 'C · el servidor contesta 429 demasiados_pasos (tope de sim-006) al Step rapido', e429.length >= 1, tx(vq.map(v => v.http)))
  const ok = vq.filter(v => v.http === 200)
  oraculo('V1C04', 'C · cada 429 se reintenta con la MISMA clave y se confirma; 15 claves distintas confirmadas una vez cada una', e429.every(e => ok.some(o => o.command_id === e.command_id)) && new Set(ok.map(o => o.command_id)).size === 15 && ok.length === 15 && rs.every(r => r.conclusion === 'confirmado'), tx({ ok: ok.length, claves: new Set(ok.map(o => o.command_id)).size, conclusiones: [...new Set(rs.map(r => r.conclusion))] }))
  oraculo('V1C04', 'C · ni se pierde ni se duplica: 15 velas exactas y 15 versiones', cursorDe(sQ.c.estado) === TIEMPOS[TIEMPOS.indexOf(c0) + 15] && sQ.c.estado.version === v0 + 15, tx({ velas: TIEMPOS.indexOf(cursorDe(sQ.c.estado)) - TIEMPOS.indexOf(c0), versiones: sQ.c.estado.version - v0 }))

  titulo('D · respuesta perdida y reintento')
  const sD = await sesion('p4d', u(1401))
  await sD.av.irA(m(2))
  const d0 = cursorDe(sD.c.estado), dv = sD.c.estado.version
  sD.fallos.push({ pierde: 'despues', motivo: 'paso' })
  const p1 = await sD.av.paso()
  oraculo('V1C04', 'D · Step con la respuesta perdida tras confirmarse: incierto y en la cola (la pantalla no lo da por hecho)', p1.conclusion === 'incierto' && sD.c.pendientes().length === 1, tx({ c: p1.conclusion, cola: sD.c.pendientes().length }))
  const p2 = await sD.av.paso()
  const re = sD.vistos.filter(v => v.command_id === sD.vistos.find(x => x.motivo === 'paso').command_id)
  oraculo('V1C04', 'D · el siguiente Step reenvia la MISMA clave (recibo repetido) y luego avanza: 2 velas, 2 versiones, ni 1 ni 3', p2.conclusion === 'confirmado' && re.length === 2 && re[1].repetido && cursorDe(sD.c.estado) === TIEMPOS[TIEMPOS.indexOf(d0) + 2] && sD.c.estado.version === dv + 2, tx({ re: re.map(x => x.http + (x.repetido ? 'r' : '')), velas: TIEMPOS.indexOf(cursorDe(sD.c.estado)) - TIEMPOS.indexOf(d0) }))
  sD.fallos.push({ pierde: 'antes', motivo: 'paso' })
  const d1 = cursorDe(sD.c.estado)
  const p3 = await sD.av.paso(), p4 = await sD.av.paso()
  oraculo('V1C04', 'D · peticion que no llega: incierto; el siguiente Step la envia una vez y luego el suyo: 2 velas', p3.conclusion === 'incierto' && p4.conclusion === 'confirmado' && cursorDe(sD.c.estado) === TIEMPOS[TIEMPOS.indexOf(d1) + 2] && sD.c.pendientes().length === 0, tx({ p3: p3.conclusion, p4: p4.conclusion, velas: TIEMPOS.indexOf(cursorDe(sD.c.estado)) - TIEMPOS.indexOf(d1) }))
  const d2 = cursorDe(sD.c.estado), an0 = sD.animadas.length
  sD.fallos.push({ pierde: 'despues', motivo: 'play' })
  const q1 = await sD.av.play({ lote: 3, hasta: TIEMPOS[TIEMPOS.indexOf(d2) + 9] })
  const q2 = await sD.av.play({ lote: 3, hasta: TIEMPOS[TIEMPOS.indexOf(d2) + 9] })
  const anD = sD.animadas.slice(an0)
  oraculo('V1C04', 'D · Play con una respuesta perdida: para incierto; al reanudar recupera la misma clave y llega: 9 velas exactas, cada una animada una vez',
    q1.conclusion === 'incierto' && q2.conclusion === 'llegado' && cursorDe(sD.c.estado) === TIEMPOS[TIEMPOS.indexOf(d2) + 9] && tx(anD) === tx(velasEntre(d2, TIEMPOS[TIEMPOS.indexOf(d2) + 9])), tx({ q1: q1.conclusion, q2: q2.conclusion, animadas: anD.length }))

  titulo('F · el tope de tamaño del servidor (orden 1-125 f)')
  const sF = await sesion('p4f', u(1501))
  await sF.av.irA(m(2))
  sF.uno('update public.sim_alumnos set siguiente_avance_desde = null')
  const resumenDe = cid => JSON.parse(sF.uno(`select resumen::text from public.sim_recibos where command_id = ${L(cid)}`) || 'null')
  const fQ = await sF.c.envia('avanzar', { hasta: m(200), motivo: 'paso' })
  const vP = sF.vistos.at(-1), rsP = resumenDe(vP.command_id)
  oraculo('V1C04', 'F · un Go to marcado «paso» (hasta el minuto 200): el servidor lo corta en 1 minuto de mercado (el 3), cortado, minutos 1',
    fQ.conclusion === 'confirmado' && vP.http === 200 && vP.alcanzado === m(3) && cursorDe(sF.c.estado) === m(3) && rsP?.cortado === true && rsP?.minutos === 1, tx({ c: fQ.conclusion, alcanzado: min(vP.alcanzado), resumen: rsP && { cortado: rsP.cortado, minutos: rsP.minutos } }))
  const nF = sF.vistos.length
  const fH = await sF.av.irA(m(6))
  const gF = sF.vistos.slice(nF).filter(v => v.motivo === 'goto').map(v => v.http + (v.motivo_r ? ' ' + v.motivo_r : ''))
  oraculo('V1C04', 'F · y el Go to de verdad justo despues sigue teniendo sus 5 s: primero 429 demasiados_avances, luego llega', fH.conclusion === 'llegado' && gF[0] === '429 demasiados_avances' && gF.at(-1) === '200', tx(gF))
  const fY = await sF.c.envia('avanzar', { hasta: m(500), motivo: 'play' })
  const vY = sF.vistos.at(-1), rsY = resumenDe(vY.command_id)
  oraculo('V1C04', `F · un «play» hasta el minuto 500: cortado en LOTE_PLAY_MAX (${TO6?.LOTE_PLAY_MAX}) minutos de mercado (el 106)`,
    TO6?.LOTE_PLAY_MAX === 100 && fY.conclusion === 'confirmado' && vY.alcanzado === m(106) && rsY?.cortado === true && rsY?.minutos === 100, tx({ c: fY.conclusion, alcanzado: min(vY.alcanzado), resumen: rsY && { cortado: rsY.cortado, minutos: rsY.minutos } }))
  const c6 = cursorDe(sF.c.estado), i6 = TIEMPOS.indexOf(c6), nY = sF.vistos.length
  const fL = await sF.av.play({ lote: 500, hasta: TIEMPOS[i6 + 150] })
  const pedidos = sF.vistos.slice(nY).filter(v => v.motivo === 'play' && v.http === 200).map(v => TIEMPOS.indexOf(v.hasta) - i6)
  oraculo('V1C04', 'F · el cliente no pide un lote mayor que LOTE_PLAY_MAX: lote 500 → pide 100 velas y luego las 50 que faltan, y llega', fL.conclusion === 'llegado' && tx(pedidos) === tx([100, 150]) && cursorDe(sF.c.estado) === TIEMPOS[i6 + 150], tx({ c: fL.conclusion, pedidos }))

  titulo('E · apagado')
  const usos = []
  const recorre = dir => { if (!existsSync(dir)) return; for (const n of readdirSync(dir)) { const p = path.join(dir, n); if (statSync(p).isDirectory()) recorre(p); else if (/\.(js|jsx|mjs)$/.test(n) && /sim\/v1\//.test(readFileSync(p, 'utf8'))) usos.push(path.relative(REPO, p)) } }
  recorre(path.join(REPO, 'pages')); recorre(path.join(REPO, 'components'))
  // orden 1-127 (i): tambien el modal de reto (crea el reto v1 por /api/sim/crear con la bandera encendida)
  // orden 1-195 (H8): y la configuracion del grafico (firmaV1: con la bandera apagada, la consulta tal cual)
  // orden 1-197 (PSIMM8-01): y el progreso (usePairData: la firma y la guarda v1 por la sesion de su id, lib/sim/v1/firma-sesion.js;
  // con la bandera apagada, modoV1 es falso y la consulta sale tal cual)
  const ENCENDIDO = ['components/_SessionInner.js', 'components/useChallengeFlow.js', 'components/useSesionV1.js', 'components/useTradingActions.js', 'pages/dashboard.js', 'components/ChallengeSetupModal.js', 'components/ChartConfigPanel.js', 'components/usePairData.js']
  const BA = await importa('lib/sim/v1/bandera.js').catch(() => null)
  const antes = process.env.NEXT_PUBLIC_SIM_V1_PANTALLA; delete process.env.NEXT_PUBLIC_SIM_V1_PANTALLA
  const apagada = BA ? BA.pantallaV1() === false : true
  if (antes !== undefined) process.env.NEXT_PUBLIC_SIM_V1_PANTALLA = antes
  oraculo('V1C04', 'E · solo los ficheros del encendido (pieza 6-7) importan lib/sim/v1/, y sin la variable la bandera de cliente esta apagada', usos.every(f => ENCENDIDO.includes(f)) && apagada, tx({ usos, apagada }))
} finally { pg.cierra() }
fin()
