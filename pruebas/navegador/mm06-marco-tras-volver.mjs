/**
 * MM06 · PSIMM11-02 (caso de Astra, su propia-psimm11-marco-retorno.mjs, casi literal): A en M15, progreso retenido; A → B → A; en la A nueva M5 (guardado); al soltar el progreso de la primera A, la fila sigue en M5.
 * Orden 1-204 del CTO. PESADA (Chrome y next dev): con el turno, revisiones-suite/con-turno --si-libre node pruebas/navegador/mm06-marco-tras-volver.mjs
 * Codigo 0 verde, 1 rojo, 2 control roto. Contra r4k (ce100f2): ROJO; contra r4i (b5c0410): verde (el contraste de Astra).
 */
import {setTimeout as espera} from 'node:timers/promises';import {montaPagina} from './sesion-comun.mjs';import {arrancaNext} from './app.mjs';
let app,g,soltar;const rows=[];let fallos=0,rotos=0;const ck=(name,ok,detalle,control=false)=>{rows.push({name,ok,detalle,control});console.log(JSON.stringify(rows.at(-1)));if(!ok){if(control)rotos++;else fallos++}};
try{
 app=await arrancaNext({env:{NEXT_PUBLIC_SIM_V1_PANTALLA:'encendido'}});g=await montaPagina({app,sesion:{motor_version:0,name:'A marco retorno'}});await espera(1000);const a=g.doble.tablas.sim_sessions[0];
 await g.play();await espera(500);
 const original=g.doble.responde,env=[];let armado=true,retenido=false;
 g.doble.responde=async req=>{const u=new URL(req.url);if(armado&&req.method==='GET'&&u.pathname==='/rest/v1/sim_servicio'){armado=false;retenido=true;await new Promise(r=>soltar=r)}if(req.method==='PATCH'&&u.pathname==='/rest/v1/sim_sessions')env.push({query:u.search,body:JSON.parse(req.postData||'{}')});return original(req)};
 await g.play();await espera(200);ck('pausa con consulta de servicio retenida',retenido,{retenido},true);if(!retenido)throw Error('sin retención');
 const puente={...a,id:'5e5e5e5e-0000-4000-8000-000000000098',name:'B marco puente'};g.doble.tablas.sim_sessions.push(puente);
 await g.E(`window.next.router.push('/session/${puente.id}')`);await espera(2300);ck('B visible',await g.E(`location.pathname.endsWith('${puente.id}')&&document.body.innerText.includes('B marco puente')`),null,true);
 await g.E(`window.next.router.push('/session/${a.id}')`);await espera(2800);ck('A remontada disponible',await g.E(`location.pathname.endsWith('${a.id}')&&document.body.innerText.includes('A marco retorno')&&!!${g.CR}?.series`),null,true);
 const corte=env.length;
 const click=await g.boton('M5');await espera(400);ck('marco M5 posterior guardado',click&&a.timeframe==='M5',{click,tf:a.timeframe,env},true);
 soltar();soltar=null;await espera(1000);ck('salió el progreso pendiente',env.some(x=>'last_timestamp' in x.body),env,true);
 const avisos=await g.E(`document.body.innerText.split('\\n').filter(x=>/No se ha|conexi|otra sesi/i.test(x))`);
 ck('progreso antiguo de otra instancia A no revierte el marco nuevo',a.timeframe==='M5'&&!env.slice(corte).some(x=>x.body.timeframe==='M15'),{tf:a.timeframe,env,avisos});ck('sin red externa',g.fuera.every(x=>x.startsWith('https://fonts.googleapis.com/')),g.fuera,true);
}catch(e){ck('ejecución completa',false,e.stack,true)}finally{soltar?.();g?.cierraPagina();app?.mata()}
console.log({fallos,rotos});process.exit(rotos?2:fallos?1:0);
