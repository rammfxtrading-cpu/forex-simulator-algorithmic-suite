// Del revisor interno de r4n (orden 1-229, REV-R1/R2/R3), en el repo: copia de /Users/principal/Desktop/revisiones-suite/2026-11-06-simulador-r4n-evidencias/revisor-2/pruebas/rv-marco.mjs, sin cambios debajo de estas dos lineas.
// Uso: ARBOL=<raiz del arbol> CASO=fallo|control|remonta|recarga|vuelo|vuelo-falla|cierra-fallo|cierra-control|pend-falla|pend-ok node pruebas/navegador/rev-marco-cambio-de-par.mjs (con-turno)
// REVISOR r4n. ARBOL=<raiz de una copia> CASO=fallo|control|remonta|recarga node rv-marco.mjs
//  fallo:   EUR M30 confirmado; ＋GBP (su PATCH timeframe=H1 FALLA, 500); ＋AUD/USD (H1); paso. Esperado: fila H1 (se ve H1).
//  control: lo mismo sin fallo inyectado.
//  remonta: EUR M15; ＋GBP (H1 confirmado, se queda en GBP); OTRA PESTAÑA escribe M30 en la fila; navegacion SPA a /dashboard y
//           vuelta (el modulo del marco sobrevive); EUR se ve M30; pestaña GBP (H1); paso. Esperado: fila H1.
//  recarga: lo mismo con recarga completa (location.reload: el modulo se reinicia) en lugar de SPA.
import {setTimeout as espera} from 'node:timers/promises';
const ARBOL=process.env.ARBOL, CASO=process.env.CASO;
const {montaPagina}=await import(ARBOL+'/pruebas/navegador/sesion-comun.mjs');
const {SESION}=await import(ARBOL+'/pruebas/navegador/app.mjs');
let g,app1=null,fallos=0,rotos=0;const rows=[];
const ck=(name,ok,detalle,control=false)=>{rows.push({name,ok,detalle,control});console.log(JSON.stringify(rows.at(-1)));if(!ok){if(control){rotos++;throw Error(name)}else fallos++}};
const hasta=async(f,n=160)=>{for(let i=0;i<n;i++){try{if(await f())return true}catch{}await espera(50)}return false};
try{
 const {arrancaNext}=await import(ARBOL+'/pruebas/navegador/app.mjs');
 app1=process.env.V1?await arrancaNext({env:{NEXT_PUBLIC_SIM_V1_PANTALLA:'encendido'}}):null;
 g=await montaPagina({app:app1,tope:150000,sesion:{timeframe:'M15',...(process.env.V1?{motor_version:0}:{})}});console.log('V1',!!process.env.V1);
 const a=g.doble.tablas.sim_sessions[0],orig=g.doble.responde,patches=[];let falla=0,retiene=null;const sueltas=[];
 g.doble.responde=async req=>{if(req.method==='PATCH'&&new URL(req.url).pathname==='/rest/v1/sim_sessions'){const b=JSON.parse(req.postData||'{}');if('timeframe' in b&&retiene&&retiene(b)){retiene=null;const modo=await new Promise(r=>sueltas.push(r));if(modo==='falla'){patches.push({...b,FALLO:true,RETENIDO:true});return {estado:500,cuerpo:{code:'XX000',message:'fallo inyectado'}}}}}
  if(req.method==='PATCH'&&new URL(req.url).pathname==='/rest/v1/sim_sessions'){const b=JSON.parse(req.postData||'{}');if('timeframe' in b&&falla>0){falla--;patches.push({...b,FALLO:true});return {estado:500,cuerpo:{code:'XX000',message:'fallo inyectado por el revisor'}}}patches.push(b)}return orig(req)};
 const activo=()=>g.E(`(()=>{const bs=[...document.querySelectorAll('button')].filter(x=>['M1','M3','M5','M15','M30','H1','H4','D1'].includes(x.innerText.trim()));return bs.filter(x=>/0\\.1\\)/.test(x.style.background||'')).map(x=>x.innerText.trim())})()`);
 const paso=async()=>{const n=patches.length;ck('boton paso disponible',await hasta(()=>g.E("[...document.querySelectorAll('button')].some(b=>b.title==='Avanzar vela'&&!b.disabled)")),null,true);ck('boton paso',await g.boton('Avanzar vela'),null,true);ck('progreso llega',await hasta(()=>patches.slice(n).some(x=>'last_timestamp' in x)),patches.slice(n),true);await espera(300)};
 const anade=async p=>{ck('abre añadir',await g.boton('＋'),null,true);ck('añade '+p,await g.boton(p),null,true);ck(p+' cargado y H1 visible',await hasta(async()=>await g.E(`!!window.__chartMap.current[${JSON.stringify(p)}]?.series`)&&JSON.stringify(await activo())==='["H1"]'),await activo(),true)};
 const pestana=p=>g.E(`(()=>{const s=[...document.querySelectorAll('span')].find(s=>s.innerText.trim()===${JSON.stringify(p)});if(!s)return false;s.click();return true})()`);
 if(CASO==='pend-falla'||CASO==='pend-ok'){
  // ＋GBP (H1); pestaña EUR (M15); H1 en EUR con su PATCH RETENIDO; Dashboard y vuelta (SPA): EUR se ve H1 (pendiente); se suelta
  // el H1 (falla / ok); pestaña GBP (H1); paso. Esperado: fila H1
  await anade('GBP/USD');ck('GBP H1 confirmado',await hasta(()=>a.timeframe==='H1'),null,true);
  ck('pestaña EUR',await pestana('EUR/USD'),null,true);ck('EUR M15 visible y guardado',await hasta(async()=>a.timeframe==='M15'&&JSON.stringify(await activo())==='["M15"]'),{fila:a.timeframe,patches},true);await espera(500);
  retiene=b=>b.timeframe==='H1';ck('selector H1 en EUR',await g.boton('H1'),null,true);ck('H1 retenido',await hasta(()=>sueltas.length===1),null,true);
  await g.E("window.next.router.push('/dashboard')");ck('en dashboard',await hasta(()=>g.E("location.pathname==='/dashboard'")),null,true);await espera(1500);
  await g.E(`window.next.router.push('/session/${SESION}')`);
  ck('vuelve: EUR H1 visible (pendiente)',await hasta(async()=>await g.E("!!window.__chartMap?.current?.['EUR/USD']?.series")&&JSON.stringify(await activo())==='["H1"]',300),await activo().catch(e=>String(e)),true);
  sueltas[0](CASO==='pend-ok'?'ok':'falla');await espera(1500);
  ck('fila tras soltar (instrumento)',a.timeframe===(CASO==='pend-ok'?'H1':'M15'),{fila:a.timeframe,patches},true);
  ck('pestaña GBP',await pestana('GBP/USD'),null,true);ck('GBP H1 visible',await hasta(async()=>JSON.stringify(await activo())==='["H1"]'),null,true);
  await espera(500);await paso();
  ck('remontaje con H1 en vuelo: GBP H1 visto y guardado',a.timeframe==='H1'&&JSON.stringify(await activo())==='["H1"]',{visto:await activo(),fila:a.timeframe,patches});
 } else if(CASO==='cierra-fallo'||CASO==='cierra-control'){
  // ＋GBP (H1); pestaña EUR (M15); H1 en EUR (su PATCH falla en cierra-fallo); ✕ EUR → queda GBP (H1); paso. Esperado: fila H1
  await anade('GBP/USD');ck('GBP H1 confirmado',await hasta(()=>a.timeframe==='H1'),null,true);
  ck('pestaña EUR',await pestana('EUR/USD'),null,true);ck('EUR M15 visible',await hasta(async()=>JSON.stringify(await activo())==='["M15"]'),null,true);await espera(800);
  if(CASO==='cierra-fallo')falla=1;
  ck('selector H1 en EUR',await g.boton('H1'),null,true);await espera(800);
  if(CASO==='cierra-fallo')ck('el fallo se inyecto (instrumento)',patches.some(x=>x.FALLO),patches,true);
  ck('✕ de EUR (activo)',await g.E("(()=>{const s=[...document.querySelectorAll('span')].find(s=>s.innerText.trim()==='EUR/USD');const b=s?.parentElement.querySelector('button');if(!b)return false;b.click();return true})()"),null,true);
  ck('GBP H1 visible tras cierre',await hasta(async()=>!(await pestana('EUR/USD'))&&JSON.stringify(await activo())==='["H1"]'),null,true);
  await espera(500);await paso();
  ck('✕ del activo: GBP H1 visto y guardado',a.timeframe==='H1'&&JSON.stringify(await activo())==='["H1"]',{visto:await activo(),fila:a.timeframe,patches});
 } else if(CASO==='vuelo'||CASO==='vuelo-falla'){
  // M30 en EUR con su PATCH retenido; ＋GBP (H1); pestaña EUR (M30); pestaña GBP (H1); se suelta el M30 (ok o falla). Esperado: fila H1, se ve H1
  retiene=b=>b.timeframe==='M30';ck('selector M30',await g.boton('M30'),null,true);ck('M30 retenido',await hasta(()=>sueltas.length===1),null,true);
  await anade('GBP/USD');ck('pestaña EUR',await pestana('EUR/USD'),null,true);ck('EUR M30 visible',await hasta(async()=>JSON.stringify(await activo())==='["M30"]'),null,true);
  ck('pestaña GBP',await pestana('GBP/USD'),null,true);ck('GBP H1 visible',await hasta(async()=>JSON.stringify(await activo())==='["H1"]'),null,true);
  sueltas[0](CASO==='vuelo'?'ok':'falla');await espera(1500);await paso();
  ck('tras soltar el M30 en vuelo: GBP H1 visto y guardado',a.timeframe==='H1'&&JSON.stringify(await activo())==='["H1"]',{visto:await activo(),fila:a.timeframe,patches});
 } else if(CASO==='fallo'||CASO==='control'){
  ck('selector M30',await g.boton('M30'),null,true);ck('M30 confirmado',await hasta(()=>a.timeframe==='M30'),null,true);
  if(CASO==='fallo')falla=1;
  await anade('GBP/USD');await espera(500);
  if(CASO==='fallo')ck('el fallo se inyecto (instrumento)',patches.some(x=>x.FALLO),patches,true);
  await anade('AUD/USD');await espera(500);
  await paso();
  ck('AUD H1 visto y guardado',a.timeframe==='H1'&&JSON.stringify(await activo())==='["H1"]',{visto:await activo(),fila:a.timeframe,patches});
 } else {
  await anade('GBP/USD');ck('GBP H1 confirmado',await hasta(()=>a.timeframe==='H1'),{fila:a.timeframe,patches},true);
  a.timeframe='M30';   // la otra pestaña elige M30
  if(CASO==='remonta'){
   await g.E("window.next.router.push('/dashboard')");ck('en dashboard',await hasta(()=>g.E("location.pathname==='/dashboard'")),null,true);await espera(1500);
   await g.E(`window.next.router.push('/session/${SESION}')`);
  } else { await g.E("setTimeout(()=>location.reload(),10)"); await espera(1500) }
  ck('vuelve: EUR M30 visible',await hasta(async()=>await g.E("!!window.__chartMap?.current?.['EUR/USD']?.series")&&JSON.stringify(await activo())==='["M30"]',300),await activo().catch(e=>String(e)),true);
  ck('la pestaña GBP sigue',await hasta(()=>pestana('GBP/USD').then(x=>x)),null,true);
  ck('GBP H1 visible',await hasta(async()=>JSON.stringify(await activo())==='["H1"]'),await activo(),true);
  await espera(500);await paso();
  ck('pestaña GBP tras volver: H1 visto y guardado',a.timeframe==='H1'&&JSON.stringify(await activo())==='["H1"]',{visto:await activo(),fila:a.timeframe,patches});
 }
 ck('sin destino externo permitido',g.fuera.every(x=>x.startsWith('https://fonts.googleapis.com/')),g.fuera,true);
}catch(e){console.log('ERROR',e.stack);if(!rotos)rotos++}finally{g?.cierraPagina();g?.app.mata();app1?.mata()}
console.log(JSON.stringify({CASO,ARBOL,fallos,rotos}));process.exit(rotos?2:fallos?1:0);
