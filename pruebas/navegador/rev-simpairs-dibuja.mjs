// Del revisor interno de r4m, ronda 2 (orden 1-226), en el repo: copia de /Users/principal/Desktop/revisiones-suite/2026-11-06-simulador-r4m-evidencias/revisor-2/v18930f1/pruebas/navegador/rev-simpairs-dibuja.mjs, sin cambios debajo de estas dos lineas.
// Pesada: SIEMPRE bajo con-turno.
// REVISOR-2 · R2d: tras RECARGAR, la primera vez que se pulsa un par de simPairs su carga no sale. ¿Lo que el alumno dibuja ahi
// se guarda? (recarga sin volver a cambiar de pestaña)
import {setTimeout as espera} from 'node:timers/promises';
import {writeFileSync} from 'node:fs';import {montaPagina} from './sesion-comun.mjs';import {arrancaNext} from './app.mjs';
const version=process.argv[2]||'?',salida=process.argv[3];
let app,g,fallos=0,rotos=0;const rows=[];
const ck=(name,ok,detalle,control=false)=>{rows.push({name,ok,detalle,control});console.log(JSON.stringify(rows.at(-1)));if(!ok){if(control)rotos++;else fallos++}};
const idsV=f=>{try{return JSON.parse(JSON.parse(f.data).v||'[]').map(t=>t.id)}catch{return null}};
const tab=p=>g.E(`(()=>{const x=[...document.querySelectorAll('span')].find(s=>s.innerText.trim()===${JSON.stringify(p)});if(!x)return false;x.click();return true})()`);
const plug=p=>g.E(`(()=>{const cr=window.__chartMap.current[${JSON.stringify(p)}];return cr?.plugin?JSON.parse(cr.plugin.exportLineTools()||'[]').map(t=>t.id):null})()`);
const listo=async()=>{for(let i=0;i<60&&!(await g.E('!!window.__algSuiteSeriesData&&window.__algSuiteRealDataLen>2'));i++)await espera(250)};
try{
 app=await arrancaNext({env:{NEXT_PUBLIC_SIM_V1_PANTALLA:'encendido'}});g=await montaPagina({app,sesion:{name:'A recarga dibuja',motor_version:0}});await espera(1700);await listo();
 const a=g.doble.tablas.sim_sessions[0];
 const env=[];const original=g.doble.responde;
 g.doble.responde=async req=>{const u=new URL(req.url);if(u.pathname==='/rest/v1/session_drawings'&&req.method!=='OPTIONS')env.push({m:req.method,q:decodeURIComponent(u.search)});return original(req)};
 // GBP/USD en las pestañas (sin dibujos en la base), y recarga
 await g.E(`[...document.querySelectorAll('button')].find(b=>b.innerText.trim()==='＋').click()`);await espera(400);
 await g.E(`[...document.querySelectorAll('button')].find(b=>b.innerText.trim()==='GBP/USD').click()`);await espera(5000);
 await tab('EUR/USD');await espera(1500);
 await g.E(`location.reload()`);await espera(9000);await listo();
 ck('[control] recargada con GBP/USD en las pestañas',await g.E(`[...document.querySelectorAll('span')].some(s=>s.innerText.trim()==='GBP/USD')`),null,true);
 const n0=env.length;
 await tab('GBP/USD');await espera(5000);
 ck('[observacion] al pulsar GBP/USD tras recargar sale la lectura de sus dibujos',env.slice(n0).some(e=>e.m==='GET'&&/GBPUSD/.test(e.q)),env.slice(n0));
 ck('[control] GBP con plugin',Array.isArray(await plug('GBP/USD')),await plug('GBP/USD'),true);
 // dibuja en GBP (la herramienta Long/Short sobre el grafico de GBP)
 const p=await g.E(`(()=>{const cr=window.__chartMap.current['GBP/USD'];const r=cr.chart.chartElement().getBoundingClientRect();const d=window.__algSuiteSeriesData,n=window.__algSuiteRealDataLen;const ts=cr.chart.timeScale();const y=v=>r.top+cr.series.priceToCoordinate(v);return {a:{x:r.left+ts.logicalToCoordinate(n-20),y:y(d[n-1].close+.001)},c:{x:r.left+ts.logicalToCoordinate(n-12),y:y(d[n-1].close-.0005)}}})()`);
 await g.E(`[...document.querySelectorAll('button')].find(x=>x.title==='Long / Short').click()`);await espera(200);
 await g.b.clic(p.a.x,p.a.y);await espera(150);await g.b.clic(p.c.x,p.c.y);await espera(300);await g.b.clic(150,760);await espera(1500);
 const dib=await plug('GBP/USD');
 ck('[control] hay un dibujo nuevo en GBP',(dib||[]).length===1,dib,true);
 // el alumno cierra o recarga sin volver a cambiar de pestaña
 await g.E(`location.reload()`);await espera(9000);
 const fila=g.doble.tablas.session_drawings?.find(f=>f.session_id===a.id&&f.pair==='GBPUSD');
 ck('ORACULO: el dibujo hecho en GBP tras recargar esta en la base',!!fila&&(idsV(fila)||[]).includes(dib?.[0]),{fila:fila?{rev:fila.rev,v:idsV(fila)}:null,env:env.slice(n0)});
 ck('sin red externa',g.fuera.every(x=>x.startsWith('https://fonts.googleapis.com/')),g.fuera,true);
}catch(e){ck('ejecucion completa',false,e.stack,true)}finally{if(salida)writeFileSync(salida,JSON.stringify({version,rows,fallos,rotos},null,2));g?.cierraPagina();app?.mata()}
console.log({version,fallos,rotos});process.exit(rotos?2:fallos?1:0);
