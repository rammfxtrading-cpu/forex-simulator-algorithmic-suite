/**
 * CARRERAS GENERATIVAS DE LOS DIBUJOS (orden 1-204 del CTO, r4l). Semilla fija, 500 secuencias. Codigo REAL: el cuerpo de
 * escribeDibujos de components/_SessionInner.js y lib/sim/cola-dibujos.js (cola por sesion y par, version conocida, lecturas
 * viejas descartadas, concurrencia optimista sobre updated_at con fusion a tres vias). La base es un doble con la semantica de
 * PostgREST que importa aqui: UPDATE … WHERE session_id, pair, updated_at = esperado (filas afectadas), INSERT con la clave unica
 * (23505) y SELECT de la fila. Cada peticion tiene un retraso aleatorio ANTES de llegar a la base (alli se aplica, atomica) y
 * otro DESPUES (la respuesta): asi salen lecturas lentas, respuestas tardias y escrituras que se cruzan.
 * En cada secuencia: dos PESTAÑAS (cada una con su propio estado del modulo, como dos pestañas del navegador), dos sesiones A y
 * B (mismo par), paginas que se montan y desmontan (navegacion A → B → A, recargas: la pagina nueva lee la fila con retraso y
 * parte de lo que le da lecturaDibujos) y el alumno que, en la pagina montada, crea dibujos, cambia los suyos y borra los suyos;
 * cada cambio pide un guardado (pideGuardadoDibujos), y al desmontar se pide el de salida.
 * INVARIANTE (al terminar todo): en la base, la fila de CADA sesion tiene exactamente los dibujos que el alumno dejo en ESA
 * sesion (los creados menos los borrados) con su ULTIMA version; ningun dibujo de una sesion en la otra. Cada dibujo lo toca
 * solo la pestaña que lo creo (asi el resultado esperado esta definido sin ambiguedad entre pestañas).
 * Sin red, sin Chrome, sin PostgreSQL. Codigo 0 = las 500 cumplen el invariante.
 */
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { titulo, ver, oraculo, fin, REPO } from './lib.mjs'

const SECUENCIAS = 500, SEMILLA = 20261103
// generador con semilla (mulberry32)
const azar = semilla => () => { semilla |= 0; semilla = (semilla + 0x6D2B79F5) | 0; let t = Math.imul(semilla ^ (semilla >>> 15), 1 | semilla); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
// RELOJ VIRTUAL determinista: cada espera entra en una cola por (tiempo, orden de llegada); el conductor las suelta de una en una
// y deja correr las microtareas entre medias. Asi la semilla fija el orden de TODO (una secuencia se repite igual con SOLO=n)
let ahoraV = 0, ordenV = 0
const colaV = []
const espera = ms => new Promise(r => { colaV.push({ t: ahoraV + ms, o: ordenV++, r }); colaV.sort((a, b) => a.t - b.t || a.o - b.o) })
const microtareas = async () => { for (let k = 0; k < 50; k++) await Promise.resolve() }
async function conduce(promesa) {
  let hecho = false, valor, fallo
  promesa.then(v => { hecho = true; valor = v }, e => { hecho = true; fallo = e })
  for (let pasos = 0; !hecho && pasos < 2e6; pasos++) {
    await microtareas()
    if (hecho) break
    const sig = colaV.shift(); if (!sig) { await microtareas(); if (!hecho && !colaV.length) throw new Error('el reloj virtual se ha quedado sin esperas y la secuencia no termina'); continue }
    ahoraV = sig.t; sig.r()
  }
  if (fallo) throw fallo
  return valor
}

const src = readFileSync(path.join(REPO, 'components/_SessionInner.js'), 'utf8')
const i = src.indexOf('  const escribeDibujos = '), j = src.indexOf('  const saveSessionDrawings =', i)
ver('control: el cuerpo de escribeDibujos esta en _SessionInner.js y usa la version (r4l)', i > 0 && j > i && /versionDibujos\(/.test(src.slice(i, j)))
const CUERPO = src.slice(i, j)
// un estado del modulo por pestaña: se importa con otra URL y con el estado global apartado
async function moduloDePestana(n) {
  const guardado = globalThis.__simColaDibujos; delete globalThis.__simColaDibujos
  const m = await import(pathToFileURL(path.join(REPO, 'lib/sim/cola-dibujos.js')).href + `?pestana=${n}`)
  delete globalThis.__simColaDibujos; if (guardado) globalThis.__simColaDibujos = guardado
  return m
}

// la base (doble) con retrasos
const est = { escrituras: 0, conflictos: 0, choques23505: 0, lecturas: 0 }
function base(r) {
  const filas = new Map()          // `${sid}|${pair}` → { data, updated_at }
  let reloj = Date.parse('2026-11-03T08:00:00.000Z')
  const viaje = () => espera(Math.floor(r() * 4))
  const consulta = (tabla) => {
    const q = { op: 'select', filtros: {}, cuerpo: null,
      select() { return q }, maybeSingle() { return q }, order() { return q }, limit() { return q }, setHeader() { return q },
      update(c) { q.op = 'update'; q.cuerpo = c; return q }, insert(c) { q.op = 'insert'; q.cuerpo = c; return q },
      eq(k, v) { q.filtros[k] = v; return q },
      then(ok, ko) {
        return (async () => {
          await viaje()
          // en la base, atomico
          let res
          if (q.op === 'select') { est.lecturas++; const f = filas.get(`${q.filtros.session_id}|${q.filtros.pair}`); res = { data: f ? { ...f } : null, error: null } }
          else if (q.op === 'insert') {
            const k = `${q.cuerpo.session_id}|${q.cuerpo.pair}`
            est.escrituras++
            if (filas.has(k)) { est.choques23505++; res = { data: null, error: { code: '23505', message: 'duplicate key' } } }
            else { reloj += 1; const f = { data: q.cuerpo.data, updated_at: new Date(reloj).toISOString() }; filas.set(k, f); res = { data: [{ session_id: q.cuerpo.session_id, updated_at: f.updated_at }], error: null } }
          } else {
            const k = `${q.filtros.session_id}|${q.filtros.pair}`, f = filas.get(k)
            est.escrituras++
            if (!f || ('updated_at' in q.filtros && f.updated_at !== q.filtros.updated_at)) { est.conflictos++; res = { data: [], error: null } }
            else { reloj += 1; f.data = q.cuerpo.data; f.updated_at = new Date(reloj).toISOString(); res = { data: [{ session_id: q.filtros.session_id, updated_at: f.updated_at }], error: null } }
          }
          await viaje()
          return res
        })().then(ok, ko)
      } }
    return q
  }
  return { supabase: { from: consulta }, filas }
}

const escena = herramientas => JSON.stringify({ v: JSON.stringify(herramientas), c: '[]' })
const idsDe = data => { try { return JSON.parse(JSON.parse(data).v).map(t => `${t.id}@${t.rev}`).sort() } catch { return ['(ilegible)'] } }

async function secuencia(n, { mutante = false } = {}) {
  const r = azar(SEMILLA + n), B = base(r), avisos = [], traza = []
  const pestanas = []
  for (const p of [1, 2]) {
    const M = await moduloDePestana(`${n}-${p}`)
    const escribe = new Function('supabase', 'avisa', 'escribeFirmada', 'resuelveSesion', 'versionDibujos', 'confirmaDibujos', 'marcaAusenteDibujos', 'fusionaEscenas', CUERPO + ';return escribeDibujos')(
      B.supabase, x => avisos.push(x), async (sid, haz) => await haz(), async () => ({ motor_version: 0 }), M.versionDibujos, M.confirmaDibujos, M.marcaAusenteDibujos, mutante ? ((b, l) => l) : M.fusionaEscenas)
    pestanas.push({ p, M, escribe, pagina: null, vuelos: [] })
  }
  const esperado = { A: new Map(), B: new Map() }     // id → rev (lo que el alumno dejo en cada sesion)
  let contador = 0
  const pide = (t, sid, herr, pag) => { const combined = escena(herr), base = pag.base; pag.base = combined; traza.push(`P${t.p} pide ${sid} ${herr.map(h => h.id + '@' + h.rev).join(',')}`); t.vuelos.push(t.M.pideGuardadoDibujos(`${sid}|EURUSD`, { uid: 'u', sid, pair: 'EURUSD', combined, base }, t.escribe)) }
  const monta = async (t, sid) => {
    const pag = { sid, herr: null, lista: false }
    t.pagina = pag
    const fila = await B.supabase.from('session_drawings').select('data,updated_at').eq('session_id', sid).eq('pair', 'EURUSD').maybeSingle()
    if (t.pagina !== pag) return            // se fue antes de cargar
    const txt = t.M.lecturaDibujos(`${sid}|EURUSD`, fila.data)
    try { pag.herr = txt ? JSON.parse(JSON.parse(txt).v) : [] } catch { pag.herr = [] }
    pag.base = txt ?? undefined   // como la pagina: la escena cargada es la base del siguiente guardado
    pag.lista = true; traza.push(`P${t.p} monta ${sid} lee ${fila.data ? idsDe(fila.data.data) : '-'} usa ${pag.herr.map(h => h.id + '@' + h.rev).join(',')}`)
  }
  const desmonta = t => { const pag = t.pagina; t.pagina = null; if (pag?.lista) pide(t, pag.sid, pag.herr, pag) }
  const cargas = []
  for (const t of pestanas) cargas.push(monta(t, r() < 0.5 ? 'A' : 'B'))
  for (let paso = 0; paso < 24; paso++) {
    const t = pestanas[Math.floor(r() * 2)], x = r()
    if (x < 0.18) { desmonta(t); cargas.push(monta(t, r() < 0.5 ? 'A' : 'B')) }          // navegar o recargar (A→B, B→A, A→A)
    else if (t.pagina?.lista) {
      const pag = t.pagina, mias = pag.herr.filter(h => h.de === t.p)
      if (x < 0.62 || !mias.length) { const h = { id: `t${t.p}-${++contador}`, de: t.p, rev: 1 }; pag.herr = [...pag.herr, h]; esperado[pag.sid].set(h.id, 1) }
      else if (x < 0.82) { const h = mias[Math.floor(r() * mias.length)]; const nuevo = { ...h, rev: h.rev + 1 }; pag.herr = pag.herr.map(z => z.id === h.id ? nuevo : z); esperado[pag.sid].set(h.id, nuevo.rev) }
      else { const h = mias[Math.floor(r() * mias.length)]; pag.herr = pag.herr.filter(z => z.id !== h.id); esperado[pag.sid].delete(h.id) }
      pide(t, pag.sid, pag.herr, pag)
    }
    await espera(Math.floor(r() * 3))
  }
  for (const t of pestanas) desmonta(t)
  await Promise.all(cargas)
  for (let k = 0; k < 20; k++) { await Promise.all(pestanas.flatMap(t => t.vuelos)); await espera(5) }
  const fallos = []
  for (const sid of ['A', 'B']) {
    const quiere = [...esperado[sid]].map(([id, rev]) => `${id}@${rev}`).sort()
    const hay = B.filas.has(`${sid}|EURUSD`) ? idsDe(B.filas.get(`${sid}|EURUSD`).data) : []
    if (JSON.stringify(quiere) !== JSON.stringify(hay)) fallos.push({ sid, quiere, hay })
  }
  if (process.env.SOLO != null) console.log('DEPURA', JSON.stringify({ avisos, fallos, traza }, null, 1).slice(0, 6000))
  return { fallos, avisos }
}

titulo(`dibujos: ${SECUENCIAS} secuencias con semilla ${SEMILLA} (dos pestañas, A/B/A, lecturas lentas, colas, recargas)`)
let malas = 0, primera = null, conAvisos = 0
const SOLO = process.env.SOLO != null ? Number(process.env.SOLO) : null
for (let n = SOLO ?? 0; n < (SOLO != null ? SOLO + 1 : SECUENCIAS); n++) {
  const { fallos, avisos } = await conduce(secuencia(n))
  if (fallos.length) { malas++; primera ??= { n, fallos } }
  if (avisos.length) conAvisos++
}
console.log(`  (medido) secuencias con aviso de guardado: ${conAvisos} · en la base: ${est.escrituras} escrituras, ${est.conflictos} con 0 filas por el updated_at esperado, ${est.choques23505} INSERT con 23505, ${est.lecturas} lecturas`)
ver('control: la prueba ejercita las carreras (hay escrituras que fallan por el updated_at esperado y relecturas)', est.conflictos > 50 && est.lecturas > est.conflictos, JSON.stringify(est))
// control positivo: el mismo generador con la fusion desactivada (gana siempre lo local) TIENE que encontrar perdidas
let malasMutante = 0
if (SOLO == null) for (let n = 0; n < 100; n++) { const { fallos } = await conduce(secuencia(n, { mutante: true })); if (fallos.length) malasMutante++ }
ver('control positivo: con la fusion desactivada (gana lo local), el invariante falla en alguna de 100 secuencias', SOLO != null || malasMutante > 0, `${malasMutante} de 100`)
oraculo('CG', `invariante en las ${SECUENCIAS}: cada sesion guarda exactamente lo que el alumno dejo en ella (ultima version de cada dibujo, nada de la otra)`, malas === 0, malas ? `${malas} mal; la primera: ${JSON.stringify(primera).slice(0, 600)}` : '')
oraculo('CG', 'ningun guardado acaba en aviso (sin errores de la base, todo converge)', conAvisos === 0, String(conAvisos))
fin()
