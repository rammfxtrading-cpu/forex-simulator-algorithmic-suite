// LA PAGINA REAL DEL SIMULADOR EN CHROME (pesado: SIEMPRE bajo revisiones-suite/con-turno).
// `next dev` del worktree con un entorno INVENTADO (env -i: ni .env*, ni claves; NEXT_PUBLIC_SUPABASE_URL apunta a
// http://supabase.prueba, que no existe) y Chrome por CDP. TODAS las peticiones de la pagina se interceptan (Fetch):
//   · localhost (la app)            → siguen, salvo /api/*
//   · /api/candles                   → la semana real de pruebas/fixtures/velas (EUR/USD 2-6 mar 2026)
//   · supabase.prueba (REST, auth)   → un doble en memoria (sesion de practica inventada, sin trades)
//   · cualquier otra cosa (fuentes…) → bloqueada y anotada en `fuera`
// Nada sale de la maquina y nada toca Supabase. El servidor de Next no recibe ninguna llamada a /api.
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { setTimeout as espera } from 'node:timers/promises'
import { abre, REPO, vigilaGrupo, mataGrupo } from './cdp.mjs'

export const USUARIO = 'aaaaaaaa-1111-4111-8111-111111111111'
export const SESION = '5e5e5e5e-0000-4000-8000-000000000001'
const SUPA = 'http://supabase.prueba'
const UNICAS = { session_drawings: [[['session_id', 'pair'], 'session_drawings_session_id_pair_key']], session_chart_config: [[['session_id'], 'session_chart_config_session_id_key']] }
// orden 1-226 (r4m): el disparador de la sim-010 (como pruebas/supabase-falso.mjs, TABLAS_REV): rev DEFAULT 0, alta → 1, UPDATE → +1,
// updated_at del servidor; lo que mande el cliente en rev o updated_at no cuenta
const CON_REV = new Set(['session_drawings', 'session_chart_config'])

// env (orden 1-175): variables PUBLICAS de mas para `next dev` (p. ej. NEXT_PUBLIC_SIM_V1_PANTALLA=encendido); nunca claves
export async function arrancaNext({ env: extra = {} } = {}) {
  const puerto = 3400 + Math.floor(Math.random() * 400)
  fs.mkdirSync(path.join(REPO, '.pruebas'), { recursive: true })
  const log = fs.openSync(path.join(REPO, '.pruebas', 'next-navegador.log'), 'a')
  const env = { PATH: process.env.PATH, HOME: process.env.HOME, TZ: 'Europe/Madrid', NEXT_TELEMETRY_DISABLED: '1',
    NEXT_PUBLIC_SUPABASE_URL: SUPA, NEXT_PUBLIC_SUPABASE_ANON_KEY: 'anon-inventada' }
  for (const [k, v] of Object.entries(extra)) { if (!/^NEXT_PUBLIC_/.test(k)) throw new Error(`arrancaNext: solo variables NEXT_PUBLIC_ (${k})`); env[k] = v }
  for (const f of fs.readdirSync(REPO)) if (/^\.env/.test(f)) throw new Error(`hay ${f} en el worktree: no se arranca (podria apuntar a la base real)`)
  const p = spawn(path.join(REPO, 'node_modules/.bin/next'), ['dev', '-p', String(puerto), '-H', 'localhost'], { cwd: REPO, env, detached: true, stdio: ['ignore', log, log] })
  // AVISO CTO 6-nov 20:05: el grupo de next dev se cierra pase lo que pase (al salir, con señal o si esta prueba muere)
  // REV1233-06: si next no arranca (no esta, o sale), arrancaNext falla al momento, no 120 s despues
  let fallo = null
  p.on('error', e => { fallo = e }); p.on('exit', c => { fallo ??= new Error(`next dev salio (codigo ${c})`) })
  vigilaGrupo(p.pid)
  const mata = () => mataGrupo(p.pid)
  const url = `http://localhost:${puerto}`
  let listo = false
  for (let i = 0; i < 600 && !listo; i++) { if (fallo) { mata(); throw new Error(`arrancaNext: ${fallo.message}`) } try { const r = await fetch(url + '/favicon.ico'); if (r.status) listo = true } catch {} ; if (!listo) await espera(200) }
  if (!listo) { mata(); throw new Error('arrancaNext: next dev no contesta en 120 s') }
  return { url, mata }
}

function velasSemana() {
  const fx = JSON.parse(fs.readFileSync(path.join(REPO, 'pruebas/fixtures/velas/eurusd-2026-03-02-semana.json'), 'utf8'))
  return fx.velas.map(([time, open, high, low, close]) => ({ time, open, high, low, close, volume: 1 }))
}

// el doble de Supabase (lo minimo que pide la pagina de sesion)
export function dobleSupabase({ sesion = {} } = {}) {
  const ahora = '2026-10-01T00:00:00Z'
  const tablas = {
    profiles: [{ id: USUARIO, email: 'a@ejemplo.test', nombre: 'Alumno A', rol_global: 'user', journal_activo: false, simulador_activo: true, plan: 'basic' }],
    sim_sessions: [{ id: SESION, user_id: USUARIO, name: 'Practica', pair: 'EUR/USD', timeframe: 'H1', date_from: '2026-03-02', date_to: '2026-03-06',
      capital: 10000, balance: 10000, status: 'active', created_at: ahora, last_timestamp: 1772625600, challenge_type: null, challenge_phase: null,
      challenge_parent_id: null, motor_version: null, epoca: null, version: null, terminal: null, legado: false, legado_snapshot: null, mercado: null,
      creada_por_rpc: false, rev_saldo: 0, ...sesion }],
    sim_servicio: [{ id: true, mantenimiento: false, version_minima: 1 }],
    sim_trades: [], session_drawings: [], session_chart_config: [], user_chart_config: [], user_tool_config: [], sim_drawing_templates: [],
  }
  const log = []
  // orden 1-195 (H8): las escrituras REST con su cabecera x-sim-cliente (la pantalla v1 manda la suya)
  const escrituras = []
  const filtra = (filas, q) => filas.filter(f => [...q.entries()].every(([k, v]) => {
    if (['select', 'order', 'limit', 'offset', 'columns', 'on_conflict'].includes(k)) return true
    const m = /^eq\.(.*)$/.exec(v); if (!m) return true
    return String(f[k]) === m[1]
  }))
  const responde = (req) => {
    const u = new URL(req.url), metodo = req.method, cab = Object.fromEntries(Object.entries(req.headers).map(([k, v]) => [k.toLowerCase(), v]))
    log.push(`${metodo} ${u.pathname}${u.search}`)
    if (metodo === 'OPTIONS') return { estado: 204, cuerpo: '' }
    if (!['GET', 'HEAD'].includes(metodo) && u.pathname.startsWith('/rest/v1/')) escrituras.push({ metodo, ruta: u.pathname.slice(9), x: cab['x-sim-cliente'] ?? null })
    if (u.pathname.startsWith('/auth/v1/user')) return { estado: 200, cuerpo: { id: USUARIO, email: 'a@ejemplo.test', aud: 'authenticated', role: 'authenticated' } }
    if (u.pathname.startsWith('/auth/v1/')) return { estado: 200, cuerpo: {} }
    const rpc = /^\/rest\/v1\/rpc\/(\w+)/.exec(u.pathname)
    if (rpc) {
      const a = req.postData ? JSON.parse(req.postData) : {}
      if (rpc[1] === 'sim_cierre_v0') { tablas.sim_trades.push({ ...a.p_trade, session_id: a.p_session_id }); return { estado: 200, cuerpo: a.p_trade?.id ?? null } }
      return { estado: 200, cuerpo: [] }
    }
    const t = /^\/rest\/v1\/(\w+)/.exec(u.pathname)?.[1]
    if (!t) return { estado: 404, cuerpo: { message: 'no' } }
    const filas = (tablas[t] ??= [])
    if (CON_REV.has(t)) for (const f of filas) f.rev ??= 0
    const objeto = /vnd\.pgrst\.object/.test(cab.accept || '')
    if (metodo === 'GET' || metodo === 'HEAD') {
      // como PostgREST: un filtro uuid con algo que no lo es (p. ej. session_id=eq.dashboard) es 400 (22P02)
      for (const [k, v] of u.searchParams) if (/^(session_id|user_id)$/.test(k) && /^eq\./.test(v) && !/^eq\.[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(v)) { log.push(`400 ${t} ${k}=${v}`); return { estado: 400, cuerpo: { code: '22P02', message: `invalid input syntax for type uuid: "${v.slice(3)}"` } } }
      const r = filtra(filas, u.searchParams)
      if (objeto) return r.length === 1 ? { estado: 200, cuerpo: r[0] } : { estado: 406, cuerpo: { code: 'PGRST116', message: `JSON object requested, multiple (or no) rows returned`, details: `The result contains ${r.length} rows` } }
      return { estado: 200, cuerpo: r }
    }
    const cuerpo = req.postData ? JSON.parse(req.postData) : null
    // como la base: la clave unica (session_id, pair) de session_drawings (session_drawings_session_id_pair_key) da 409
    if (metodo === 'POST') { const nuevas = (Array.isArray(cuerpo) ? cuerpo : [cuerpo]).map(x => ({ id: crypto.randomUUID(), ...x }))
      for (const [cols, nombre] of UNICAS[t] ?? []) for (const nf of nuevas) if (filas.some(f => cols.every(c => f[c] === nf[c]))) { log.push(`409 ${t}`); return { estado: 409, cuerpo: { code: '23505', message: `duplicate key value violates unique constraint "${nombre}"` } } }
      if (CON_REV.has(t)) for (const nf of nuevas) { nf.rev = 1; nf.updated_at = new Date().toISOString() }
      filas.push(...nuevas); return { estado: 201, cuerpo: objeto ? nuevas[0] : nuevas } }
    // con Prefer: return=representation (el .select() de supabase-js) devuelve las filas, como PostgREST
    if (metodo === 'PATCH') { const r = filtra(filas, u.searchParams); for (const f of r) { const rev = f.rev ?? 0; Object.assign(f, cuerpo); if (CON_REV.has(t)) { f.rev = rev + 1; f.updated_at = new Date().toISOString() } } const rep = /return=representation/.test(cab.prefer || '')
      return { estado: objeto || rep ? 200 : 204, cuerpo: objeto ? r[0] : rep ? r : '' } }
    if (metodo === 'DELETE') { const r = new Set(filtra(filas, u.searchParams)); tablas[t] = filas.filter(f => !r.has(f)); return { estado: 204, cuerpo: '' } }
    return { estado: 405, cuerpo: {} }
  }
  return { tablas, log, escrituras, responde }
}

// abre la pagina de la sesion con todo interceptado; devuelve el navegador (cdp.mjs) y lo de fuera
// latApi: lo que tarda en responder cada /api/* que no es de velas (por defecto, nada; como la red: hd01, el Go to de un reto)
// api (orden 1-175, ps01/ps02): async (url, request) → { estado, cuerpo } | null; responde a /api/* (salvo velas) antes que
// lo de siempre (null: lo de siempre). Con el, /api/sim/* lo atiende el servidor REAL de la prueba (lib/servidor + PostgreSQL local)
// reto (orden 1-158, pl03): /api/challenge/status responde con el reto evaluado por el motor de la app (lib/challengeEngine.js)
// sobre la sesion y los trades del doble, con la hora que pide la pagina; sin el, {} como siempre
// El motor de la app importa sin extension ('./challengeRules'): un resolutor minimo le pone el .js, solo en esta prueba
let motorReto = null
async function evaluaReto(doble, u) {
  if (!motorReto) {
    const { register } = await import('node:module')
    register('data:text/javascript,' + encodeURIComponent("export async function resolve(s,c,n){try{return await n(s,c)}catch(e){if(/^\\.\\.?\\//.test(s)&&!/\\.[a-z]+$/.test(s))return n(s+'.js',c);throw e}}"))
    motorReto = { ...(await import(path.join(REPO, 'lib/challengeEngine.js'))), ...(await import(path.join(REPO, 'lib/challengeRules.js'))) }
  }
  const ses = doble.tablas.sim_sessions[0], ct = Number(u.searchParams.get('current_time'))
  const evaluation = motorReto.evaluateChallenge({ challengeType: ses.challenge_type, currentPhase: ses.challenge_phase || 1, capital: Number(ses.capital),
    trades: doble.tablas.sim_trades, currentTimeIso: ct ? new Date(ct * 1000).toISOString() : undefined })
  return { session: { ...ses, status: ses.status || 'active' }, config: motorReto.getChallengeConfig(ses.challenge_type), evaluation }
}
// orden 1-179: velasCaidas (años): /api/candles responde 503 para esos años, como la rama sin el historico de 2025 (el texto
// de pages/api/candles.js); velasColgadas (años): esas peticiones no se responden nunca (la red que no contesta); red: async
// (cdp, on) al final de la preparacion (p. ej. Debugger y Network para el initiator de cada peticion)
// ruta y listo (orden 1-193, P7): otra pagina (p. ej. /dashboard) u otra señal de «lista» (la pagina que NO abre el grafico)
export async function abreSesion(app, { doble = dobleSupabase(), tope = 240000, velas = velasSemana(), latApi = 0, reto = false, api = null, velasCaidas = [], velasColgadas = [], red = null, retrasaPropio = null,
  ruta = `/session/${SESION}`, listo = `!!(window.__chartMap?.current?.['EUR/USD']?.plugin && window.__chartMap.current['EUR/USD'].series)`, antesPagina = null } = {}) {
  const fuera = []
  const sesionAuth = { access_token: 'tok-a', refresh_token: 'ref-a', token_type: 'bearer', expires_in: 360000, expires_at: Math.floor(Date.now() / 1000) + 360000,
    user: { id: USUARIO, email: 'a@ejemplo.test', aud: 'authenticated', role: 'authenticated' } }
  const b = await abre(`${app.url}${ruta}`, { tope, esperaListo: Number(process.env.ESPERA ?? 180000),
    listo,
    antes: async (cdp, on) => {
      if (antesPagina) await antesPagina(cdp)
      await cdp('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false })
      await cdp('Network.enable')
      await cdp('Network.setCookie', { name: 'sb-supabase-auth-token', value: encodeURIComponent(JSON.stringify(sesionAuth)), domain: 'localhost', path: '/' })
      await cdp('Fetch.enable', { patterns: [{ urlPattern: '*' }] })
      const cors = [{ name: 'access-control-allow-origin', value: app.url }, { name: 'access-control-allow-credentials', value: 'true' },
        { name: 'access-control-allow-headers', value: '*' }, { name: 'access-control-allow-methods', value: 'GET,POST,PATCH,DELETE,OPTIONS,HEAD' },
        { name: 'access-control-expose-headers', value: 'content-range' }]
      const llena = (id, estado, cuerpo, extra = []) => cdp('Fetch.fulfillRequest', { requestId: id, responseCode: estado,
        responseHeaders: [{ name: 'content-type', value: 'application/json' }, ...cors, ...extra],
        body: Buffer.from(typeof cuerpo === 'string' ? cuerpo : JSON.stringify(cuerpo)).toString('base64') })
      on('Fetch.requestPaused', async ({ requestId, request }) => {
        const u = new URL(request.url)
        if (u.origin === app.url && u.pathname.startsWith('/api/')) {
          if (u.pathname === '/api/candles') {
            await espera(Number(process.env.LAT_VELAS ?? 1500))   // como la red: con respuesta instantanea la pagina pinta antes de tener el grafico
            const y = Number(u.searchParams.get('year')), from = Number(u.searchParams.get('from')), to = Number(u.searchParams.get('to'))
            if (velasColgadas.includes(y)) return
            if (velasCaidas.includes(y)) return llena(requestId, 503, { error: `El historico de ${u.searchParams.get('pair')} ${y} no esta disponible.` })
            return llena(requestId, 200, { candles: velas.filter(v => v.time >= from && v.time <= to && new Date(v.time * 1000).getUTCFullYear() === y) })
          }
          if (api) { const r = await api(u, request); if (r) return llena(requestId, r.estado, r.cuerpo) }
          if (latApi) await espera(latApi)
          if (reto && u.pathname === '/api/challenge/status') return llena(requestId, 200, await evaluaReto(doble, u))
          return llena(requestId, 200, {})
        }
        // orden 1-329 (fr04): retrasaPropio(u) → ms: retrasar a proposito un recurso de la propia app (p. ej. el chunk de
        // lightweight-charts, para forzar que la configuracion llegue antes que el grafico)
        if (u.origin === app.url) { const ms = retrasaPropio ? retrasaPropio(u) : 0; if (ms) await espera(ms); return cdp('Fetch.continueRequest', { requestId }) }
        if (u.origin === SUPA) { const r = await doble.responde(request); return llena(requestId, r.estado, r.cuerpo, [{ name: 'content-range', value: '0-0/*' }]) }
        fuera.push(request.url); return cdp('Fetch.failRequest', { requestId, errorReason: 'BlockedByClient' })
      })
      if (red) await red(cdp, on)
    } })
  return { b, fuera, doble }
}
