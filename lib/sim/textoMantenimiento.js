// El aviso de mantenimiento del simulador, en un modulo sin dependencias: lo usan el cliente (servicio.js, TEXTO_BLOQUEO)
// y el servidor (/api/challenge/create), que no puede importar servicio.js (React y el cliente de Supabase).
// ORDEN 1-234 (P11): es tambien lo que ve el alumno si crea una sesion con la sim-011 puesta y la pantalla v1 apagada.
export const TEXTO_MANTENIMIENTO = 'El simulador está en mantenimiento. Tus sesiones están a salvo; las operaciones están en pausa hasta que termine.'
// sql/sim-011 (disparador de sim_sessions): con el Simulador anterior retirado, la base rechaza crear una sesion v0
export const esRechazoCrearV0 = e => /sim_legado_cerrada: el Simulador anterior esta retirado/.test(String(e?.message ?? ''))
