// PENDIENTE-RAMON (orden 1-335 del CTO): lo que decide Ramon y aun no ha decidido va en el codigo con el marcador
// «PENDIENTE-RAMON» (p. ej. los textos de los avisos D1 y G1 del Play local, lib/sim/v1/pantalla.js MENSAJE). Mientras quede
// alguno fuera de un comentario en lo que se sirve (lib/, components/, pages/), esta prueba sale en ROJO: la tanda no sale
// en verde con una decision de producto sin tomar. Codigo 0 verde, 1 rojo, 2 control roto.
import fs from 'node:fs'
import path from 'node:path'
const REPO = path.resolve(import.meta.dirname, '..')
let rojos = 0, verdes = 0, rotos = 0
const oraculo = (d, ok, extra = '') => { ok ? verdes++ : rojos++; console.log(`  ${ok ? '🟢 VERDE' : '🔴 ROJO '} [PR] ${d}${extra ? '  · ' + extra : ''}`) }
const control = (d, ok, extra = '') => { if (!ok) rotos++; console.log(`  ${ok ? '✓' : '✗ CONTROL ROTO'} ${d}${extra ? '  · ' + extra : ''}`) }
const todos = dir => (fs.existsSync(dir) ? fs.readdirSync(dir, { withFileTypes: true }).flatMap(e => { const f = path.join(dir, e.name); return e.isDirectory() ? todos(f) : [f] }) : [])
const ficheros = ['lib', 'components', 'pages'].flatMap(d => todos(path.join(REPO, d))).filter(f => /\.(m?js|jsx)$/.test(f))
control('hay codigo que mirar', ficheros.length > 50, String(ficheros.length))
const hallados = []
for (const f of ficheros) {
  fs.readFileSync(f, 'utf8').split('\n').forEach((l, i) => {
    const sin = l.replace(/\/\/.*$/, '').replace(/^\s*\*.*$/, '')   // fuera de los comentarios
    if (sin.includes('PENDIENTE-RAMON')) hallados.push(`${path.relative(REPO, f)}:${i + 1}`)
  })
}
// el control: el detector ve un marcador en una linea de codigo y no en un comentario
const prueba = ["const x = 'PENDIENTE-RAMON: texto'", '// PENDIENTE-RAMON en un comentario'].map(l => l.replace(/\/\/.*$/, '').includes('PENDIENTE-RAMON'))
control('CONTROL: el detector ve el marcador en el codigo y no en un comentario', prueba[0] === true && prueba[1] === false)
console.log(`    (informativo) marcadores: ${hallados.join(', ') || 'ninguno'}`)
oraculo('ninguna decision de Ramon pendiente en lo que se sirve (PENDIENTE-RAMON)', hallados.length === 0, hallados.join(', '))
console.log(`\nPR: ${verdes} verdes, ${rojos} rojos, ${rotos} controles rotos`)
process.exit(rotos ? 2 : rojos ? 1 : 0)
