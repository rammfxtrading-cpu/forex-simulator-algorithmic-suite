// REV-R2 del revisor interno de r4m (orden 1-226), en el repo: copia de /Users/principal/Desktop/revisiones-suite/2026-11-06-simulador-r4m-evidencias/revisor/rev-par-nuevo-plugin.mjs, sin cambios debajo de estas dos lineas.
// Pesada: SIEMPRE bajo con-turno. Argumentos: <version> <salida.json> (opcionales).
// REVISOR r4m · R2: añadir un par cuya fila YA tiene dibujos del plugin (v). La carga de dibujos sale con el pluginReady del par
// anterior (aun true en ese render) y el plugin del par nuevo no existe: ¿se pintan? ¿y al volver al otro par se borran de la base?
// node pruebas/navegador/rev-par-nuevo-plugin.mjs <version> <salida.json>
import {setTimeout as espera} from 'node:timers/promises';
import {writeFileSync} from 'node:fs';import {montaPagina} from './sesion-comun.mjs';import {arrancaNext} from './app.mjs';
const version=process.argv[2]||'?',salida=process.argv[3];
let app,g,fallos=0,rotos=0;const rows=[];
const ck=(name,ok,detalle,control=false)=>{rows.push({name,ok,detalle,control});console.log(JSON.stringify(rows.at(-1)));if(!ok){if(control)rotos++;else fallos++}};
const idsV=f=>{try{return JSON.parse(JSON.parse(f.data).v||'[]').map(t=>t.id)}catch{return null}};
try{
 app=await arrancaNext({env:{NEXT_PUBLIC_SIM_V1_PANTALLA:'encendido'}});g=await montaPagina({app,sesion:{name:'A par nuevo',motor_version:0}});await espera(1700);
 const a=g.doble.tablas.sim_sessions[0];const d=await g.datos();
 await g.dibuja(await g.px(d.ultima-20*d.iv,d.close+.001),await g.px(d.ultima-12*d.iv,d.close-.0005));await espera(900);
 const herramienta=await g.E(`JSON.parse(window.__chartMap.current['EUR/USD'].plugin.exportLineTools()||'[]')[0]`);
 ck('hay una herramienta exportada de EUR para copiar',!!herramienta?.id,herramienta?.toolType,true);
 const copia={...herramienta,id:'gbp-herramienta-1'};
 (g.doble.tablas.session_drawings??=[]).push({id:'fila-gbp',session_id:a.id,user_id:a.user_id,pair:'GBPUSD',data:JSON.stringify({v:JSON.stringify([copia]),c:'[]'}),rev:1,updated_at:'2026-11-01T10:00:00.000Z'});
 const env=[];const original=g.doble.responde;
 g.doble.responde=async req=>{const u=new URL(req.url);if(u.pathname==='/rest/v1/session_drawings')env.push({t:Date.now(),m:req.method,q:u.search,body:req.postData?JSON.parse(req.postData):null});return original(req)};
 await g.E(`[...document.querySelectorAll('button')].find(b=>b.innerText.trim()==='＋').click()`);await espera(400);
 ck('añade GBP/USD',await g.E(`(()=>{const x=[...document.querySelectorAll('button')].find(b=>b.innerText.trim()==='GBP/USD');if(!x)return false;x.click();return true})()`),null,true);
 await espera(6000);
 ck('se leyo la fila de GBPUSD',env.some(e=>e.m==='GET'&&/pair=eq.GBPUSD/.test(e.q)),env.map(e=>e.m+' '+e.q),true);
 const plugGbp=await g.E(`(()=>{const cr=window.__chartMap.current['GBP/USD'];return {hayPlugin:!!cr?.plugin,ids:cr?.plugin?JSON.parse(cr.plugin.exportLineTools()||'[]').map(t=>t.id):null}})()`);
 ck('[control] el grafico de GBP/USD tiene plugin',plugGbp.hayPlugin,plugGbp,true);
 ck('ORACULO A: el dibujo guardado de GBPUSD se pinta en su grafico',(plugGbp.ids||[]).includes('gbp-herramienta-1'),plugGbp);
 ck('vuelve a EUR/USD',await g.E(`(()=>{const x=[...document.querySelectorAll('span')].find(s=>s.innerText.trim()==='EUR/USD');if(!x)return false;x.click();return true})()`),null,true);
 await espera(2500);
 const fila=g.doble.tablas.session_drawings.find(f=>f.session_id===a.id&&f.pair==='GBPUSD');
 ck('ORACULO B: tras volver a EUR, la fila GBPUSD conserva su dibujo confirmado',(idsV(fila)||[]).includes('gbp-herramienta-1'),{v:idsV(fila),rev:fila?.rev,escrituras:env.filter(e=>e.m!=='GET').map(e=>({m:e.m,q:e.q}))});
 await g.E(`[...document.querySelectorAll('span')].find(s=>s.innerText.trim()==='GBP/USD').click()`);await espera(2500);
 const plug2=await g.E(`(()=>{const cr=window.__chartMap.current['GBP/USD'];return cr?.plugin?JSON.parse(cr.plugin.exportLineTools()||'[]').map(t=>t.id):null})()`);
 ck('ORACULO C: al volver a GBP/USD se ve su dibujo',(plug2||[]).includes('gbp-herramienta-1'),plug2);
 ck('sin red externa',g.fuera.every(x=>x.startsWith('https://fonts.googleapis.com/')),g.fuera,true);
}catch(e){ck('ejecucion completa',false,e.stack,true)}finally{if(salida)writeFileSync(salida,JSON.stringify({version,rows,fallos,rotos},null,2));g?.cierraPagina();app?.mata()}
console.log({version,fallos,rotos});process.exit(rotos?2:fallos?1:0);
