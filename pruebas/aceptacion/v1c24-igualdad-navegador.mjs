/**
 * V1C24 · G2: EL MOTOR DEL NAVEGADOR Y EL DEL SERVIDOR DAN EL MISMO ESTADO, BYTE A BYTE (orden 1-334, bloque 2; diseño del
 * Play local § 4.3–4.4). Un FUZZ con semilla fija: secuencias de comandos al azar (abrir a mercado, limit y stop con SL/TP,
 * modificar SL/TP y precio, cierres parciales y totales, cancelar, y avances paso / play / goto, en varios pares: el cambio
 * de par) contra lib/servidor REAL + PostgreSQL desechable (sim_comando de verdad), en una practica y en un reto 2F.
 * Antes de cada comando, el motor del navegador (lib/sim/v1/motor-navegador.mjs: el que usa el Worker) calcula con la fila
 * confirmada y los trozos de GET /api/sim/trozos; despues, la fila que confirmo el servidor. ORACULOS, por sesion:
 *   · el estado: CA.serializa del estado confirmado = el del navegador, en TODOS los comandos aceptados (y si el servidor
 *     corto el avance antes, por su presupuesto de tiempo, el navegador recalcula hasta el `alcanzado` del recibo: lo que
 *     hara la pantalla al reconciliar, § 4.4)
 *   · los rechazos: el mismo http y el mismo motivo (422, rechazado por el motor…)
 *   · lo que pinta la pantalla: las mismas paradas (fill, cierre, breach con su saldo) y el mismo alcanzado
 *   · cobertura: el fuzz llega a ejecutar fills de pendientes, SL o TP, parciales y comandos en al menos 3 pares (si no, el
 *     oraculo no probaria lo que dice: CONTROL)
 * Semilla: V1C24_SEMILLA (por defecto 20261212); comandos por sesion: V1C24_N (por defecto 70). Datos inventados. Sin red.
 */
import { gunzipSync } from 'node:zlib'
import { anclados } from '../mercado-ancla.mjs'
const { titulo, ver, oraculo, fin, importa, fuente, escenario } = await import('../lib.mjs')
const MN = await importa('lib/sim/v1/motor-navegador.mjs').catch(e => ({ error: e }))
const TZ = await importa('lib/servidor/trozos.mjs').catch(() => null)
if (MN.error || !TZ?.ordenTrozos) { oraculo('V1C24', 'sin el motor del navegador (lib/sim/v1/motor-navegador.mjs) o sin /api/sim/trozos no hay estado provisional que comparar', false, String(MN.error?.message ?? 'no esta')); fin() }
const { hayPostgres } = await import('../pg-ensayo.mjs')
if (!hayPostgres()) { ver('PostgreSQL 17 local: NO hay', false); fin() }
const { montajeV1, L, conUidDelMontaje, deEnsayoV15: deEnsayo } = await import('../montaje-v1.mjs')
const { cerrojoEnMemoria } = await import('../cerrojo-falso.mjs')
const P = await importa('lib/mercado/publicador-v1.mjs'), PV = await importa('lib/mercado/publica-v1.mjs')
const { minutoCerrado } = await importa('lib/mercado/calidad.mjs')
const CR = await importa('lib/servidor/crear.mjs'), TO = await importa('lib/servidor/tomar.mjs'), SO = await importa('lib/servidor/sobre.mjs')
const CO = await importa('lib/servidor/comando.mjs'), ME = await importa('lib/servidor/mercado.mjs')
const CA = await importa('lib/motor/cartera.mjs'), IN = await importa('lib/motor/instrumentos.mjs')
const tx = x => JSON.stringify(x, (k, v) => (typeof v === 'bigint' ? `${v}n` : v))
// canonico: las claves ordenadas (el recibo del servidor sale de jsonb, que las reordena; el contenido es lo que cuenta)
const canon = x => JSON.stringify(x, (k, v) => (typeof v === 'bigint' ? `${v}n` : v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.keys(v).sort().map(j => [j, v[j]])) : v))
const S4B = conUidDelMontaje(fuente('sql/sim-004b-contrato-v1.sql')), S6 = deEnsayo(fuente('sql/sim-006-tope-de-pasos.sql'))
// ronda 1 de la 1-338 (montaje): el servidor del Play local es el de sim-012 (segundo_plano), aplicada tras sim-006
const S12 = deEnsayo(fuente('sql/sim-012-segundo-plano.sql'))
const u = k => `00000000-0000-4000-8000-${String(k).padStart(12, '0')}`
const D = d => Date.parse(d + 'T00:00:00Z') / 1000
const M0 = D('2025-01-06')
const SEMILLA = Number(process.env.V1C24_SEMILLA || 20261212), N = Number(process.env.V1C24_N || 70)

// el azar con semilla (mulberry32): el mismo fuzz cada vez
function azar(semilla) { let a = semilla >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296 } }
// el mercado: los 9 pares con un paseo al azar por minuto (semilla por par), del 6 al 10-ene-2025
const BASE = { AUDCAD: 0.9, AUDUSD: 0.65, EURUSD: 1.1, GBPJPY: 190.5, GBPUSD: 1.3, NZDUSD: 0.6, USDCAD: 1.37, USDCHF: 0.88, USDJPY: 150.2 }
function velasDe(par) {
  const r = azar(SEMILLA ^ par.split('').reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7))
  const d = IN.instrumento(par).digitos, tick = 10 ** -d, red = x => Number(x.toFixed(d))
  let p = BASE[par]
  const o = []
  for (let t = M0; t < M0 + 5 * 86400; t += 60) {
    if (minutoCerrado(t)) continue
    const op = p, paso = (r() - 0.5) * 12 * tick * 10
    const cl = red(op + paso), hi = red(Math.max(op, cl) + r() * 6 * tick * 10), lo = red(Math.min(op, cl) - r() * 6 * tick * 10)
    o.push({ time: t, open: red(op), high: hi, low: lo, close: cl, volume: 1 + Math.floor(r() * 9) })
    p = cl
  }
  return o
}
function almacen() { const o = new Map(); return { o, async lee(r) { return o.has(r) ? Buffer.from(o.get(r)) : null }, async sube(r, b, { upsert = false } = {}) { if (!upsert && o.has(r)) return 'existe'; o.set(r, Buffer.from(b)); return 'ok' }, async borra(r) { o.delete(r); return 'ok' }, async lista() { return [...o.keys()] } } }
const mercado = almacen()
await PV.publica({ cerrojo: cerrojoEnMemoria(), almacen: mercado, planes: anclados(SO.PARES.map(par => P.planificaPar({ par, velas: velasDe(par), texto: '', anterior: null, diasAceptados: new Map() })), '2025-12-31'), dueno: 'mercado-v1-publica', ahora: '2026-10-14T09:00:00.000Z' })
escenario({})
const AL = u(1)
let nId = 240000
const nuevoId = () => u(++nId)

const pg = montajeV1()
const cobertura = { fill: 0, cierreSL: 0, cierreTP: 0, parcial: 0, pares: new Set(), rechazados: 0, aceptados: 0, cortados: 0 }
try {
  pg.arranca()
  const d = 'v1c24'
  pg.base(d)
  const a4 = pg.comoEjecutor(d, S4B), a6 = ((r6, r12) => ({ ok: r6.ok && r12.ok, err: r6.err + r12.err }))(pg.comoEjecutor(d, S6), pg.comoEjecutor(d, S12))
  ver('control: sim-004b y sim-006 aplicadas', a4.ok && a6.ok, (a4.err + a6.err).slice(0, 200))
  pg.alumno(d, AL)
  const uno = q => pg.uno(d, q)
  const leeSesion = async id => { const t = uno(`select row_to_json(s)::text from public.sim_sessions s where id = ${L(id)}`); return t ? JSON.parse(t) : null }
  const puertos = { almacen: mercado, rpc: pg.rpc(d), parDeId: pg.parDeId(d), leeSesion, ahora: () => Date.parse('2026-10-14T10:00:00Z') }
  const libera = () => uno('update public.sim_alumnos set siguiente_avance_desde = null, pasos_ventana_desde = null, pasos_en_ventana = 0')

  // sabotaje (el CONTROL del detector): al navegador se le da un dia de EURUSD como alterado; el servidor lo tiene bien
  async function sesion(nombre, challenge_type, { n = N, sabotaje = null } = {}) {
    titulo(`${nombre}: ${n} comandos al azar (semilla ${SEMILLA})`)
    const sid = nuevoId()
    const c = await CR.ordenCrear({ actor: AL, cuerpo: { session_id: sid, command_id: nuevoId(), epoca: 1, name: nombre, pair: 'EUR/USD', timeframe: 'M1', date_from: '2025-01-06', date_to: '2025-12-31', capital: '100000', challenge_type }, puertos })
    ver(`control: ${nombre} creada`, c.http === 201, tx(c).slice(0, 300))
    const t = await TO.ordenTomar({ actor: AL, cuerpo: { session_id: sid, command_id: nuevoId(), epoca: 1, cliente_id: 'v1c24', forzar: true }, puertos })
    const testigo = t.cuerpo?.testigo
    // el motor del navegador, con lo que da /api/sim/trozos
    const m0 = await TZ.ordenTrozos({ actor: AL, cuerpo: { session_id: sid }, puertos })
    const mn = MN.creaMotorNavegador({ fijados: m0.cuerpo.fijados, manifiestos: m0.cuerpo.manifiestos })
    async function cargaTrozos(faltan) {
      // ventanas de ≤ 15 dias que cubren lo que falta
      let k = 0
      while (k < faltan.length) {
        const desde = faltan[k].dia, tope = new Date(D(desde) * 1000 + 14 * 86400000).toISOString().slice(0, 10)
        let hasta = desde
        while (k < faltan.length && faltan[k].dia <= tope) hasta = faltan[k++].dia
        const w = await TZ.ordenTrozos({ actor: AL, cuerpo: { session_id: sid, desde, hasta }, puertos })
        if (w.http !== 200) throw new Error(`trozos ${desde}..${hasta}: ${w.http}`)
        if (sabotaje) { const t = w.cuerpo.trozos.EURUSD ?? []; const i = t.findIndex(x => x.dia === sabotaje); if (i >= 0) { t.splice(i, 1); w.cuerpo.faltan.EURUSD.push({ dia: sabotaje, motivo: 'trozo_alterado' }) } }
        await mn.anade({ trozos: w.cuerpo.trozos, faltan: w.cuerpo.faltan })
      }
    }
    const r = azar(SEMILLA + (challenge_type ? 1 : 0))
    const elige = xs => xs[Math.floor(r() * xs.length)]
    const fallos = { estado: [], rechazo: [], paradas: [] }
    for (let k = 0; k < n; k++) {
      libera()
      const f = await leeSesion(sid)
      const est = CA.deserializa(JSON.stringify(f.estado))
      const cart = est.esquema === 'reto@1' ? est.motor : est
      const cursor = cart.reloj.cursor
      if (cart.estado !== 'activo' || (est.esquema === 'reto@1' && est.estado !== 'en_curso')) break
      // el comando al azar (sin cursor, lo primero es avanzar)
      const par = elige(['EURUSD', 'EURUSD', 'GBPUSD', 'USDJPY', 'GBPJPY'])
      // la cotizacion del motor (el bid del cierre del cursor), o la base si aun no hay
      const bidDe = p => cart.cotizaciones?.[p]?.bid ?? null
      const px = bidDe(par) != null ? Number(IN.deTicks(par, bidDe(par))) : BASE[par]
      const dg = IN.instrumento(par).digitos, pip = 10 ** -(dg - 1), red = x => x.toFixed(dg)
      const pos = cart.posiciones, ords = cart.ordenes
      const tipos = cursor == null ? ['avanzar'] : ['avanzar', 'avanzar', 'avanzar', 'abrir', 'abrir', 'abrir', ...(pos.length ? ['modificar', 'cerrar', 'cerrar'] : []), ...(ords.length ? ['modificar', 'cancelar'] : [])]
      const tipo = elige(tipos)
      let carga
      if (tipo === 'avanzar') {
        const motivo = elige(['paso', 'play', 'play', 'goto'])
        const min = motivo === 'paso' ? 1 : motivo === 'play' ? 1 + Math.floor(r() * 100) : 60 + Math.floor(r() * 900)
        const base = cursor ?? M0 - 60
        carga = { hasta: base + 60 * min, motivo, ...(motivo === 'paso' ? { par: elige(['EURUSD', 'GBPUSD', 'USDJPY']) } : {}) }
      } else if (tipo === 'abrir') {
        const lado = elige(['BUY', 'SELL']), orden = elige(['mercado', 'mercado', 'limit', 'stop'])
        const dir = lado === 'BUY' ? 1 : -1
        const ent = orden === 'mercado' ? px : orden === 'limit' ? px - dir * pip * (2 + r() * 15) : px + dir * pip * (2 + r() * 15)
        const sl = r() < 0.8 ? red(ent - dir * pip * (3 + r() * 25)) : null, tp = r() < 0.8 ? red(ent + dir * pip * (3 + r() * 40)) : null
        carga = { par, lado, orden, lotes: elige(['0.01', '0.1', '0.5', '1', '2.37']), sl, tp, ...(orden === 'mercado' ? { cotizadoEn: cursor } : { precio: red(ent) }) }
        cobertura.pares.add(par)
      } else if (tipo === 'modificar') {
        const objetivo = elige([...pos.map(p => ({ id: p.id, par: p.par, pos: true })), ...ords.map(o => ({ id: o.id, par: o.par, pos: false }))])
        const dg2 = IN.instrumento(objetivo.par).digitos, pip2 = 10 ** -(dg2 - 1)
        const p2 = bidDe(objetivo.par) != null ? Number(IN.deTicks(objetivo.par, bidDe(objetivo.par))) : BASE[objetivo.par]
        carga = { id: objetivo.id, sl: r() < 0.5 ? (p2 - pip2 * (2 + r() * 20)).toFixed(dg2) : null, tp: r() < 0.5 ? (p2 + pip2 * (2 + r() * 20)).toFixed(dg2) : null, ...(!objetivo.pos && r() < 0.5 ? { precio: (p2 + (r() - 0.5) * pip2 * 20).toFixed(dg2) } : {}) }
      } else if (tipo === 'cerrar') {
        const p = elige(pos), lc = Number(p.lotes_c)
        const parcial = lc > 1 && r() < 0.5
        carga = { id: p.id, ...(parcial ? { lotes: (Math.max(1, Math.floor(lc * r())) / 100).toFixed(2) } : {}) }
        if (parcial) cobertura.parcial++
      } else carga = { id: elige(ords).id }
      const cuerpo = { session_id: sid, command_id: nuevoId(), epoca: 1, cliente_id: 'v1c24', testigo, version_esperada: Number(f.version), tipo, ...carga }
      // la intencion como la normaliza el servidor (modificar: ajustada al tick del par de su id)
      const parId = tipo === 'modificar' ? ([...pos, ...ords].find(x => x.id === carga.id)?.par ?? null) : null
      const v = CO.validaComando(cuerpo, parId ? { parModificar: parId } : {})
      // el navegador primero (con la fila confirmada de antes)
      let nav = null
      if (v.ok) {
        nav = await mn.calcula({ fila: { estado: f.estado, date_from: f.date_from }, intencion: v.intencion })
        if (nav.faltan) { await cargaTrozos(nav.faltan); nav = await mn.calcula({ fila: { estado: f.estado, date_from: f.date_from }, intencion: v.intencion }) }
      }
      const srv = await CO.ordenComando({ actor: AL, cuerpo, puertos })
      if (!v.ok) { if (srv.http !== v.http) fallos.rechazo.push({ k, tipo, srv: srv.http, nav: v.http }); continue }
      if (nav?.rechazo || srv.http !== 200) {
        cobertura.rechazados++
        if (!nav?.rechazo || nav.rechazo.http !== srv.http || nav.rechazo.motivo !== srv.cuerpo.motivo) fallos.rechazo.push({ k, tipo, srv: [srv.http, srv.cuerpo.motivo], nav: nav?.rechazo ?? 'calculo' })
        continue
      }
      const f2 = await leeSesion(sid)
      const recibo = srv.cuerpo.recibo ?? {}
      // el servidor corto antes (su presupuesto de reloj): el navegador recalcula hasta el alcanzado del recibo
      if (tipo === 'avanzar' && srv.cuerpo.alcanzado != null && nav.resumen?.alcanzado != null && srv.cuerpo.alcanzado < nav.resumen.alcanzado) {
        cobertura.cortados++
        nav = await mn.calcula({ fila: { estado: f.estado, date_from: f.date_from }, intencion: { ...v.intencion, carga: { ...v.intencion.carga, hasta: srv.cuerpo.alcanzado } } })
      }
      const sEst = CA.serializa(CA.deserializa(JSON.stringify(f2.estado))), nEst = CA.serializa(CA.deserializa(JSON.stringify(nav.estado)))
      if (recibo.resultado === 'rechazado' || nav.resultado === 'rechazado') { cobertura.rechazados++; if (recibo.resultado !== nav.resultado || recibo.motivo !== nav.motivo) fallos.rechazo.push({ k, tipo, srv: [recibo.resultado, recibo.motivo], nav: [nav.resultado, nav.motivo] }) } else cobertura.aceptados++
      if (sEst !== nEst) fallos.estado.push({ k, tipo, carga })
      const sPar = canon(srv.cuerpo.paradas ?? []), nPar = canon(nav.resumen?.paradas ?? [])
      if (tipo === 'avanzar' && (sPar !== nPar || srv.cuerpo.alcanzado !== nav.resumen?.alcanzado)) fallos.paradas.push({ k, srv: [srv.cuerpo.alcanzado, sPar.slice(0, 120)], nav: [nav.resumen?.alcanzado, nPar.slice(0, 120)] })
      for (const e of nav.eventos ?? []) {
        if (e.tipo === 'fill' && e.datos?.orden) cobertura.fill++
        if (e.tipo === 'cierre' && e.datos?.motivo === 'SL') cobertura.cierreSL++
        if (e.tipo === 'cierre' && e.datos?.motivo === 'TP') cobertura.cierreTP++
      }
    }
    if (sabotaje) return fallos
    oraculo('V1C24', `${nombre} · el estado confirmado por el servidor es, byte a byte (CA.serializa), el del motor del navegador en todos los comandos`, fallos.estado.length === 0, tx(fallos.estado.slice(0, 3)))
    oraculo('V1C24', `${nombre} · los rechazos: el mismo http y el mismo motivo en los dos lados`, fallos.rechazo.length === 0, tx(fallos.rechazo.slice(0, 3)))
    oraculo('V1C24', `${nombre} · lo que pinta la pantalla en cada avance: las mismas paradas (con su saldo) y el mismo alcanzado`, fallos.paradas.length === 0, tx(fallos.paradas.slice(0, 3)))
  }
  await sesion('practica', null)
  await sesion('reto 2F', '2F')
  const sab = await sesion('control con sabotaje', null, { n: 40, sabotaje: '2025-01-07' })
  ver('CONTROL: con un dia de EURUSD alterado SOLO en el navegador, el detector ve estados distintos', sab.estado.length > 0, `${sab.estado.length} estados distintos`)
  console.log(`    (informativo) cobertura: ${tx({ ...cobertura, pares: [...cobertura.pares] })}`)
  ver('control: el fuzz llega a llenar pendientes, cerrar por SL y por TP, cerrar parciales, en ≥ 3 pares, con aceptados y rechazados',
    cobertura.fill > 0 && cobertura.cierreSL > 0 && cobertura.cierreTP > 0 && cobertura.parcial > 0 && cobertura.pares.size >= 3 && cobertura.aceptados > 20 && cobertura.rechazados > 0, tx({ ...cobertura, pares: [...cobertura.pares] }))
} catch (e) { ver('la prueba corrio entera', false, e?.stack ?? String(e)) } finally { pg.cierra() }
fin()
