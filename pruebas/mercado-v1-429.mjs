/**
 * MERCADO V1 · EL 429 DE STORAGE (orden 1-321, opcion B de la Fase R; CTO 30-nov).
 *
 * 1 · Con --proyecto produccion (o sin --proyecto) el camino es IDENTICO byte a byte al del ancla e15f63d: el mismo
 *     registro de peticiones (almacen y cerrojo) y las mismas lineas, salvo la linea nueva del 429, y ninguna espera.
 *     Las huellas de ANCLA se midieron corriendo pruebas/escenarios-429.mjs con lib/ de e15f63d (git archive), 2-dic.
 * 2 · Cada 429 se apunta siempre: error (lista cerrada), message (solo con forma de frase segura) y Retry-After.
 * 3 · Espera acotada solo en la rama y solo en la RELECTURA de un trozo: 429 una vez → publica; 429 siempre → 3 esperas
 *     (2+4+8 s) y PARA; la subida nunca se repite; un Retry-After de mas de 15 s no se espera.
 * 4 · --proyecto rama comprueba, sin peticiones, que la URL de las claves es la de la rama; si no, codigo 4 y nada.
 * 5 · El fetch del cliente recoge el cuerpo y Retry-After del 429 (storage-js los pierde) y el almacen real los pega a
 *     su error: con supabase-js de verdad y un fetch falso (sin red).
 */
import { createHash } from 'crypto'
import { titulo, oraculo, fin, importa } from './lib.mjs'
import { escenario, TERCERO, FICHA } from './escenarios-429.mjs'
const O = await importa('lib/mercado/orden-v1.mjs')
const H = await importa('lib/mercado/http429.mjs')
const D = await importa('scripts/mercado-v1-dependencias.mjs')
const { createClient } = await import('@supabase/supabase-js')
const h = x => createHash('sha256').update(JSON.stringify(x)).digest('hex').slice(0, 16)
const sin429 = l => l.filter(x => !/^429/.test(x))

titulo('1 · produccion: identico al ancla e15f63d (mismas peticiones, ninguna espera)')
// caso → [codigo, peticiones, huella del registro, huella de las lineas sin las del 429] (medido con e15f63d)
const ANCLA = {
  sinFallo: [0, 23, 'd7547d3e79477d73', 'fdc69de0b33406dd'],
  releeUna: [3, 10, '8659091572a4827d', '013d5788d1ac3510'],
  releeSiempre: [3, 10, '8659091572a4827d', '013d5788d1ac3510'],
  subeUna: [3, 9, 'c820753cb86083a3', 'd1f114426d6fb645'],
  punteroUna: [3, 1, 'a2421fadb79b5055', '9679564512d445c7'],
}
const CASOS = {
  sinFallo: null,
  releeUna: { op: 'lee', ruta: TERCERO, veces: 1 },
  releeSiempre: { op: 'lee', ruta: TERCERO, veces: Infinity },
  subeUna: { op: 'sube', ruta: TERCERO, veces: 1 },
  punteroUna: { op: 'lee', ruta: /^v1\/actual\.json$/, veces: 1 },
}
for (const args of [[], ['--proyecto', 'produccion']]) {
  for (const [k, falla] of Object.entries(CASOS)) {
    const r = await escenario(O, { falla, args })
    const m = [r.codigo, r.registro.length, h(r.registro), h(sin429(r.lineas))]
    oraculo('R429', `${args.join(' ') || 'sin --proyecto'} · ${k}: el mismo registro y las mismas lineas que el ancla, y ninguna espera`, JSON.stringify(m) === JSON.stringify(ANCLA[k]) && r.esperas.length === 0, `${JSON.stringify(m)} frente a ${JSON.stringify(ANCLA[k])}; esperas ${r.esperas.length}`)
    if (falla) oraculo('R429', `${args.join(' ') || 'sin --proyecto'} · ${k}: el 429 se apunta UNA vez, con su ficha`, r.lineas.filter(l => /^429/.test(l)).length === 1 && r.lineas.some(l => l.includes('error too_many_connections · message Too many connections · Retry-After sin cabecera')), r.lineas.filter(l => /^429/.test(l)).join(' | '))
  }
}
const sinFlag = await escenario(O, { falla: CASOS.releeUna, args: [] })
oraculo('R429', 'sin --proyecto (el cron y la Fase 1): NO se comprueba el proyecto ni se espera (T-03, revisor r1)', sinFlag.comprobados.length === 0 && sinFlag.esperas.length === 0)
const pr = await escenario(O, { falla: CASOS.releeUna, args: ['--proyecto', 'produccion'] })
oraculo('R429', 'produccion: el primer 429 de la relectura corta (codigo 3, sin puntero) y se lee el trozo una sola vez', pr.codigo === 3 && pr.puntero === null && pr.lecturasDe(TERCERO) === 1 && pr.lineas.some(l => /sin espera: PARA$/.test(l)), pr.lineas.slice(-3).join(' | '))
oraculo('R429', 'con --proyecto produccion tambien se comprueba el proyecto (sin peticiones)', JSON.stringify(pr.comprobados) === '["produccion"]')

titulo('2 · rama: espera acotada solo en la relectura')
const r1 = await escenario(O, { falla: CASOS.releeUna, args: ['--proyecto', 'rama'] })
oraculo('R429', '429 una vez en la relectura: espera 2 s, relee y PUBLICA (codigo 0)', r1.codigo === 0 && r1.puntero !== null && JSON.stringify(r1.esperas) === '[2000]' && r1.lecturasDe(TERCERO) === 2, `codigo ${r1.codigo}, esperas ${JSON.stringify(r1.esperas)}, lecturas ${r1.lecturasDe(TERCERO)}`)
oraculo('R429', 'y queda apuntado: la ficha y «espera 1 de 3: 2 s»', r1.lineas.some(l => /^429 en la relectura de v1\/EURUSD\/2026\/03\/03\..*error too_many_connections.*espera 1 de 3: 2 s$/.test(l)), r1.lineas.filter(l => /^429/.test(l)).join(' | '))
const r2 = await escenario(O, { falla: CASOS.releeSiempre, args: ['--proyecto', 'rama'] })
oraculo('R429', '429 siempre: 3 esperas (2, 4 y 8 s), 4 lecturas del trozo y PARA (codigo 3, sin puntero)', r2.codigo === 3 && r2.puntero === null && JSON.stringify(r2.esperas) === '[2000,4000,8000]' && r2.lecturasDe(TERCERO) === 4 && r2.lineas.some(l => /sin mas esperas \(3 hechas, 14 s\): PARA$/.test(l)), `codigo ${r2.codigo}, esperas ${JSON.stringify(r2.esperas)}, lecturas ${r2.lecturasDe(TERCERO)}`)
oraculo('R429', '429 siempre: despues del corte, el cerrojo se suelta como hoy', r2.registro.at(-1)?.[0] === 'suelta')
const r3 = await escenario(O, { falla: CASOS.subeUna, args: ['--proyecto', 'rama'] })
oraculo('R429', 'rama, 429 en la SUBIDA: no se repite (mismo registro que el ancla) ni se espera', r3.codigo === 3 && h(r3.registro) === ANCLA.subeUna[2] && r3.esperas.length === 0, `codigo ${r3.codigo}, esperas ${r3.esperas.length}`)
const r4 = await escenario(O, { falla: { ...CASOS.releeSiempre, ficha: { ...FICHA, retryAfter: 20 } }, args: ['--proyecto', 'rama'] })
oraculo('R429', 'rama, Retry-After de 20 s (mas de 15): no se espera y PARA', r4.codigo === 3 && r4.esperas.length === 0 && r4.lecturasDe(TERCERO) === 1 && r4.lineas.some(l => /Retry-After 20 s · sin mas esperas \(0 hechas, 0 s\): PARA$/.test(l)), r4.lineas.filter(l => /^429/.test(l)).join(' | '))
const r5 = await escenario(O, { falla: { ...CASOS.releeSiempre, ficha: { ...FICHA, retryAfter: 9 } }, args: ['--proyecto', 'rama'] })
oraculo('R429', 'rama, Retry-After de 9 s: espera 9 s cada vez y para por el numero de esperas (3: 27 s)', r5.codigo === 3 && JSON.stringify(r5.esperas) === '[9000,9000,9000]', JSON.stringify(r5.esperas))
const r6 = await escenario(O, { falla: { ...CASOS.releeSiempre, ficha: { ...FICHA, retryAfter: 12 } }, args: ['--proyecto', 'rama'] })
oraculo('R429', 'rama, Retry-After de 12 s: la 3.ª pasaria de 30 s en total; solo 2 esperas', JSON.stringify(r6.esperas) === '[12000,12000]', JSON.stringify(r6.esperas))
const r7 = await escenario(O, { falla: { ...CASOS.releeSiempre, ficha: { ...FICHA, retryAfter: 0 } }, args: ['--proyecto', 'rama'] })
oraculo('R429', 'rama, Retry-After de 0 s: nunca menos que la tabla (2, 4, 8 s; B1-04, revisor r1)', JSON.stringify(r7.esperas) === '[2000,4000,8000]', JSON.stringify(r7.esperas))
for (const [k, ruta] of [['manifiesto', /\/manifiestos\//], ['puntero', /^v1\/actual\.json$/]]) {
  const rr = await escenario(O, { falla: { op: 'lee', ruta, veces: Infinity }, args: ['--proyecto', 'rama'] })
  const ra = await escenario(O, { falla: { op: 'lee', ruta, veces: Infinity }, args: [] })
  oraculo('R429', `rama, 429 en la lectura del ${k}: no se espera (solo la relectura del trozo; T-01, revisor r1) y las peticiones son las de produccion`, rr.esperas.length === 0 && rr.codigo !== 0 && h(rr.registro) === h(ra.registro), `esperas ${rr.esperas.length}, codigo ${rr.codigo}`)
}

titulo('3 · --proyecto: uso y comprobacion de la URL')
const sinP = await escenario(O, { falla: null, args: ['--proyecto', 'rama'], conProyecto: false })
oraculo('R429', 'si compruebaProyecto falla: codigo 4 y NINGUNA peticion', sinP.codigo === 4 && sinP.registro.length === 0, `codigo ${sinP.codigo}, ${sinP.registro.length} peticiones`)
for (const a of [['--proyecto', 'otro'], ['--proyecto'], ['--proyecto', 'rama', '--proyecto', 'produccion']]) {
  const r = await escenario(O, { falla: null, args: a })
  oraculo('R429', `«${a.join(' ')}»: uso (codigo 4), ninguna peticion`, r.codigo === 4 && r.registro.length === 0, `codigo ${r.codigo}`)
}
const simul = await O.ordenPublica(['--base', '/copia', '--proyecto', 'rama'], {})
oraculo('R429', '--proyecto sin --publica: uso (codigo 4)', simul.codigo === 4)
const REF = { refs: { produccion: 'aaaaaaaaaaaaaaaaaaaa', rama: 'bbbbbbbbbbbbbbbbbbbb' } }
const tira = f => { try { f(); return null } catch (e) { return e.message } }
oraculo('R429', 'la URL de la rama vale para rama (con o sin / final)', tira(() => D.compruebaProyectoDe('https://bbbbbbbbbbbbbbbbbbbb.supabase.co/', 'rama', REF)) === null)
oraculo('R429', 'las claves de produccion con --proyecto rama: error (no se espera en produccion por error)', /no es la del proyecto «rama»/.test(tira(() => D.compruebaProyectoDe('https://aaaaaaaaaaaaaaaaaaaa.supabase.co', 'rama', REF)) ?? ''))
oraculo('R429', 'la misma ref para los dos, o sin fijar: error', /MISMO/.test(tira(() => D.compruebaProyectoDe('https://aaaaaaaaaaaaaaaaaaaa.supabase.co', 'rama', { refs: { produccion: 'aaaaaaaaaaaaaaaaaaaa', rama: 'aaaaaaaaaaaaaaaaaaaa' } })) ?? '') && /no esta fijado/.test(tira(() => D.compruebaProyectoDe('https://x.supabase.co', 'rama', { refs: {} })) ?? ''))

titulo('4 · la ficha del 429: saneada')
const f1 = H.ficha429({ cuerpo: JSON.stringify({ statusCode: '429', error: 'too_many_connections', message: 'Too many connections' }), retryAfter: '5' })
oraculo('R429', 'error de la lista, message con forma de frase y Retry-After en segundos: tal cual', f1.error === 'too_many_connections' && f1.message === 'Too many connections' && f1.retryAfter === 5, JSON.stringify(f1))
const f2 = H.ficha429({ cuerpo: JSON.stringify({ error: 'algo_nuevo', message: 'see https://x.example/a?apikey=sb_secret_abc' }), retryAfter: 'pronto' })
oraculo('R429', 'error fuera de la lista: «otro» + huella; message con URL o clave: «(ajeno)» + huella; Retry-After raro: ilegible', /^otro [0-9a-f]{16}$/.test(f2.error) && /^\(ajeno\) [0-9a-f]{16} · \d+ caracteres$/.test(f2.message) && !f2.message.includes('sb_') && f2.retryAfter === 'ilegible', JSON.stringify(f2))
const malos = ['eyJhbGciOiJIUzI1NiJ9 fallo', 'token caducado', 'ruta v1/EURUSD/2026', 'x'.repeat(200), 'clave AbCdEfGhIjKlMnOpQrStUvWxYz0123', 'Tenant epxoxxadclhfnwfuwoyx rate limited', 'Too many requests from 10.0.0.1']
oraculo('R429', 'message con token, ruta, demasiado largo o con una tira larga de clave: nunca tal cual', malos.every(m => H.mensajeDe(m).startsWith('(ajeno) ')), malos.map(H.mensajeDe).join(' | '))
oraculo('R429', 'cuerpo no JSON, sin cuerpo y sin Retry-After', /^cuerpo no JSON [0-9a-f]{16}$/.test(H.ficha429({ cuerpo: '<html>' }).error) && H.ficha429({}).error === 'sin cuerpo' && H.ficha429({}).retryAfter === null)
oraculo('R429', 'Retry-After como fecha HTTP: segundos hasta esa fecha', H.retryAfterDe('Wed, 02 Dec 2026 10:00:07 GMT', Date.parse('2026-12-02T10:00:00Z')) === 7)
oraculo('R429', 'la tabla de esperas: 2, 4, 8 s y nada mas; tope total de 30 s', H.esperaRama({}, 1, 0) === 2000 && H.esperaRama({}, 3, 6000) === 8000 && H.esperaRama({}, 4, 0) === null && H.esperaRama({}, 3, 25000) === null && H.esperaRama({ retryAfter: 'ilegible' }, 1, 0) === 2000)

titulo('5 · el fetch recoge el 429 y el almacen real lo pega a su error (supabase-js, sin red)')
const respuestas = []
const fetchFalso = async (url, init) => { const r = respuestas.shift(); if (!r) throw new Error('peticion no esperada'); return r() }
const reg = H.registro429({ ahora: () => Date.parse('2026-12-02T10:00:00Z') })
const cli = createClient('https://cccccccccccccccccccc.supabase.co', 'sb_secret_falsa_de_prueba', { global: { fetch: reg.envuelve(fetchFalso) }, auth: { persistSession: false, autoRefreshToken: false } })
const alm = D.almacenDe(() => cli, reg)
const json = (status, body, headers = {}) => () => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } })
const corre = async f => { try { return { ok: await f() } } catch (e) { return { e } } }
respuestas.push(json(429, { statusCode: '429', error: 'too_many_connections', message: 'Too many connections' }, { 'retry-after': '3' }))
const e1 = (await corre(() => alm.lee('v1/EURUSD/2026/03/03.abc.bin.br'))).e
oraculo('R429', 'download con 429: error propio «leer …: … HTTP 429» con su ficha (error, message, Retry-After 3)', e1?.propio === true && /HTTP 429/.test(e1.message) && e1.http429?.error === 'too_many_connections' && e1.http429?.message === 'Too many connections' && e1.http429?.retryAfter === 3, `${e1?.message} ${JSON.stringify(e1?.http429)}`)
respuestas.push(json(400, { statusCode: '429', error: 'too_many_connections', message: 'Too many connections' }))
const e2 = (await corre(() => alm.lee('v1/x.bin.br'))).e
oraculo('R429', 'el 429 en el statusCode del cuerpo (HTTP 400, como los 404 de Storage): tambien con ficha', e2?.http429?.error === 'too_many_connections', `${e2?.message} ${JSON.stringify(e2?.http429)}`)
respuestas.push(json(500, { statusCode: '500', error: 'InternalError', message: 'boom' }))
const e3 = (await corre(() => alm.lee('v1/y.bin.br'))).e
oraculo('R429', 'un 500: sin ficha del 429 (no se espera por el)', e3?.propio === true && e3.http429 === undefined, e3?.message)
respuestas.push(json(400, { statusCode: '404', error: 'not_found', message: 'Object not found' }))
const n4 = await corre(() => alm.lee('v1/z.bin.br'))
oraculo('R429', 'un 404: null, como siempre', n4.ok === null && !n4.e)
respuestas.push(json(429, { statusCode: '429', error: 'SlowDown', message: 'Slow down' }))
const e5 = (await corre(() => alm.sube('v1/w.bin.br', Buffer.from('x')))).e
oraculo('R429', 'la subida con 429 tambien lleva su ficha (para el log; no se repite)', e5?.http429?.error === 'SlowDown', JSON.stringify(e5?.http429))
oraculo('R429', 'toma() vacia el registro: no queda ficha para el error siguiente', reg.toma() === null && respuestas.length === 0)
// B1-02 (revisor r1): un 429 de otra peticion (el cerrojo comparte el cliente) no se pega al error siguiente de Storage
const reg2 = H.registro429(), env2 = reg2.envuelve(fetchFalso)
respuestas.push(json(429, { code: 'PGRST000', message: 'cerrojo' }, { 'retry-after': '1' }))
await env2('https://x/rest/v1/mercado_cerrojo')
respuestas.push(json(400, { code: '429', error: 'too_many_connections', message: 'Too many connections' }))
await env2('https://x/storage/v1/object/mercado/a')
const f22 = reg2.toma()
oraculo('R429', 'B1-02: la ficha es la de la ULTIMA peticion (code 429 en el cuerpo, como storage-js), no la del cerrojo', f22?.error === 'too_many_connections' && f22.retryAfter === null, JSON.stringify(f22))
respuestas.push(json(429, { message: 'x' }))
await env2('https://x/rest/v1/mercado_cerrojo')
respuestas.push(() => new Response('ok', { status: 200 }))
await env2('https://x/storage/v1/object/mercado/b')
oraculo('R429', 'B1-02: una peticion que sale bien borra la ficha anterior', reg2.toma() === null)
// T-02: una respuesta 2xx no se clona ni se lee de mas
let clones = 0
respuestas.push(() => { const r = new Response('datos', { status: 200 }); const c = r.clone.bind(r); r.clone = () => { clones++; return c() }; return r })
const r200 = await env2('https://x/storage/v1/object/mercado/c')
oraculo('R429', 'T-02: un 200 no se clona y su cuerpo llega entero a quien lo pide', clones === 0 && (await r200.text()) === 'datos')
// B1-06: la marca del plazo del fetch sigue a la vista
const conPlazo = Object.assign(async () => new Response(''), { conLimite: 1234 })
oraculo('R429', 'B1-06: envuelve conserva .conLimite (el plazo del cliente)', reg2.envuelve(conPlazo).conLimite === 1234)

titulo('6 · el almacen de dependencias(): el registro esta de verdad en el cliente real (B1-01, revisor r1)')
const fetchAntes = globalThis.fetch, envAntes = { ...process.env }
process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://bbbbbbbbbbbbbbbbbbbb.supabase.co'
process.env.SUPABASE_SECRET_KEY = 'sb_secret_falsa_de_prueba_0123456789'
const vistas = []
globalThis.fetch = async (u, init) => { vistas.push(String(u)); return new Response(JSON.stringify({ statusCode: '429', error: 'too_many_connections', message: 'Too many connections' }), { status: 429, headers: { 'content-type': 'application/json', 'retry-after': '4' } }) }
let e6
try { e6 = (await corre(() => D.dependencias().almacen().lee('v1/EURUSD/2026/03/03.abc.bin.br'))).e } finally {
  globalThis.fetch = fetchAntes
  for (const k of Object.keys(process.env)) if (!(k in envAntes)) delete process.env[k]
  Object.assign(process.env, envAntes)
}
oraculo('R429', 'dependencias().almacen(): un 429 de Storage sale con SU ficha (error, message y Retry-After 4), por el fetch real del cliente', e6?.http429?.error === 'too_many_connections' && e6.http429.retryAfter === 4 && vistas.length === 1 && /\/storage\/v1\/object\/mercado\//.test(vistas[0]), `${e6?.message} ${JSON.stringify(e6?.http429)} · ${vistas.length} peticion(es)`)

fin()
