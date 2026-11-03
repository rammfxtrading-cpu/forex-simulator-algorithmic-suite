/**
 * MM03 · PSIMM10-01 (caso de Astra, su propia-psimm10-retorno.mjs, casi literal): A con un dibujo; un segundo con su PATCH RETENIDO; A → B → A; un tercero tras volver, ya guardado; al soltar la escritura vieja, el tercero sigue guardado.
 * Orden 1-203 del CTO. PESADA (Chrome y next dev): con el turno, revisiones-suite/con-turno --si-libre node pruebas/navegador/mm03-retorno-a-b-a.mjs
 * Codigo 0 verde, 1 rojo, 2 control roto. Contra r4j (5a071e3): ROJO; contra r4i (b5c0410): verde (es el contraste de Astra).
 */
import {setTimeout as espera} from 'node:timers/promises';

import {montaPagina} from './sesion-comun.mjs';
import {arrancaNext} from './app.mjs';
let app,g,soltar,rotos=0,fallos=0;const rows=[];
const ck=(name,ok,detalle,control=false)=>{rows.push({name,ok,detalle,control});console.log(JSON.stringify(rows.at(-1)));if(!ok){if(control)rotos++;else fallos++}};
const scene=()=>g.E(`JSON.parse(${g.CR}?.plugin?.exportLineTools()||'[]')`);
const idsFila=x=>{try{return JSON.parse(JSON.parse(x.data).v||'[]').map(t=>t.id)}catch{return []}};
try{
 app=await arrancaNext({env:{NEXT_PUBLIC_SIM_V1_PANTALLA:'encendido'}});g=await montaPagina({app,sesion:{name:'A retorno',motor_version:0}});await espera(1700);
 const a=g.doble.tablas.sim_sessions[0],b={...a,id:'5e5e5e5e-0000-4000-8000-000000000099',name:'B puente'};g.doble.tablas.sim_sessions.push(b);
 let d=await g.datos();await g.dibuja(await g.px(d.ultima-20*d.iv,d.close+.001),await g.px(d.ultima-12*d.iv,d.close-.0005));await espera(700);
 const primera=await scene();ck('primer dibujo A persistido',primera.length>0&&g.doble.tablas.session_drawings.some(x=>x.session_id===a.id),primera.map(x=>x.id),true);
 const original=g.doble.responde,env=[];let retenido=false,armado=true;
 g.doble.responde=async req=>{const u=new URL(req.url);if(u.pathname==='/rest/v1/session_drawings'&&['POST','PATCH'].includes(req.method)){
  const body=JSON.parse(req.postData||'{}'),x={sid:u.searchParams.get('session_id')||body.session_id,ids:idsFila(body),momento:Date.now(),method:req.method};env.push(x);
  if(armado&&req.method==='PATCH'&&u.searchParams.get('session_id')==='eq.'+a.id){armado=false;retenido=true;await new Promise(r=>soltar=r);x.liberado=Date.now()}
 }return original(req)};
 d=await g.datos();await g.dibuja(await g.px(d.ultima-30*d.iv,d.close+.0019),await g.px(d.ultima-22*d.iv,d.close-.001));await espera(700);
 ck('segunda escena A solicitada y PATCH retenido',retenido&&(await scene()).length>primera.length,{retenido,env},true);if(!retenido)throw Error('no se retuvo');
 await g.E(`window.next.router.push('/session/${b.id}')`);await espera(2400);ck('pantalla B montada',await g.E(`location.pathname.endsWith('${b.id}')&&document.body.innerText.includes('B puente')`),null,true);
 await g.E(`window.next.router.push('/session/${a.id}')`);await espera(2600);ck('regreso A montada',await g.E(`location.pathname.endsWith('${a.id}')&&document.body.innerText.includes('A retorno')`),null,true);
 for(let i=0;i<40&&(await scene()).length===0;i++)await espera(250);const antesNueva=await scene();ck('escena A disponible antes del gesto nuevo',antesNueva.length>0,antesNueva.map(x=>x.id),true);d=await g.datos();const gesto=await g.dibuja(await g.px(d.ultima-18*d.iv,d.close+.0014),await g.px(d.ultima-8*d.iv,d.close-.0006));await espera(700);
 const finalPantalla=await scene(),nuevos=finalPantalla.filter(x=>!antesNueva.some(y=>y.id===x.id)).map(x=>x.id);ck('nuevo dibujo del regreso creado',!!gesto&&nuevos.length>0&&nuevos.every(id=>!primera.some(x=>x.id===id)),{gesto,nuevos,ids:finalPantalla.map(x=>x.id)},true);if(!gesto||!nuevos.length||nuevos.some(id=>primera.some(x=>x.id===id)))throw Error('control: gesto nuevo no demostrado');
 const antesSoltar=g.doble.tablas.session_drawings.filter(x=>x.session_id===a.id).flatMap(idsFila);ck('medida antes de liberar escritura antigua',true,{antesSoltar,nuevos});
 soltar();soltar=null;await espera(1800);
 const guardados=g.doble.tablas.session_drawings.filter(x=>x.session_id===a.id).flatMap(idsFila);const avisos=await g.E(`document.body.innerText.split('\\n').filter(x=>/No se ha|No se han|conexi|otra sesi/i.test(x))`);
 ck('la escritura antigua no elimina el dibujo nuevo del regreso',nuevos.every(id=>guardados.includes(id)),{nuevos,guardados,antesSoltar,env,avisos});
 ck('sin red externa',g.fuera.every(x=>x.startsWith('https://fonts.googleapis.com/')),g.fuera,true);
}catch(e){ck('ejecución completa',false,e.stack,true)}finally{soltar?.();g?.cierraPagina();app?.mata()}
console.log({fallos,rotos});process.exit(rotos?2:fallos?1:0);
