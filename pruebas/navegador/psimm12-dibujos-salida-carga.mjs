// PSIMM12b (C1, salir durante la carga de los dibujos) · el caso de Chrome de Astra, en el repo (orden 1-226, r4m).
// Copia de revisiones-suite/2026-11-05-psimm12-astra-evidencias/actual/pruebas/navegador/propia-psimm12-dibujos-salida-carga.mjs (la copia literal,
// con su sha256, en revisiones-suite/2026-11-06-simulador-r4m-evidencias/astra-literal/). Un solo cambio: el JSON de resultados va
// a .pruebas/ del repo (el original lo escribia tres carpetas por encima del fichero). Pesada: SIEMPRE bajo con-turno.
import {setTimeout as espera} from 'node:timers/promises';
import {writeFileSync} from 'node:fs';import {montaPagina} from './sesion-comun.mjs';import {arrancaNext} from './app.mjs';
let app,g,soltar,fallos=0,rotos=0;const rows=[];const version='actual';
const ck=(name,ok,detalle,control=false)=>{rows.push({name,ok,detalle,control});console.log(JSON.stringify(rows.at(-1)));if(!ok){if(control)rotos++;else fallos++}};
const scene=()=>g.E(`JSON.parse(${g.CR}?.plugin?.exportLineTools()||'[]')`);
const idsFila=x=>{try{return JSON.parse(JSON.parse(x.data).v||'[]').map(t=>t.id)}catch{return []}};
try{
 app=await arrancaNext({env:{NEXT_PUBLIC_SIM_V1_PANTALLA:'encendido'}});g=await montaPagina({app,sesion:{name:'A dibujar cargando',motor_version:0}});await espera(1700);
 const a=g.doble.tablas.sim_sessions[0],b={...a,id:'5e5e5e5e-0000-4000-8000-000000000096',name:'B puente dibujos'};g.doble.tablas.sim_sessions.push(b);
 let d=await g.datos();await g.dibuja(await g.px(d.ultima-20*d.iv,d.close+.001),await g.px(d.ultima-12*d.iv,d.close-.0005));await espera(800);
 const confirmados=g.doble.tablas.session_drawings.filter(x=>x.session_id===a.id).flatMap(idsFila);
 ck('D1 confirmado antes de salir',confirmados.length===1,{confirmados},true);
 const original=g.doble.responde,env=[];let armado=false,retenido=false;
 g.doble.responde=async req=>{const u=new URL(req.url);
  if(armado&&req.method==='GET'&&u.pathname==='/rest/v1/session_drawings'&&u.searchParams.get('session_id')==='eq.'+a.id){armado=false;retenido=true;const foto=structuredClone(await original(req));await new Promise(r=>soltar=r);return foto}
  if(u.pathname==='/rest/v1/session_drawings'&&['POST','PATCH'].includes(req.method)){const body=JSON.parse(req.postData||'{}');env.push({sid:u.searchParams.get('session_id')||body.session_id,ids:idsFila(body),method:req.method,query:u.search})}
  return original(req)
 };
 await g.E(`window.next.router.push('/session/${b.id}')`);await espera(2500);ck('B visible',await g.E(`location.pathname.endsWith('${b.id}')&&document.body.innerText.includes('B puente dibujos')`),null,true);
 armado=true;await g.E(`window.next.router.push('/session/${a.id}')`);await espera(2900);
 if(version!=='r4i'){for(let i=0;i<80&&!retenido;i++)await espera(100)}
 ck('lectura A2 retenida o r4i sin remontaje',version==='r4i'||retenido,{retenido},true);
 ck('A2 grafico disponible durante espera',await g.E(`location.pathname.endsWith('${a.id}')&&!!${g.CR}?.series`),null,true);
 const antes=await scene();
 ck('D1 sigue confirmado antes de salir de A2',confirmados.every(x=>g.doble.tablas.session_drawings.filter(f=>f.session_id===a.id).flatMap(idsFila).includes(x)),{confirmados,escena:antes.map(x=>x.id)},true);
 await g.E(`window.next.router.push('/session/${b.id}')`);await espera(2500);
 ck('salida de A2 a B sin gesto de borrar',await g.E(`location.pathname.endsWith('${b.id}')&&document.body.innerText.includes('B puente dibujos')`),null,true);
 const guardados=g.doble.tablas.session_drawings.filter(x=>x.session_id===a.id).flatMap(idsFila);
 ck('salir durante lectura conserva D1 confirmado',confirmados.every(x=>guardados.includes(x)),{confirmados,guardados,env});
 soltar?.();soltar=null;await espera(700);
 const final=g.doble.tablas.session_drawings.filter(x=>x.session_id===a.id).flatMap(idsFila);
 ck('tras lectura tardia conserva D1 confirmado',confirmados.every(x=>final.includes(x)),{confirmados,final,env});
 ck('sin red externa',g.fuera.every(x=>x.startsWith('https://fonts.googleapis.com/')),g.fuera,true);
}catch(e){ck('ejecucion completa',false,e.stack,true)}finally{soltar?.();writeFileSync(new URL('../../.pruebas/psimm12-dibujos-salida-carga.json',import.meta.url),JSON.stringify({version,rows,fallos,rotos},null,2));g?.cierraPagina();app?.mata()}
console.log({fallos,rotos});process.exit(rotos?2:fallos?1:0);
