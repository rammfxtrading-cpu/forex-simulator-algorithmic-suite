// COPIA LITERAL (orden 1-229, r4n) de /Users/principal/Desktop/revisiones-suite/2026-11-06-psimm13-astra-evidencias/actual/pruebas/navegador/propia-psimm13-pares.mjs
// sha256 del original: 4bfb12b6baec0d991ae83606bad4a62318f221c97dcb7521ddf11b6db836ec42. Debajo de estas tres lineas, el fichero tal cual, sin ningun cambio.
// ---------------------------------------------------------------------------------------------------
import {setTimeout as espera} from 'node:timers/promises';
import {montaPagina} from './sesion-comun.mjs';
import {arrancaNext} from './app.mjs';
let g,app,fallos=0,rotos=0;const rows=[];
const ck=(name,ok,detalle,control=false)=>{rows.push({name,ok,detalle,control});console.log(JSON.stringify(rows.at(-1)));if(!ok){if(control){rotos++;throw Error(name)}else fallos++}};
const hasta=async f=>{for(let i=0;i<160;i++){try{if(await f())return true}catch{}await espera(50)}return false};
try{
 app=await arrancaNext({env:{NEXT_PUBLIC_SIM_V1_PANTALLA:'encendido'}});
 g=await montaPagina({app,tope:120000,sesion:{motor_version:0,timeframe:'M15'}});
 const a=g.doble.tablas.sim_sessions[0],orig=g.doble.responde,patches=[];
 g.doble.responde=req=>{if(req.method==='PATCH'&&new URL(req.url).pathname==='/rest/v1/sim_sessions')patches.push(JSON.parse(req.postData||'{}'));return orig(req)};
 const activo=()=>g.E(`(()=>{const bs=[...document.querySelectorAll('button')].filter(x=>['M1','M3','M5','M15','M30','H1','H4','D1'].includes(x.innerText.trim()));return bs.filter(x=>/0\\.1\\)/.test(x.style.background||'')).map(x=>x.innerText.trim())})()`);
 const paso=async()=>{const n=patches.length;ck('boton paso disponible',await hasta(()=>g.E("[...document.querySelectorAll('button')].some(b=>b.title==='Avanzar vela'&&!b.disabled)")),null,true);ck('boton paso',await g.boton('Avanzar vela'),null,true);ck('progreso llega',await hasta(()=>patches.slice(n).some(x=>'last_timestamp' in x)),patches.slice(n),true);await espera(150)};
 ck('selector M30',await g.boton('M30'),null,true);ck('M30 confirmado',await hasta(()=>a.timeframe==='M30'),null,true);ck('M30 visible',JSON.stringify(await activo())==='["M30"]',await activo());
 ck('añadir abre',await g.boton('＋'),null,true);ck('añadir GBP',await g.boton('GBP/USD'),null,true);ck('GBP listo H1',await hasta(async()=>await g.E("!!window.__chartMap.current['GBP/USD']?.series")&&JSON.stringify(await activo())==='["H1"]'),null,true);
 await paso();ck('añadir par conserva H1 visto y guardado',a.timeframe==='H1',{visto:await activo(),fila:a.timeframe,patches});
 ck('selector H1',await g.boton('H1'),null,true);ck('H1 confirmado',await hasta(()=>a.timeframe==='H1'),null,true);
 ck('pestaña EUR',await g.E("(()=>{const s=[...document.querySelectorAll('span')].find(s=>s.innerText.trim()==='EUR/USD');if(!s)return false;s.click();return true})()"),null,true);
 ck('EUR M30 visible',await hasta(async()=>JSON.stringify(await activo())==='["M30"]'),null,true);await paso();ck('pestaña conserva M30 visto y guardado',a.timeframe==='M30',{visto:await activo(),fila:a.timeframe,patches});
 for(const k of ['4','h','Enter']){await g.E(`window.dispatchEvent(new KeyboardEvent('keydown',{key:${JSON.stringify(k)},bubbles:true}))`);await espera(100)}
 ck('teclado H4 visible y guardado',await hasta(async()=>a.timeframe==='H4'&&JSON.stringify(await activo())==='["H4"]'),{fila:a.timeframe,patches});
 ck('cierra EUR activo',await g.E("(()=>{const s=[...document.querySelectorAll('span')].find(s=>s.innerText.trim()==='EUR/USD');const b=s?.parentElement.querySelector('button');if(!b)return false;b.click();return true})()"),null,true);
 ck('GBP H1 visible tras cierre',await hasta(async()=>JSON.stringify(await activo())==='["H1"]'),null,true);await paso();ck('cerrar par conserva H1 visto y guardado',a.timeframe==='H1',{visto:await activo(),fila:a.timeframe,patches});
 ck('sin destino externo permitido',g.fuera.every(x=>x.startsWith('https://fonts.googleapis.com/')),g.fuera,true);
}catch(e){console.log('ERROR',e.stack);if(!rotos)rotos++}finally{g?.cierraPagina();app?.mata()}
console.log(JSON.stringify({fallos,rotos,rows}));process.exit(rotos?2:fallos?1:0);
