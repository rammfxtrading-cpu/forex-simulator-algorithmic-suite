// LOS TOPES DE TAMAÑO DEL AVANCE (ordenes 1-125 f y 1-127 g del CTO), compartidos por el servidor (lib/servidor/comando.mjs, que
// corta el calculo y lo declara en resumen.minutos), el cliente (lib/sim/v1/avance.js, que nunca pide un lote mayor) y
// la base (sql/sim-006-tope-de-pasos.sql, que rechaza un paso o un play que declare mas: los numeros van alli como
// literales y pruebas/sim-006.mjs comprueba que son estos).
//   · paso: TOPE_PASO = 1 VELA CON DATOS (orden 1-127 g; antes, 1 minuto de mercado). El Step es la siguiente vela del
//     par visible, como hoy: en un hueco o un festivo salta a la siguiente vela con datos, nunca a un minuto vacio. El
//     servidor (que tiene el mercado) lo corta ahi y declara resumen.velas; la base exige ≤ 1. Un Go to marcado «paso»
//     llega a la siguiente vela con datos y ahi para: no se salta los 5 s del goto mas alla de una vela.
//   · play: en MINUTOS DE MERCADO (el calendario de lib/mercado/calidad.mjs, minutoCerrado; el de los tramos de S4-08;
//     una vela M1 es un minuto de mercado y los del fin de semana no cuentan): LOTE_PLAY_MAX = 100. Con el tope de sim-006 (10 avances paso/play por segundo y alumno), el Play llega como
//     mucho a 10 × lote velas/s: a la velocidad maxima de hoy (500 velas/s, lib/sessionUi.js) el lote tiene que ser
//     ≥ 50. Se elige 100 por lo medido en local (etapa2/pieza4/medida-local.log, 26-oct): con lote 50 el Play llega
//     justo a 521 velas/s y ya topa (un 429); con 100, 3.136 velas/s sin 429, comando p99 21,6 ms, y la mitad de
//     segundos de funcion por hora a 500 velas/s (490 s frente a 1.105). Mas de 100 apenas ahorra (250: 208 s) y deja
//     mas velas confirmadas por delante de lo que el alumno ve. Son cifras LOCALES (PostgreSQL desechable, no Vercel
//     ni Supabase).
//   · segundo_plano (orden 1-335, O2; sim-012): la confirmacion por detras del Play local, TOPE_SEGUNDO_PLANO = 2.400 minutos
//     de mercado (lo que un tramo del goto). La base lo lee de public.sim_tope_segundo_plano() (se sube sin rehacer la 012:
//     pruebas/genera-sim-012.mjs --tope N); pruebas/sim-012.mjs comprueba que este es el de la 012. Subirlo es AQUI y en
//     la base, y mirar el presupuesto LIMITES.ms de lib/servidor/calculo.mjs (addenda 18:35: se decide con la latencia de dub1).
// El goto y el checkpoint no tienen este tope (el goto tiene los suyos: LIMITES de comando.mjs y sus 5 s).
export const TOPE_PASO = 1
export const LOTE_PLAY_MAX = 100
export const TOPE_SEGUNDO_PLANO = 2400
export const TOPE_AVANCE = Object.freeze({ paso: TOPE_PASO, play: LOTE_PLAY_MAX, segundo_plano: TOPE_SEGUNDO_PLANO })
