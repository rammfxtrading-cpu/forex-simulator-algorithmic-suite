#!/usr/bin/env node
/**
 * MERCADO V1 · LA PUERTA P7 del corte-storage (contrato r5, ronda 4, § 4 P7). Sin red: lee el diario del run y los dos CSV
 * del catalogo (P2 y P6) y da la linea del paso 17 SOLO si todo cuadra.
 *
 *   node scripts/mercado-v1-puerta.mjs <diario.jsonl> <catalogo-inicio.csv> <catalogo-fin.csv>
 *
 * Comprueba:
 *   · el diario: «inicio» de produccion y modo ejecuta; «fin» con SONDA VERDE del MISMO run y codigo 0; ninguna escritura
 *     pendiente ni «en vuelo posible»;
 *   · los OTROS diarios de la misma carpeta: ninguno con algo pendiente; los cerrados POR DECISION se enumeran con su orden;
 *   · las huellas del script, del SQL y de la referencia del diario son las de los ficheros de hoy (P1);
 *   · cada CSV: la condicion del § 1 RECALCULADA desde sus filas crudas (lib/mercado/catalogo-r5.mjs) y su huella;
 *   · las dos huellas de catalogo, identicas; la hora del CSV inicial, anterior al run; la del final, posterior.
 * Codigos: 0 PUERTA VERDE · 2 PARAR · 4 uso.
 */
import fs from 'node:fs'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { filasDeCsv, evalua } from '../lib/mercado/catalogo-r5.mjs'
import { RUTAS, leeDiario, estadoDiario, diarios, motivoDiarioInvalido } from './mercado-v1-crea-bucket.mjs'

const sha = b => createHash('sha256').update(b).digest('hex')

export function puerta([fDiario, fInicio, fFin] = []) {
  const problemas = [], avisos = []
  const lee = (f, que) => { try { return fs.readFileSync(f) } catch { problemas.push(`${que}: no se puede leer`); return null } }
  // el diario
  let ent = null
  try { ent = leeDiario(fDiario) } catch (e) { problemas.push('diario: ' + e.message) }
  if (ent) { const mal = motivoDiarioInvalido(ent, fDiario); if (mal) { problemas.push(`diario invalido: ${mal}`); ent = null } }
  const est = ent ? estadoDiario(ent) : null
  // el ref del run, contra el APROBADO en la referencia (no solo contra si mismo)
  let refAprobado = null; try { refAprobado = JSON.parse(fs.readFileSync(RUTAS.referencia, 'utf8'))?.refs?.produccion ?? null } catch {}
  if (est?.inicio && est.inicio.ref !== refAprobado) problemas.push('el ref del run no es el de produccion aprobado en la referencia')
  const run = est?.inicio?.run
  if (est) {
    if (!est.inicio) problemas.push('diario: sin «inicio»')
    else {
      if (est.inicio.proyecto !== 'produccion') problemas.push(`diario: el run es de «${est.inicio.proyecto}», no de produccion`)
      if (est.inicio.modo !== 'ejecuta') problemas.push(`diario: el run es «${est.inicio.modo}», no --ejecuta`)
      if (est.inicio.script !== sha(fs.readFileSync(RUTAS.script))) problemas.push('la huella del script no es la del run (P1)')
      if (est.inicio.sql !== sha(fs.readFileSync(RUTAS.sql))) problemas.push('la huella del SQL no es la del run (P1)')
      if (est.inicio.referencia !== sha(fs.readFileSync(RUTAS.referencia))) problemas.push('la huella de la referencia no es la del run (P1)')
    }
    if (!est.fin || est.fin.codigo !== 0 || est.fin.veredicto !== `SONDA VERDE ${run}`) problemas.push('diario: sin SONDA VERDE de este run (codigo 0)')
    if (est.pendientes.length) problemas.push(`diario: ${est.pendientes.length} escritura(s) sin cerrar (${est.pendientes.map(e => e.ruta).join(', ')})`)
    if (ent.findLastIndex(x => x.t === 'fin') !== ent.length - 1) problemas.push('diario: hay entradas despues de «fin»')
  }
  // los otros diarios de la carpeta
  if (fDiario && fs.existsSync(fDiario)) {
    for (const f of diarios(path.dirname(fDiario))) {
      if (path.resolve(f) === path.resolve(fDiario)) continue
      let x; try { x = leeDiario(f) } catch { problemas.push(`${path.basename(f)}: ilegible`); continue }
      const mal = motivoDiarioInvalido(x, f)
      if (mal) { problemas.push(`${path.basename(f)}: invalido (${mal})`); continue }
      if (est?.inicio && (x[0].proyecto !== est.inicio.proyecto || x[0].ref !== est.inicio.ref)) continue  // valido y de otro proyecto (la rama)
      const e = estadoDiario(x)
      if (e.pendientes.length) problemas.push(`${path.basename(f)}: ${e.pendientes.length} escritura(s) pendiente(s): --reconcilia`)
      for (const r of e.residuos) avisos.push(`residuo posible registrado: ${r.ruta} (cerrado por decision, orden ${r.orden ?? '¿?'})`)
    }
  }
  // los CSV
  const cat = {}
  for (const [k, f] of [['inicio', fInicio], ['fin', fFin]]) {
    const b = lee(f, `CSV ${k}`)
    if (!b) continue
    try { const e = evalua(filasDeCsv(b.toString('utf8'))); cat[k] = e; for (const p of e.problemas) problemas.push(`CSV ${k}: ${p}`) } catch (e) { problemas.push(`CSV ${k}: ${e.message}`) }
  }
  if (cat.inicio?.huella && cat.fin?.huella && cat.inicio.huella !== cat.fin.huella) problemas.push('las huellas de catalogo de P2 y P6 NO son identicas: se repite desde P2')
  const hIni = est?.inicio?.hora ? new Date(est.inicio.hora) : null, hFin = est?.fin?.hora ? new Date(est.fin.hora) : null
  if (est && (!(hIni > 0) || !(hFin > 0))) problemas.push('diario: «inicio» o «fin» sin hora valida')
  if (cat.inicio?.hora && hIni && !(cat.inicio.hora < hIni)) problemas.push('el CSV inicial no es anterior al run')
  if (cat.fin?.hora && hFin && !(cat.fin.hora > hFin)) problemas.push('el CSV final no es posterior al run')
  return { problemas, avisos, run, huella: cat.inicio?.huella ?? null, diario: fDiario && fs.existsSync(fDiario) ? sha(fs.readFileSync(fDiario)) : null }
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const a = process.argv.slice(2)
  if (a.length !== 3) { console.log('uso: node scripts/mercado-v1-puerta.mjs <diario.jsonl> <catalogo-inicio.csv> <catalogo-fin.csv>'); process.exitCode = 4 }
  else {
    const r = puerta(a)
    for (const x of r.avisos) console.log('AVISO: ' + x)
    if (r.problemas.length) { for (const p of r.problemas) console.log('PARAR: ' + p); console.log('=== PUERTA: PARAR (codigo 2) ==='); process.exitCode = 2 }
    else { console.log(`PUERTA VERDE ${r.run} · catalogo ${r.huella} · diario ${r.diario.slice(0, 12)}`); console.log('=== PUERTA VERDE (codigo 0) ==='); process.exitCode = 0 }
  }
}
