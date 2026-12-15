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
function velasDe(par) { const o = []; for (let t = M0; t < U('2025-01-11T00:00:00Z'); t += 60) if (!minutoCerrado(t) && !(par === "AUDCAD" && t >= M0+2*86400 && t < M0+3*86400)) { const p = precioEn(par, t); o.push({ time: t, open: p, high: p, low: p, close: p, volume: 1 }) } return o }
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
  let lentoMs = 0
  let muerta = false, perdidas = 0
  async function llama(ruta, { cuerpo }) {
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



  const sid=await nueva(),b=await pagina(sid,{local:web(),sesion:web()});
  const pv=b.refs.v1Ref.current,e=b.motor(),av=pv.avance({engine:()=>b.motor(),par:()=>b.estado.activa});
  await av.irA(m(2)); await av.alto();
  await av.irA(m(3*1440+20));
  const h=await av.confirmaHasta(e.currentTime);
  console.log('AUXILIAR-HUECO',tx({h,visible:e.currentTime,confirmado:pv.cursor(),guardando:pv.guardando}));
  const antes=llamadas.length;await dormir(4500);
  console.log('AUXILIAR-REINTENTOS',tx(llamadas.slice(antes)));
  // ORDEN 1-354 (H3, V1): el hueco permanente es un estado explicito: sin reintentos por detras, sin «Guardando…» y con su frontera
  const reintentos=llamadas.slice(antes).filter(x=>x.tipo==='avanzar').length;
  oraculo('PL2-H3','En el hueco permanente no se reintenta el avance (4,5 s, cadencia de 2 s)',reintentos===0,tx({reintentos}));
  oraculo('PL2-H3','En el hueco permanente no queda «Guardando…» encendido',pv.guardando==null,tx({guardando:pv.guardando}));
  oraculo('PL2-H3','La pantalla declara la frontera donde se quedo lo confirmado',av.frontera!=null&&av.frontera===pv.cursor(),tx({frontera:av.frontera??null,cursor:pv.cursor()}));
  // ORDEN 1-357 (D1): sin llegar a la vela que se ve, preparaOrden no cotiza y la pagina no abre el modal
  // abreOrden REAL: su linea de components/_SessionInner.js (como v1c10 L), con la pantalla de esta prueba y los setters espiados
  const lineaAbre=/const abreOrden=(async\s*m=>\{[^\n]*\})\n/.exec(fuente('components/_SessionInner.js'))?.[1];
  ver('control: abreOrden esta en _SessionInner, en una linea',!!lineaAbre);
  const logAbre=[];
  if(lineaAbre) await new Function('v1Ref','setIsPlaying','setOrderModal',`return (${lineaAbre})`)({current:pv},x=>logAbre.push(['setIsPlaying',x]),x=>logAbre.push(['setOrderModal',x]))({side:'BUY',entry:1.1,pair:'EUR/USD'});
  oraculo('PL2-D1','En la frontera, Buy en la pagina (abreOrden real) pausa y NO abre el modal',!!lineaAbre&&!logAbre.some(x=>x[0]==='setOrderModal')&&logAbre.some(x=>x[0]==='setIsPlaying'&&x[1]===false),tx(logAbre));
  // ORDEN 1-357 (D2): Play pasado la frontera: la confirmacion vuelve a dar con ella y el Play se para solo
  const rp=av.play(); await dormir(4500);
  oraculo('PL2-D2','El Play se para solo en la frontera (no anima sin guardar)',rp?.conclusion==='reproduciendo'&&!e.isPlaying&&av.frontera!=null,tx({rp,sonando:e.isPlaying,frontera:av.frontera??null}));
  e.pause();
  const ro=await pv.envia(OR.comandoAbrir({pair:'EUR/USD',side:'BUY',lots:1,cursor:pv.cursor()}),{entry:1.1,openTime:e.currentTime});
  console.log('AUXILIAR-ORDEN',tx({ro,visible:e.currentTime,confirmado:pv.cursor(),posiciones:(await leeSesion(sid)).estado.posiciones}));
  oraculo('ASTRA-AUX','No abre atras mientras la grafica muestra otro dia',ro.conclusion!=='confirmado'||pv.cursor()===e.currentTime);
  // El desmontaje del hook ejecuta sus efectos de limpieza, como React.
  const n=llamadas.length;b.caja.raiz.desmonta();e.pause();await dormir(4500);
  console.log('DESMONTAJE',tx({nuevas:llamadas.slice(n)}));
  oraculo('ASTRA-LIFE','El hook desmontado deja de enviar confirmaciones',llamadas.length===n);
  av.cierra();
} finally {pg.cierra()}
fin()
