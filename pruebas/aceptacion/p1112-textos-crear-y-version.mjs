/**
 * P1112 · LOS DOS TEXTOS DE LA ORDEN 1-234 DEL CTO (decisiones P11 y P12, 9-nov).
 *   P11 · con la sim-011 puesta y la pantalla v1 APAGADA, crear una sesion v0 lo rechaza la base (sql/sim-011,
 *         «sim_legado_cerrada: el Simulador anterior esta retirado…»). El alumno ve el MISMO aviso de mantenimiento que el
 *         resto de la pantalla (TEXTO_BLOQUEO.mantenimiento), no el generico de hoy:
 *           A · dashboard («Nueva sesion», insert directo): «No se ha creado la sesión: El simulador está en mantenimiento…»
 *           B · /api/challenge/create (el modal del reto pinta json.error): 503 con el aviso de mantenimiento
 *         CONTROLES: otro error de la base sigue dando el generico de hoy (en los dos); sin error, se crea como siempre.
 *   P12 · el aviso de version nueva (lib/sim/servicio.js) NUNCA pide cerrar posiciones ni ordenes (requisito del 22-oct):
 *         dice que recargue y que sus operaciones siguen como estaban.
 *         Que al recargar las operaciones siguen abiertas de verdad lo prueba pruebas/navegador/vn01-version-nueva-recarga.mjs
 *         (Chrome, motor v1 real).
 * El dashboard y la ruta REALES con React falso y la base falsa (db.falla devuelve el error literal de la sim-011).
 * Contra e2cfc4f sale en ROJO: alli se ve «No se pudo crear la sesion…» / «Error creando challenge» y el texto pide cerrar.
 */
import { titulo, ver, oraculo, fin, escenario, importa, db, A, perfil, tok, fuente, monta } from '../lib.mjs'
import { llama } from '../supabase-falso.mjs'
delete process.env.NEXT_PUBLIC_SIM_V1_PANTALLA   // la bandera de la pantalla, apagada («Apagar»)

// el texto literal del disparador de sql/sim-011 (se comprueba abajo que sigue siendo ese)
const RECHAZO_011 = { code: 'P0001', message: 'sim_legado_cerrada: el Simulador anterior esta retirado: no se crean sesiones suyas (la sesion 0000 no es del simulador nuevo); no se ha cambiado nada', details: null, hint: null }
const OTRO = { code: '22P02', message: 'invalid input syntax for type uuid', details: null, hint: null }
const MANT = 'El simulador está en mantenimiento. Tus sesiones están a salvo; las operaciones están en pausa hasta que termine.'
ver('control: el texto del rechazo es el de sql/sim-011-simulador-anterior.sql', fuente('sql/sim-011-simulador-anterior.sql').includes("RAISE EXCEPTION 'sim_legado_cerrada: el Simulador anterior esta retirado: no se crean sesiones suyas"))
const falla = err => ctx => (ctx.tabla === 'sim_sessions' && ctx.op === 'insert' ? err : null)

// ── P11 · A · dashboard ────────────────────────────────────────────────────
const Dashboard = (await importa('pages/dashboard.js')).default
async function creaDesdeDashboard(err) {
  escenario({ sim_sessions: [] })
  db.falla = err ? falla(err) : null
  const p = monta(Dashboard, {})
  await p.asienta()
  const abre = p.busca(x => typeof x.props?.onClick === 'function' && /setShowNew\(true\)/.test(String(x.props.onClick)))
  if (!abre) return { p, ok: false }
  p.pulsa(abre); await p.asienta()
  const nombre = p.busca(x => x.tipo === 'input' && x.props.placeholder === 'e.g. EUR/USD Jan 2023')
  p.escribe(nombre, 'Prueba P11'); await p.asienta()
  const fechas = () => p.todos(x => x.tipo === 'input' && x.props.type === 'date')
  p.escribe(fechas()[0], '2025-01-02'); await p.asienta()
  p.escribe(fechas()[1], '2025-09-01'); await p.asienta()
  const crear = p.busca(x => x.tipo === 'button' && x.props.onClick?.name === 'createSession')
  p.pulsa(crear); await p.asienta(); await p.asienta()
  const ok = !!(nombre && fechas().length === 2 && crear)
  return { p, ok }
}
titulo('P11 · A · dashboard, pantalla v1 apagada: la base rechaza la v0 (sim-011)')
{
  const { p, ok } = await creaDesdeDashboard(RECHAZO_011)
  ver('control: formulario relleno y «Crear» pulsado; el insert llego a la base', ok && db.log.some(l => l.tabla === 'sim_sessions' && l.op === 'insert'))
  const t = p.texto()
  oraculo('P1112', 'P11 A: se ve «No se ha creado la sesión: » + el aviso de mantenimiento, y no el generico', t.includes(`No se ha creado la sesión: ${MANT}`) && !t.includes('No se pudo crear la sesion'), t.match(/No se [^.]*\.[^.]*\./)?.[0] ?? t.slice(0, 200))
  p.desmonta()
}
titulo('P11 · A · controles del dashboard')
{
  const { p, ok } = await creaDesdeDashboard(OTRO)
  oraculo('P1112', 'control P11 A: otro error de la base sigue dando el generico de hoy', ok && p.texto().includes('No se pudo crear la sesion. Intentalo de nuevo.') && !p.texto().includes(MANT))
  p.desmonta()
}

// ── P11 · B · /api/challenge/create ────────────────────────────────────────
const create = (await importa('pages/api/challenge/create.js')).default
const cuerpo = { challenge_type: '2F', capital: 100000, pair: 'EUR/USD', timeframe: 'H1', date_from: '2025-01-01', date_to: '2025-07-01', name: 'Reto' }
const reto = async err => { escenario({ perfiles: [perfil(A)] }); db.falla = err ? falla(err) : null; return llama(create, { method: 'POST', token: tok(A), body: cuerpo }) }
titulo('P11 · B · /api/challenge/create')
{
  const r = await reto(RECHAZO_011)
  oraculo('P1112', 'P11 B: con el rechazo de la sim-011, 503 con motivo estable v0_retirada y el aviso de mantenimiento (lo pinta el modal del reto)', r.estado === 503 && r.cuerpo?.error === MANT && r.cuerpo?.motivo === 'v0_retirada', JSON.stringify({ e: r.estado, c: r.cuerpo }))
  const r2 = await reto(OTRO)
  oraculo('P1112', 'control P11 B: otro error de la base sigue siendo 500 «Error creando challenge»', r2.estado === 500 && r2.cuerpo?.error === 'Error creando challenge', JSON.stringify({ e: r2.estado, c: r2.cuerpo }))
  const r3 = await reto(null)
  oraculo('P1112', 'control P11 B: sin error, el reto se crea como siempre (200)', r3.estado === 200 && r3.cuerpo?.ok === true, JSON.stringify({ e: r3.estado }))
}
db.falla = null

// ── P12 · el texto de version ──────────────────────────────────────────────
titulo('P12 · el aviso de version nueva no pide cerrar nada')
{
  const { TEXTO_BLOQUEO } = await importa('lib/sim/servicio.js')
  const v = TEXTO_BLOQUEO.version
  oraculo('P1112', 'P12: no pide cerrar posiciones ni ordenes (ni «cierra» ni «cerrar»)', !/cierr|cerra/i.test(v), v)
  oraculo('P1112', 'P12: pide recargar y dice que las posiciones y ordenes siguen como estaban', /Recarga la página/.test(v) && /posiciones y órdenes siguen como estaban/.test(v), v)
  oraculo('P1112', 'P11: TEXTO_BLOQUEO.mantenimiento sigue siendo el de hoy, literal', TEXTO_BLOQUEO.mantenimiento === MANT)
}
fin()
