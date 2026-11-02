// Version del cliente de la etapa 1 (diseño sim-004, k.1 b y o.5). Un entero:
// la cabecera x-sim-cliente es etapa1-<VERSION_CLIENTE> y se compara, como
// entero, con sim_servicio.version_minima. Subirla obliga a recargar a las
// pestañas viejas cuando el dueño sube version_minima (o.6).
export const VERSION_CLIENTE = 1
export const CABECERA_CLIENTE = `etapa1-${VERSION_CLIENTE}`
// ORDEN 1-195 (H8): la cabecera PROPIA de la pantalla v1. Sus escrituras DIRECTAS sobre una sesion v1 (dibujos, marco,
// configuracion del grafico, borrar desde el dashboard) llevan x-sim-cliente = v1/<VERSION_CLIENTE> en lugar de la global;
// la base (sql/sim-008, sim_v1_cerrada) rechaza SIEMPRE una escritura de alumno sobre una sesion motor_version = 1 que no
// la lleve (una pestaña vieja). Misma cabecera que la global (el CORS ya la admite), otro valor. NO es seguridad.
export const CABECERA_PANTALLA_V1 = `v1/${VERSION_CLIENTE}`
