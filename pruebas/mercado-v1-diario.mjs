/**
 * EL MERCADO DIARIO PUBLICA TAMBIEN EL MERCADO V1 (orden 1-193, P3, del CTO): incremental (solo dias nuevos), con su
 * resumen en el log; un dia que no se puede publicar queda RETENIDO con aviso y el rango publicado termina el dia anterior.
 * Sin red: los anuales, el almacen y el cerrojo son dobles en memoria; el shell, con un node falso. Datos inventados.
 *   A · lib/mercado/anuales-cache.mjs: con copia valida en la cache, 0 bytes; sin ella, descarga atada y dentro de lo que
 *       queda del tope (y la guarda); si no cabe, PARA sin descargar; un fallo de info(), PARA
 *   B · la orden (--cache-diario --incremental --publica): sin puntero, codigo 3 y nada (la primera es manual, Fase 0);
 *       con puntero, publica SOLO los dias nuevos (1 trozo nuevo, version siguiente); un dia con un hueco sin aceptar queda
 *       retenido y el rango termina el dia anterior; sin dias nuevos, nada
 *   C · scripts/mercado-diario.sh v1 y resumen-v1: el tope que queda (no el entero; en el job v1, 0: no descarga), el
 *       ::warning de un retenido (y ninguno del ultimo dia esperando su vela), las lineas del resumen y los codigos (retenido
 *       0, incidente 1, sin terminar 3, sin ejecutar 4); el resumen de los nueve pares ya no mira el v1
 *   D · ORDEN 1-194 (H5): el workflow. El v1 en su PROPIO job «mercado-v1» (needs: diario, !cancelled(), 30 min), que
 *       restaura la cache de esta ejecucion, corre `v1` y `resumen-v1`, con tope 0 por defecto y sin guardar cache; el job
 *       de forex-data ya no tiene el paso v1 y su plazo sigue en 330. Peor caso: 330 + 30 = 360 min. actionlint
 *   E · ORDEN 1-195 (H5, opcion a) y 1-196: el primer llenado, en un workflow APARTE (.github/workflows/mercado-v1-llenado.yml):
 *       solo workflow_dispatch y sin entradas, el mismo grupo de concurrencia que el diario, tope propio 800.000.000 bytes (cabe
 *       lo medido: 706.113.642 de 2024–2025 + 39.302.655 de 2026), plazo propio 60 min; restaura la ultima, corre v1 y GUARDA
 *       la cache con la MISMA clave que lee el job mercado-v1; nada mira como se lanzo. mercado-diario.yml, como en r4g (MD02).
 *       Y el paso v1 con ese tope: el publicador recibe los 800.000.000 enteros (nadie ha gastado antes en ese job)
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { titulo, ver, oraculo, fin, importa, REPO } from './lib.mjs'
import { cerrojoEnMemoria } from './cerrojo-falso.mjs'
const N = 30
const AC = await importa('lib/mercado/anuales-cache.mjs').catch(() => null)
if (!AC?.velasConCache) { for (let i = 0; i < N; i++) oraculo('MV1D', `caso ${i}: sin lib/mercado/anuales-cache.mjs no se puede`, false, 'no esta'); fin() }
const O = await importa('lib/mercado/orden-v1.mjs')
const { minutoCerrado } = await importa('lib/mercado/calidad.mjs')
const F = await importa('lib/mercado/ficheros.mjs')
const S = d => Date.parse(d + 'T00:00:00Z') / 1000
const U = iso => Date.parse(iso) / 1000
function velas(desde, hasta, { faltan = [] } = {}) {
  const out = []
  for (let t = S(desde); t < S(hasta); t += 60) { if (minutoCerrado(t) || faltan.some(([a, b]) => t >= U(a) && t < U(b))) continue; out.push({ time: t, open: 1.1, high: 1.1, low: 1.1, close: 1.1, volume: 1 }) }
  return out
}

titulo('A · los anuales por la cache, dentro del tope')
{
  const v26 = velas('2026-03-02', '2026-03-04'), crudo = F.empaqueta(v26)
  const info = async (par, anio) => anio === 2025 ? { estado: 'no-existe' } : { estado: 'ok', ruta: `${par}/M1/${anio}.json.gz`, firma: 'v|e|' + crudo.length, etag: 'e', size: crudo.length, metadata: { sha256: F.sha256(crudo) } }
  const bajadas = []
  const baja = async (ruta, o) => { bajadas.push([ruta, o]); return { ...F.decodifica(crudo, ruta), bytes: crudo.length, crudo } }
  const guardadas = new Map()
  const cache = { lee: (par, anio) => guardadas.has(`${par}${anio}`) ? { crudo: guardadas.get(`${par}${anio}`) } : { motivo: 'sin copia' }, guarda: (par, anio, x) => { guardadas.set(`${par}${anio}`, x.crudo); return true } }
  const pres = { queda: crudo.length + 10 }
  const r1 = await AC.velasConCache({ par: 'EURUSD', anios: [2025, 2026], info, baja, cache, presupuesto: pres })
  oraculo('MV1D', 'A · sin copia: descarga ATADA a info() (tope = su tamaño, su etag, el sha256 de los metadatos), la guarda y descuenta lo bajado del tope', bajadas.length === 1 && bajadas[0][1].tope.max === crudo.length && bajadas[0][1].tope.etag === 'e' && bajadas[0][1].sha256 === F.sha256(crudo) && guardadas.size === 1 && pres.queda === 10 && r1.velas.length === v26.length && r1.bytes === crudo.length, JSON.stringify({ b: bajadas.length, q: pres.queda }))
  const r2 = await AC.velasConCache({ par: 'EURUSD', anios: [2025, 2026], info, baja, cache, presupuesto: pres })
  oraculo('MV1D', 'A · al dia siguiente (copia valida): 0 bytes y ninguna descarga', bajadas.length === 1 && r2.bytes === 0 && r2.velas.length === v26.length && r2.lineas.some(l => /cache valida/.test(l)))
  let e3 = null
  try { await AC.velasConCache({ par: 'GBPUSD', anios: [2026], info, baja, cache, presupuesto: { queda: crudo.length - 1 } }) } catch (e) { e3 = e }
  oraculo('MV1D', 'A · sin copia y sin sitio en el tope: PARA (error propio) SIN descargar', e3?.propio && /no cabe en lo que queda del tope/.test(e3.message) && bajadas.length === 1, e3?.message)
  let e4 = null
  try { await AC.velasConCache({ par: 'EURUSD', anios: [2026], info: async () => ({ estado: 'error', motivo: 'HTTP 503' }), baja, cache, presupuesto: { queda: 1e9 } }) } catch (e) { e4 = e }
  oraculo('MV1D', 'A · info() falla: PARA (error propio)', e4?.propio && /info\(\) no se pudo leer/.test(e4.message), e4?.message)
}

titulo('B · la orden del diario: incremental, solo dias nuevos, retenido con el rango hasta el dia anterior')
function almacen() {
  const o = new Map(), registro = []
  return { o, registro,
    async lee(r) { registro.push(['lee', r]); const b = o.get(r); return b == null ? null : Buffer.from(b) },
    async sube(r, b, { upsert = false } = {}) { registro.push(['sube', r]); if (!upsert && o.has(r)) return 'existe'; o.set(r, Buffer.from(b)); return 'ok' },
    async borra(r) { registro.push(['borra', r]); o.delete(r) },
    async lista(p) { return [...o].filter(([k]) => k.startsWith(p)).map(([ruta, b]) => ({ ruta, bytes: b.length })) } }
}
const alm = almacen()
const deps = datos => ({ alm, llamadas: [], leeCopia: async (b, par) => datos[par], desdeCache: async par => datos[par], lineasCache: par => [`${par}: 0 bytes descargados; quedan 45000000 del tope`],
  descarga: async () => { throw new Error('no') }, almacen: () => alm, cerrojo: () => (alm.cer ??= cerrojoEnMemoria()), leeTexto: async () => '', escribeTexto: async () => { throw new Error('el diario no anota') },
  escribeInforme: async () => {}, diasAceptadosDe: () => new Map(), ahora: () => '2026-10-14T03:30:00Z' })
const DIARIO = ['--cache-diario', '--incremental', '--publica', '--pares', 'EURUSD']
const puntero = () => JSON.parse(alm.o.get('v1/actual.json') ?? 'null')?.pares?.EURUSD
{
  const r0 = await O.ordenPublica(DIARIO, deps({ EURUSD: velas('2026-03-02', '2026-03-05') }))
  oraculo('MV1D', 'B · sin puntero (antes de la Fase 0): codigo 3, lo dice y NADA subido ni cerrojo', r0.codigo === 3 && r0.lineas.some(l => /no hay puntero publicado .*primera publicacion es manual \(Fase 0\)/.test(l)) && !alm.registro.some(x => x[0] !== 'lee') && !alm.cer, JSON.stringify(r0.lineas))
  // la Fase 0: la primera publicacion, a mano (con --base)
  const p0 = await O.ordenPublica(['--base', '/copia', '--publica', '--pares', 'EURUSD'], deps({ EURUSD: velas('2026-03-02', '2026-03-05') }))
  ver('control: la primera publicacion (Fase 0, a mano): EURUSD v1.1, frontera el 3-mar (el 4 espera su vela siguiente)', p0.codigo === 0 && puntero()?.version === 'v1.1' && p0.lineas.some(l => /EURUSD publica v1\.1 hasta 2026-03-03/.test(l)), JSON.stringify(p0.lineas))
  const subidasAntes = alm.registro.filter(x => x[0] === 'sube').length
  // el dia siguiente: llega el 5 (y el 4 ya tiene su vela siguiente): un dia nuevo, el 4
  const r1 = await O.ordenPublica(DIARIO, deps({ EURUSD: velas('2026-03-02', '2026-03-06') }))
  const subidos = alm.registro.filter(x => x[0] === 'sube').slice(subidasAntes).map(x => x[1])
  oraculo('MV1D', 'B · con puntero: publica SOLO el dia nuevo (1 trozo, el del 4-mar) y la version siguiente (v1.2, frontera el 4)',
    r1.codigo === 0 && puntero()?.version === 'v1.2' && r1.lineas.some(l => /^publicado EURUSD v1\.2 \(1 trozos nuevos\)/.test(l)) && subidos.filter(x => /\.bin\.br$/.test(x)).length === 1 && subidos.some(x => /v1\/EURUSD\/2026\/03\/04\./.test(x)), JSON.stringify({ l: r1.lineas, subidos }))
  oraculo('MV1D', 'B · el log lleva lo de la cache (bytes y tope) y el ultimo dia esperando su vela siguiente (normal)', r1.lineas.some(l => /EURUSD: 0 bytes descargados; quedan/.test(l)) && r1.lineas.some(l => /retenido 2026-03-05 sin_vela_siguiente/.test(l)))
  // el 6 (viernes) con un hueco de 20 minutos SIN aceptar: queda retenido; el 5 se publica; el rango termina el 5
  const r2 = await O.ordenPublica(DIARIO, deps({ EURUSD: velas('2026-03-02', '2026-03-09', { faltan: [['2026-03-06T10:01Z', '2026-03-06T10:21Z']] }) }))
  oraculo('MV1D', 'B · un dia con un hueco sin aceptar (el 6): RETENIDO hueco_pendiente; se publica hasta el dia anterior (frontera el 5, v1.3)',
    r2.codigo === 0 && puntero()?.version === 'v1.3' && r2.lineas.some(l => /EURUSD publica v1\.3 hasta 2026-03-05 \(1 nuevos\) · retenido 2026-03-06 hueco_pendiente/.test(l)), JSON.stringify(r2.lineas))
  const r3 = await O.ordenPublica(DIARIO, deps({ EURUSD: velas('2026-03-02', '2026-03-09', { faltan: [['2026-03-06T10:01Z', '2026-03-06T10:21Z']] }) }))
  oraculo('MV1D', 'B · al dia siguiente, sin aceptar aun: nada nuevo (sin_cambios), sigue retenido y el puntero no cambia', r3.codigo === 0 && puntero()?.version === 'v1.3' && r3.lineas.some(l => /EURUSD sin_cambios · retenido 2026-03-06 hueco_pendiente/.test(l)), JSON.stringify(r3.lineas))
  const r4 = await O.ordenPublica(['--cache-diario', '--incremental', '--pares', 'EURUSD'], deps({}))
  oraculo('MV1D', 'B · --incremental sin --publica: uso (codigo 4)', r4.codigo === 4)
}

titulo('C · scripts/mercado-diario.sh v1 y resumen (node falso)')
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mv1d-'))
// el node falso: lo que pide el diario, y una salida del publicador segun FALSO_V1 (0 retenido, 1 incidente, 3 sin terminar)
fs.writeFileSync(path.join(dir, 'node'), `#!/bin/sh
echo "$*" >> "$FALSO_DIR/llamadas"
case "$*" in
  *mercado-v1-publica.mjs*)
    echo "tope=$MERCADO_TOPE_BYTES" >> "$FALSO_DIR/llamadas"
    echo "=== MERCADO V1 · PUBLICACION · 9 par(es) ==="
    echo "  EURUSD 2026: cache valida (misma huella que EURUSD/M1/2026.json.gz), 0 bytes"
    echo "  EURUSD: 0 bytes descargados; quedan 900 del tope"
    echo "  GBPUSD: 1200 bytes descargados; quedan 900 del tope"
    echo "EURUSD publica v1.7 hasta 2026-10-29 (1 nuevos) · retenido 2026-10-30 sin_vela_siguiente (su ultimo hueco aun no es definitivo)"
    echo "GBPUSD sin_cambios · retenido 2026-10-28 hueco_pendiente (2026-10-28T13:00Z: 22 min sin aceptar)"
    echo "publicado EURUSD v1.7 (1 trozos nuevos) abcd"
    exit "$FALSO_V1" ;;
  *) echo "Transferencia (objetos anuales leidos del bucket): 1 descarga(s), 100 bytes"; exit 0 ;;
esac
`, { mode: 0o755 })
fs.writeFileSync(path.join(dir, 'espera'), '#!/bin/sh\nexit 0\n', { mode: 0o755 })
const corre = (args, { v1 = 0, est, extra = {} } = {}) => spawnSync('sh', [path.join(REPO, 'scripts/mercado-diario.sh'), ...args], { encoding: 'utf8',
  env: { PATH: process.env.PATH, FALSO_DIR: dir, FALSO_V1: String(v1), MERCADO_NODE: path.join(dir, 'node'), MERCADO_ESPERA: path.join(dir, 'espera'), MERCADO_ESTADO: est, MERCADO_TOPE_BYTES: '1000', PAUSA_ENTRE_PARES_S: '0', MERCADO_PARES: 'EURUSD', ...extra } })
{
  const est = path.join(dir, 'e0')
  corre(['paso', 'EURUSD'], { est })
  const v = corre(['v1'], { est, v1: 0 })
  const ll = fs.readFileSync(path.join(dir, 'llamadas'), 'utf8')
  oraculo('MV1D', 'C · el paso v1 llama al publicador con --cache-diario --incremental --publica (sin --anota) y el tope que QUEDA (1000 − 100 = 900)', v.status === 0 && /mercado-v1-publica\.mjs --cache-diario --incremental --publica$/m.test(ll) && !/--anota/.test(ll) && /^tope=900$/m.test(ll), ll)
  const avisos = v.stdout.split('\n').filter(l => l.startsWith('::warning'))
  oraculo('MV1D', 'C · AVISO de Actions del retenido (GBPUSD 2026-10-28 hueco_pendiente, «termina el dia anterior») y NINGUNO del ultimo dia esperando su vela', avisos.length === 1 && /^::warning title=Mercado v1 RETENIDO::GBPUSD 2026-10-28 \(hueco_pendiente: .*\): el rango publicado de GBPUSD termina el dia anterior$/.test(avisos[0]), JSON.stringify(avisos))
  oraculo('MV1D', 'C · el paso v1 enseña la salida del publicador y su linea (codigo 0, 1200 bytes)', /publicado EURUSD v1\.7/.test(v.stdout) && /== mercado v1: codigo 0, 1200 bytes descargados/.test(v.stdout), v.stdout.slice(-300))
  const r = corre(['resumen-v1'], { est })
  oraculo('MV1D', 'C · resumen-v1: «MERCADO V1 ✓», el dia nuevo, hasta donde, el «⚠️ RETENIDO» y el codigo 0 (un retenido avisa, no cambia el codigo)',
    r.status === 0 && /MERCADO V1  ✓ codigo 0 · 1200 bytes descargados/.test(r.stdout) && /EURUSD v1\.7 · 1 dia\(s\) nuevo\(s\)/.test(r.stdout) && /EURUSD publicado hasta 2026-10-29/.test(r.stdout) && /GBPUSD sin dias nuevos/.test(r.stdout)
    && /⚠️ RETENIDO GBPUSD 2026-10-28 \(hueco_pendiente: .*\): su rango publicado termina el dia anterior/.test(r.stdout) && /=== codigo 0 ===/.test(r.stdout), r.stdout)
}
for (const [v1, cod, que] of [[1, 1, 'incidente'], [3, 3, 'sin terminar']]) {
  const est = path.join(dir, `e${v1}`)
  corre(['paso', 'EURUSD'], { est }); corre(['v1'], { est, v1 })
  const r = corre(['resumen-v1'], { est })
  oraculo('MV1D', `C · publicador con codigo ${v1} (${que}): el resumen lo dice y sale con ${cod}`, r.status === cod && new RegExp(`MERCADO V1  ✗ codigo ${v1}`).test(r.stdout), r.stdout.slice(-400))
}
{
  const est = path.join(dir, 'e4')
  corre(['paso', 'EURUSD'], { est })
  const r = corre(['resumen-v1'], { est })
  oraculo('MV1D', 'C · el paso v1 no corrio (cortado): «MERCADO V1 ✗ sin ejecutar» y codigo 4', r.status === 4 && /MERCADO V1  ✗ sin ejecutar/.test(r.stdout), r.stdout.slice(-300))
  const r2 = corre(['resumen'], { est })
  oraculo('MV1D', 'C · el resumen de los nueve pares no mira el v1 (codigo 0, sin la linea del v1)', r2.status === 0 && !/MERCADO V1/.test(r2.stdout), r2.stdout.slice(-200))
  const e5 = path.join(dir, 'e5')
  corre(['v1'], { est: e5, extra: { MERCADO_TOPE_BYTES: '0' } })
  oraculo('MV1D', 'C · en el job v1 (tope 0): el publicador recibe tope 0 (no descarga nada)', /tope=0$/m.test(fs.readFileSync(path.join(dir, 'llamadas'), 'utf8').trim().split('\n').at(-1)))
}

titulo('F · FASER-01 (orden 1-297): sin_vela_siguiente solo calla con (a) ese motivo, (c) un retenido y (n) 0 o 1 dias nuevos')
{
  // node falso: el publicador escribe las lineas del fichero FALSO_LINEAS (salida con el formato de resumen() de publicador-v1.mjs)
  const nf = path.join(dir, 'node-f')
  fs.writeFileSync(nf, '#!/bin/sh\ncase "$*" in *mercado-v1-publica.mjs*) cat "$FALSO_LINEAS"; exit 0 ;; esac\nexit 0\n', { mode: 0o755 })
  const SV = 'sin_vela_siguiente (su ultimo hueco aun no es definitivo)'
  const avisosDe = (nombre, lineas) => {
    const fl = path.join(dir, `lineas-${nombre}`)
    fs.writeFileSync(fl, lineas.join('\n') + '\n')
    const r = spawnSync('sh', [path.join(REPO, 'scripts/mercado-diario.sh'), 'v1'], { encoding: 'utf8',
      env: { PATH: process.env.PATH, FALSO_LINEAS: fl, MERCADO_NODE: nf, MERCADO_ESPERA: 'true', MERCADO_ESTADO: path.join(dir, `ef-${nombre}`), MERCADO_TOPE_BYTES: '0' } })
    return { status: r.status, avisos: r.stdout.split('\n').filter(l => l.startsWith('::warning')) }
  }
  const normal = avisosDe('normal', [`EURUSD publica v1.8 hasta 2026-11-23 (1 nuevos) · retenido 2026-11-24 ${SV}`])
  oraculo('MV1D', 'F · caso normal: 1 dia nuevo y el de hoy esperando su vela → callado', normal.status === 0 && normal.avisos.length === 0, JSON.stringify(normal))
  const sabado = avisosDe('sabado', [`EURUSD sin_cambios · retenido 2026-11-20 ${SV}`])
  oraculo('MV1D', 'F · sabado: 0 nuevos (sin_cambios) y el viernes esperando su vela → callado', sabado.status === 0 && sabado.avisos.length === 0, JSON.stringify(sabado))
  const cola = avisosDe('cola', [`EURUSD publica v1.8 hasta 2026-11-23 (2 nuevos) · retenido 2026-11-24 ${SV}`])
  oraculo('MV1D', 'F · contraprueba de Astra: 2 dias nuevos de golpe y el ultimo sin vela siguiente → AVISA (::warning RETENIDO)',
    cola.status === 0 && cola.avisos.length === 1 && /^::warning title=Mercado v1 RETENIDO::EURUSD 2026-11-24 \(sin_vela_siguiente: /.test(cola.avisos[0]), JSON.stringify(cola))
  const cola5 = avisosDe('cola5', [`EURUSD publica v1.8 hasta 2026-11-23 (5 nuevos) · retenido 2026-11-24 ${SV}`, `GBPUSD publica v1.4 hasta 2026-11-23 (1 nuevos) · retenido 2026-11-24 ${SV}`])
  oraculo('MV1D', 'F · por par: EURUSD con 5 nuevos avisa y GBPUSD con 1 nuevo, en la misma ejecucion, calla',
    cola5.avisos.length === 1 && /RETENIDO::EURUSD 2026-11-24/.test(cola5.avisos[0]), JSON.stringify(cola5))
  const otro = avisosDe('otro', [`EURUSD publica v1.8 hasta 2026-11-23 (1 nuevos) · retenido 2026-11-24 incompleto (100 velas)`])
  oraculo('MV1D', 'F · otro motivo con 1 nuevo → sigue visible', otro.avisos.length === 1 && /RETENIDO::EURUSD 2026-11-24 \(incompleto: 100 velas\)/.test(otro.avisos[0]), JSON.stringify(otro))
  const dos = avisosDe('dos', [`EURUSD publica v1.8 hasta 2026-11-23 (1 nuevos) · retenido 2026-11-24 ${SV}`, `EURUSD sin_cambios · retenido 2026-11-24 ${SV}`])
  oraculo('MV1D', 'F · mas de un retenido del mismo par → visibles los dos', dos.avisos.length === 2 && dos.avisos.every(a => /RETENIDO::EURUSD/.test(a)), JSON.stringify(dos))
  const raro = avisosDe('raro', [`EURUSD incidente · retenido 2026-11-24 ${SV}`])
  oraculo('MV1D', 'F · una linea con retenido que no es «publica … (N nuevos)» ni «sin_cambios» → visible (nuevos desconocido)', raro.avisos.length === 1, JSON.stringify(raro))
}

titulo('G · FASER-01 BAJA-1 (orden 1-301): la captura de RETENIDO falla CERRADA (forma desconocida → visible, nunca callada)')
{
  const nf = path.join(dir, 'node-g')
  fs.writeFileSync(nf, '#!/bin/sh\ncase "$*" in *mercado-v1-publica.mjs*) cat "$FALSO_LINEAS"; exit 0 ;; esac\nexit 0\n', { mode: 0o755 })
  const SV = 'sin_vela_siguiente (su ultimo hueco aun no es definitivo)'
  const NORMAL = `GBPUSD publica v1.4 hasta 2026-11-23 (1 nuevos) · retenido 2026-11-24 ${SV}`
  const correG = (nombre, texto) => {
    const fl = path.join(dir, `lineas-g-${nombre}`), est = path.join(dir, `eg-${nombre}`)
    fs.writeFileSync(fl, texto)
    const env = { PATH: process.env.PATH, FALSO_LINEAS: fl, MERCADO_NODE: nf, MERCADO_ESPERA: 'true', MERCADO_ESTADO: est, MERCADO_TOPE_BYTES: '0' }
    const v = spawnSync('sh', [path.join(REPO, 'scripts/mercado-diario.sh'), 'v1'], { encoding: 'utf8', env })
    const r = spawnSync('sh', [path.join(REPO, 'scripts/mercado-diario.sh'), 'resumen-v1'], { encoding: 'utf8', env })
    return { status: v.status, avisos: v.stdout.split('\n').filter(l => l.startsWith('::warning')), resumen: r.stdout.split('\n').filter(l => /RETENIDO/.test(l)) }
  }
  // forma 1 de Astra: motivo con digitos (no casa con [a-z_]*), junto a una linea normal de otro par
  const dig = correG('digitos', [`EURUSD publica v1.8 hasta 2026-11-23 (1 nuevos) · retenido 2026-11-24 hueco2 (detalle)`, NORMAL].join('\n') + '\n')
  oraculo('MV1D', 'G · motivo con digitos → «::warning … (forma desconocida)» y «⚠️ RETENIDO (forma desconocida)» en el resumen; la linea normal de GBPUSD sigue callada',
    dig.status === 0 && dig.avisos.length === 1 && /^::warning title=Mercado v1 RETENIDO::\(forma desconocida\) EURUSD publica .* hueco2 \(detalle\)$/.test(dig.avisos[0])
    && dig.resumen.length === 1 && /^    ⚠️ RETENIDO \(forma desconocida\): EURUSD publica .* hueco2 \(detalle\)$/.test(dig.resumen[0]), JSON.stringify(dig))
  // forma 2 de Astra: CRLF (el $ no casa por el \r final); el aviso sale sin el \r
  const crlf = correG('crlf', [`EURUSD publica v1.8 hasta 2026-11-23 (1 nuevos) · retenido 2026-11-24 ${SV}`, NORMAL].join('\r\n') + '\r\n')
  oraculo('MV1D', 'G · CRLF → las dos lineas visibles como forma desconocida (nunca callado), sin \\r en el aviso',
    crlf.status === 0 && crlf.avisos.length === 2 && crlf.avisos.every(a => /^::warning title=Mercado v1 RETENIDO::\(forma desconocida\) [A-Z]{6} publica .*\)$/.test(a))
    && crlf.resumen.length === 2 && crlf.resumen.every(l => /^    ⚠️ RETENIDO \(forma desconocida\): /.test(l) && !l.includes('\r')), JSON.stringify(crlf))
}

titulo('D · el workflow (orden 1-194, H5: el v1 en su propio job)')
{
  const y = fs.readFileSync(path.join(REPO, '.github/workflows/mercado-diario.yml'), 'utf8')
  const iJob = y.indexOf('\n  mercado-v1:\n'), diario = y.slice(y.indexOf('\n  diario:\n'), iJob), v1 = y.slice(iJob)
  const pasos = s => [...s.matchAll(/^      - name: (.*)$/gm)].map(m => m[1])
  oraculo('MV1D', 'D · el job de forex-data ya NO tiene el paso v1 (ni MERCADO_V1) y conserva su plazo de 330 min', iJob > 0 && !/mercado-diario\.sh v1/.test(diario) && !/MERCADO_V1:/.test(diario) && /\n    timeout-minutes: 330\n/.test(diario), JSON.stringify(pasos(diario)))
  oraculo('MV1D', 'D · el job «mercado-v1»: needs diario, si no se cancelo, su plazo de 30 min', /\n    needs: diario\n/.test(v1) && /\n    if: \$\{\{ !cancelled\(\) \}\}\n/.test(v1) && /\n    timeout-minutes: 30\n/.test(v1), v1.slice(0, 300))
  const p = pasos(v1)
  oraculo('MV1D', 'D · restaura la cache de ESTA ejecucion, corre v1 y despues resumen-v1, y NO guarda cache', p.indexOf('Restaurar la cache de los ficheros anuales') >= 0 && p.indexOf('Restaurar la cache de los ficheros anuales') < p.indexOf('Mercado v1 (los dias nuevos)') && p.indexOf('Mercado v1 (los dias nuevos)') < p.indexOf('Resumen del mercado v1')
    && /key: mercado-anual-\$\{\{ steps\.espacio\.outputs\.proyecto \}\}-forex-data-\$\{\{ github\.run_id \}\}/.test(v1) && /run: sh scripts\/mercado-diario\.sh v1\n/.test(v1) && /run: sh scripts\/mercado-diario\.sh resumen-v1/.test(v1) && !/cache\/save/.test(v1), JSON.stringify(p))
  const envV1 = v1.slice(v1.indexOf('    env:'), v1.indexOf('    steps:'))
  oraculo('MV1D', "D · tope del job v1: vars.MERCADO_V1_TOPE_BYTES o '0' (sin descargas); su env sin runner.*", /MERCADO_TOPE_BYTES: \$\{\{ vars\.MERCADO_V1_TOPE_BYTES \|\| '0' \}\}/.test(envV1) && !/runner\./.test(envV1), envV1)
  titulo('E · ORDEN 1-195 (H5, a) y 1-196: el primer llenado, en un workflow aparte')
  const LLF = path.join(REPO, '.github/workflows/mercado-v1-llenado.yml')
  const ll = fs.existsSync(LLF) ? fs.readFileSync(LLF, 'utf8') : ''
  const onLl = ll.slice(ll.indexOf('\non:\n'), ll.indexOf('\nconcurrency:\n'))
  oraculo('MV1D', 'E · mercado-v1-llenado.yml: SOLO workflow_dispatch y SIN entradas (ni schedule, ni push); mercado-diario.yml sin entradas ni job de llenado',
    !!ll && onLl === '\non:\n  workflow_dispatch:\n' && !/inputs/.test(ll) && !/inputs|llenado:|mercado-v1-llenado/.test(y), onLl)
  const CONC = '\nconcurrency:\n  group: actualizar-velas\n  cancel-in-progress: false\n'
  oraculo('MV1D', 'E · el mismo grupo de concurrencia que el diario (actualizar-velas, sin cancelar) y nada mira como se lanzo',
    ll.includes(CONC) && y.includes(CONC) && !/github\.event_name|github\.event\.|GITHUB_EVENT_NAME|inputs\./.test(ll), '')
  const jobsLl = [...ll.matchAll(/^  ([a-z0-9-]+):\n/gm)].map(m => m[1])
  oraculo('MV1D', 'E · un solo job, sin needs, con plazo propio de 60 min', JSON.stringify(jobsLl) === '["llenado"]' && !/\n    needs:/.test(ll) && /\n    timeout-minutes: 60\n/.test(ll), JSON.stringify(jobsLl))
  const envLl = ll.slice(ll.indexOf('    env:'), ll.indexOf('    steps:'))
  const TOPE_LL = Number(/MERCADO_TOPE_BYTES: '(\d+)'/.exec(envLl)?.[1])
  oraculo('MV1D', 'E · su tope PROPIO, fijo: 800.000.000 bytes ≥ 706.113.642 (2024–2025) + 39.302.655 (2026 .gz) medidos; sin vars ni runner.*',
    TOPE_LL === 800000000 && TOPE_LL >= 706113642 + 39302655 && !/vars\./.test(envLl) && !/runner\./.test(envLl), envLl)
  const pl = pasos(ll)
  const CLAVE = 'key: mercado-anual-${{ steps.espacio.outputs.proyecto }}-forex-data-${{ github.run_id }}'
  const FAM = 'restore-keys: mercado-anual-${{ steps.espacio.outputs.proyecto }}-forex-data-\n'
  const GUARDA = 'uses: actions/cache/save@v4\n        with:\n          path: .cache-mercado\n          ' + CLAVE + '\n'
  oraculo('MV1D', 'E · restaura la ultima, corre v1, GUARDA la cache con la MISMA clave que lee el job mercado-v1, y despues resumen-v1',
    pl.indexOf('Restaurar la cache de los ficheros anuales') >= 0 && pl.indexOf('Restaurar la cache de los ficheros anuales') < pl.indexOf('Mercado v1 (llenado de la cache y los dias nuevos)')
      && pl.indexOf('Mercado v1 (llenado de la cache y los dias nuevos)') < pl.indexOf('Guardar la cache de los ficheros anuales') && pl.indexOf('Guardar la cache de los ficheros anuales') < pl.indexOf('Resumen del mercado v1 (llenado)')
      && ll.includes(FAM) && v1.includes(FAM) && v1.includes(CLAVE) && ll.includes(GUARDA)
      && /run: sh scripts\/mercado-diario\.sh v1\n/.test(ll) && /run: sh scripts\/mercado-diario\.sh resumen-v1/.test(ll), JSON.stringify(pl))
  {
    // el paso v1 con el tope del llenado: el publicador recibe el tope entero (nadie ha gastado antes en ese job)
    const d2 = fs.mkdtempSync(path.join(os.tmpdir(), 'mv1ll-'))
    const nodo = path.join(d2, 'node'), est = path.join(d2, 'est')
    fs.writeFileSync(nodo, `#!/bin/sh\necho "$* tope=$MERCADO_TOPE_BYTES" >> "${d2}/llamadas"\nexit 0\n`, { mode: 0o755 })
    const r = spawnSync('sh', [path.join(REPO, 'scripts/mercado-diario.sh'), 'v1'], { encoding: 'utf8', env: { PATH: process.env.PATH, MERCADO_NODE: nodo, MERCADO_ESTADO: est, MERCADO_TOPE_BYTES: String(TOPE_LL), MERCADO_ESPERA: 'true' } })
    const ult = (() => { try { return fs.readFileSync(path.join(d2, 'llamadas'), 'utf8').trim().split('\n').at(-1) } catch { return '' } })()
    oraculo('MV1D', 'E · el paso v1 con el tope del llenado: el publicador recibe los 800000000 enteros, con --cache-diario --incremental --publica',
      r.status === 0 && /scripts\/mercado-v1-publica\.mjs --cache-diario --incremental --publica tope=800000000$/.test(ult), ult + ' · ' + r.stdout.slice(-200))
    fs.rmSync(d2, { recursive: true, force: true })
  }
  const al = spawnSync('actionlint', ['-no-color', path.join(REPO, '.github/workflows/mercado-diario.yml'), LLF], { encoding: 'utf8' })
  if (al.error) ver('actionlint no esta (lo valida la tanda si lo esta)', true)
  else oraculo('MV1D', 'D/E · actionlint acepta los dos workflows (el diario y el del llenado)', al.status === 0, (al.stdout + al.stderr).slice(0, 300))
}
fs.rmSync(dir, { recursive: true, force: true })
fin()
