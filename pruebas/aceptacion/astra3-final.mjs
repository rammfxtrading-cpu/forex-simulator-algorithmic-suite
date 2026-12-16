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
  const llamadas = []; const emisiones=[]; let salida=false;
  // SIN RED: mientras caido, ninguna ruta contesta (como fetch sin conexion: lanza); al volver, todo como siempre
  let caido = false, fallos = 0, estadoCaido=false
  let lentoMs = 0, rechazaAvance = false
  let retener = null;
  let rechazaCerrar = false;   // ORDEN 1-360 (03): el servidor contesta conflicto a UN cerrar
  let muerta = false, perdidas = 0
  async function llama(ruta, { cuerpo }) {
    emisiones.push({ruta,tipo:cuerpo?.tipo,id:cuerpo?.command_id,trasSalida:salida});
    if (estadoCaido && ruta === "/api/sim/estado") return {http:502,cuerpo:{ok:false}};
    if (retener && retener.tipo === cuerpo?.tipo) { const g=retener; retener=null; g.entro=true; await g.p; }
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
  const SP=await importa('components/SessionPanels.js');
  const {monta}=await import('../lib.mjs');
  const puerta=tipo=>{let abrir;const p=new Promise(r=>abrir=r);return {tipo,p,abrir,entro:false}};
  async function listo(){SD.clearCurrentTime();const sid=await nueva(),b=await pagina(sid,{local:web(),sesion:web()});const pv=b.refs.v1Ref.current,e=b.motor(),av=pv.avance({engine:()=>e,par:()=>b.estado.activa});await av.irA(m(2));await av.alto();return {sid,b,pv,e,av}}
  function pinta(filas){const r=monta(SP.default,{showPos:false,setShowPos(){},openPositions:[],currentPrice:1.1,activePair:'EUR/USD',showOrders:false,setShowOrders(){},pendingOrders:[],showTrades:true,setShowTrades(){},allTrades:filas,ocupadas:new Set()});const t=r.texto();r.desmonta();return t}

  // B2: ambos caminos reales, con adaptador vivo y sin haber creado ninguno.
  for(const conAvance of [true,false]) {
    let x;
    if(conAvance)x=await listo();
    else{SD.clearCurrentTime();const sid=await nueva(),b=await pagina(sid,{local:web(),sesion:web()});x={sid,b,pv:b.refs.v1Ref.current,e:b.motor()};}
    const {sid,b,pv,e}=x,t0=e.currentTime;
    console.log('VARIANTE-B2',conAvance?'adaptador vivo':'sin adaptador',t0);
    estadoCaido=true;
    const r=await pv.cliente.envia('avanzar',{hasta:m(30),motivo:'segundo_plano'});
    const server=await leeSesion(sid);
    ver('control B2: confirmado 30, cliente desincronizado en vela inicial, sin cola',server.estado.reloj.cursor===m(30)&&pv.cliente.desincronizado&&pv.cliente.pendientes().length===0&&e.currentTime===t0,tx({r,cursor:pv.cursor(),visible:e.currentTime,server:server.estado.reloj.cursor}));
    const linea=/const abreOrden=(async\s*m=>\{[^\n]*\})\n/.exec(fuente('components/_SessionInner.js'))?.[1];
    ver('control B2: abreOrden real disponible',!!linea);
    const abre=log=>new Function('v1Ref','setIsPlaying','setOrderModal',`return (${linea})`)({current:pv},x=>log.push(['play',x]),x=>log.push(['modal',x]));
    const l0=[];await abre(l0)({side:'BUY',entry:1.10002,pair:'EUR/USD'});
    oraculo('ASTRA3-B2','Sin relectura verificada no se abre modal',!l0.some(x=>x[0]==='modal')&&e.currentTime===t0,tx(l0));
    estadoCaido=false;const l1=[];await abre(l1)({side:'BUY',entry:1.10002,pair:'EUR/USD'});
    oraculo('ASTRA3-B2','Reconciliar cambia la vela: bloquea primer modal y muestra 30',!l1.some(x=>x[0]==='modal')&&e.currentTime===m(30)&&pv.cursor()===m(30),tx({l1,visible:e.currentTime,cursor:pv.cursor()}));
    const l2=[];await abre(l2)({side:'BUY',entry:1.10002,pair:'EUR/USD'});
    const modal=l2.find(x=>x[0]==='modal')?.[1];
    oraculo('ASTRA3-B2','Segunda apertura cotiza la vela visible nueva',!!modal&&e.currentTime===m(30)&&modal.entry===1.10033,tx({modal,visible:e.currentTime,cursor:pv.cursor()}));
    pv.cierra();e.pause();
  }
  // Dos pulsaciones reales aceptadas antes de salir; solo la primera ha iniciado transporte.
  {
    const {sid,b,pv,e,av}=await listo();
    const g=puerta('abrir');retener=g;const n=llamadas.length;
    const a=pv.envia(OR.comandoAbrir({pair:'EUR/USD',side:'BUY',lots:1,cursor:pv.cursor()}),{entry:1.1,openTime:pv.cursor()});
    ver('control cierre: primer BUY en transporte',await hastaQue(()=>g.entro,1000));
    const z=pv.envia(OR.comandoAbrir({pair:'EUR/USD',side:'SELL',lots:1,cursor:pv.cursor()}),{entry:1.1,openTime:pv.cursor()});
    await dormir(50);b.caja.raiz.desmonta();salida=true;e.pause();g.abrir();
    const rr=await Promise.all([a,z]);const pos=(await leeSesion(sid)).estado.posiciones;
    const enviados=llamadas.slice(n).filter(x=>x.tipo==='abrir');
    console.log('ASTRA3-CIERRE-COLA',tx({cerrada:pv.cerrada,rr,pos,enviados,emisiones:emisiones.filter(x=>x.trasSalida)}));salida=false;
    oraculo('ASTRA3-CIERRE','Una segunda orden en espera no nace tras desmontar',pv.cerrada&&enviados.length===1&&pos.length===1,tx({enviados:enviados.length,pos:pos.length,conclusiones:rr.map(x=>x.conclusion)}));
  }
  // Journal real: leeTrades consulta el PostgreSQL de ensayo y usa deFila de producción.
  {
    const {sid,b,pv,e,av}=await listo();
    const a=await pv.envia(OR.comandoAbrir({pair:'EUR/USD',side:'BUY',lots:2,cursor:pv.cursor()}),{entry:1.1,openTime:pv.cursor()});
    ver('control Journal: apertura 2 lotes',a.conclusion==='confirmado');
    const id=b.ps().positions[0].id;
    const db=()=>JSON.parse(uno(`select coalesce(json_agg(t order by closed_at,id),'[]'::json)::text from public.sim_trades t where session_id=${L(sid)}`));
    for(const parcial of [true,false]){
      const g=puerta('cerrar');retener=g;const prev=db().length;
      const p=pv.envia(OR.comandoCerrar(id,parcial?1:undefined),{closeTime:e.currentTime});
      ver('control Journal: transporte retenido',await hastaQue(()=>g.entro,1000));
      oraculo('ASTRA3-JOURNAL',`Pendiente ${parcial?'parcial':'total'} antes de persistir`,db().length===prev&&pinta(b.ps().trades).includes('Pendiente de confirmar'),tx(b.ps().trades));
      g.abrir();const r=await p;await asienta(30);const filas=b.ps().trades,guardadas=db(),esperadas=guardadas.map(HOOK.deFila);
      oraculo('ASTRA3-JOURNAL',`Confirmado ${parcial?'parcial':'total'}: una fila por cierre con id, PnL y resultado del servidor`,r.conclusion==='confirmado'&&filas.length===prev+1&&filas.every(f=>!f.optimista&&!f.provisional&&esperadas.some(t=>t.id===f.id&&t.result===f.result&&Number(t.pnl)===Number(f.pnl)))&&!pinta(filas).includes('Pendiente de confirmar'),tx({r:r.conclusion,filas,esperadas}));
      if(parcial){
        rechazaCerrar=true;const rj=await pv.envia(OR.comandoCerrar(id),{closeTime:e.currentTime});
        oraculo('ASTRA3-JOURNAL','Rechazo conserva solo el parcial confirmado y la posición restante',rj.conclusion!=='confirmado'&&db().length===1&&b.ps().trades.length===1&&b.ps().positions.length===1&&!pinta(b.ps().trades).includes('Pendiente de confirmar'));
        caido=true;const ri=await pv.envia(OR.comandoCerrar(id),{closeTime:e.currentTime});caido=false;
        oraculo('ASTRA3-JOURNAL','Incierto no fabrica fila definitiva adicional',ri.conclusion==='incierto'&&db().length===1&&b.ps().trades.filter(f=>!f.optimista&&!f.provisional).length===1);
        // Recuperación explícita: mismo command_id; comprobar persistencia y deduplicación.
        const rc=await pv.cliente.recupera();await pv.refresca?.();await asienta(30);
        const nr=db().length;await pv.cliente.recupera();await asienta(30);pv.vuelca();
        oraculo('ASTRA3-JOURNAL','Recuperar dos veces un cierre incierto persiste una sola vez',rc.resuelto&&nr===2&&db().length===2&&b.ps().trades.length===2&&b.ps().trades.every(f=>!f.optimista&&!f.provisional),tx({rc,nr,filas:b.ps().trades}));
        // La recuperación ya cerró la posición; el caso total va en otra sesión a continuación.
        break;
      }
    }
    pv.cierra();e.pause();
  }
  {
    const {sid,b,pv,e,av}=await listo();
    await pv.envia(OR.comandoAbrir({pair:'EUR/USD',side:'BUY',lots:1,cursor:pv.cursor()}),{entry:1.1,openTime:pv.cursor()});
    const id=b.ps().positions[0].id,g=puerta('cerrar');retener=g;
    const p=pv.envia(OR.comandoCerrar(id),{closeTime:e.currentTime});await hastaQue(()=>g.entro,1000);
    oraculo('ASTRA3-JOURNAL','Cierre total retenido muestra pendiente',pinta(b.ps().trades).includes('Pendiente de confirmar'));
    g.abrir();const r=await p;await asienta(30);
    const expected=JSON.parse(uno(`select row_to_json(t)::text from public.sim_trades t where session_id=${L(sid)}`));
    oraculo('ASTRA3-JOURNAL','Cierre total confirmado conserva la fila real con resultado',r.conclusion==='confirmado'&&b.ps().trades.length===1&&b.ps().trades[0].id===expected.id&&b.ps().trades[0].result===expected.result&&!pinta(b.ps().trades).includes('Pendiente de confirmar'),tx(b.ps().trades));
    pv.cierra();e.pause();
  }
}finally{pg.cierra()}
fin()
