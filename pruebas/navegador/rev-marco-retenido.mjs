// Del revisor interno de r4m, ronda 2 (orden 1-226), en el repo: copia de /Users/principal/Desktop/revisiones-suite/2026-11-06-simulador-r4m-evidencias/revisor-2/v18930f1/pruebas/navegador/rev-marco-retenido.mjs, sin cambios debajo de estas dos lineas.
// Pesada: SIEMPRE bajo con-turno.
// REVISOR-2 · M1: marco con escritura RETENIDA, botones y teclado, A→B→A→B→A. node pruebas/navegador/rev-marco-retenido.mjs <version> <salida>
import {setTimeout as espera} from 'node:timers/promises';
import {writeFileSync} from 'node:fs';import {montaPagina} from './sesion-comun.mjs';import {arrancaNext} from './app.mjs';
const version=process.argv[2]||'?',salida=process.argv[3];
let app,g,fallos=0,rotos=0,soltar=null;const rows=[];
const ck=(name,ok,detalle,control=false)=>{rows.push({name,ok,detalle,control});console.log(JSON.stringify(rows.at(-1)));if(!ok){if(control)rotos++;else fallos++}};
const hasta=async f=>{for(let i=0;i<100;i++){if(await f())return true;await espera(50)}return false};
try{
 app=await arrancaNext({env:{NEXT_PUBLIC_SIM_V1_PANTALLA:'encendido'}});g=await montaPagina({app,sesion:{name:'A marco',motor_version:0,timeframe:'M15'}});await espera(1700);for(let i=0;i<60&&!(await g.E('!!window.__algSuiteSeriesData&&window.__algSuiteRealDataLen>2&&[...document.querySelectorAll("button")].some(b=>b.innerText.trim()==="M5")'));i++)await espera(250);
 const a=g.doble.tablas.sim_sessions[0],b={...a,id:'5e5e5e5e-0000-4000-8000-000000000098',name:'B puente marco'};g.doble.tablas.sim_sessions.push(b);
 const tfVisto=()=>g.E(`(()=>{const tfs=['M1','M3','M5','M15','M30','H1','H4','D1'];const bs=[...document.querySelectorAll('button')].filter(x=>tfs.includes(x.innerText.trim()));const act=bs.filter(x=>/0\\.1\\)/.test(x.style.background||''));return act.map(x=>x.innerText.trim())})()`);
 ck('A1 enseña M15',JSON.stringify(await tfVisto())==='["M15"]',await tfVisto(),true);
 const original=g.doble.responde,env=[];let retener=true;
 g.doble.responde=async req=>{const u=new URL(req.url);
  if(req.method==='PATCH'&&u.pathname==='/rest/v1/sim_sessions'){const body=JSON.parse(req.postData||'{}');if('timeframe' in body){env.push({t:Date.now(),tf:body.timeframe,id:u.searchParams.get('id')});if(retener){retener=false;await new Promise(r=>soltar=r)}}}
  return original(req)};
 ck('boton M5',await g.boton('M5'),null,true);
 ck('escritura M5 retenida',await hasta(()=>soltar!=null),env,true);
 const ir=async s=>{await g.E(`window.next.router.push('/session/${s.id}')`);await espera(2600)};
 await ir(b);ck('B visible',await g.E(`document.body.innerText.includes('B puente marco')`),null,true);
 await ir(a);await espera(800);
 ck('ORACULO 1: A2 (M5 pendiente, la base aun M15) enseña M5',JSON.stringify(await tfVisto())==='["M5"]',{visto:await tfVisto(),base:a.timeframe});
 // teclado: 4 h Enter → H4, con la M5 aun en vuelo
 for(const k of ['4','h','Enter']){await g.E(`window.dispatchEvent(new KeyboardEvent('keydown',{key:${JSON.stringify(k)},bubbles:true}))`);await espera(120)}
 await espera(400);ck('A2 enseña H4 tras el teclado',JSON.stringify(await tfVisto())==='["H4"]',await tfVisto(),true);
 await ir(b);await ir(a);await espera(800);
 ck('ORACULO 2: A3 (H4 pendiente tras M5 en vuelo) enseña H4',JSON.stringify(await tfVisto())==='["H4"]',{visto:await tfVisto(),base:a.timeframe});
 soltar();soltar=null;await hasta(()=>a.timeframe==='H4');await espera(1500);
 ck('ORACULO 3: la base termina en H4 (la ultima eleccion)',a.timeframe==='H4',{base:a.timeframe,env});
 ck('ORACULO 4: tras la H4 no sale ningun otro marco',env.length>0&&env.at(-1).tf==='H4',env);
 await ir(b);await ir(a);await espera(800);
 ck('ORACULO 5: A4 (ya confirmado) enseña H4',JSON.stringify(await tfVisto())==='["H4"]',await tfVisto());
 ck('sin red externa',g.fuera.every(x=>x.startsWith('https://fonts.googleapis.com/')),g.fuera,true);
}catch(e){ck('ejecucion completa',false,e.stack,true)}finally{soltar?.();if(salida)writeFileSync(salida,JSON.stringify({version,rows,fallos,rotos},null,2));g?.cierraPagina();app?.mata()}
console.log({version,fallos,rotos});process.exit(rotos?2:fallos?1:0);
