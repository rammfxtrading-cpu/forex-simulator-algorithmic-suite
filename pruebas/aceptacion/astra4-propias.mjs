/**
 * PL4 · NINGUNA ESCRITURA TRAS CERRAR LA PANTALLA (orden 1-363, continuacion de PLAYLOCAL3-01). Mismo banco que
 * astra3-final (montaje-v1 + sim-004b + sim-006 + sim-012, lib/servidor real, transporte con espia de emisiones).
 *   A · pasar fase con un BUY en transporte: se desmonta la pagina; la orden de pasar fase, que esperaba en la serie del
 *       cliente, no emite /api/sim/avanzar-fase tras el cierre. Y pasar fase con la pantalla ya cerrada: 'cerrada', nada
 *       sale. Control positivo: con la pantalla abierta, pasar fase SI emite avanzar-fase (el banco no tiene esa ruta:
 *       solo se mira la emision)
 *   B · retoma tras el 409 adelantado (sin_arrendamiento, adelantado:true): la pagina se desmonta mientras llega ese 409;
 *       no se emite /api/sim/tomar ni se reenvia la orden; queda incierta en la cola con su clave. Control positivo: con la
 *       pantalla abierta, el mismo 409 retoma (/tomar) y la orden se confirma
 */
import { anclados } from '../mercado-ancla.mjs'
import { register } from 'node:module'
register('../espias-vela.mjs', import.meta.url)
const { titulo, ver, oraculo, fin, importa, fuente, asienta, escenario } = await import('../lib.mjs')
const { hayPostgres } = await import('../pg-ensayo.mjs')
const { montajeV1, L, conUidDelMontaje } = await import('../montaje-v1.mjs')
const { cerrojoEnMemoria } = await import('../cerrojo-falso.mjs')
const N = 4
const HOOK = await importa('components/useSesionV1.js').catch(() => null)
if (!HOOK?.default) { for (let i = 0; i < N; i++) oraculo('PL4', `caso ${i}: sin components/useSesionV1.js no se puede`, false, 'no esta'); fin() }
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
  const llamadas = []; const emisiones=[]; let salida=false;
  // SIN RED: mientras caido, ninguna ruta contesta (como fetch sin conexion: lanza); al volver, todo como siempre
  let caido = false, fallos = 0, estadoCaido=false
  let lentoMs = 0, rechazaAvance = false
  let retener = null;
  let authGate=null, tomaGate=null, respuesta429=false; let adelanta = null;   // PL4-B: UN 409 adelantado (sin_arrendamiento) al siguiente comando de ese tipo; antes(): justo antes de contestarlo
  let rechazaCerrar = false;   // ORDEN 1-360 (03): el servidor contesta conflicto a UN cerrar
  let muerta = false, perdidas = 0
  async function llama(ruta, { cuerpo, senal, vigente }) {
    if(authGate&&ruta==='/api/sim/comando'){
      const g=authGate;authGate=null;
      const transporte=PA.llamaConFetch({auth:{getSession:async()=>{g.entro=true;await g.p;return {data:{session:null}}}}});
      return transporte(ruta,{cuerpo,senal,vigente});
    }
    if(tomaGate&&ruta==='/api/sim/tomar'){const g=tomaGate;tomaGate=null;g.entro=true;await g.p;}
    if(respuesta429&&ruta==='/api/sim/comando'){respuesta429=false;return {http:429,cuerpo:{ok:false,motivo:'demasiados_pasos',reintentar_en_ms:40}};}

    emisiones.push({ruta,tipo:cuerpo?.tipo,id:cuerpo?.command_id,trasSalida:salida});
    if (estadoCaido && ruta === "/api/sim/estado") return {http:502,cuerpo:{ok:false}};
    if (retener && retener.tipo === cuerpo?.tipo) { const g=retener; retener=null; g.entro=true; await g.p; }
    if (adelanta && ruta === '/api/sim/comando' && cuerpo?.tipo === adelanta.tipo) { const g = adelanta; adelanta = null; g.antes?.(); return { http: 409, cuerpo: { ok: false, motivo: 'sin_arrendamiento', adelantado: true } } }
    if (rechazaCerrar && cuerpo?.tipo === 'cerrar') { rechazaCerrar=false; return { http: 409, cuerpo: { ok: false, motivo: 'conflicto' } } }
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
    const b = await banco({ sesion: await leeSesion(sid), userId: AL, espia, v1: { puertos: { llama, nuevoId, cadenciaMs: 60000, esperasRelectura:[0], sinRespuestaMs: 30000, local: almacenes.local, almacenSesion: almacenes.sesion, plazoMs: 5000, leeTrades: async () => JSON.parse(uno(`select coalesce(json_agg(t order by closed_at,id),'[]'::json)::text from public.sim_trades t where session_id=${L(sid)}`)).map(HOOK.deFila), buscaHija: async () => null } } })
    for (let k = 0; k < 50 && !b.ps()?.ready; k++) { await asienta(20); await b.repinta() }
    b.arrancando = b.refs.v1Ref.current?.arranca()
    await b.arrancando
    await b.repinta()
    return b
  }




  const SD=await importa('lib/sessionData.js');

  const puerta=tipo=>{let abrir;const p=new Promise(r=>abrir=r);return {tipo,p,abrir,entro:false}};
  async function listo(){SD.clearCurrentTime();const sid=await nueva(),stores={local:web(),sesion:web()},b=await pagina(sid,stores);const pv=b.refs.v1Ref.current,e=b.motor(),av=pv.avance({engine:()=>e,par:()=>b.estado.activa});await av.irA(m(2));await av.alto();return {sid,b,pv,e,stores}}
  const tras=ruta=>emisiones.filter(x=>x.trasSalida&&x.ruta===ruta).length
  const de=(n,ruta)=>emisiones.slice(n).filter(x=>x.ruta===ruta).length


  // El transporte REAL hace await getSession antes de fetch. fetch se sustituye por manejadores y PG locales.
  for(const cerrar of [false,true]){
    const {sid,b,pv,e}=await listo();const g=puerta('auth');authGate=g;
    const anterior=globalThis.fetch, red=[];
    globalThis.fetch=async(ruta,opt)=>{
      const cuerpo=JSON.parse(opt.body);red.push({ruta,tipo:cuerpo.tipo,trasCierre:pv.cerrada,abortada:opt.signal?.aborted??false});
      const r=await orden[ruta]({actor:AL,cuerpo,puertos});return {status:r.http,json:async()=>r.cuerpo};
    };
    try{
      const pendiente=pv.envia(OR.comandoAbrir({pair:'EUR/USD',side:'BUY',lots:1,cursor:pv.cursor()}),{entry:1.1,openTime:pv.cursor()});
      ver('control AUTH: getSession retenido y fetch no iniciado',await hastaQue(()=>g.entro,1000)&&red.length===0);
      if(cerrar){b.caja.raiz.desmonta();e.pause();}
      g.abrir();const r=await pendiente;const pos=(await leeSesion(sid)).estado.posiciones;
      console.log('ASTRA4-AUTH',tx({cerrar,cerrada:pv.cerrada,r:r.conclusion,red,posiciones:pos.map(p=>({id:p.id,lado:p.lado}))}));
      if(!cerrar)ver('control AUTH: abierto sí envía y confirma en PG',red.length===1&&r.conclusion==='confirmado'&&pos.length===1);
      else oraculo('ASTRA4-AUTH','Cerrar durante getSession impide iniciar el POST económico posterior',red.length===0&&pos.length===0,tx({r:r.conclusion,red,pos:pos.length}));
    }finally{globalThis.fetch=anterior;pv.cierra();e.pause();}
  }
  // Una toma ya emitida puede acabar, pero no debe seguir el comando que la esperaba.
  {
    const {sid,b,pv,e,stores}=await listo();stores.sesion.removeItem(`sim-v1/testigo/${sid}`);
    const g=puerta('tomar');tomaGate=g;const n=emisiones.length;
    const pendiente=pv.envia(OR.comandoAbrir({pair:'EUR/USD',side:'BUY',lots:1,cursor:pv.cursor()}),{entry:1.1,openTime:pv.cursor()});
    ver('control TOMA: toma retenida',await hastaQue(()=>g.entro,1000));
    b.caja.raiz.desmonta();e.pause();g.abrir();const r=await pendiente;
    oraculo('ASTRA4-TOMA','Tras esperar la toma, pantalla cerrada no emite el comando',r.conclusion==='cerrada'&&de(n,'/api/sim/comando')===0&&(await leeSesion(sid)).estado.posiciones.length===0,tx({r:r.conclusion,emisiones:emisiones.slice(n)}));
  }
  // Una respuesta 429 mantiene la identidad del comando, sin reenviar cuando ya se cerró.
  {
    const {sid,b,pv,e}=await listo();respuesta429=true;const n=emisiones.length;
    const pendiente=pv.envia(OR.comandoAbrir({pair:'EUR/USD',side:'BUY',lots:1,cursor:pv.cursor()}),{entry:1.1,openTime:pv.cursor()});
    ver('control 429: primera respuesta entregada',await hastaQue(()=>!respuesta429,1000));
    const claves=pv.cliente.pendientes().map(x=>x.command_id);b.caja.raiz.desmonta();e.pause();const r=await pendiente;
    oraculo('ASTRA4-429','Cerrar durante la espera 429 no reenvía ni pierde la clave incierta',r.conclusion==='incierto'&&de(n,'/api/sim/comando')===0&&claves.length===1&&tx(claves)===tx(pv.cliente.pendientes().map(x=>x.command_id)),tx({r:r.conclusion,claves,emisiones:emisiones.slice(n)}));
  }
}finally{pg.cierra()}
fin()
