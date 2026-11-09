/**
 * PSIMM14-01 (Astra, 9-nov; orden 1-235): una lectura valida ADOPTADA retira la intencion fallida anterior a ella. Codigo real de
 * lib/sim/marco-sesion.js, escrituras simuladas; es el escenario de Astra (propia-p14-marco.mjs / propia-p14-v1.mjs) sin Chrome,
 * con el mismo orden de llamadas que la carga (_SessionInner: marcoAlCargar y despues apuntaPublicado) y la barrera del paso de fase.
 *   A · fila H1; la pestaña elige M30 y falla; otra pestaña confirma H4; se vuelve a cargar (lectura H4): se ve H4.
 *       ORACULOS: la barrera (aseguraMarco) NO vuelve a escribir M30 y dice «guardado» (la hija hereda la fila: H4);
 *       un segundo retorno (otra carga, fila H4) sigue enseñando H4.
 *   B · fallo del reintento de fase con la eleccion de despues: tras adoptar H4, el alumno elige M5 y falla; la barrera la
 *       reintenta (ultima intencion, hecha DESPUES de la lectura) y, si vuelve a fallar, no deja avanzar.
 * CONTROLES (las protecciones que siguen): una fallida con la fila SIN CAMBIOS sigue mandando y la barrera la vuelve a escribir
 * (CM11/CM30); una fallida hecha DESPUES de pedir la lectura sobrevive a esa lectura; una eleccion pendiente sigue mandando.
 * Contra e2cfc4f: A sale en ROJO (la barrera escribe M30; el segundo retorno pinta M30).
 */
import { titulo, ver, oraculo, fin, importa } from './lib.mjs'
const { creaMarcos } = await importa('lib/sim/marco-sesion.js')
const escritor = (fila, fallar = () => false) => { const env = []; return { env, escribe: async t => { env.push(t); if (fallar(t)) return { error: { message: 'x' } }; fila.tf = t; return {} } } }
const carga = (m, sid, fila) => { const marca = m.marcaMarco(); const tf = m.marcoAlCargar(sid, fila.tf, marca); m.apuntaPublicado(sid, fila.tf, marca); return tf }

titulo('A · fallida M30, la fila pasa a H4 desde otra pestaña, se vuelve a cargar')
{
  const m = creaMarcos(), fila = { tf: 'H1' }
  ver('control: carga inicial H1', carga(m, 's', fila) === 'H1')
  const w = escritor(fila, t => t === 'M30')
  await m.eligeMarco('s', 'M30', w.escribe)
  ver('control: M30 fallo y la fila sigue en H1', m.eleccionMarco('s')?.estado === 'fallido' && fila.tf === 'H1')
  fila.tf = 'H4'   // otra pestaña confirma H4
  const vista1 = carga(m, 's', fila)
  ver('control: primer retorno, se ve H4 (lo adoptado)', vista1 === 'H4', vista1)
  const n = w.env.length
  const ok = await m.aseguraMarco('s', w.escribe)
  oraculo('PSIMM14', 'A: la barrera del paso de fase NO vuelve a escribir M30 y da el marco por guardado; la fila (la hija) queda en H4',
    ok === true && w.env.length === n && fila.tf === 'H4', JSON.stringify({ ok, escrituras: w.env.slice(n), fila: fila.tf }))
  const vista2 = carga(m, 's', fila)
  oraculo('PSIMM14', 'A: un segundo retorno (fila H4) sigue enseñando H4, no M30', vista2 === 'H4', vista2)
}

titulo('B · tras adoptar H4, una eleccion de DESPUES que falla')
{
  const m = creaMarcos(), fila = { tf: 'H1' }
  carga(m, 's', fila)
  await m.eligeMarco('s', 'M30', escritor(fila, () => true).escribe)
  fila.tf = 'H4'; carga(m, 's', fila)
  let fallar = true
  const w = escritor(fila, t => t === 'M5' && fallar)
  await m.eligeMarco('s', 'M5', w.escribe)
  const n = w.env.length
  const no = await m.aseguraMarco('s', w.escribe)
  oraculo('PSIMM14', 'B: la barrera reintenta la eleccion de despues (M5) y, si vuelve a fallar, no deja avanzar (false)', no === false && JSON.stringify(w.env.slice(n)) === '["M5"]', JSON.stringify({ no, env: w.env.slice(n) }))
  fallar = false
  const si = await m.aseguraMarco('s', w.escribe)
  oraculo('PSIMM14', 'B: con la escritura de vuelta, la barrera escribe M5 y deja avanzar', si === true && fila.tf === 'M5', JSON.stringify({ si, fila: fila.tf }))
}

titulo('C · (revisor 1-235) fallida M30 en el par A; el alumno pasa al par B, que esta en el marco de la fila (H1)')
{
  const m = creaMarcos(), fila = { tf: 'H1' }
  carga(m, 's', fila)
  const w = escritor(fila, t => t === 'M30')
  await m.eligeMarco('s', 'M30', w.escribe)
  const n0 = w.env.length
  await m.marcoDelPar('s', 'H1', w.escribe)   // par B en H1: se ve H1
  const n1 = w.env.length
  const ok = await m.aseguraMarco('s', escritor(fila).escribe)
  oraculo('PSIMM14', 'C: el cambio de par no escribe y la barrera tampoco: la hija hereda H1, el marco que se ve', n1 === n0 && ok === true && fila.tf === 'H1', JSON.stringify({ escribePar: n1 - n0, ok, fila: fila.tf }))
}

titulo('Controles: lo que tiene que seguir protegido')
{
  const m = creaMarcos(), fila = { tf: 'H1' }
  carga(m, 's', fila)
  let fallar = true
  const w = escritor(fila, t => t === 'M30' && fallar)
  await m.eligeMarco('s', 'M30', w.escribe)
  const v = carga(m, 's', fila)   // la fila SIN CAMBIOS (H1)
  fallar = false
  const ok = await m.aseguraMarco('s', w.escribe)
  oraculo('PSIMM14', 'control CM11/CM30: fallida con la fila sin cambios: se sigue viendo M30 y la barrera la escribe', v === 'M30' && ok === true && fila.tf === 'M30', JSON.stringify({ v, ok, fila: fila.tf }))
}
{
  const m = creaMarcos(), fila = { tf: 'H1' }
  carga(m, 's', fila)
  const marca = m.marcaMarco()   // se pide la lectura...
  await m.eligeMarco('s', 'M30', escritor(fila, () => true).escribe)   // ...y DESPUES el alumno elige M30, que falla
  fila.tf = 'H4'
  const v = m.marcoAlCargar('s', fila.tf, marca); m.apuntaPublicado('s', fila.tf, marca)
  oraculo('PSIMM14', 'regla (1-235): una fallida hecha DESPUES de pedir la lectura sobrevive a esa lectura (se ve M30)', v === 'M30' && m.eleccionMarco('s')?.estado === 'fallido', v)
}
{
  const m = creaMarcos(), fila = { tf: 'H1' }
  carga(m, 's', fila)
  let soltar; const escribe = t => new Promise(r => { soltar = () => { fila.tf = t; r({}) } })
  const p = m.eligeMarco('s', 'M30', escribe)
  fila.tf = 'H4'
  const v = carga(m, 's', fila)
  soltar(); await p
  oraculo('PSIMM14', 'control: una eleccion PENDIENTE (en la cola) sigue mandando sobre la lectura', v === 'M30' && fila.tf === 'M30', JSON.stringify({ v, fila: fila.tf }))
}
fin()
