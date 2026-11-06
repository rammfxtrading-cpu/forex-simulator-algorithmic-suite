// PSIMM12b-02 · EL CASO DE HOOKS DE ASTRA (usePairData REAL), ADAPTADO A r4m (orden 1-226). Literal:
// revisiones-suite/2026-11-05-psimm12-astra-evidencias/actual/pruebas/propia-psimm12-progreso.mjs (copiado sin cambios en
// revisiones-suite/2026-11-06-simulador-r4m-evidencias/astra-literal/). Cambios, solo dos, y por que:
//   1. el CONTROL «retenido» de los casos en vuelo pedia que el progreso en vuelo llevara timeframe M15. En r4m el progreso ya no
//      escribe el marco (un solo escritor, el selector): el control mira lo que de verdad retiene (un progreso con last_timestamp).
//      El ORACULO («último marco de A conservado») no cambia.
//   2. el resultado no se escribe fuera del repo (../../propia-psimm12-progreso-<version>.json): va a .pruebas/. Y el codigo de salida
//      es el suyo de siempre (2 = controles rotos, 1 = fallos, 0 = verde).
import fs from 'node:fs';
import {escenario,sesionSim,db,importa,sonda,asienta,REPO} from './lib.mjs';
const F=await importa('lib/sim/v1/firma-sesion.js'),SM=await importa('lib/sim/sesion-montada.js').catch(()=>({fijaSesionMontada(){}})),UP=(await importa('components/usePairData.js')).default,{supabase}=await importa('lib/supabase.js');
process.env.NEXT_PUBLIC_SIM_V1_PANTALLA='encendido';
const version=REPO.split('/').filter(Boolean).at(-1),rows=[];
function ck(name,ok,detail,control=false){const r={name,ok,control,detail};rows.push(r);console.log(JSON.stringify(r));}
const writes=()=>db.log.filter(x=>x.tabla==='sim_sessions'&&x.op==='update');
const saved=a=>db.tablas.sim_sessions.find(s=>s.id===a.id).timeframe;
async function click(id,tf){await F.escribeFirmada(id,()=>supabase.from('sim_sessions').update({timeframe:tf}).eq('id',id));}
for(const kind of ['misma','retorno','otra','sin-montaje','doble-retorno','retorno-por-cargar','varios-pendientes','misma-en-vuelo','retorno-en-vuelo','sin-cambio-control','destino-rechazado']){
 const a=sesionSim({motor_version:0,timeframe:'M15'}),b=sesionSim({motor_version:0,timeframe:'H4'});escenario({sim_sessions:[a,b]});F.anotaSesion(a);F.anotaSesion(b);SM.fijaSesionMontada(null);
 const gen={},refs={pairState:{current:{}},chartMap:{current:{}},sessionRef:{current:a},activePairRef:{current:'EUR/USD'},pairTfRef:{current:{'EUR/USD':'M15'}},speedRef:{current:1},checkSLTPRef:{current:null},checkLimitOrdersRef:{current:null},checkChallengeBreachRef:{current:null},v1Ref:{current:null}};
 const nada=()=>{},box=sonda(()=>UP({generacion:gen,id:a.id,session:null,activePair:null,...refs,setIsPlaying:nada,setCurrentTime:nada,setProgress:nada,setCurrentPrice:nada,setDataReady:nada,setTick:nada,exportTools:()=> '[]',refrescaReto:nada}));
 SM.fijaSesionMontada(a.id,{gen,marco:()=>refs.pairTfRef.current?.[refs.activePairRef.current]||'H1'});await asienta(30);
 if(kind==='destino-rechazado'){SM.fijaSesionMontada(b.id,{gen:{},marco:()=> 'H4'});await box.valor.saveProgress(1772532000);await asienta(30);ck(kind,writes().length===0,{writes:writes()});box.raiz.desmonta();continue;}
 let release,expected='M5';const flight=kind.includes('en-vuelo')||kind==='sin-cambio-control';
 db.pausa=c=>(flight?c.tabla==='sim_sessions'&&c.op==='update'&&c.payload.last_timestamp:c.tabla==='sim_servicio'&&c.op==='select')?new Promise(r=>release=r):undefined;
 const p=box.valor.saveProgress(1772532000);await asienta(40);
 ck(kind+' / control retenido',!!release&&(flight?writes().some(x=>x.payload.last_timestamp):writes().length===0),{writes:writes()},true);
 const extras=[];
 if(kind==='misma'||kind==='misma-en-vuelo'){refs.pairTfRef.current={'EUR/USD':'M5'};await click(a.id,'M5');}
 if(['retorno','retorno-en-vuelo','varios-pendientes','doble-retorno'].includes(kind)){
  if(kind==='varios-pendientes'){refs.pairTfRef.current={'EUR/USD':'M30'};extras.push(box.valor.saveProgress(1772532060));refs.pairTfRef.current={'EUR/USD':'H4'};extras.push(box.valor.saveProgress(1772532120));}
  SM.fijaSesionMontada(b.id,{gen:{},marco:()=> 'H4'});SM.fijaSesionMontada(a.id,{gen:{},marco:()=> 'M5'});await click(a.id,'M5');
  if(kind==='doble-retorno')SM.fijaSesionMontada(b.id,{gen:{},marco:()=> 'H4'});
 }
 if(kind==='otra'){SM.fijaSesionMontada(b.id,{gen:{},marco:()=> 'H4'});await click(b.id,'H4');expected='M15';}
 if(kind==='sin-montaje'){SM.fijaSesionMontada(null);refs.pairTfRef.current={'EUR/USD':'H4'};expected='M15';}
 if(kind==='retorno-por-cargar'){
  SM.fijaSesionMontada(b.id,{gen:{},marco:()=> 'H4'});
  const currentPair={current:null},currentTf={current:{}};
  // Callback literal de _SessionInner al publicar montaje antes de cargar sim_sessions.
  SM.fijaSesionMontada(a.id,{gen:{},marco:()=>currentTf.current?.[currentPair.current]||'H1'});expected='M15';
 }
 if(kind==='sin-cambio-control')expected='M15';
 ck(kind+' / control marco confirmado antes de liberar',saved(a)===expected,{saved:saved(a),expected},true);
 db.pausa=null;release?.();await Promise.all([p,...extras]);await asienta(30);
 ck(kind+' / último marco de A conservado',saved(a)===expected,{expected,actual:saved(a),writes:writes()});
 ck(kind+' / control destinos correctos',writes().filter(x=>'last_timestamp'in x.payload).every(x=>x.filtros.includes('id=eq.'+a.id)),null,true);
 box.raiz.desmonta();db.pausa=null;SM.fijaSesionMontada(null);
}
const result={version,rows,brokenControls:rows.filter(r=>r.control&&!r.ok).length,failures:rows.filter(r=>!r.control&&!r.ok).length};
fs.mkdirSync(REPO+'/.pruebas',{recursive:true});fs.writeFileSync(REPO+'/.pruebas/psimm12-progreso-astra.json',JSON.stringify(result,null,2));console.log(JSON.stringify({version,brokenControls:result.brokenControls,failures:result.failures}));process.exitCode=result.brokenControls?2:result.failures?1:0;
