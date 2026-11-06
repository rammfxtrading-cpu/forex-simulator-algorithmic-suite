/**
 * r4n (orden 1-229, REV-R1/R2 del revisor interno): lib/sim/marco-sesion.js marcoDelPar compara con a donde VA A QUEDAR la fila:
 * la eleccion que aun esta en la cola o, si no hay, lo ultimo confirmado o leido. Codigo real del modulo; escrituras simuladas.
 *   R1 · una eleccion FALLIDA no cuenta como publicada: un cambio de par a ese mismo marco se escribe.
 *   R2 · tras volver a cargar la sesion (la fila la cambio otra pestaña), una eleccion vieja confirmada no tapa lo leido.
 *   y que no escribe de mas: mismo marco que el confirmado, o que el que esta en la cola.
 * Control positivo: la comparacion de b5162f0 (con c.elegido por delante) ve los dos fallos.
 */
import { titulo, ver, oraculo, fin, importa } from './lib.mjs'
const MS = await importa('lib/sim/marco-sesion.js')
const escritor = (fila, fallar = () => false) => { const env = []; return { env, escribe: async t => { env.push(t); if (fallar(t)) return { error: { message: 'x' } }; fila.tf = t; return {} } } }
async function casos(M, nombre, LEIDO_AL_CARGAR = (m, fila) => fila.tf) {
  const r = {}
  { // R1
    let falla1 = true; const m = M(), fila = { tf: 'M15' }, w = escritor(fila, t => t === 'H1' && falla1 && !(falla1 = false))
    m.apuntaPublicado('s', 'M15'); await m.eligeMarco('s', 'M30', w.escribe)   // M30 confirmado
    await m.marcoDelPar('s', 'H1', w.escribe)                                   // GBP H1: falla
    const n = w.env.length; await m.marcoDelPar('s', 'H1', w.escribe)           // AUD H1: tiene que volver a escribir
    r.R1 = { escribe: w.env.length > n, fila: fila.tf }
  }
  { // R2
    const m = M(), fila = { tf: 'M15' }, w = escritor(fila)
    m.apuntaPublicado('s', 'M15'); await m.marcoDelPar('s', 'H1', w.escribe)  // GBP H1 confirmado
    fila.tf = 'M30'; m.apuntaPublicado('s', m.marcoAlCargar('s', 'M30', m.marcaMarco()))   // otra pestaña: M30; se vuelve a cargar
    const n = w.env.length; await m.marcoDelPar('s', 'H1', w.escribe)           // pestaña GBP (H1)
    r.R2 = { escribe: w.env.length > n, fila: fila.tf }
  }
  { // R3 · se vuelve a cargar con una eleccion AUN EN LA COLA que despues falla: lo publicado es lo leido, no la eleccion
    let soltar; const m = M(), fila = { tf: 'M15' }, env = []
    const escribe = t => { env.push(t); if (t === 'H1' && !soltar) return new Promise(r => { soltar = () => r({ error: { message: 'x' } }) }); fila.tf = t; return Promise.resolve({}) }
    m.apuntaPublicado('s', 'M15'); const p = m.eligeMarco('s', 'H1', escribe)          // H1 en vuelo
    m.apuntaPublicado('s', LEIDO_AL_CARGAR(m, fila))                                  // se vuelve a cargar la sesion
    soltar(); await p                                                                   // el H1 falla
    const n = env.length; await m.marcoDelPar('s', 'H1', escribe)                       // pestaña de un par en H1
    r.R3 = { escribe: env.length > n, fila: fila.tf }
  }
  { // sin escrituras de mas
    const m = M(), fila = { tf: 'M15' }, w = escritor(fila)
    m.apuntaPublicado('s', 'M15'); const a = m.marcoDelPar('s', 'M15', w.escribe)
    await m.eligeMarco('s', 'M30', w.escribe); const b = m.marcoDelPar('s', 'M30', w.escribe)
    r.deMas = { escrituras: w.env.length, nulos: a === null && b === null }
  }
  return r
}
titulo('marcoDelPar compara con a donde va a quedar la fila')
const r = await casos(() => MS.creaMarcos(), 'r4n')
oraculo('R4N', 'R1 · tras un marco FALLIDO, otro par en ese marco se escribe (y la fila queda en el)', r.R1.escribe && r.R1.fila === 'H1', JSON.stringify(r.R1))
oraculo('R4N', 'R2 · tras volver a cargar con la fila cambiada por otra pestaña, la pestaña de un par en el marco de la eleccion vieja se escribe', r.R2.escribe && r.R2.fila === 'H1', JSON.stringify(r.R2))
oraculo('R4N', 'R3 · al volver a cargar con una eleccion en la cola que despues falla, la pestaña de un par en ese marco se escribe (lo publicado es lo leido)', r.R3.escribe && r.R3.fila === 'H1', JSON.stringify(r.R3))
oraculo('R4N', 'no escribe de mas: el mismo marco que el leido o que el confirmado, nada', r.deMas.nulos && r.deMas.escrituras === 1, JSON.stringify(r.deMas))
// control positivo: la comparacion de b5162f0
const viejo = () => { const m = MS.creaMarcos(); const est = {}; return { ...m, apuntaPublicado: (s, tf) => { est.pub = tf; m.apuntaPublicado(s, tf) }, marcoDelPar: (s, tf, e) => { const el = m.eleccionMarco(s)?.elegido; if (!tf || tf === (el ?? est.pub ?? null)) return null; return m.eligeMarco(s, tf, e) } } }
const v = await casos(viejo, 'b5162f0')
ver('control positivo: con la comparacion de b5162f0 (c.elegido por delante), R1 y R2 no escriben', !v.R1.escribe && !v.R2.escribe, JSON.stringify(v))
const v3 = await casos(() => MS.creaMarcos(), '8d2cc2b', (m, fila) => m.marcoAlCargar('s', fila.tf, -1))
ver('control positivo: apuntando al cargar la eleccion pendiente (8d2cc2b), R3 no escribe', !v3.R3.escribe, JSON.stringify(v3.R3))
fin()
