/**
 * V1C27 · LA COLA AL RECARGAR NO DUPLICA LA ORDEN (orden 1-344, punto 3: bloqueo antes de produccion).
 *   A · una BUY que no llego al servidor (la red cae al enviarla) se queda en la cola de localStorage; el alumno recarga (la
 *       misma pestaña: el mismo localStorage y el mismo sessionStorage) y, mientras esa orden se reenvia (el servidor tarda),
 *       vuelve a pulsar BUY. La orden nueva NO sale hasta que la de la cola se resuelva y el alumno lo ve (aviso); al final
 *       hay UNA posicion en la base y la pantalla la enseña. Antes: la cola se reenviaba con la orden nueva y quedaban DOS
 * Banco de V1C25 (montaje-v1 + sim-004b + sim-006 + sim-012, lib/servidor real; la red se corta en el transporte).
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
if (!HOOK?.default) { for (let i = 0; i < N; i++) oraculo('V1C27', `caso ${i}: sin components/useSesionV1.js no se puede`, false, 'no esta'); fin() }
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
  let lentoMs = 0
  async function llama(ruta, { cuerpo }) {
    if (caido) { fallos++; throw new TypeError('Failed to fetch') }
    if (lentoMs && ruta === '/api/sim/comando') await dormir(lentoMs)
    const r = await orden[ruta]({ actor: AL, cuerpo, puertos })
    llamadas.push({ tipo: cuerpo?.tipo ?? null, http: r.http, motivo: r.cuerpo?.motivo ?? null })
    if (r.http === 429 && r.cuerpo?.motivo === 'demasiados_avances') uno('update public.sim_alumnos set siguiente_avance_desde = null')
    return { http: r.http, cuerpo: r.cuerpo }
  }
  let ultimaCreacion = null, sesionWeb = null, ultimoSid = null
  const crea = async sid => (ultimaCreacion = await llama('/api/sim/crear', { cuerpo: { session_id: sid, command_id: nuevoId(), epoca: 1, name: 'S', pair: 'EUR/USD', timeframe: 'M1', date_from: '2025-01-06', date_to: '2025-12-31', capital: '100000', challenge_type: null } })).http === 201
  const cierraPestanas = () => uno("update public.sim_arrendamientos set hasta = now() - interval '1 minute'")
  let nS = 9100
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


  const sid=await nueva(), stores={local:web(),sesion:web()}, p=await pagina(sid,stores);
  const pv=p.refs.v1Ref.current,av=pv.avance({engine:()=>p.motor(),par:()=>p.estado.activa});
  await av.irA(m(20)); await av.alto(); av.cierra();
  caido=true;
  const r1=await pv.envia(OR.comandoAbrir({pair:'EUR/USD',side:'BUY',lots:1,cursor:pv.cursor()}),{entry:1.1002,openTime:m(20)});
  caido=false;
  const copia=await pagina(sid,stores),cv=copia.refs.v1Ref.current;
  await hastaQue(()=>!cv.cliente.pendientes().length,5000);
  const fila=await leeSesion(sid);
  console.log('COLA-APERTURA-MISMA-VELA',tx({r1:r1.conclusion,cursor:cv.cursor(),posiciones:fila.estado.posiciones}));
  oraculo('ASTRA-COLA','Una apertura incierta conserva su vela original sin cambio de versión',fila.estado.posiciones.length===1 && fila.estado.reloj.cursor===m(20));
  const ac=cv.avance({engine:()=>copia.motor(),par:()=>copia.estado.activa});
  await ac.irA(m(30));
  caido=true; const pendiente=await ac.confirmaHasta(m(30)); caido=false; ac.cierra();
  const SD=await importa('lib/sessionData.js'); SD.clearCurrentTime();
  const rec=await pagina(sid,stores),rv=rec.refs.v1Ref.current;
  const ar=rv.avance({engine:()=>rec.motor(),par:()=>rec.estado.activa});
  const antes={visible:rec.motor().currentTime,cursor:rv.cursor(),cola:rv.cliente.pendientes()};
  await ar.paso(); const pulsada=rec.motor().currentTime;
  const orden2=await rv.envia(OR.comandoAbrir({pair:'EUR/USD',side:'BUY',lots:1,cursor:rv.cursor()}),{entry:1.1,openTime:pulsada});
  console.log('COLA-AVANCE-Y-NUEVA-ORDEN',tx({pendiente:pendiente.conclusion,antes,pulsada,resultado:orden2.conclusion,visible:rec.motor().currentTime,cursor:rv.cursor(),posiciones:(await leeSesion(sid)).estado.posiciones}));
  // ORDEN 1-354 (H7): el avance heredado se resuelve ANTES de la orden; como movio la vela, la orden no sale y se pide
  // reconfirmarla (texto PENDIENTE-RAMON); el segundo intento, ya con la vela nueva a la vista, si sale
  const posTrasH7=(await leeSesion(sid)).estado.posiciones.length;
  const avisosH7=(await importa('lib/sim/avisos.js')).avisos().map(a=>a.texto);
  oraculo('PL2-H7','Con un avance de antes de recargar en la cola, la orden nueva no sale en otra vela: se pide reconfirmarla',orden2.conclusion==='reconfirmar'&&posTrasH7===1&&avisosH7.includes('El precio ha cambiado. Revisa la orden y confírmala de nuevo.'),tx({c:orden2.conclusion,posTrasH7,avisos:avisosH7.slice(-3)}));
  oraculo('ASTRA2-H7','Tras resolver el avance heredado, la vela nueva está visible antes de reconfirmar',rec.motor().currentTime===rv.cursor(),tx({visible:rec.motor().currentTime,cursor:rv.cursor()}));
  const lineaAbre=/const abreOrden=(async\s*m=>\{[^\n]*\})\n/.exec(fuente('components/_SessionInner.js'))?.[1];
  ver('control: abreOrden real disponible',!!lineaAbre);const logAbre=[];
  if(lineaAbre)await new Function('v1Ref','setIsPlaying','setOrderModal',`return (${lineaAbre})`)({current:rv},x=>logAbre.push(['isPlaying',x]),x=>logAbre.push(['modal',x]))({side:'BUY',entry:1.10021,pair:'EUR/USD'});
  console.log('ASTRA2-H7-MODAL-REAL',tx({logAbre,visible:rec.motor().currentTime,cursor:rv.cursor()}));
  oraculo('ASTRA2-H7','El modal reabierto corresponde a la vela mostrada',logAbre.some(x=>x[0]==='modal')&&rec.motor().currentTime===rv.cursor());
  const orden3=await rv.envia(OR.comandoAbrir({pair:'EUR/USD',side:'BUY',lots:1,cursor:rv.cursor()}),{entry:1.1,openTime:rv.cursor()});
  oraculo('PL2-H7','Al volver a confirmarla, la orden sale (no queda bloqueada)',orden3.conclusion==='confirmado'&&(await leeSesion(sid)).estado.posiciones.length===2,tx({c:orden3.conclusion}));
  const ultima=(await leeSesion(sid)).estado.posiciones.at(-1);
  oraculo('ASTRA2-H7','La orden reconfirmada se ejecuta al cierre de la vela visible',ultima.abierta_en.t===rec.motor().currentTime+60,tx({visible:rec.motor().currentTime,fill:ultima.abierta_en.t,cursor:rv.cursor()}));
  ar.cierra();
  const ar2=rv.avance({engine:()=>rec.motor(),par:()=>rec.estado.activa});
  stores.sesion.setItem(`sim-v1/testigo/${sid}`,'f'.repeat(64));
  await ar2.irA(m(40)); await ar2.confirmaHasta(m(40));
  const indice=llamadas.length;await dormir(4500);
  const posteriores=llamadas.slice(indice).filter(x=>x.tipo==='avanzar');
  console.log('SIN-ARRENDAMIENTO-POLLING',tx({posteriores,visible:rec.motor().currentTime,cursor:rv.cursor(),sonando:rec.motor().isPlaying}));
  oraculo('ASTRA-LEASE','No insiste tras la pérdida definitiva del permiso',posteriores.length===0);
  ar2.cierra();
  // ORDEN 1-360 (ronda interna B1): lo mismo SIN crear ningun avance tras recargar (la pagina lo crea al pulsar Play, Step o
  // Go to): Buy directo por el abreOrden real
  {
   SD.clearCurrentTime();
   const sid2=await nueva(), st2={local:web(),sesion:web()}, p2=await pagina(sid2,st2);
   const pv2=p2.refs.v1Ref.current, a2=pv2.avance({engine:()=>p2.motor(),par:()=>p2.estado.activa});
   await a2.irA(m(20)); await a2.alto(); await a2.irA(m(30));
   caido=true; await a2.confirmaHasta(m(30)); caido=false; a2.cierra();
   SD.clearCurrentTime();
   const r2=await pagina(sid2,st2), v2=r2.refs.v1Ref.current;
   const antesB1={visible:r2.motor().currentTime,cursor:v2.cursor(),cola:v2.cliente.pendientes().map(e=>e.tipo)};
   ver('control B1: avance heredado en la cola, la grafica en lo confirmado (20) y sin avance creado',antesB1.cola.includes('avanzar')&&antesB1.cursor===m(20)&&antesB1.visible===m(20),tx(antesB1));
   const abre=log=>new Function('v1Ref','setIsPlaying','setOrderModal',`return (${lineaAbre})`)({current:v2},x=>log.push(['isPlaying',x]),x=>log.push(['modal',x]));
   const log1=[]; if(lineaAbre) await abre(log1)({side:'BUY',entry:1.1,pair:'EUR/USD'});
   oraculo('PL3-01','Sin avance creado: el primer Buy no abre el modal, pide reconfirmar y la grafica pasa a la vela confirmada (30)',!!lineaAbre&&!log1.some(x=>x[0]==='modal')&&v2.cursor()===m(30)&&r2.motor().currentTime===m(30),tx({log1,visible:r2.motor().currentTime,cursor:v2.cursor()}));
   const log2=[]; if(lineaAbre) await abre(log2)({side:'BUY',entry:1.1,pair:'EUR/USD'});
   oraculo('PL3-01','Sin avance creado: el segundo Buy abre el modal, con la vela mostrada = la confirmada',log2.some(x=>x[0]==='modal')&&r2.motor().currentTime===v2.cursor(),tx({log2,visible:r2.motor().currentTime,cursor:v2.cursor()}));
   const o=await v2.envia(OR.comandoAbrir({pair:'EUR/USD',side:'BUY',lots:1,cursor:v2.cursor()}),{entry:1.1,openTime:v2.cursor()});
   const u=(await leeSesion(sid2)).estado.posiciones.at(-1);
   oraculo('PL3-01','Sin avance creado: la orden reconfirmada entra al cierre de la vela visible',o.conclusion==='confirmado'&&u?.abierta_en?.t===r2.motor().currentTime+60,tx({c:o.conclusion,visible:r2.motor().currentTime,fill:u?.abierta_en?.t??null}));
  }
} finally {pg.cierra()}
fin()
