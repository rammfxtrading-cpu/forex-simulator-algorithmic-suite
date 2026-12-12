/**
 * V1C23 · GET /api/sim/trozos: LOS MANIFIESTOS Y LOS TROZOS DEL MOTOR, PARA EL MOTOR DEL NAVEGADOR (orden 1-334, bloque 1;
 * diseño del Play local § 4.5, G2: «el navegador calcula con EL MISMO motor y LOS MISMOS trozos; manda el servidor»).
 * lib/servidor/trozos.mjs con un almacen en memoria (el mercado publicado con lib/mercado/publica-v1, como v1c16) y la fila
 * de la sesion construida con lib/servidor/crear.mjs estadoInicial (sin PostgreSQL: el endpoint no toca la base).
 *   A · los manifiestos: los NUEVE pares que fija el estado (practica y reto), con la identidad fijada (no la vigente) y el
 *       manifiesto entero, igual al que lee el comando (manifiestosFijados)
 *   B · los trozos: cada dia del manifiesto en la ventana, en gzip y base64; descomprimidos son BYTE A BYTE el trozo que la
 *       fuente del comando pasa a MF.leeTrozo, con el sha256 del manifiesto
 *   C · G2 por adelantado: con lo que devuelve el endpoint, la fuente del motor (creaFuente, la misma) da el mismo tramo, y
 *       CA.avanza (EL MISMO motor) el mismo estado serializado, byte a byte, que con las fuentes del comando
 *   D · un trozo alterado en el almacen no sale (faltan: trozo_alterado) y la fuente del navegador se detiene en ese dia,
 *       como la del comando; uno que no esta: trozo_no_disponible
 *   E · el acceso y la carga: otro alumno 404, borrada 410, no v1 409, ventana de mas de 15 dias / clave de mas / desde sin
 *       hasta 422; el mercado ilegible 503 mercado_no_disponible
 * Datos inventados. Sin red.
 */
import { gunzipSync } from 'node:zlib'
import { anclados, siguiente } from '../mercado-ancla.mjs'
const { titulo, ver, oraculo, fin, importa, escenario } = await import('../lib.mjs')
const TZ = await importa('lib/servidor/trozos.mjs').catch(() => null)
const P = await importa('lib/mercado/publicador-v1.mjs'), PV = await importa('lib/mercado/publica-v1.mjs')
const { minutoCerrado } = await importa('lib/mercado/calidad.mjs')
const CR = await importa('lib/servidor/crear.mjs'), SO = await importa('lib/servidor/sobre.mjs'), ME = await importa('lib/servidor/mercado.mjs')
const CA = await importa('lib/motor/cartera.mjs'), FU = await importa('lib/motor/fuente.mjs'), MF = await importa('lib/motor/manifiesto.mjs')
const { cerrojoEnMemoria } = await import('../cerrojo-falso.mjs')
const tx = x => JSON.stringify(x, (k, v) => (typeof v === 'bigint' ? `${v}n` : v))
const u = k => `00000000-0000-4000-8000-${String(k).padStart(12, '0')}`
const D = d => Date.parse(d + 'T00:00:00Z') / 1000
const M0 = D('2025-01-06')
const PX = { AUDCAD: 0.9, AUDUSD: 0.65, GBPJPY: 190.5, GBPUSD: 1.3, NZDUSD: 0.6, USDCAD: 1.37, USDCHF: 0.88, USDJPY: 150.2 }
// EURUSD distinto en cada minuto; el resto, constante (como v1c16)
function velasDe(par) {
  const o = []
  for (let t = M0; t < M0 + 5 * 86400; t += 60) {
    if (minutoCerrado(t)) continue
    if (par !== 'EURUSD') { o.push({ time: t, open: PX[par], high: PX[par], low: PX[par], close: PX[par], volume: 1 }); continue }
    const k = (t - M0) / 60, op = 110000 + (k % 997)
    o.push({ time: t, open: op / 1e5, high: (op + 7) / 1e5, low: (op - 5) / 1e5, close: (op + 3) / 1e5, volume: 1 + (k % 5) })
  }
  return o
}
function almacen() { const o = new Map(); let roto = false; return { o, romper(v) { roto = v }, async lee(r) { if (roto) throw new Error('almacen caido'); return o.has(r) ? Buffer.from(o.get(r)) : null }, async sube(r, b, { upsert = false } = {}) { if (!upsert && o.has(r)) return 'existe'; o.set(r, Buffer.from(b)); return 'ok' }, async borra(r) { o.delete(r); return 'ok' }, async lista() { return [...o.keys()] } } }
escenario({})

if (!TZ?.ordenTrozos) {
  for (const x of ['A', 'B', 'C', 'D', 'E']) oraculo('V1C23', `${x} · sin lib/servidor/trozos.mjs el navegador no tiene los trozos del motor`, false, 'no esta')
  fin()
}

const mercado = almacen()
const planes11 = anclados(SO.PARES.map(par => P.planificaPar({ par, velas: velasDe(par), texto: '', anterior: null, diasAceptados: new Map() })), '2025-12-31')
await PV.publica({ cerrojo: cerrojoEnMemoria(), almacen: mercado, planes: planes11, dueno: 'mercado-v1-publica', ahora: '2026-10-14T09:00:00.000Z' })
const v11 = (await ME.manifiestosVigentes(mercado, SO.PARES)).fijados
const AL = u(1), OTRO = u(2)
const fila = (estado, extra = {}) => ({ id: u(10), user_id: AL, motor_version: 1, terminal: null, estado: JSON.parse(CA.serializa(estado)), ...extra })
const practica = CR.estadoInicial({ capital: '100000', challenge_type: null, date_from: '2025-01-06' }, v11).estado
const reto = CR.estadoInicial({ capital: '100000', challenge_type: '2F', date_from: '2025-01-06' }, v11).estado
// despues de crear, el vigente pasa a v1.2: las sesiones siguen fijando v1.1
await PV.publica({ cerrojo: cerrojoEnMemoria(), almacen: mercado, planes: planes11.map(p => siguiente(p, '2026-01-07')), dueno: 'mercado-v1-publica', ahora: '2026-10-14T09:30:00.000Z' })
const v12 = (await ME.manifiestosVigentes(mercado, SO.PARES)).fijados
ver('control: el vigente es v1.2 y la sesion fija v1.1', v12.EURUSD !== v11.EURUSD && FU.mercadoEfectivo(practica.versiones, 'EURUSD') === v11.EURUSD)

const filas = new Map([[u(10), fila(practica)], [u(11), fila(reto, { id: u(11) })]])
const puertos = (extra = {}) => ({ almacen: mercado, leeSesion: async id => filas.get(id) ?? null, ...extra })
const pide = (cuerpo, { actor = AL, p = puertos() } = {}) => TZ.ordenTrozos({ actor, cuerpo, puertos: p })
const bytesDe = t => gunzipSync(Buffer.from(t.gz, 'base64'))

titulo('A · los manifiestos fijados de los nueve pares')
const mPrac = await pide({ session_id: u(10) }), mReto = await pide({ session_id: u(11) })
const delComando = await ME.manifiestosFijados(mercado, practica.versiones, practica.pares)
oraculo('V1C23', 'A · practica: 200 con los NUEVE pares, cada uno con la identidad fijada en el estado (v1.1), no la vigente (v1.2)',
  mPrac.http === 200 && Object.keys(mPrac.cuerpo.fijados).length === 9 && SO.PARES.every(par => mPrac.cuerpo.fijados[par] === v11[par] && mPrac.cuerpo.fijados[par] !== v12[par]), tx(mPrac.cuerpo.fijados ?? mPrac.cuerpo).slice(0, 300))
oraculo('V1C23', 'A · el manifiesto que sale es EL MISMO que lee el comando (manifiestosFijados), entero y por par',
  mPrac.http === 200 && SO.PARES.every(par => tx(mPrac.cuerpo.manifiestos[par]) === tx(delComando[par]) && MF.fija(mPrac.cuerpo.manifiestos[par]) === v11[par]))
oraculo('V1C23', 'A · un reto (el estado con su motor dentro) da los mismos nueve',
  mReto.http === 200 && SO.PARES.every(par => mReto.cuerpo.fijados[par] === v11[par]), tx(mReto.cuerpo).slice(0, 200))

titulo('B · los trozos, byte a byte los del comando')
const vent = await pide({ session_id: u(10), desde: '2025-01-05', hasta: '2025-01-12' })
const lector = ME.creaLector({ almacen: mercado, cache: ME.creaCache() })
let todos = true, n = 0, detalle = ''
for (const par of SO.PARES) {
  const m = delComando[par], dias = m.dias.filter(d => d.dia >= '2025-01-05' && d.dia <= '2025-01-12')
  const crudos = await lector.trozos(par, dias)
  const salen = vent.cuerpo?.trozos?.[par] ?? []
  if (salen.length !== dias.length) { todos = false; detalle = `${par}: ${salen.length} de ${dias.length}`; continue }
  dias.forEach((d, k) => { n++; const b = bytesDe(salen[k]); if (salen[k].dia !== d.dia || salen[k].sha256 !== d.sha256 || !b.equals(crudos[k]) || MF.leeTrozo(m, d.dia, b).velas.length !== d.velas) { todos = false; detalle = `${par} ${d.dia}` } })
}
oraculo('V1C23', `B · cada dia del manifiesto en la ventana sale, y descomprimido es BYTE A BYTE el trozo de la fuente del comando, con su sha256 (${n} trozos, 9 pares)`,
  vent.http === 200 && todos && n > 9, detalle || tx(vent.cuerpo).slice(0, 200))
oraculo('V1C23', 'B · nada en «faltan» con el mercado sano', vent.http === 200 && SO.PARES.every(par => vent.cuerpo.faltan[par].length === 0), tx(vent.cuerpo?.faltan))

titulo('C · G2 por adelantado: la misma fuente y el mismo motor dan el mismo estado')
// lo que haria el navegador: de la respuesta, las fuentes con creaFuente y MF.leeTrozo (los mismos). Un dia en faltan como
// trozo_alterado se le da VACIO: MF.leeTrozo lo rechaza igual (trozo_alterado), como el comando con un trozo ilegible
// (mercado.mjs: Buffer.alloc(0)); uno trozo_no_disponible, null (la fuente: trozo_no_disponible)
function fuentesDelNavegador(man, ven) {
  const out = {}
  for (const par of Object.keys(man.fijados)) {
    const porDia = new Map((ven.trozos[par] ?? []).map(t => [t.dia, bytesDe(t)]))
    for (const f of ven.faltan?.[par] ?? []) if (f.motivo === 'trozo_alterado') porDia.set(f.dia, Buffer.alloc(0))
    out[par] = FU.creaFuente({ manifiesto: man.manifiestos[par], fijado: man.fijados[par], leeTrozo: dia => porDia.get(dia) ?? null })
  }
  return out
}
const HASTA = D('2025-01-08') + 15 * 3600
const fNav = fuentesDelNavegador(mPrac.cuerpo, vent.cuerpo)
const fSrv = await ME.creaLector({ almacen: mercado, cache: ME.creaCache() }).fuentes(delComando, { desde: M0, hasta: HASTA })
oraculo('V1C23', 'C · el tramo de EURUSD (6-ene a 8-ene 15:00) es el mismo con las dos fuentes, vela a vela',
  tx(fNav.EURUSD.tramo(null, HASTA, { desde: M0 })) === tx(fSrv.EURUSD.tramo(null, HASTA, { desde: M0 })))
// con una posicion abierta, para que el avance haga algo (el motor real; sin red ni base): hasta el 7-ene 10:00 con las
// fuentes del comando, un BUY a mercado con SL y TP, y desde ahi los dos avances que se comparan
const T1 = D('2025-01-07') + 10 * 3600
const e1 = CA.avanza(practica, T1, fSrv, { desde: M0 }).estado
const ab = CA.aplica(e1, { tipo: 'abrir', par: 'EURUSD', lado: 'BUY', orden: 'mercado', lotes: '1', sl: '1.10', tp: '1.11', cotizadoEn: e1.reloj.cursor }, {})
const conPos = ab.estado
ver('control: el BUY se abrio en el 7-ene 10:00', e1.reloj.cursor === T1 && conPos.posiciones.length === 1, tx({ cursor: e1.reloj.cursor, res: ab.resultado }).slice(0, 300))
const eN = CA.avanza(conPos, HASTA, fNav, { desde: M0 }), eS = CA.avanza(conPos, HASTA, fSrv, { desde: M0 })
oraculo('V1C23', 'C · CA.avanza con las fuentes del navegador da EL MISMO estado serializado y los mismos eventos que con las del comando (byte a byte)',
  CA.serializa(eN.estado) === CA.serializa(eS.estado) && tx(eN.eventos) === tx(eS.eventos) && eN.estado.reloj.cursor != null, tx({ n: eN.estado.reloj.cursor, s: eS.estado.reloj.cursor, ev: eN.eventos.length }))

titulo('D · un trozo alterado o que no esta')
const mE = delComando.EURUSD, d8 = mE.dias.find(d => d.dia === '2025-01-08'), d9 = mE.dias.find(d => d.dia === '2025-01-09')
const r8 = PV.rutaTrozo('EURUSD', d8.dia, d8.sha256), r9 = PV.rutaTrozo('EURUSD', d9.dia, d9.sha256)
const bueno8 = mercado.o.get(r8), bueno9 = mercado.o.get(r9)
const crudo8 = PV.descomprime(bueno8); crudo8[crudo8.length - 1] ^= 1
mercado.o.set(r8, PV.comprime(crudo8)); mercado.o.delete(r9)
const alt = await pide({ session_id: u(10), desde: '2025-01-05', hasta: '2025-01-12' }, { p: puertos({ cache: ME.creaCache() }) })
oraculo('V1C23', 'D · el 8-ene alterado no sale y va a faltan como trozo_alterado; el 9-ene, que no esta, como trozo_no_disponible',
  alt.http === 200 && !alt.cuerpo.trozos.EURUSD.some(t => t.dia === '2025-01-08' || t.dia === '2025-01-09')
  && tx(alt.cuerpo.faltan.EURUSD) === tx([{ dia: '2025-01-08', motivo: 'trozo_alterado' }, { dia: '2025-01-09', motivo: 'trozo_no_disponible' }]), tx(alt.cuerpo.faltan?.EURUSD))
const fNav2 = fuentesDelNavegador(mPrac.cuerpo, alt.cuerpo)
const fSrv2 = await ME.creaLector({ almacen: mercado, cache: ME.creaCache() }).fuentes(delComando, { desde: M0, hasta: HASTA })
const tN = fNav2.EURUSD.tramo(null, HASTA, { desde: M0 }), tS = fSrv2.EURUSD.tramo(null, HASTA, { desde: M0 })
oraculo('V1C23', 'D · la fuente del navegador se detiene en el 8-ene como la del comando (misma detencion, mismas velas)',
  tN.detencion?.dia === '2025-01-08' && tx(tN.detencion) === tx(tS.detencion) && tN.velas.length === tS.velas.length, tx({ n: tN.detencion, s: tS.detencion }))
mercado.o.set(r8, bueno8); mercado.o.set(r9, bueno9)

titulo('E · el acceso y la carga')
const otro = await pide({ session_id: u(10) }, { actor: OTRO })
const nadie = await pide({ session_id: u(99) })
filas.set(u(12), fila(practica, { id: u(12), terminal: 'borrada' })); filas.set(u(13), fila(practica, { id: u(13), motor_version: 0 }))
const borrada = await pide({ session_id: u(12) }), v0 = await pide({ session_id: u(13) })
oraculo('V1C23', 'E · otro alumno 404, sin fila 410, borrada 410, no v1 409 no_es_v1',
  otro.http === 404 && otro.cuerpo.motivo === 'sesion_no_encontrada' && nadie.http === 410 && borrada.http === 410 && v0.http === 409 && v0.cuerpo.motivo === 'no_es_v1', tx([otro.http, nadie.http, borrada.http, v0.http]))
// del 1 al 15, 15 dias de calendario (la ventana de la fuente del comando); del 1 al 16, 16
const largo = await pide({ session_id: u(10), desde: '2025-01-01', hasta: '2025-01-16' })
const justo = await pide({ session_id: u(10), desde: '2025-01-01', hasta: '2025-01-15' })
const mas = await pide({ session_id: u(10), par: 'EURUSD' }), sinHasta = await pide({ session_id: u(10), desde: '2025-01-01' }), malDia = await pide({ session_id: u(10), desde: '2025-02-30', hasta: '2025-03-01' })
oraculo('V1C23', 'E · 15 dias de calendario valen y 16 no (422 hasta); una clave de mas, desde sin hasta y un dia que no existe: 422',
  justo.http === 200 && largo.http === 422 && largo.cuerpo.en === 'hasta' && mas.http === 422 && mas.cuerpo.en === 'par' && sinHasta.http === 422 && malDia.http === 422 && malDia.cuerpo.en === 'desde',
  tx([justo.http, largo.cuerpo?.en, mas.cuerpo?.en, sinHasta.cuerpo?.en, malDia.cuerpo?.en]))
mercado.romper(true)
const caido = await pide({ session_id: u(10) }, { p: puertos({ cache: ME.creaCache() }) })
mercado.romper(false)
oraculo('V1C23', 'E · con el mercado ilegible: 503 mercado_no_disponible, con su codigo', caido.http === 503 && caido.cuerpo.motivo === 'mercado_no_disponible' && !!caido.cuerpo.codigo, tx(caido))
fin()
