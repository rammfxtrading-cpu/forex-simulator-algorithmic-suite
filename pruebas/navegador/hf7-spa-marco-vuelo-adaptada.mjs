// Copia ADAPTADA de propia-hf7-spa-marco-vuelo.mjs de Astra (HOTFIX7-01, revisiones-suite/2026-11-06-hotfix7-astra-evidencias/actual/pruebas/navegador/,
// sha256 90e3e2ceba7393341901cc08ffbeed30359f5edf8c20925c64b0a1e130b2d9ca). Unico cambio: quitada la lectura del interno v0 globalThis.__simGuardadosPendientes.marcoPedido,
// que solo se imprimia (AL-VOLVER). Diff en revisiones-suite/2026-11-06-simulador-r4n-evidencias/astra-adaptada-propia-hf7-spa-marco-vuelo.diff. Uso: --serial | --nuevo | nada
import {setTimeout as espera} from 'node:timers/promises';
import {montaPagina} from './sesion-comun.mjs';
const serial=process.argv.includes('--serial'),nuevo=process.argv.includes('--nuevo');
let g,soltar,retenido=false,fallos=0,rotos=0,nAdvance=0,marcoAlAvanzar;
const hija='5e5e5e5e-0000-4000-8000-000000000077';
const ck=(name,ok,detalle=null,control=false)=>{console.log(JSON.stringify({name,ok,detalle,control}));if(!ok){if(control){rotos++;throw Error(name)}fallos++}};
const hasta=async f=>{for(let i=0;i<200;i++){try{if(await f())return true}catch{}await espera(50)}return false};
try{
 g=await montaPagina({tope:150000,reto:true,sesion:{timeframe:'H1',challenge_type:'2F',challenge_phase:1,capital:100000,balance:100000,status:'active'},api:async(u,req)=>{
  if(u.pathname!=='/api/challenge/advance')return null;
  nAdvance++;const a=g.doble.tablas.sim_sessions[0];marcoAlAvanzar=a.timeframe;a.status='passed_phase';
  g.doble.tablas.sim_sessions.push({...a,id:hija,challenge_phase:2,status:'active',balance:100000});
  return {estado:200,cuerpo:{ok:true,action:'phase_passed',next_session:{id:hija}}};
 }});
 const a=g.doble.tablas.sim_sessions[0],orig=g.doble.responde,patches=[];
 g.doble.responde=async req=>{const u=new URL(req.url),body=JSON.parse(req.postData||'{}');
  if(req.method==='PATCH'&&u.pathname==='/rest/v1/sim_sessions'){
   patches.push(body);
   if(body.timeframe==='M30'&&!retenido){retenido=true;await new Promise(r=>soltar=r)}
  }return orig(req);
 };
 const visible=()=>g.E(`(()=>{const bs=[...document.querySelectorAll('button')].filter(b=>['M1','M3','M5','M15','M30','H1','H4','D1'].includes(b.innerText.trim()));return bs.filter(b=>/0\\.1\\)/.test(b.style.background||'')).map(b=>b.innerText.trim())})()`);
 ck('H1 inicial',a.timeframe==='H1',null,true);
 ck('elige M30',await g.boton('M30'),null,true);ck('PATCH M30 retenido antes de aplicar',await hasta(()=>!!soltar),{fila:a.timeframe},true);
 ck('M30 visible antes de salir',await hasta(async()=>JSON.stringify(await visible())==='["M30"]'),null,true);
 await g.E("window.__marcaHf7='documento-original';window.next.router.push('/dashboard');true");
 ck('salida SPA',await hasta(()=>g.E("location.pathname==='/dashboard'")),null,true);await espera(300);
 if(serial){soltar();soltar=null;ck('M30 confirmado antes de volver',await hasta(()=>a.timeframe==='M30'),null,true)}
 a.balance=112000;g.doble.tablas.sim_trades.push({id:'bbbbbbbb-0000-4000-8000-000000000077',user_id:a.user_id,session_id:a.id,pair:'EUR/USD',side:'BUY',lots:1,pnl:12000,entry_price:1.1,exit_price:1.2,result:'WIN',opened_at:'2026-03-03T08:00:00Z',closed_at:'2026-03-03T09:00:00Z',created_at:'2026-03-03T09:00:00Z'});
 await g.E(`window.next.router.push('/session/${a.id}');true`);
 ck('retorno A listo',await hasta(()=>g.E(`location.pathname==='/session/${a.id}'&&!!window.__chartMap?.current?.['EUR/USD']?.plugin&&[...document.querySelectorAll('button')].some(b=>b.innerText.trim()==='H1')`)),null,true);
 ck('mismo documento',await g.E("window.__marcaHf7==='documento-original'"),null,true);
 console.log('AL-VOLVER',JSON.stringify({visible:await visible(),fila:a.timeframe}));
 if(nuevo)ck('nueva eleccion H4 tras volver',await g.boton('H4'),null,true);
 soltar?.();soltar=null;const esperado=nuevo?'H4':'M30';
 ck('ultimo pedido confirmado',await hasta(()=>a.timeframe===esperado),{esperado,fila:a.timeframe},true);await espera(400);
 const visto=(await visible())[0];ck('pantalla conserva ultima eleccion al completar escritura',visto===esperado,{visto,esperado,fila:a.timeframe,patches:structuredClone(patches)});
 ck('modal fase presente',await hasta(()=>g.E("[...document.querySelectorAll('button')].some(b=>b.innerText.trim().startsWith('Continue to Phase 2'))")),null,true);
 ck('clic fase',await g.boton('Continue to Phase 2'),null,true);ck('un avance llega',await hasta(()=>nAdvance===1),null,true);
 ck('avance e hija corresponden a lo visible',marcoAlAvanzar===visto&&g.doble.tablas.sim_sessions.find(s=>s.id===hija)?.timeframe===visto,{visto,esperado,marcoAlAvanzar,hija:g.doble.tablas.sim_sessions.find(s=>s.id===hija)?.timeframe,nAdvance});
 ck('sin red externa',g.fuera.every(x=>x.startsWith('https://fonts.googleapis.com/')),g.fuera,true);
}catch(e){console.log('ERROR',e.stack);if(!rotos)rotos++}finally{soltar?.();g?.cierraPagina();g?.app.mata()}
console.log(JSON.stringify({serial,nuevo,fallos,rotos}));process.exit(rotos?2:fallos?1:0);
