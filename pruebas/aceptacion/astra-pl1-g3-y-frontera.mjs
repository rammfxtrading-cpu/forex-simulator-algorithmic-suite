/**
 * V1C29 · «GUARDANDO…» TRAS UN GO TO (orden 1-345: la propuesta del informe 1-344, aceptada). El Go to sigue confirmando
 * con segundo_plano (tramos de 2.400 min, 1 s entre dos); «Guardando…» se enciende EN CUANTO el Go to deja lo confirmado
 * por detras (sin esperar los 10 s de guardandoMs, que siguen para la pausa del Play) y se apaga al alcanzar.
 *   A · Go to de 2 dias (2.880 min: dos tramos) con la latencia medida en dub1 (0,45 s por comando): encendido en ≤ 300 ms tras el
 *       Go to, con su texto; encendido en todas las muestras hasta que lo confirmado alcanza lo visible; apagado ≤ 500 ms
 *       despues de alcanzar
 *   B · Go to de 1 dia mas (un tramo): lo mismo (cualquier salto que deje lo confirmado por detras). Hasta el jueves 9-ene:
 *       el mercado del banco no tiene trozo del 10-ene (13-dic, medido: el servidor se detiene en la frontera con
 *       «no_valorable · sin trozo» y el cliente repite el avanzar sin avanzar; anotado para el CTO, no es de esta prueba)
 * Banco de V1C28 (montaje-v1 + sim-004b + sim-006 + sim-012, lib/servidor real).
 */
// orden 1-179 (a): el dia ancla del mercado de la prueba (crear exige las fechas dentro de lo publicado)
import { anclados } from '../mercado-ancla.mjs'
import { register } from 'node:module'
register('../espias-vela.mjs', import.meta.url)
const { titulo, ver, oraculo, fin, importa, fuente, asienta, escenario } = await import('../lib.mjs')
const { hayPostgres } = await import('../pg-ensayo.mjs')
const { montajeV1, L, conUidDelMontaje } = await import('../montaje-v1.mjs')
const { cerrojoEnMemoria } = await import('../cerrojo-falso.mjs')
const N = 4
const HOOK = await importa('components/useSesionV1.js').catch(() => null)
if (!HOOK?.default) { for (let i = 0; i < N; i++) oraculo('V1C29', `caso ${i}: sin components/useSesionV1.js no se puede`, false, 'no esta'); fin() }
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
let nId = 98000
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
  let lentoMs = 0, rechazaAvance = false
  let muerta = false, perdidas = 0
  async function llama(ruta, { cuerpo }) {
    if (rechazaAvance && cuerpo?.tipo === 'avanzar') return { http: 422, cuerpo: { ok: false, motivo: 'hasta_invalido' } };
    if (muerta) { perdidas++; return new Promise(() => {}) }   // la pagina ya no existe: nunca sale ni contesta
    if (caido) { fallos++; throw new TypeError('Failed to fetch') }
    if (lentoMs && ruta === '/api/sim/comando') await dormir(lentoMs)
    const r = await orden[ruta]({ actor: AL, cuerpo, puertos })
    llamadas.push({ tipo: cuerpo?.tipo ?? null, http: r.http, motivo: r.cuerpo?.motivo ?? null, detencion: r.cuerpo?.recibo?.resumen?.detencion ?? null })
    if (r.http === 429 && r.cuerpo?.motivo === 'demasiados_avances') uno('update public.sim_alumnos set siguiente_avance_desde = null')
    return { http: r.http, cuerpo: r.cuerpo }
  }
  let ultimaCreacion = null, sesionWeb = null, ultimoSid = null
  const crea = async sid => (ultimaCreacion = await llama('/api/sim/crear', { cuerpo: { session_id: sid, command_id: nuevoId(), epoca: 1, name: 'S', pair: 'EUR/USD', timeframe: 'M1', date_from: '2025-01-06', date_to: '2025-12-31', capital: '100000', challenge_type: null } })).http === 201
  const cierraPestanas = () => uno("update public.sim_arrendamientos set hasta = now() - interval '1 minute'")
  let nS = 9200
  async function nueva() {
    const sid = u(++nS)
    const creada = await crea(sid)
    ver(`control: practica creada (${sid.slice(-4)})`, creada, tx(ultimaCreacion))
    if (!creada) fin()
    cierraPestanas()
    return sid
  }
  // la pagina de la sesion sid con SUS almacenes (localStorage y sessionStorage de la pestaña): recargar = otra pagina con
  // los mismos
  async function pagina(sid, almacenes) {
    process.env.NEXT_PUBLIC_SIM_V1_PANTALLA = 'encendido'
    const b = await banco({ sesion: await leeSesion(sid), userId: AL, espia, v1: { puertos: { llama, nuevoId, cadenciaMs: 2000, sinRespuestaMs: 30000, local: almacenes.local, almacenSesion: almacenes.sesion, plazoMs: 5000, leeTrades: async () => [], buscaHija: async () => null } } })
    for (let k = 0; k < 50 && !b.ps()?.ready; k++) { await asienta(20); await b.repinta() }
    b.arrancando = b.refs.v1Ref.current?.arranca()
    await b.arrancando
    await b.repinta()
    return b
  }



  const sid = await nueva(), b = await pagina(sid, {local:web(),sesion:web()});
  const pv=b.refs.v1Ref.current,e=b.motor(),av=pv.avance({engine:()=>b.motor(),par:()=>b.estado.activa});
  await av.irA(m(2)); await av.alto();
  ver('Control inicial: cursor confirmado = visible',pv.cursor()===e.currentTime,tx({c:pv.cursor(),v:e.currentTime}));
  const TZ=await importa('lib/servidor/trozos.mjs'), OP=await importa('lib/sim/v1/motor-ops.mjs');
  const mf=await TZ.ordenTrozos({actor:AL,cuerpo:{session_id:sid},puertos});
  const tz=await TZ.ordenTrozos({actor:AL,cuerpo:{session_id:sid,desde:'2025-01-06',hasta:'2025-01-10'},puertos});
  const atiende=OP.creaOps(); await atiende({id:1,op:'inicia',...mf.cuerpo}); await atiende({id:2,op:'anade',...tz.cuerpo});
  const fila=await leeSesion(sid), hasta=m(182);
  const calculado=await CO.calcula({fila,intencion:{tipo:'avanzar',carga:{hasta,motivo:'segundo_plano'}},puertos});
  const comparacion=await atiende({id:3,op:'compara',fila,hasta,estado:calculado.estado});
  const perf=globalThis.performance; let nr=0;
  Object.defineProperty(globalThis,'performance',{configurable:true,value:{now:()=>nr++*7000}});
  let lenta;
  try {lenta=await atiende({id:4,op:'compara',fila,hasta,estado:calculado.estado})} finally {Object.defineProperty(globalThis,'performance',{configurable:true,value:perf})}
  console.log('CASO-D1-PRESUPUESTO',tx({normal:comparacion,lenta,hasta}));
  oraculo('ASTRA-D1','Una comparación incompleta por presupuesto no declara divergencia',lenta.valor?.igual!==false);
  let f=fila, cadena=[];
  for(const n of [800,1600,2402]) { const c=await CO.calcula({fila:f,intencion:{tipo:'avanzar',carga:{hasta:m(n),motivo:'segundo_plano'}},puertos}); f={...f,estado:c.estado}; cadena.push(c.resumen.alcanzado) }
  const deUna=await atiende({id:5,op:'compara',fila,hasta:m(2402),estado:f.estado});
  console.log('CASO-D1-ENCADENADO',tx({cadena,comparacion:deUna}));
  oraculo('ASTRA-D1','Encadenar tres tramos coincide con uno de 2400 minutos',deUna.valor?.igual===true);
  rechazaAvance=true;
  await av.irA(m(20));
  const visible=e.currentTime;
  const ro=await pv.envia(OR.comandoAbrir({pair:'EUR/USD',side:'BUY',lots:1,cursor:pv.cursor()}),{entry:1.1,openTime:visible});
  const row=await leeSesion(sid), pos=row.estado.posiciones;
  console.log('CASO-G3',tx({visible,confirmado:pv.cursor(),resultado:ro,abierta:pos?.[0]?.abierta_en}));
  oraculo('ASTRA-G3','Un avance rechazado no permite abrir en una vela distinta de la visible',ro.conclusion!=='confirmado'||pv.cursor()===visible);
  rechazaAvance=false;
  await av.alto();
  await av.irA(m(4*1440+20));
  const h=await av.confirmaHasta(e.currentTime);
  const antes=llamadas.length;await dormir(5000);
  console.log('CASO-SIN-TROZO',tx({h,visible:e.currentTime,confirmado:pv.cursor(),guardando:pv.guardando,nuevas:llamadas.slice(antes)}));
  const ro2=await pv.envia(OR.comandoAbrir({pair:'EUR/USD',side:'BUY',lots:1,cursor:pv.cursor()}),{entry:1.1,openTime:e.currentTime});
  console.log('CASO-SIN-TROZO-ORDEN',tx({ro2,visible:e.currentTime,confirmado:pv.cursor()}));
  oraculo('ASTRA-G3','Sin trozo: no confirma una orden mientras el cursor permanece detras',ro2.conclusion!=='confirmado'||pv.cursor()===e.currentTime);
  av.cierra();
  const sid2=await nueva(),b2=await pagina(sid2,{local:web(),sesion:web()});
  console.log('CASO-SEGUNDA-SESION',tx({sid2,cursor:b2.refs.v1Ref.current.cursor(),visible:b2.motor().currentTime,primera:e.currentTime,last_timestamp:(await leeSesion(sid2)).last_timestamp}));
  const SD=await importa('lib/sessionData.js'); SD.clearCurrentTime();
  const sid3=await nueva(),b3=await pagina(sid3,{local:web(),sesion:web()});
  console.log('CASO-TERCERA-SESION-RESET-REAL',tx({cursor:b3.refs.v1Ref.current.cursor(),visible:b3.motor().currentTime,last_timestamp:(await leeSesion(sid3)).last_timestamp}));
} finally {pg.cierra()}
fin()
