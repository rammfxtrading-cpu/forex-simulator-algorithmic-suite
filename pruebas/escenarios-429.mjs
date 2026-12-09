// LOS ESCENARIOS DEL 429 (orden 1-321, opcion B), para pruebas/mercado-v1-429.mjs. No es una prueba: recibe el modulo de
// las ordenes (lib/mercado/orden-v1.mjs) y corre ordenPublica con dependencias falsas, apuntando TODO lo que llega al
// almacen y al cerrojo (el registro: las peticiones) y las esperas. Se puede correr con el codigo del ancla (e15f63d) y con
// el nuevo: con --proyecto produccion o sin --proyecto, el registro tiene que ser el mismo byte a byte. Datos inventados.
//   escenario(O, { falla, args, conProyecto, fallosCerrojo })
//     falla: null | { op: 'lee' | 'sube', ruta: RegExp, veces: n (Infinity: siempre), desde: k (la k-esima vez, por defecto 1), ficha, no429 }  el almacen lanza un 429
//            como el real (scripts/mercado-v1-dependencias.mjs almacenDe): errorPropio «leer <ruta>: StorageApiError
//            HTTP 429» con http429 = ficha
//   → { codigo, lineas, registro, esperas, lecturasDe(ruta) }
import { minutoCerrado } from '../lib/mercado/calidad.mjs'
import { errorPropio } from '../lib/mercado/errores.mjs'
import { cerrojoEnMemoria } from './cerrojo-falso.mjs'

const S = d => Date.parse(d + 'T00:00:00Z') / 1000
const U = iso => Date.parse(iso) / 1000
const ac = { tipo: 'aceptacion', par: 'EURUSD', inicio: '2026-03-03T10:01Z', minutos: 20, motivo: 'corte_del_proveedor', fecha: '2026-10-14', nota: 'prueba' }
function velas(desde, hasta, faltan = []) {
  const out = []
  for (let t = S(desde); t < S(hasta); t += 60) {
    if (minutoCerrado(t) || faltan.some(([a, b]) => t >= U(a) && t < U(b))) continue
    out.push({ time: t, open: 1.1, high: 1.1, low: 1.1, close: 1.1, volume: 1 })
  }
  return out
}
const DATOS = { EURUSD: velas('2026-03-01', '2026-03-06', [['2026-03-03T10:01Z', '2026-03-03T10:21Z']]), GBPUSD: velas('2026-03-01', '2026-03-04') }
export const FICHA = { error: 'too_many_connections', message: 'Too many connections', retryAfter: null }
export const ID = '0a1b2c3d-4e5f-4a6b-8c7d-0e1f2a3b4c5d'

export async function escenario(O, { falla = null, args = [], conProyecto = true, fallosCerrojo = {} } = {}) {
  const o = new Map(), registro = [], esperas = []
  const veces = new Map()
  const lanza = (op, ruta) => {
    if (!falla || falla.op !== op || !falla.ruta.test(ruta)) return
    const n = (veces.get(ruta) ?? 0) + 1; veces.set(ruta, n)
    const desde = falla.desde ?? 1
    if (n < desde || n >= desde + falla.veces) return
    const que = `${op === 'lee' ? 'leer' : 'subir'} ${ruta}`
    // r3 (B3-02): un error que NO es un 429 (p. ej. un 500), sin ficha: el camino de siempre, tambien en la rama
    if (falla.no429) throw errorPropio(`${que}: StorageApiError HTTP 500`)
    throw Object.assign(errorPropio(`${que}: StorageApiError HTTP 429`), { http429: falla.ficha ?? FICHA })
  }
  const alm = {
    async lee(r) { registro.push(['lee', r]); lanza('lee', r); const b = o.get(r); return b == null ? null : Buffer.from(b) },
    async sube(r, b, { upsert = false } = {}) { registro.push(['sube', r, upsert]); lanza('sube', r); if (!upsert && o.has(r)) return 'existe'; o.set(r, Buffer.from(b)); return 'ok' },
    async borra(r) { registro.push(['borra', r]); o.delete(r) },
    async lista(p) { registro.push(['lista', p]); return [...o].filter(([k]) => k.startsWith(p)).map(([ruta, b]) => ({ ruta, bytes: b.length })) },
  }
  const cer = cerrojoEnMemoria({ registro, fallos: fallosCerrojo })
  const deps = {
    leeCopia: async (base, par) => DATOS[par], descarga: async par => DATOS[par],
    almacen: () => alm, cerrojo: () => cer,
    leeTexto: async () => JSON.stringify(ac) + '\n', escribeTexto: async () => {}, escribeInforme: async () => {},
    diasAceptadosDe: () => new Map(), ahora: () => '2026-10-14T10:00:00Z', id: () => ID,
    duerme: async ms => { esperas.push(ms) },
  }
  if (conProyecto) deps.compruebaProyecto = async p => { registro.push(['compruebaProyecto', p]) }
  const r = await O.ordenPublica(['--base', '/copia', '--pares', 'EURUSD,GBPUSD', '--publica', ...args], deps)
  // compruebaProyecto no es una peticion (lee las claves y la referencia): fuera del registro de peticiones
  const peticiones = registro.filter(x => x[0] !== 'compruebaProyecto')
  return { codigo: r.codigo, lineas: r.lineas, registro: peticiones, comprobados: registro.filter(x => x[0] === 'compruebaProyecto').map(x => x[1]), esperas, puntero: o.get('v1/actual.json')?.toString('utf8') ?? null, lecturasDe: re => peticiones.filter(x => x[0] === 'lee' && re.test(x[1])).length }
}
// el 3.er trozo de EURUSD (2026-03-03)
export const TERCERO = /^v1\/EURUSD\/2026\/03\/03\.[0-9a-f]{64}\.bin\.br$/
