// ADAPTADA (orden 1-229, r4n) de la copia literal astra-literal/propia-hf6-pestana.mjs. UN cambio: se quitan las dos lecturas
// de diagnostico de globalThis.__simGuardadosPendientes.marcoPedido (un interno del hotfix v0 que r4m no tiene; solo se imprimian).
// Oraculo y controles, iguales. Diff: astra-adaptada-propia-hf6-pestana.diff
import {setTimeout as espera} from 'node:timers/promises';
import {montaPagina} from './sesion-comun.mjs';
let g,nAdvance=0,marcoAlAvanzar;const hija='5e5e5e5e-0000-4000-8000-000000000069';
const exige=(x,t)=>{console.log('CONTROL',!!x,t);if(!x)throw Error(t)};
const hasta=async(f,n=150)=>{for(let k=0;k<n;k++){try{if(await f())return true}catch{}await espera(50)}return false};
try{
 g=await montaPagina({tope:150000,reto:true,sesion:{challenge_type:'2F',challenge_phase:1,capital:100000,balance:100000,status:'active',last_timestamp:Date.parse('2026-03-04T22:59:00Z')/1000},api:async(u,req)=>{
  if(u.pathname!=='/api/challenge/advance')return null;nAdvance++;const a=g.doble.tablas.sim_sessions[0];marcoAlAvanzar=a.timeframe;a.status='passed_phase';g.doble.tablas.sim_sessions.push({...a,id:hija,challenge_phase:2,status:'active',balance:100000});return{estado:200,cuerpo:{ok:true,action:'phase_passed',next_session:{id:hija}}}
 }});
 const a=g.doble.tablas.sim_sessions[0],orig=g.doble.responde,patches=[];
 g.doble.responde=req=>{if(req.method==='PATCH'&&new URL(req.url).pathname.endsWith('/sim_sessions')){const b=JSON.parse(req.postData||'{}');patches.push(b);console.log('PATCH',JSON.stringify(b))}return orig(req)};
 exige(await g.boton('M30'),'EUR M30 elegido');exige(await hasta(()=>a.timeframe==='M30'),'EUR M30 confirmado');
 const estilo=await g.E("[...document.querySelectorAll('button')].find(b=>b.innerText.trim()==='M30').getAttribute('style')");
 exige(await g.boton('＋'),'abre añadir par');exige(await g.boton('GBP/USD'),'añade GBP');
 exige(await hasta(()=>g.E("!!window.__chartMap.current['GBP/USD']?.series")),'GBP cargado');
 exige(await g.boton('H1'),'GBP H1 elegido');exige(await hasta(()=>a.timeframe==='H1'),'GBP H1 confirmado');
 exige(await g.E("(()=>{const x=[...document.querySelectorAll('span')].find(x=>x.innerText.trim()==='EUR/USD');if(!x)return false;x.click();return true})()"),'clic pestaña EUR existente');
 exige(await hasta(()=>g.E("[...document.querySelectorAll('button')].find(b=>b.innerText.trim()==='M30').getAttribute('style')").then(x=>x===estilo)),'M30 vuelve a estar seleccionado');
 await espera(200);console.log('TRAS-PESTANA',JSON.stringify({fila:a.timeframe,datos:await g.datos()}));
 a.balance=112000;g.doble.tablas.sim_trades.push({id:'bbbbbbbb-0000-4000-8000-000000000069',user_id:a.user_id,session_id:a.id,pair:'EUR/USD',side:'BUY',lots:1,pnl:12000,entry_price:1.1,exit_price:1.2,result:'WIN',opened_at:'2026-03-03T08:00:00Z',closed_at:'2026-03-03T09:00:00Z',created_at:'2026-03-03T09:00:00Z'});
 const n=patches.length;exige(await g.boton('Avanzar vela'),'avanza vela con EUR M30');exige(await hasta(()=>patches.slice(n).some(p=>p.last_timestamp)),'autoguardado progreso confirmado');await espera(200);
 console.log('TRAS-PROGRESO',JSON.stringify({fila:a.timeframe,patches}));
 const modal=await hasta(()=>g.E("[...document.querySelectorAll('button')].some(b=>b.innerText.trim().startsWith('Continue to Phase 2'))"),120);
 console.log('MODAL',modal);
 if(modal){exige(await g.boton('Continue to Phase 2'),'clic avance fase');exige(await hasta(()=>nAdvance===1),'avance recibido');}
 console.log('RESULTADO',JSON.stringify({esperado:'M30',fila:a.timeframe,nAdvance,marcoAlAvanzar,marcoHija:g.doble.tablas.sim_sessions.find(s=>s.id===hija)?.timeframe}));
 const ok=a.timeframe==='M30'&&(!modal||marcoAlAvanzar==='M30');g.cierraPagina();g.app.mata();process.exit(ok?0:1);
}catch(e){console.log('CONTROL ROTO',e.stack);try{g?.cierraPagina();g?.app.mata()}catch{}process.exit(2)}
