// lib/mercado/orden-v1.mjs — las ORDENES de los scripts del mercado v1 (etapa
// 2; diseño sim-004 p.9), con las dependencias inyectadas para probarlas sin
// red. Los scripts (scripts/mercado-v1-publica.mjs, -verifica.mjs) solo
// construyen las dependencias reales.
//
//   publica  --base DIR | --descarga-autorizada   [--pares A,B] [--informe RUTA]
//            [--vigente] [--publica [--anota]]
//     SIMULACRO POR DEFECTO: sin --publica no escribe en Storage. Sin
//     --vigente ni siquiera lo lee (planifica como primera publicacion); con
//     --vigente lee el puntero con un almacen de SOLO LECTURA.
//     --descarga-autorizada lee los anuales de forex-data (regla del CTO del
//     5-oct: ninguno sin su si); orden 1-193 (P5): la fecha la comprueba
//     lib/mercado/autorizacion.mjs (fuera de ella, o sin ella, codigo 4 sin
//     pedir nada); --base, la copia local.
//     --anota (con --publica): añade al fichero de aceptaciones las
//     publicaciones (entra por commit).
//   ORDEN 1-193 (P3): --cache-diario (tercera fuente: los anuales por la cache
//     de Actions del mercado diario, dentro de su tope; deps.desdeCache) y
//     --incremental (con --publica: SOLO añade dias a lo ya publicado; sin
//     puntero, o un par sin publicar, codigo 3 y nada: la primera publicacion
//     es manual, la Fase 0). Lo usa scripts/mercado-diario.sh v1.
//   ORDEN 1-321 (Fase R, opcion B): --proyecto produccion|rama (solo con
//     --publica). Sin el, o con
//     produccion, el camino de siempre: el primer 429 corta (MD-03). Con
//     rama, la relectura de un trozo espera ante un 429, acotado
//     (lib/mercado/http429.mjs). Antes de nada, deps.compruebaProyecto(p)
//     comprueba SIN PETICIONES que la URL de las claves es la de ese proyecto
//     (lib/mercado/sonda-referencia.json); si no, codigo 4 y nada. Cada 429
//     de Storage en el almacen del bucket mercado se apunta siempre (error,
//     message y Retry-After, saneados); los del cerrojo y los de la lectura de
//     forex-data, no (B4-04, revisor r4; fuera de alcance como B1-05).
//   verifica [--base DIR | --descarga-autorizada] [--pares A,B]
//     SOLO LECTURA. Sin datos con que comparar: «no comprobado» (codigo 3).
// Codigos: 0 bien · 1 incidente o problema · 3 algo sin comprobar o que no se
// pudo hacer · 4 uso.
//
// deps: { leeCopia(base, par), descarga(par), almacen(), cerrojo() (el puerto
//         [descargaHasta: la fecha de lib/mercado/autorizacion.mjs; solo las pruebas la cambian]
//         de public.mercado_cerrojo, lib/mercado/publica-v1.mjs), leeTexto(),
//         escribeTexto(t), escribeInforme(ruta, t), diasAceptadosDe(par), ahora(),
//         id() (opcional: el UUID de la ejecucion; por defecto, randomUUID),
//         compruebaProyecto(p) (1-321: lanza si las claves no son de p),
//         duerme(ms) (1-321: la espera de la rama) }
// BF-02 / E2-04: las dependencias lanzan errores YA SANEADOS (scripts/mercado-
// v1-dependencias.mjs) y los de lib/ son propios (errorPropio). En la FRONTERA
// del log (aqui) todo error pasa por texto(): solo los mensajes propios salen
// tal cual; de uno ajeno, solo «clase codigo».
import { randomUUID } from 'crypto'
import { planificaPar, informe, resumen } from './publicador-v1.mjs'
import { publica, leePuntero, leeManifiesto, CERROJO } from './publica-v1.mjs'
import { verifica } from './verifica-v1.mjs'
import { anota } from './aceptaciones.mjs'
import { texto as textoError } from './errores.mjs'
import { descargaAutorizada } from './autorizacion.mjs'
import { ESPERA_RAMA, describe429 } from './http429.mjs'

export const PARES = ['AUDCAD', 'AUDUSD', 'EURUSD', 'GBPJPY', 'GBPUSD', 'NZDUSD', 'USDCAD', 'USDCHF', 'USDJPY']

// un almacen que solo lee: subir o borrar lanzan
export const soloLectura = a => ({
  lee: r => a.lee(r), lista: p => a.lista(p),
  sube: async () => { throw new Error('solo lectura: no se sube nada') },
  borra: async () => { throw new Error('solo lectura: no se borra nada') },
})

// orden 1-193 (P5): --descarga-autorizada, solo dentro de la fecha del CTO
const autorizacion = deps => descargaAutorizada(deps.ahora(), Object.hasOwn(deps, 'descargaHasta') ? deps.descargaHasta : undefined)

function analiza(args, banderas, conValor) {
  const o = { _: [] }
  for (let i = 0; i < args.length; i++) {
    const a = args[i]
    if (banderas.includes(a)) o[a] = true
    else if (conValor.includes(a) && i + 1 < args.length && !String(args[i + 1]).startsWith('--')) o[a] = args[++i]
    else o._.push(a)
  }
  return o
}
function paresDe(o) {
  if (!o['--pares']) return PARES
  const l = String(o['--pares']).toUpperCase().split(',').filter(Boolean)
  return l.length && l.every(p => PARES.includes(p)) ? l : null
}
async function datosDe(o, deps, par) {
  return o['--base'] ? deps.leeCopia(o['--base'], par) : o['--cache-diario'] ? deps.desdeCache(par) : deps.descarga(par)
}

export async function ordenPublica(args, deps) {
  const lineas = [], log = l => lineas.push(l)
  const o = analiza(args, ['--descarga-autorizada', '--cache-diario', '--vigente', '--publica', '--anota', '--incremental'], ['--base', '--pares', '--informe', '--proyecto'])
  const pares = paresDe(o)
  // B4-03 (revisor r4): la linea de uso de siempre, igual que en e15f63d; la de --proyecto, solo si se pidio --proyecto
  const uso = 'Uso: node scripts/mercado-v1-publica.mjs --base DIR | --descarga-autorizada | --cache-diario [--pares EURUSD,GBPUSD] [--informe RUTA] [--vigente] [--publica [--anota] [--incremental]]'
  const usoProyecto = `${uso} [--proyecto produccion|rama]`
  const fuentes = ['--base', '--descarga-autorizada', '--cache-diario'].filter(f => o[f]).length
  const proyecto = o['--proyecto'] ?? null
  if (o._.length || !pares || fuentes !== 1 || (o['--anota'] && !o['--publica']) || (o['--incremental'] && !o['--publica']) || (proyecto != null && ((proyecto !== 'produccion' && proyecto !== 'rama') || !o['--publica'])) || args.filter(a => a === '--proyecto').length > 1) {
    log(args.includes('--proyecto') ? usoProyecto : uso); log('=== ⚠️ ATENCION: no se ha pedido nada (codigo 4) ==='); return { codigo: 4, lineas }
  }
  if (o['--descarga-autorizada']) { const a = autorizacion(deps); if (!a.ok) { log(a.motivo); log('=== ⚠️ ATENCION: no se ha pedido nada (codigo 4) ==='); return { codigo: 4, lineas } } }
  if (proyecto) { try { await deps.compruebaProyecto(proyecto) } catch (e) { log(`--proyecto ${proyecto}: ${textoError(e)}`); log('=== ⚠️ ATENCION: no se ha pedido nada (codigo 4) ==='); return { codigo: 4, lineas } } }
  const modo = o['--publica'] ? 'PUBLICACION' : 'SIMULACRO (no se escribe nada en Storage)'
  log(`=== MERCADO V1 · ${modo} · ${pares.length} par(es) · ${deps.ahora()} ===`)
  let alm = null
  if (o['--publica']) alm = deps.almacen()
  else if (o['--vigente']) alm = soloLectura(deps.almacen())
  else log('sin --vigente: no se lee Storage; se planifica como primera publicacion')
  try {
    const texto = await deps.leeTexto()
    const puntero = alm ? await leePuntero(alm) : null
    // orden 1-193 (P3): el diario solo AÑADE dias; la primera publicacion (o la de un par nuevo) es manual (Fase 0)
    if (o['--incremental']) {
      const faltan = pares.filter(p => !puntero?.pares?.[p])
      if (!puntero || faltan.length) { log(`--incremental: ${!puntero ? 'no hay puntero publicado (v1/actual.json)' : `sin publicar: ${faltan.join(', ')}`}; la primera publicacion es manual (Fase 0): no se publica nada`); log('=== ⚠️ ATENCION: no terminado (codigo 3) ==='); return { codigo: 3, lineas } }
    }
    const planes = []
    for (const par of pares) {
      let velas
      try { velas = await datosDe(o, deps, par) } catch (e) { log(`${par}: no se pudieron leer los datos (${textoError(e)})`); log('=== ⚠️ ATENCION: datos ilegibles (codigo 3) ==='); return { codigo: 3, lineas } }
      if (o['--cache-diario'] && deps.lineasCache) for (const l of deps.lineasCache(par)) log(`  ${l}`)
      const e = puntero?.pares?.[par]
      const anterior = e ? await leeManifiesto(alm, e.ruta, e.huella) : null
      const p = planificaPar({ par, velas, texto, anterior, diasAceptados: deps.diasAceptadosDe(par) })
      planes.push(p)
      log(resumen(p))
    }
    if (o['--informe']) { await deps.escribeInforme(o['--informe'], informe(planes, { generado: deps.ahora() })); log(`informe: ${o['--informe']}`) }
    const incidentes = planes.filter(p => p.estado === 'incidente')
    if (incidentes.length) { log(`=== ⚠️ INCIDENTE en ${incidentes.map(p => p.par).join(', ')}: no se publica nada (codigo 1) ===`); return { codigo: 1, lineas, planes } }
    if (!o['--publica']) { log('=== ✓ SIMULACRO terminado: nada escrito en Storage (codigo 0) ==='); return { codigo: 0, lineas, planes } }
    const id = deps.id ? deps.id() : randomUUID()
    log(`cerrojo de esta ejecucion: ${CERROJO} con id ${id}`)
    const espera = proyecto === 'rama' ? { politica: ESPERA_RAMA, duerme: deps.duerme } : null
    if (espera) log(`--proyecto rama: ante un 429 en la relectura de un trozo, hasta ${ESPERA_RAMA.intentos} esperas y ${ESPERA_RAMA.totalMs / 1000} s en total por trozo; despues, PARA`)
    let r
    try { r = await publica({ almacen: alm, cerrojo: deps.cerrojo(), planes, dueno: 'mercado-v1-publica', ahora: deps.ahora(), id, espera, apunta: log }) } catch (e) {
      if (!e?.incierto) throw e
      if (e.http429 && !e.http429Apuntado) log(`429: ${describe429(e.http429)}`)
      // E2-02: el puntero quedo sin confirmar; el cerrojo se conserva. Lo que hay
      // que anotar si al mirarlo el puntero resulta ser el nuevo:
      log(`error: ${textoError(e)}`)
      const pubs = planes.map(p => p.publicacion).filter(Boolean)
      log(`puntero esperado: ${JSON.stringify(e.puntero)}`)
      if (pubs.length) { log(`publicaciones a anotar en lib/mercado/huecos-aceptados.jsonl (por commit) SOLO si el puntero es el esperado:`); for (const reg of pubs) log(JSON.stringify(reg)) }
      else log('no hay publicaciones que anotar (ningun hueco aceptado nuevo)')
      log(`=== ⚠️ ATENCION: INCIERTO: reconciliar antes de nada (codigo 3) ===`)
      return { codigo: 3, lineas, planes, incierto: true }
    }
    if (r.estado === 'nada') { log('=== ✓ nada nuevo que publicar (codigo 0) ==='); return { codigo: 0, lineas, planes } }
    for (const x of r.pares) log(`publicado ${x.par} ${x.version} (${x.nuevos} trozos nuevos) ${x.huella}`)
    const pubs = planes.map(p => p.publicacion).filter(Boolean)
    if (o['--anota'] && pubs.length) {
      let t = texto
      for (const reg of pubs) t = anota(t, reg)
      await deps.escribeTexto(t)
      log(`anotadas ${pubs.length} publicacion(es) en lib/mercado/huecos-aceptados.jsonl: entran por commit`)
    } else if (pubs.length) log(`hay ${pubs.length} publicacion(es) sin anotar: repetir con --anota no vuelve a publicar; o añadirlas a mano por commit`)
    if (r.cerrojoSuelto === false) {
      log(`el cerrojo ${CERROJO} (id ${id}) no se pudo soltar: comprobar con node scripts/mercado-v1-liberar-cerrojo.mjs y liberarlo`)
      log('=== ⚠️ ATENCION: PUBLICADO, pero con el cerrojo puesto (codigo 3) ===')
      return { codigo: 3, lineas, planes }
    }
    log('=== ✓ PUBLICADO (codigo 0) ===')
    return { codigo: 0, lineas, planes }
  } catch (e) {
    const m = textoError(e), codigo = e?.propio && /^incidente/.test(m) ? 1 : 3
    if (e?.http429 && !e.http429Apuntado) log(`429: ${describe429(e.http429)}`)
    log(`error: ${m}`)
    log(`=== ⚠️ ATENCION: no terminado (codigo ${codigo}) ===`)
    return { codigo, lineas }
  }
}

export async function ordenVerifica(args, deps) {
  const lineas = [], log = l => lineas.push(l)
  const o = analiza(args, ['--descarga-autorizada'], ['--base', '--pares'])
  const pares = paresDe(o)
  if (o._.length || !pares || (o['--base'] && o['--descarga-autorizada'])) {
    log('Uso: node scripts/mercado-v1-verifica.mjs [--base DIR | --descarga-autorizada] [--pares EURUSD,GBPUSD]')
    log('=== ⚠️ ATENCION: no se ha pedido nada (codigo 4) ==='); return { codigo: 4, lineas }
  }
  if (o['--descarga-autorizada']) { const a = autorizacion(deps); if (!a.ok) { log(a.motivo); log('=== ⚠️ ATENCION: no se ha pedido nada (codigo 4) ==='); return { codigo: 4, lineas } } }
  log(`=== MERCADO V1 · VERIFICACION (solo lectura) · ${deps.ahora()} ===`)
  try {
    const alm = soloLectura(deps.almacen())
    const texto = await deps.leeTexto()
    const conDatos = o['--base'] || o['--descarga-autorizada']
    const r = await verifica({
      almacen: alm, texto,
      velasDe: async par => (!pares.includes(par) || !conDatos ? null : datosDe(o, deps, par)),
      diasAceptadosDe: deps.diasAceptadosDe,
    })
    for (const [par, x] of Object.entries(r.pares)) log(`${par}: ${x.version}, cadena de ${x.cadena}, ${x.dias} dias, ${x.bytes} bytes`)
    log(`bytes de los trozos vigentes: ${r.bytes}`)
    for (const p of r.problemas) log(`✗ ${p}`)
    for (const a of r.avisos) log(`⚠️ ${a}`)
    const codigo = r.problemas.length ? 1 : r.avisos.length ? 3 : 0
    log(codigo === 0 ? '=== ✓ TODO OK (codigo 0) ===' : `=== ⚠️ ATENCION: ${codigo === 1 ? 'hay problemas' : 'algo no se pudo comprobar'} (codigo ${codigo}) ===`)
    return { codigo, lineas }
  } catch (e) {
    log(`error: ${textoError(e)}`); log('=== ⚠️ ATENCION: no se pudo verificar (codigo 3) ==='); return { codigo: 3, lineas }
  }
}
