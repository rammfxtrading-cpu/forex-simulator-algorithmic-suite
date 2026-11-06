// PSIMM12b (C2, el progreso pendiente y el marco de una pagina sin cargar) · el caso de Chrome de Astra, en el repo (orden 1-226, r4m).
// Copia de revisiones-suite/2026-11-05-psimm12-astra-evidencias/actual/pruebas/navegador/propia-psimm12-marco-carga.mjs (la copia literal,
// con su sha256, en revisiones-suite/2026-11-06-simulador-r4m-evidencias/astra-literal/). Un solo cambio: el JSON de resultados va
// a .pruebas/ del repo (el original lo escribia tres carpetas por encima del fichero). Pesada: SIEMPRE bajo con-turno.
import {setTimeout as espera} from 'node:timers/promises';
import {writeFileSync} from 'node:fs';
import {montaPagina} from './sesion-comun.mjs';
import {arrancaNext} from './app.mjs';
let app,g,soltarProgreso,soltarCarga;const rows=[];let fallos=0,rotos=0;
const ck=(name,ok,detalle,control=false)=>{rows.push({name,ok,detalle,control});console.log(JSON.stringify(rows.at(-1)));if(!ok){if(control)rotos++;else fallos++}};
const hasta=async f=>{for(let i=0;i<120;i++){if(await f())return true;await espera(50)}return false};
try{
 app=await arrancaNext({env:{NEXT_PUBLIC_SIM_V1_PANTALLA:'encendido'}});
 g=await montaPagina({app,sesion:{motor_version:0,name:'A carga lenta',timeframe:'M15'}});await espera(700);
 const a=g.doble.tablas.sim_sessions[0];await g.play();await espera(500);
 const original=g.doble.responde,env=[];let retenerProgreso=true,progresoRetenido=false,retenerCarga=false,cargaRetenida=false;
 g.doble.responde=async req=>{
  const u=new URL(req.url);
  if(retenerProgreso&&req.method==='GET'&&u.pathname==='/rest/v1/sim_servicio'){retenerProgreso=false;progresoRetenido=true;await new Promise(r=>soltarProgreso=r)}
  if(retenerCarga&&req.method==='GET'&&u.pathname==='/rest/v1/sim_sessions'&&u.searchParams.get('id')===`eq.${a.id}`){retenerCarga=false;cargaRetenida=true;await new Promise(r=>soltarCarga=r)}
  if(req.method==='PATCH'&&u.pathname==='/rest/v1/sim_sessions')env.push({query:u.search,body:JSON.parse(req.postData||'{}')});
  return original(req)
 };
 await g.play();ck('A1 deja progreso pendiente antes del payload',await hasta(()=>progresoRetenido),{progresoRetenido,tf:a.timeframe},true);if(!progresoRetenido)throw Error('sin progreso retenido');
 const puente={...a,id:'5e5e5e5e-0000-4000-8000-000000000097',name:'B puente carga'};g.doble.tablas.sim_sessions.push(puente);
 await g.E(`window.next.router.push('/session/${puente.id}')`);await espera(2500);
 ck('B visible',await g.E(`location.pathname.endsWith('${puente.id}')&&document.body.innerText.includes('B puente carga')`),null,true);
 retenerCarga=true;await g.E(`window.next.router.push('/session/${a.id}')`);
 ck('A2 retiene su lectura inicial',await hasta(()=>cargaRetenida),{cargaRetenida},true);if(!cargaRetenida)throw Error('sin carga retenida');await espera(200);
 const nueva=await g.E(`({ruta:location.pathname,pares:Object.keys(window.__chartMap?.current||{}),texto:document.body.innerText.slice(-500)})`);
 ck('A2 montada y aun sin grafico',nueva.ruta.endsWith(a.id)&&nueva.pares.length===0,nueva,true);
 ck('ultimo marco confirmado sigue M15 antes de liberar',a.timeframe==='M15',{tf:a.timeframe,env},true);
 soltarProgreso();soltarProgreso=null;await hasta(()=>env.some(x=>'last_timestamp' in x.body));await espera(500);
 ck('progreso A1 se envio durante carga A2',env.some(x=>'last_timestamp' in x.body),env,true);
 ck('montaje incompleto no cambia marco confirmado',a.timeframe==='M15'&&!env.some(x=>x.body.timeframe&&x.body.timeframe!=='M15'),{tf:a.timeframe,env});
 soltarCarga();soltarCarga=null;await espera(3000);
 ck('la sesion conserva M15 tras resolver su carga',a.timeframe==='M15',{tf:a.timeframe,env});
 ck('sin red externa',g.fuera.every(x=>x.startsWith('https://fonts.googleapis.com/')),g.fuera,true);
}catch(e){ck('ejecucion completa',false,e.stack,true)}finally{soltarProgreso?.();soltarCarga?.();writeFileSync(new URL('../../.pruebas/psimm12-marco-carga.json',import.meta.url),JSON.stringify({version:'actual',rows,fallos,rotos},null,2));g?.cierraPagina();app?.mata()}
console.log({fallos,rotos});process.exit(rotos?2:fallos?1:0);
