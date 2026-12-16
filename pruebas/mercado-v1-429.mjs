/**
 * MERCADO V1 · EL 429 DE STORAGE (orden 1-321, opcion B de la Fase R; CTO 30-nov).
 *
 * 1 · Con --proyecto produccion (o sin --proyecto) el camino es IDENTICO byte a byte al del ancla e15f63d: el mismo
 *     registro de peticiones (almacen y cerrojo) y las mismas lineas, salvo la linea nueva del 429, y ninguna espera.
 *     Las huellas de ANCLA se midieron corriendo pruebas/escenarios-429.mjs con lib/ de e15f63d (git archive), 2-dic.
 * 2 · Cada 429 se apunta siempre: error (lista cerrada), message (solo con forma de frase segura) y Retry-After.
 * 3 · Espera acotada solo en la rama y solo en la RELECTURA de un trozo: 429 una vez → publica; 429 siempre → 3 esperas
 *     (2+4+8 s) y PARA; la subida nunca se repite; un Retry-After de mas de 15 s no se espera.
 *     El tope (3 esperas, 30 s) es POR TROZO (B3-03, revisor r3). Un error que no es 429 nunca se espera (B3-02).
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
  // r3 (medido igual, con e15f63d, 9-dic): B3-02 un error que no es 429 en la relectura; B3-01 el 429 en el puntero
  // DESPUES de la subida (su subida y su relectura): el camino INCIERTO
  releeNo429: [3, 10, '8659091572a4827d', 'cd7f5d84dd7bfee6'],
  punteroSube: [3, 21, 'da9213a4f43a4ca8', 'e2af8a75d67ce963'],
  punteroRelee: [3, 22, '4df1f60456a49c1f', '2a4f1a0c10d69c8a'],
}
const CASOS = {
  sinFallo: null,
  releeUna: { op: 'lee', ruta: TERCERO, veces: 1 },
  releeSiempre: { op: 'lee', ruta: TERCERO, veces: Infinity },
  subeUna: { op: 'sube', ruta: TERCERO, veces: 1 },
  punteroUna: { op: 'lee', ruta: /^v1\/actual\.json$/, veces: 1 },
  releeNo429: { op: 'lee', ruta: TERCERO, veces: 1, no429: true },
  punteroSube: { op: 'sube', ruta: /^v1\/actual\.json$/, veces: 1 },
  punteroRelee: { op: 'lee', ruta: /^v1\/actual\.json$/, veces: 1, desde: 3 },
}
// B4-02 (revisor r4): «ninguna espera» no es solo la espera falsa (deps.duerme): en produccion no se programa NINGUN
// temporizador (medido: el ancla e15f63d tampoco programa ninguno en estos escenarios, 9-dic)
const temporizadores = []
const conReloj = async f => { const st = globalThis.setTimeout, si = globalThis.setInterval; temporizadores.length = 0
  globalThis.setTimeout = (g, ms, ...a) => { temporizadores.push(ms); return st(g, ms, ...a) }; globalThis.setInterval = (g, ms, ...a) => { temporizadores.push(ms); return si(g, ms, ...a) }
  try { return await f() } finally { globalThis.setTimeout = st; globalThis.setInterval = si } }
for (const args of [[], ['--proyecto', 'produccion']]) {
  for (const [k, falla] of Object.entries(CASOS)) {
    const r = await conReloj(() => escenario(O, { falla, args }))
    oraculo('R429', `${args.join(' ') || 'sin --proyecto'} · ${k}: ningun temporizador (B4-02)`, temporizadores.length === 0, JSON.stringify(temporizadores))
    const m = [r.codigo, r.registro.length, h(r.registro), h(sin429(r.lineas))]
    oraculo('R429', `${args.join(' ') || 'sin --proyecto'} · ${k}: el mismo registro y las mismas lineas que el ancla, y ninguna espera`, JSON.stringify(m) === JSON.stringify(ANCLA[k]) && r.esperas.length === 0, `${JSON.stringify(m)} frente a ${JSON.stringify(ANCLA[k])}; esperas ${r.esperas.length}`)
    if (falla?.no429) oraculo('R429', `${args.join(' ') || 'sin --proyecto'} · ${k}: un error que no es 429 no deja ninguna linea «429»`, !r.lineas.some(l => /^429/.test(l)), r.lineas.filter(l => /^429/.test(l)).join(' | '))
    else if (falla) oraculo('R429', `${args.join(' ') || 'sin --proyecto'} · ${k}: el 429 se apunta UNA vez, con su ficha`, r.lineas.filter(l => /^429/.test(l)).length === 1 && r.lineas.some(l => l.includes('error too_many_connections · message Too many connections · Retry-After sin cabecera')), r.lineas.filter(l => /^429/.test(l)).join(' | '))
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
// B2-04 (r2): los bordes del tope: 15 s se espera (2 veces: 30 s justos); 10 s, 3 veces (30 s justos)
const r15 = await escenario(O, { falla: { ...CASOS.releeSiempre, ficha: { ...FICHA, retryAfter: 15 } }, args: ['--proyecto', 'rama'] })
const r10 = await escenario(O, { falla: { ...CASOS.releeSiempre, ficha: { ...FICHA, retryAfter: 10 } }, args: ['--proyecto', 'rama'] })
oraculo('R429', 'B2-04: Retry-After 15 s → [15, 15] (el maximo de una espera y 30 s justos cuentan); 10 s → [10, 10, 10]', JSON.stringify(r15.esperas) === '[15000,15000]' && JSON.stringify(r10.esperas) === '[10000,10000,10000]', `${JSON.stringify(r15.esperas)} · ${JSON.stringify(r10.esperas)}`)
const rIl = await escenario(O, { falla: { ...CASOS.releeSiempre, ficha: { ...FICHA, retryAfter: 'ilegible' } }, args: ['--proyecto', 'rama'] })
oraculo('R429', 'B2-03: rama con Retry-After ilegible: no se espera y PARA', rIl.esperas.length === 0 && rIl.codigo === 3)
// B2-05 (r2): 429 en la subida y el cerrojo que no se suelta: el 429 sigue en el log
const rSu = await escenario(O, { falla: CASOS.subeUna, fallosCerrojo: { suelta: () => new Error('red caida') } })
oraculo('R429', 'B2-05: produccion, 429 en la subida y el cerrojo sin soltar: sale la linea «429:» con la ficha', rSu.lineas.filter(l => /^429: error too_many_connections/.test(l)).length === 1 && rSu.lineas.some(l => /sigue puesto/.test(l)), rSu.lineas.slice(-3).join(' | '))
const r7 = await escenario(O, { falla: { ...CASOS.releeSiempre, ficha: { ...FICHA, retryAfter: 0 } }, args: ['--proyecto', 'rama'] })
oraculo('R429', 'rama, Retry-After de 0 s: nunca menos que la tabla (2, 4, 8 s; B1-04, revisor r1)', JSON.stringify(r7.esperas) === '[2000,4000,8000]', JSON.stringify(r7.esperas))
for (const [k, ruta] of [['manifiesto', /\/manifiestos\//], ['puntero', /^v1\/actual\.json$/]]) {
  const rr = await escenario(O, { falla: { op: 'lee', ruta, veces: Infinity }, args: ['--proyecto', 'rama'] })
  const ra = await escenario(O, { falla: { op: 'lee', ruta, veces: Infinity }, args: [] })
  oraculo('R429', `rama, 429 en la lectura del ${k}: no se espera (solo la relectura del trozo; T-01, revisor r1) y las peticiones son las de produccion`, rr.esperas.length === 0 && rr.codigo !== 0 && h(rr.registro) === h(ra.registro), `esperas ${rr.esperas.length}, codigo ${rr.codigo}`)
}

// r3 (revisor r3)
const sinRama = l => sin429(l).filter(x => !/^--proyecto rama:/.test(x))
const rN = await escenario(O, { falla: CASOS.releeNo429, args: ['--proyecto', 'rama'] })
oraculo('R429', 'B3-02: rama, un error que NO es 429 (500) en la relectura: ni espera ni reintento; registro y lineas del ancla', rN.codigo === 3 && rN.esperas.length === 0 && h(rN.registro) === ANCLA.releeNo429[2] && h(sinRama(rN.lineas)) === ANCLA.releeNo429[3], `codigo ${rN.codigo}, esperas ${rN.esperas.length}`)
for (const k of ['punteroSube', 'punteroRelee']) {
  const rr = await escenario(O, { falla: CASOS[k], args: ['--proyecto', 'rama'] })
  oraculo('R429', `B3-01: rama, ${k} (INCIERTO): codigo 3, ninguna espera, el registro del ancla y el 429 apuntado UNA vez con su ficha`, rr.codigo === 3 && rr.esperas.length === 0 && h(rr.registro) === ANCLA[k][2] && rr.lineas.filter(l => /^429/.test(l)).length === 1 && rr.lineas.some(l => /^429: error too_many_connections · message Too many connections · Retry-After sin cabecera$/.test(l)), rr.lineas.filter(l => /^429/.test(l)).join(' | '))
}
// B3-03: el tope es POR TROZO (decision pendiente del CTO si lo quiere por ejecucion); la linea de la rama lo dice
const TROZOS = /^v1\/(EURUSD|GBPUSD)\/2026\/\d\d\/\d\d\.[0-9a-f]{64}\.bin\.br$/
const rT = await escenario(O, { falla: { op: 'lee', ruta: TROZOS, veces: 1, desde: 1 }, args: ['--proyecto', 'rama'] })
oraculo('R429', 'B3-03: rama, 429 una vez en CADA trozo (6): una espera de 2 s por trozo, publica, y la linea dice «por trozo»', rT.codigo === 0 && JSON.stringify(rT.esperas) === JSON.stringify(Array(6).fill(2000)) && rT.lineas.some(l => /^--proyecto rama: .*30 s en total por trozo; despues, PARA$/.test(l)), `codigo ${rT.codigo}, esperas ${JSON.stringify(rT.esperas)}`)

titulo('3 · --proyecto: uso y comprobacion de la URL')
const sinP = await escenario(O, { falla: null, args: ['--proyecto', 'rama'], conProyecto: false })
oraculo('R429', 'si compruebaProyecto falla: codigo 4 y NINGUNA peticion', sinP.codigo === 4 && sinP.registro.length === 0, `codigo ${sinP.codigo}, ${sinP.registro.length} peticiones`)
for (const a of [['--proyecto', 'otro'], ['--proyecto'], ['--proyecto', 'rama', '--proyecto', 'produccion']]) {
  const r = await escenario(O, { falla: null, args: a })
  oraculo('R429', `«${a.join(' ')}»: uso (codigo 4), ninguna peticion`, r.codigo === 4 && r.registro.length === 0, `codigo ${r.codigo}`)
}
const simul = await O.ordenPublica(['--base', '/copia', '--proyecto', 'rama'], {})
oraculo('R429', '--proyecto sin --publica: uso (codigo 4), con la linea que menciona --proyecto', simul.codigo === 4 && simul.lineas.some(l => /\[--proyecto produccion\|rama\]$/.test(l)))
const usoMal = await O.ordenPublica(['--base', '/copia', '--pares', 'XXX'], {})
oraculo('R429', 'B4-03 (r4): sin --proyecto, la linea de uso es la de e15f63d, byte a byte', usoMal.codigo === 4 && usoMal.lineas[0] === 'Uso: node scripts/mercado-v1-publica.mjs --base DIR | --descarga-autorizada | --cache-diario [--pares EURUSD,GBPUSD] [--informe RUTA] [--vigente] [--publica [--anota] [--incremental]]', usoMal.lineas[0])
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
const malos = ['eyJhbGciOiJIUzI1NiJ9 fallo', 'token caducado', 'ruta v1/EURUSD/2026', 'x'.repeat(200), 'clave AbCdEfGhIjKlMnOpQrStUvWxYz0123', 'Tenant epxoxxadclhfnwfuwoyx rate limited', 'Too many requests from 10.0.0.1', 'Too many requests from 2001:db8:85a3::8a2e:370:7334']
oraculo('R429', 'message con token, ruta, demasiado largo o con una tira larga de clave: nunca tal cual', malos.every(m => H.mensajeDe(m).startsWith('(ajeno) ')), malos.map(H.mensajeDe).join(' | '))
oraculo('R429', 'B2-06 (r2): los mensajes tipicos y un codigo de la lista dentro del texto salen tal cual', ['Too many connections', 'API rate limit exceeded', 'Rate limit of 100 requests per 60s exceeded', 'too_many_connections: Too many connections'].every(m => H.mensajeDe(m) === m))
oraculo('R429', 'B2-03 (r2): un Retry-After de 7 cifras o con decimales es ilegible', H.retryAfterDe('1234567') === 'ilegible' && H.retryAfterDe('30.5') === 'ilegible')
oraculo('R429', 'cuerpo no JSON, sin cuerpo y sin Retry-After', /^cuerpo no JSON [0-9a-f]{16}$/.test(H.ficha429({ cuerpo: '<html>' }).error) && H.ficha429({}).error === 'sin cuerpo' && H.ficha429({}).retryAfter === null)
oraculo('R429', 'Retry-After como fecha HTTP: segundos hasta esa fecha', H.retryAfterDe('Wed, 02 Dec 2026 10:00:07 GMT', Date.parse('2026-12-02T10:00:00Z')) === 7)
oraculo('R429', 'la tabla de esperas: 2, 4, 8 s y nada mas; tope total de 30 s; Retry-After ilegible: no se espera (B2-03, r2)', H.esperaRama({}, 1, 0) === 2000 && H.esperaRama({}, 3, 6000) === 8000 && H.esperaRama({}, 4, 0) === null && H.esperaRama({}, 3, 25000) === null && H.esperaRama({ retryAfter: 'ilegible' }, 1, 0) === null)
// r3 (revisor r3)
const malosR3 = ['connect to db-pooler.internal:6543 refused', 'user ramon at host db.example.com', 'key ABCDEFGHIJKLMNO PQRSTUVWXYZ0123', 'secret a1b2c3d4e5f6a7b.c8d9e0f1a2b3c4d', 'mail ramon(at)gmail.com', 'mail ramon@gmail.com', 'password incorrecta', 'ABCDEFGHIJKLMNOTooManyRequestsPQRSTUVWXYZABCD']
oraculo('R429', 'B3-04: host, puerto, direccion, palabra de credencial, clave partida o un codigo pegado entre dos trozos: nunca tal cual', malosR3.every(m => H.mensajeDe(m).startsWith('(ajeno) ')), malosR3.map(H.mensajeDe).join(' | '))
oraculo('R429', 'B4-06 (r4): «HTTP 429 Too Many Requests» sale tal cual; un prefijo con _ y cifras (ghp_abcdef123) no', H.mensajeDe('HTTP 429 Too Many Requests') === 'HTTP 429 Too Many Requests' && H.mensajeDe('ghp_abcdef123 limited').startsWith('(ajeno) ') && H.mensajeDe('see http://x').startsWith('(ajeno) '))
oraculo('R429', 'B3-06: un Retry-After con forma de fecha que no es la HTTP es ilegible', ['2026-12-10', '10 Dec 2026', 'Wed, 2 Dec 2026 10:00:07 GMT'].every(v => H.retryAfterDe(v) === 'ilegible'))
oraculo('R429', 'B3-07: una fecha HTTP ya pasada da 0 s, nunca negativo', H.retryAfterDe('Wed, 02 Dec 2026 10:00:00 GMT', Date.parse('2026-12-02T10:00:05Z')) === 0)
oraculo('R429', 'B3-08: un 429 con el cuerpo vacio es «sin cuerpo», no la huella del vacio', H.ficha429({ cuerpo: '' }).error === 'sin cuerpo')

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
// B4-01 (revisor r4): cuerpos que no son JSON, vacios o que se rompen al leerlos: el registro no puede cambiar el error
// que da storage-js (el mismo mensaje que en e15f63d) y el 429 se sigue reconociendo
const roto = status => () => new Response(new ReadableStream({ start(c) { c.enqueue(new TextEncoder().encode('{"statusCode":"4')); c.error(new Error('cortado')) } }), { status })
for (const [que, resp, estado, es429] of [['500 en HTML', () => new Response('<html>proxy</html>', { status: 500, headers: { 'content-type': 'text/html' } }), 500, false], ['502 sin cuerpo', () => new Response(null, { status: 502 }), 502, false], ['429 sin cuerpo', () => new Response(null, { status: 429 }), 429, true], ['500 cortado a medias', roto(500), 500, false], ['429 cortado a medias', roto(429), 429, true]]) {
  respuestas.push(resp)
  const e = (await corre(() => alm.lee('v1/r.bin.br'))).e
  oraculo('R429', `B4-01: ${que}: «leer …: StorageApiError HTTP ${estado}», como en el ancla${es429 ? ', y con ficha' : ', sin ficha'}`, e?.propio === true && e.message === `leer v1/r.bin.br: StorageApiError HTTP ${estado}` && (es429 ? e.http429 != null : e.http429 === undefined), `${e?.message} ${JSON.stringify(e?.http429)}`)
}
oraculo('R429', 'B4-01: despues, el registro queda vacio', reg.toma() === null && respuestas.length === 0)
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

titulo('6 · el cliente real de dependencias: el registro esta en su fetch (B1-01, r1) y la puerta del proyecto (B2-01, r2)')
// En la tanda, supabase-js es un doble para lo que importa el repo (pruebas/cargador.mjs): por eso el cliente se monta
// aqui con el supabase-js REAL y el MISMO fetch que usa sb() (fetchDelCliente) y el mismo registro (r429)
const fuenteDeps = (await import('fs')).readFileSync(new URL('../scripts/mercado-v1-dependencias.mjs', import.meta.url), 'utf8')
oraculo('R429', 'sb() monta su cliente con fetchDelCliente y el almacen con el registro r429 (lo que se prueba abajo es lo que se usa)', /createClient\(c\.url, c\.key, \{ global: \{ fetch: fetchDelCliente\(/.test(fuenteDeps) && /const almacen = \(\) => almacenDe\(sb, r429\)/.test(fuenteDeps))
const vistas = []
const base6 = async (u, init) => { vistas.push(String(u)); return new Response(JSON.stringify({ statusCode: '429', error: 'too_many_connections', message: 'Too many connections' }), { status: 429, headers: { 'content-type': 'application/json', 'retry-after': '4' } }) }
const cli6 = createClient('https://dddddddddddddddddddd.supabase.co', 'sb_secret_falsa_de_prueba', { global: { fetch: D.fetchDelCliente(base6) }, auth: { persistSession: false, autoRefreshToken: false } })
const e6 = (await corre(() => D.almacenDe(() => cli6, D.r429).lee('v1/EURUSD/2026/03/03.abc.bin.br'))).e
oraculo('R429', 'con el fetch de sb(): un 429 de Storage sale con SU ficha (error, message y Retry-After 4)', e6?.http429?.error === 'too_many_connections' && e6.http429.retryAfter === 4 && vistas.length === 1 && /\/storage\/v1\/object\/mercado\//.test(vistas[0]), `${e6?.message} ${JSON.stringify(e6?.http429)} · ${vistas.length} peticion(es)`)
oraculo('R429', 'fetchDelCliente lleva el plazo de fetchConLimite', Number.isFinite(D.fetchDelCliente(base6).conLimite) && D.fetchDelCliente(base6).conLimite > 0)
// B2-01: la puerta real, con las claves del entorno y lib/mercado/sonda-referencia.json
const REFS = JSON.parse((await import('fs')).readFileSync(new URL('../lib/mercado/sonda-referencia.json', import.meta.url), 'utf8')).refs
const envAntes = { ...process.env }
const conUrl = async (urlSb, p) => {
  process.env.NEXT_PUBLIC_SUPABASE_URL = urlSb; process.env.SUPABASE_SECRET_KEY = 'sb_secret_falsa_de_prueba_0123456789'
  try { await D.dependencias().compruebaProyecto(p); return null } catch (e) { return e?.message ?? String(e) } finally {
    for (const k of Object.keys(process.env)) if (!(k in envAntes)) delete process.env[k]
    Object.assign(process.env, envAntes)
  }
}
const R = r => `https://${r}.supabase.co`
const g = [await conUrl(R(REFS.rama), 'rama'), await conUrl(R(REFS.produccion), 'rama'), await conUrl(R(REFS.produccion), 'produccion'), await conUrl(R(REFS.rama), 'produccion')]
oraculo('R429', 'B2-01: la puerta real: rama con la URL de la rama pasa; rama con la de produccion NO; y al reves', g[0] === null && /no es la del proyecto «rama»/.test(g[1] ?? '') && g[2] === null && /no es la del proyecto «produccion»/.test(g[3] ?? ''), JSON.stringify(g))

fin()
