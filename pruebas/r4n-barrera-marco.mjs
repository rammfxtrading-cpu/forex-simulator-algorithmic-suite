/**
 * r4n (orden 1-229, contrato del marco v0 de Astra: R4 y R8, casos CM05/CM06/CM11/CM30): lib/sim/marco-sesion.js
 *   aseguraMarco · la barrera del paso de fase: espera la cola del marco y, si la ultima eleccion FALLO, la vuelve a escribir
 *                  (la ultima intencion); true solo si queda confirmada (o no hay eleccion en esta pestaña)
 *   marcoAlCargar · una eleccion FALLIDA (sin confirmar) sigue mandando sobre la fila ANTERIOR al volver a cargar la sesion,
 *                   pero no sobre una mas nueva de otra pestaña (B6, REV-R5), ni la tapa una lectura vieja (B7, REV-R4)
 * Codigo real del modulo; escrituras simuladas. Control positivo: la barrera de c3fd040/f3158ab (no mira el marco) y el
 * marcoAlCargar de f3158ab (lo fallido cede a la fila) fallan los mismos casos.
 */
import { titulo, ver, oraculo, fin, importa } from './lib.mjs'
const MS = await importa('lib/sim/marco-sesion.js')
const escritor = (fila, fallar = () => false) => { const env = []; return { env, escribe: async t => { env.push(t); if (fallar(t)) return { error: { message: 'x' } }; fila.tf = t; return {} } } }
async function casos(M) {
  const r = {}
  { // B1 · M30 falla; la red vuelve; la barrera lo reescribe
    let cae = true; const m = M(), fila = { tf: 'H1' }, w = escritor(fila, () => cae)
    await m.eligeMarco('s', 'M30', w.escribe); cae = false
    r.B1 = { ok: await m.aseguraMarco('s', w.escribe), fila: fila.tf, env: w.env.join(',') }
  }
  { // B2 · M30 sigue fallando: la barrera dice que no
    const m = M(), fila = { tf: 'H1' }, w = escritor(fila, () => true)
    await m.eligeMarco('s', 'M30', w.escribe)
    r.B2 = { ok: await m.aseguraMarco('s', w.escribe), fila: fila.tf }
  }
  { // B3 · M30 en vuelo: la barrera lo espera; H4 elegido durante la espera tambien
    let soltar; const m = M(), fila = { tf: 'H1' }
    const escribe = t => { if (t === 'M30' && !soltar) return new Promise(res => { soltar = () => { fila.tf = t; res({}) } }); fila.tf = t; return Promise.resolve({}) }
    m.eligeMarco('s', 'M30', escribe); const b = m.aseguraMarco('s', escribe); m.eligeMarco('s', 'H4', escribe); soltar()
    r.B3 = { ok: await b, fila: fila.tf }
  }
  { // B4 · sin eleccion en esta pestaña: nada que escribir
    const m = M(), fila = { tf: 'H1' }, w = escritor(fila)
    r.B4 = { ok: await m.aseguraMarco('s', w.escribe), env: w.env.length }
  }
  { // B5 · al volver a cargar con M30 fallido, se enseña M30 (no la fila H1)
    const m = M(), fila = { tf: 'H1' }, w = escritor(fila, () => true)
    await m.eligeMarco('s', 'M30', w.escribe)
    r.B5 = { visto: m.marcoAlCargar('s', 'H1', m.marcaMarco()) }
  }
  { // B6 · (REV-R5) H1 falla; OTRA pestaña guarda M30; se vuelve a cargar: manda la fila nueva (M30), no el H1 fallido viejo
    const m = M(), fila = { tf: 'M15' }, w = escritor(fila, () => true)
    m.apuntaPublicado('s', 'M15', m.marcaMarco()); await m.eligeMarco('s', 'H1', w.escribe)
    fila.tf = 'M30'; const marca = m.marcaMarco()
    r.B6 = { visto: m.marcoAlCargar('s', fila.tf, marca) }
  }
  { // B7 · (REV-R4) H1 confirma, M30 falla, y llega una lectura VIEJA (pedida antes del H1) con M15: se ve M30 (la barrera lo reescribe)
    let soltar; const m = M(), fila = { tf: 'M15' }
    const escribe = t => { if (t === 'H1') return new Promise(res => { soltar = () => { fila.tf = t; res({}) } }); return Promise.resolve({ error: { message: 'x' } }) }
    m.apuntaPublicado('s', 'M15', m.marcaMarco()); const p1 = m.eligeMarco('s', 'H1', escribe); const marca = m.marcaMarco(); m.eligeMarco('s', 'M30', escribe)
    soltar(); await p1
    const visto = m.marcoAlCargar('s', 'M15', marca); m.apuntaPublicado('s', 'M15', marca)
    r.B7 = { visto, fila: fila.tf, eleccion: m.eleccionMarco('s') }
  }
  return r
}
titulo('la barrera del paso de fase guarda el marco; lo fallido manda al cargar')
const r = await casos(() => MS.creaMarcos())
oraculo('R4N', 'B1 · M30 fallido y la red vuelve: la barrera lo reescribe y deja pasar (fila M30)', r.B1.ok === true && r.B1.fila === 'M30' && r.B1.env === 'M30,M30', JSON.stringify(r.B1))
oraculo('R4N', 'B2 · M30 sigue fallando: la barrera no deja pasar', r.B2.ok === false && r.B2.fila === 'H1', JSON.stringify(r.B2))
oraculo('R4N', 'B3 · M30 en vuelo y H4 elegido durante la espera: la barrera espera a los dos (fila H4)', r.B3.ok === true && r.B3.fila === 'H4', JSON.stringify(r.B3))
oraculo('R4N', 'B4 · sin eleccion: deja pasar sin escribir', r.B4.ok === true && r.B4.env === 0, JSON.stringify(r.B4))
oraculo('R4N', 'B5 · al cargar con M30 fallido se enseña M30', r.B5.visto === 'M30', JSON.stringify(r.B5))
oraculo('R4N', 'B6 · (REV-R5) tras un marco fallido, una fila MAS NUEVA de otra pestaña manda al cargar', r.B6.visto === 'M30', JSON.stringify(r.B6))
oraculo('R4N', 'B7 · (REV-R4) una lectura VIEJA (anterior a la ultima confirmacion) no tapa el marco fallido elegido despues', r.B7.visto === 'M30' && r.B7.eleccion?.estado === 'fallido', JSON.stringify(r.B7))
const d9 = () => { const m = MS.creaMarcos(); return { ...m, marcoAlCargar: (s, leido, marca) => { const e = m.eleccionMarco(s); return e?.estado === 'fallido' ? e.elegido : m.marcoAlCargar(s, leido, marca) } } }
const v9 = await casos(d9)
ver('control positivo: con el marcoAlCargar de d9f267f (lo fallido manda siempre), B6 ve el H1 viejo', v9.B6.visto === 'H1', JSON.stringify(v9.B6))
// control positivo: sin barrera del marco (c3fd040/f3158ab) y con lo fallido cediendo a la fila al cargar (f3158ab)
const sin = () => { const m = MS.creaMarcos(); return { ...m, aseguraMarco: async () => true, marcoAlCargar: (s, leido, marca) => { const e = m.eleccionMarco(s); return e?.estado === 'fallido' ? leido : m.marcoAlCargar(s, leido, marca) } } }
const v = await casos(sin)
ver('control positivo: sin la barrera ni lo fallido al cargar (f3158ab), B1, B2 y B5 fallan', v.B1.fila === 'H1' && v.B2.ok === true && v.B5.visto === 'H1', JSON.stringify(v))
fin()
