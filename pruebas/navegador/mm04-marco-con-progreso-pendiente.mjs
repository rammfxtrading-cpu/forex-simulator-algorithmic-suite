/**
 * MM04 · PSIMM10-02 (caso de Astra, su propia-psimm10-marco.mjs, casi literal): Play/pausa con la consulta de servicio del progreso RETENIDA; M5 en la barra (guardado); al soltar, el progreso no revierte el marco a M15.
 * Orden 1-203 del CTO. PESADA (Chrome y next dev): con el turno, revisiones-suite/con-turno --si-libre node pruebas/navegador/mm04-marco-con-progreso-pendiente.mjs
 * Codigo 0 verde, 1 rojo, 2 control roto. Contra r4j (5a071e3): ROJO; contra r4i (b5c0410): verde (es el contraste de Astra).
 */
import {setTimeout as espera} from 'node:timers/promises';import {montaPagina} from './sesion-comun.mjs';import {arrancaNext} from './app.mjs';
let app,g,soltar;const rows=[];let fallos=0,rotos=0;const ck=(name,ok,detalle,control=false)=>{rows.push({name,ok,detalle,control});console.log(JSON.stringify(rows.at(-1)));if(!ok){if(control)rotos++;else fallos++}};
try{
 app=await arrancaNext({env:{NEXT_PUBLIC_SIM_V1_PANTALLA:'encendido'}});g=await montaPagina({app,sesion:{motor_version:0}});await espera(1000);const a=g.doble.tablas.sim_sessions[0];
 await g.play();await espera(500);
 const original=g.doble.responde,env=[];let armado=true,retenido=false;
 g.doble.responde=async req=>{const u=new URL(req.url);if(armado&&req.method==='GET'&&u.pathname==='/rest/v1/sim_servicio'){armado=false;retenido=true;await new Promise(r=>soltar=r)}if(req.method==='PATCH'&&u.pathname==='/rest/v1/sim_sessions')env.push({query:u.search,body:JSON.parse(req.postData||'{}')});return original(req)};
 await g.play();await espera(200);ck('pausa con consulta de servicio retenida',retenido,{retenido},true);if(!retenido)throw Error('sin retención');
 const click=await g.boton('M5');await espera(400);ck('marco M5 posterior guardado',click&&a.timeframe==='M5',{click,tf:a.timeframe,env},true);
 soltar();soltar=null;await espera(1000);ck('salió el progreso pendiente',env.some(x=>'last_timestamp' in x.body),env,true);
 const avisos=await g.E(`document.body.innerText.split('\\n').filter(x=>/No se ha|conexi|otra sesi/i.test(x))`);
 ck('progreso antiguo no revierte el marco elegido después',a.timeframe==='M5',{tf:a.timeframe,env,avisos});ck('sin red externa',g.fuera.every(x=>x.startsWith('https://fonts.googleapis.com/')),g.fuera,true);
}catch(e){ck('ejecución completa',false,e.stack,true)}finally{soltar?.();g?.cierraPagina();app?.mata()}
console.log({fallos,rotos});process.exit(rotos?2:fallos?1:0);
