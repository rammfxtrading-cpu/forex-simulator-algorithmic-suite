// REV-R1 del revisor interno de r4m (orden 1-226), en el repo: copia de /Users/principal/Desktop/revisiones-suite/2026-11-06-simulador-r4m-evidencias/revisor/rev-quita-par.mjs, sin cambios debajo de estas dos lineas.
// Pesada: SIEMPRE bajo con-turno. Argumentos: <version> <salida.json> (opcionales).
// REVISOR r4m · R1: quitar un par NO activo (✕ de su pestaña) guarda en SU fila los dibujos propios (texto) y el tfMap del par ACTIVO.
// Se copia a <arbol>/pruebas/navegador/ y se corre desde alli: node pruebas/navegador/rev-quita-par.mjs <version> <salida.json>
import {setTimeout as espera} from 'node:timers/promises';
import {writeFileSync} from 'node:fs';import {montaPagina} from './sesion-comun.mjs';import {arrancaNext} from './app.mjs';
const version=process.argv[2]||'?',salida=process.argv[3];
let app,g,fallos=0,rotos=0;const rows=[];
const ck=(name,ok,detalle,control=false)=>{rows.push({name,ok,detalle,control});console.log(JSON.stringify(rows.at(-1)));if(!ok){if(control)rotos++;else fallos++}};
const filaC=f=>{try{return JSON.parse(JSON.parse(f.data).c||'[]')}catch{return null}};
const filaTf=f=>{try{return JSON.parse(f.data).tfMap||{}}catch{return null}};
try{
 app=await arrancaNext({env:{NEXT_PUBLIC_SIM_V1_PANTALLA:'encendido'}});g=await montaPagina({app,sesion:{name:'A quitar par',motor_version:0}});await espera(1700);
 const a=g.doble.tablas.sim_sessions[0];const d=await g.datos();
 const texto={id:'cd_rev_1',type:'text',points:[{time:d.ultima-10*d.iv,price:d.close}],metadata:{text:'R1TEXTO',fontSize:12,color:'#ffffff'}};
 const tfMap={'tool-de-gbp':['H4']};
 const sembrada={id:'fila-gbp',session_id:a.id,user_id:a.user_id,pair:'GBPUSD',data:JSON.stringify({v:'[]',c:JSON.stringify([texto]),tfMap}),rev:1,updated_at:'2026-11-01T10:00:00.000Z'};
 (g.doble.tablas.session_drawings??=[]).push(sembrada);
 const env=[];const original=g.doble.responde;
 g.doble.responde=async req=>{const u=new URL(req.url);if(u.pathname==='/rest/v1/session_drawings')env.push({m:req.method,q:u.search,body:req.postData?JSON.parse(req.postData):null});return original(req)};
 ck('boton + abre la lista',await g.E(`(()=>{const x=[...document.querySelectorAll('button')].find(b=>b.innerText.trim()==='＋');if(!x)return false;x.click();return true})()`),null,true);await espera(400);
 ck('añade GBP/USD',await g.E(`(()=>{const x=[...document.querySelectorAll('button')].find(b=>b.innerText.trim()==='GBP/USD');if(!x)return false;x.click();return true})()`),null,true);
 await espera(4000);
 ck('se leyo la fila de GBPUSD',env.some(e=>e.m==='GET'&&/pair=eq.GBPUSD/.test(e.q)),env.map(e=>e.m+' '+e.q),true);
 ck('el texto de GBPUSD se ve',await g.E(`document.body.innerText.includes('R1TEXTO')`),null,true);
 ck('vuelve a EUR/USD',await g.E(`(()=>{const x=[...document.querySelectorAll('span')].find(s=>s.innerText.trim()==='EUR/USD');if(!x)return false;x.click();return true})()`),null,true);
 await espera(2000);
 ck('en EUR/USD el texto de GBP ya no se ve',!(await g.E(`document.body.innerText.includes('R1TEXTO')`)),null,true);
 const filaAntes=g.doble.tablas.session_drawings.find(f=>f.session_id===a.id&&f.pair==='GBPUSD');
 ck('antes de quitar, la fila GBPUSD conserva el texto',(filaC(filaAntes)||[]).some(x=>x.id==='cd_rev_1'),{c:filaC(filaAntes)},true);
 ck('✕ de GBP/USD',await g.E(`(()=>{const sp=[...document.querySelectorAll('span')].find(s=>s.innerText.trim()==='GBP/USD');const bt=sp?.parentElement?.querySelector('button');if(!bt)return false;bt.click();return true})()`),null,true);
 await espera(2000);
 ck('GBP/USD quitado',!(await g.E(`[...document.querySelectorAll('span')].some(s=>s.innerText.trim()==='GBP/USD')`)),null,true);
 const fila=g.doble.tablas.session_drawings.find(f=>f.session_id===a.id&&f.pair==='GBPUSD');
 ck('ORACULO 1: tras quitar el par, su fila conserva su texto confirmado',(filaC(fila)||[]).some(x=>x.id==='cd_rev_1'),{c:filaC(fila),rev:fila?.rev,escrituras:env.filter(e=>e.m!=='GET')});
 ck('ORACULO 2: tras quitar el par, su fila conserva su tfMap confirmado',JSON.stringify(filaTf(fila))===JSON.stringify(tfMap),{tfMap:filaTf(fila)});
 // volver a añadirlo: lo que se ve es lo de la base
 await g.E(`[...document.querySelectorAll('button')].find(b=>b.innerText.trim()==='＋').click()`);await espera(400);
 await g.E(`[...document.querySelectorAll('button')].find(b=>b.innerText.trim()==='GBP/USD').click()`);await espera(4000);
 ck('ORACULO 3: al volver a añadir GBP/USD se ve su texto',await g.E(`document.body.innerText.includes('R1TEXTO')`),null);
 ck('sin red externa',g.fuera.every(x=>x.startsWith('https://fonts.googleapis.com/')),g.fuera,true);
}catch(e){ck('ejecucion completa',false,e.stack,true)}finally{if(salida)writeFileSync(salida,JSON.stringify({version,rows,fallos,rotos},null,2));g?.cierraPagina();app?.mata()}
console.log({version,fallos,rotos});process.exit(rotos?2:fallos?1:0);
