// WEB-SIN-MOTOR (orden 1-334: «la web solo importa el motor dentro del Worker»; antes, «la web no importa el motor», cabecera
// de lib/sim/v1/vista.js). Recorre los imports ESTATICOS y dinamicos (import … from, export … from, import(), require) desde
// lo que se sirve al navegador: pages/ (salvo pages/api) y components/. Nada de eso puede llegar a lib/motor/ ni a
// lib/servidor/calculo.mjs (el calculo del comando) ni a lib/sim/v1/motor-navegador.mjs. El Worker se crea con
// new Worker(new URL('./motor.worker.js', import.meta.url)): no es un import y no se sigue; el unico que importa
// motor-navegador.mjs es lib/sim/v1/motor.worker.js.
// CONTROL (que el detector ve): desde el Worker SI se llega a lib/motor/cartera.mjs y a lib/servidor/calculo.mjs.
// Codigo 0 verde, 1 rojo, 2 control roto.
import fs from 'node:fs'
import path from 'node:path'
const REPO = path.resolve(import.meta.dirname, '..')
let rojos = 0, verdes = 0, rotos = 0
const oraculo = (d, ok, extra = '') => { ok ? verdes++ : rojos++; console.log(`  ${ok ? '🟢 VERDE' : '🔴 ROJO '} [WSM] ${d}${extra ? '  · ' + extra : ''}`) }
const control = (d, ok, extra = '') => { if (!ok) rotos++; console.log(`  ${ok ? '✓' : '✗ CONTROL ROTO'} ${d}${extra ? '  · ' + extra : ''}`) }

const IMPORTS = [/\bimport\s+[^'"]*?\bfrom\s*['"]([^'"]+)['"]/g, /\bexport\s+[^'"]*?\bfrom\s*['"]([^'"]+)['"]/g, /\bimport\s*\(\s*['"]([^'"]+)['"]\s*\)/g, /\brequire\s*\(\s*['"]([^'"]+)['"]\s*\)/g, /^\s*import\s+['"]([^'"]+)['"]/gm]
const EXT = ['', '.js', '.mjs', '.jsx', '/index.js', '/index.mjs']
function resuelve(desde, esp) {
  if (!esp.startsWith('.')) return null                       // paquetes: fuera del repo
  for (const e of EXT) { const f = path.resolve(path.dirname(desde), esp + e); if (fs.existsSync(f) && fs.statSync(f).isFile()) return f }
  return null
}
function alcanzables(entradas) {
  const vistos = new Map()   // fichero → quien lo importo
  const cola = entradas.map(f => [f, null])
  while (cola.length) {
    const [f, de] = cola.shift()
    if (vistos.has(f)) continue
    vistos.set(f, de)
    if (!/\.(m?js|jsx)$/.test(f)) continue
    const txt = fs.readFileSync(f, 'utf8')
    for (const re of IMPORTS) for (const m of txt.matchAll(re)) { const g = resuelve(f, m[1]); if (g && !vistos.has(g)) cola.push([g, f]) }
  }
  return vistos
}
const todos = dir => fs.readdirSync(dir, { withFileTypes: true }).flatMap(e => { const f = path.join(dir, e.name); return e.isDirectory() ? todos(f) : [f] })
const rel = f => path.relative(REPO, f)
const PROHIBIDO = f => /^lib\/motor\//.test(rel(f)) || ['lib/servidor/calculo.mjs', 'lib/servidor/estado.mjs', 'lib/sim/v1/motor-navegador.mjs', 'lib/sim/v1/motor-ops.mjs'].includes(rel(f))
const cadena = (vistos, f) => { const r = []; for (let x = f; x; x = vistos.get(x)) r.unshift(rel(x)); return r.join(' → ') }

const entradas = [...todos(path.join(REPO, 'pages')).filter(f => !rel(f).startsWith('pages/api/')), ...todos(path.join(REPO, 'components'))].filter(f => /\.(m?js|jsx)$/.test(f))
control('hay paginas y componentes que recorrer', entradas.length > 10, String(entradas.length))
const web = alcanzables(entradas)
const malos = [...web.keys()].filter(PROHIBIDO)
oraculo('lo que se sirve al navegador (pages sin api, components) no importa lib/motor, ni el calculo del comando, ni el motor del navegador', malos.length === 0, malos.slice(0, 3).map(f => cadena(web, f)).join(' | '))

const worker = path.join(REPO, 'lib/sim/v1/motor.worker.js')
if (!fs.existsSync(worker)) control('existe lib/sim/v1/motor.worker.js', false)
else {
  const w = alcanzables([worker])
  control('CONTROL: desde el Worker el detector SI llega a lib/motor/cartera.mjs y a lib/servidor/calculo.mjs', w.has(path.join(REPO, 'lib/motor/cartera.mjs')) && w.has(path.join(REPO, 'lib/servidor/calculo.mjs')))
  const usuarios = todos(REPO).filter(f => /\.(m?js|jsx)$/.test(f) && !/node_modules|\.next|\.pruebas|\.claude|^pruebas\//.test(rel(f)) && f !== worker)
    .filter(f => [...fs.readFileSync(f, 'utf8').matchAll(IMPORTS[0])].some(m => resuelve(f, m[1]) === path.join(REPO, 'lib/sim/v1/motor-navegador.mjs')))
  oraculo('solo el Worker importa lib/sim/v1/motor-navegador.mjs (por motor-ops.mjs)', usuarios.every(f => rel(f) === 'lib/sim/v1/motor-ops.mjs'), usuarios.map(rel).join(', '))
  const crea = todos(path.join(REPO, 'components')).concat(todos(path.join(REPO, 'lib'))).filter(f => f !== worker && /\.(m?js|jsx)$/.test(f) && /new\s+Worker\s*\(\s*new\s+URL\s*\(\s*['"][^'"]*motor\.worker\.js['"]/.test(fs.readFileSync(f, 'utf8')))
  console.log(`    (informativo) quien crea el Worker: ${crea.map(rel).join(', ') || 'nadie aun (bloque 3)'}`)
}
console.log(`\nWSM: ${verdes} verdes, ${rojos} rojos, ${rotos} controles rotos`)
process.exit(rotos ? 2 : rojos ? 1 : 0)
