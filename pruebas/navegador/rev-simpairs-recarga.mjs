// Del revisor interno de r4m, ronda 2 (orden 1-226), en el repo: copia de /Users/principal/Desktop/revisiones-suite/2026-11-06-simulador-r4m-evidencias/revisor-2/v18930f1/pruebas/navegador/rev-simpairs-recarga.mjs, sin cambios debajo de estas dos lineas.
// Pesada: SIEMPRE bajo con-turno.
// REVISOR-2 · R2b/R2c: el par guardado en simPairs tras RECARGAR (su plugin se crea al verse) y el cambio rapido de pestañas.
import {setTimeout as espera} from 'node:timers/promises';
import {writeFileSync} from 'node:fs';import {montaPagina} from './sesion-comun.mjs';import {arrancaNext} from './app.mjs';
const version=process.argv[2]||'?',salida=process.argv[3];
let app,g,fallos=0,rotos=0;const rows=[];
const ck=(name,ok,detalle,control=false)=>{rows.push({name,ok,detalle,control});console.log(JSON.stringify(rows.at(-1)));if(!ok){if(control)rotos++;else fallos++}};
const idsV=f=>{try{return JSON.parse(JSON.parse(f.data).v||'[]').map(t=>t.id)}catch{return null}};
const tab=p=>g.E(`(()=>{const x=[...document.querySelectorAll('span')].find(s=>s.innerText.trim()===${JSON.stringify(p)});if(!x)return false;x.click();return true})()`);
const plug=p=>g.E(`(()=>{const cr=window.__chartMap.current[${JSON.stringify(p)}];return cr?.plugin?JSON.parse(cr.plugin.exportLineTools()||'[]').map(t=>t.id):null})()`);
try{
 app=await arrancaNext({env:{NEXT_PUBLIC_SIM_V1_PANTALLA:'encendido'}});g=await montaPagina({app,sesion:{name:'A recarga',motor_version:0}});await espera(1700);
 const a=g.doble.tablas.sim_sessions[0];const d=await g.datos();
 await g.dibuja(await g.px(d.ultima-20*d.iv,d.close+.001),await g.px(d.ultima-12*d.iv,d.close-.0005));await espera(900);
 const h=await g.E(`JSON.parse(window.__chartMap.current['EUR/USD'].plugin.exportLineTools()||'[]')[0]`);
 ck('herramienta para copiar',!!h?.id,null,true);
 (g.doble.tablas.session_drawings??=[]).push({id:'fila-gbp',session_id:a.id,user_id:a.user_id,pair:'GBPUSD',data:JSON.stringify({v:JSON.stringify([{...h,id:'gbp-h1'}]),c:'[]'}),rev:1,updated_at:'2026-11-01T10:00:00.000Z'});
 const env=[];const original=g.doble.responde;
 g.doble.responde=async req=>{const u=new URL(req.url);if(u.pathname==='/rest/v1/session_drawings'&&req.method!=='OPTIONS')env.push({m:req.method,q:decodeURIComponent(u.search)});return original(req)};
 await g.E(`[...document.querySelectorAll('button')].find(b=>b.innerText.trim()==='＋').click()`);await espera(400);
 await g.E(`[...document.querySelectorAll('button')].find(b=>b.innerText.trim()==='GBP/USD').click()`);await espera(6000);
 ck('[control] tras añadir, GBP enseña su dibujo (el arreglo de R2)',(await plug('GBP/USD')||[]).includes('gbp-h1'),await plug('GBP/USD'),true);
 await tab('EUR/USD');await espera(1500);
 // R2b: recargar la pagina; GBP/USD vuelve de simPairs, su grafico sin plugin hasta verse
 await g.E(`location.reload()`);await espera(9000);
 const pares=await g.E(`Object.keys(window.__chartMap?.current||{})`);
 ck('[control] recargada: EUR activo y GBP/USD en las pestañas (simPairs)',Array.isArray(pares)&&pares.includes('GBP/USD')&&await g.E(`[...document.querySelectorAll('span')].some(s=>s.innerText.trim()==='GBP/USD')`),pares,true);
 ck('[control] tras recargar, GBP aun sin plugin',(await plug('GBP/USD'))===null,await plug('GBP/USD'),true);
 const n0=env.length;
 await tab('GBP/USD');await espera(5000);
 ck('R2b ORACULO A: tras recargar, al pulsar GBP/USD se pinta su dibujo',(await plug('GBP/USD')||[]).includes('gbp-h1'),{plug:await plug('GBP/USD'),env:env.slice(n0)});
 await tab('EUR/USD');await espera(2000);
 let fila=g.doble.tablas.session_drawings.find(f=>f.pair==='GBPUSD');
 ck('R2b ORACULO B: y al volver a EUR la fila GBPUSD conserva su dibujo',(idsV(fila)||[]).includes('gbp-h1'),{v:idsV(fila),rev:fila.rev,env:env.slice(n0)});
 // R2c: cambio rapido GBP→EUR→GBP→EUR (50 ms) tras otra recarga
 await g.E(`location.reload()`);await espera(9000);const n1=env.length;
 for(const p of ['GBP/USD','EUR/USD','GBP/USD','EUR/USD','GBP/USD']){await tab(p);await espera(50)}
 await espera(5000);
 ck('R2c ORACULO A: tras el cambio rapido, GBP enseña su dibujo',(await plug('GBP/USD')||[]).includes('gbp-h1'),{plug:await plug('GBP/USD'),env:env.slice(n1)});
 await tab('EUR/USD');await espera(2000);
 fila=g.doble.tablas.session_drawings.find(f=>f.pair==='GBPUSD');
 ck('R2c ORACULO B: la fila GBPUSD conserva su dibujo',(idsV(fila)||[]).includes('gbp-h1'),{v:idsV(fila),rev:fila.rev,env:env.slice(n1)});
 ck('sin red externa',g.fuera.every(x=>x.startsWith('https://fonts.googleapis.com/')),g.fuera,true);
}catch(e){ck('ejecucion completa',false,e.stack,true)}finally{if(salida)writeFileSync(salida,JSON.stringify({version,rows,fallos,rotos},null,2));g?.cierraPagina();app?.mata()}
console.log({version,fallos,rotos});process.exit(rotos?2:fallos?1:0);
