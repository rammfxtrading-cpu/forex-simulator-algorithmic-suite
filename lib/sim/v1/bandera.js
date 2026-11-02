import { CABECERA_PANTALLA_V1 } from '../version'
// EL ENCENDIDO DE LA PANTALLA V1 (etapa 2 del motor, pieza 6; orden 1-125 del CTO). Dos llaves:
//   · en el servidor, SIM_V1_ENDPOINTS=encendido (lib/servidor/http.mjs): sin ella, /api/sim/* responde 503 apagado;
//   · en el navegador, NEXT_PUBLIC_SIM_V1_PANTALLA=encendido. Next la copia en el codigo AL CONSTRUIR (como
//     NEXT_PUBLIC_COBERTURA_ESTRICTA): cambiarla en Vercel exige un despliegue nuevo. Por eso va escrita literal, sin
//     pasar process.env por una variable. Ausente o cualquier otro valor: apagada.
// Modo v1 = la bandera de cliente + una sesion v1 (motor_version === 1). Apagada, la pantalla es la de hoy, tambien con
// una sesion v1 (que hoy no crea ninguna pantalla).
export const pantallaV1 = () => String(process.env.NEXT_PUBLIC_SIM_V1_PANTALLA ?? '').trim() === 'encendido'
export const esSesionV1 = s => s?.motor_version === 1
export const modoV1 = s => pantallaV1() && esSesionV1(s)
// ORDEN 1-193 (P7): con la pantalla v1 APAGADA, una sesion v1 queda CERRADA a escritura: la pantalla de hoy no la abre ni
// la borra (nunca se escribe por v0). Apagar = sim_servicio.mantenimiento = true + bandera apagada; al volver a encender,
// se abre otra vez en la pantalla v1. La base dice lo mismo (sql/sim-007: sim_cierre_v0 rechaza motor_version = 1)
export const v0CerradaParaV1 = s => esSesionV1(s) && !pantallaV1()
export const TEXTO_SESION_V1_CERRADA = 'Esta sesión es del simulador nuevo, que ahora mismo está desactivado por mantenimiento. No se ha abierto ni se ha cambiado nada: tus datos están guardados. Vuelve a entrar cuando vuelva a estar disponible.'
// ORDEN 1-195 (H8): una escritura DIRECTA (PostgREST) de la pantalla v1 sobre su sesion lleva la cabecera propia
// (x-sim-cliente = v1/<VERSION_CLIENTE>, lib/sim/version.js): sin ella, sql/sim-008 la rechaza. Solo en modo v1 (bandera
// encendida y sesion v1); en la pantalla de hoy (v0) la consulta sale tal cual, con la cabecera global.
export const firmaV1 = (consulta, s) => modoV1(s) ? consulta.setHeader('x-sim-cliente', CABECERA_PANTALLA_V1) : consulta
