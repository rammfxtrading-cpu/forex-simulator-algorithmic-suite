/**
 * CF01 · FUENTES PROPIAS (orden 1-366). La app no pide nada a Google Fonts: Montserrat sale de public/fonts/, con los woff2
 * byte a byte los de fonts.gstatic.com v31 (latin y latin-ext; sha de revisiones-suite/2026-12-10-c22-proveedores/
 * citas-fuentes/montserrat-google/SHA256SUMS.txt) y su licencia OFL. Mira el fuente (styles/, pages/, components/, lib/);
 * el CSS compilado lo mide la build.
 */
import { createHash } from 'node:crypto'
import { readFileSync, existsSync, readdirSync, statSync } from 'node:fs'
import path from 'node:path'
const { titulo, oraculo, ver, fin, REPO, fuente } = await import('../lib.mjs')
const SHA = { 'montserrat-latin.woff2': '6438d7b8ea9c7c3992d5e2fd2afdb1ff948570a3ef0bedae76247b51632960ba', 'montserrat-latin-ext.woff2': '920711de9ae96c18970fa4faca73cd302b93ac5ed57ebeb6bfec2ddeff930082' }
const sha = p => createHash('sha256').update(readFileSync(p)).digest('hex')
function ficheros(dir) { const o = []; for (const n of readdirSync(dir)) { const p = path.join(dir, n); if (statSync(p).isDirectory()) o.push(...ficheros(p)); else if (/\.(css|js|jsx|mjs|cjs)$/.test(n)) o.push(p) } return o }

titulo('el fuente no nombra a Google Fonts')
const todos = ['styles', 'pages', 'components', 'lib'].filter(d => existsSync(REPO + d)).flatMap(d => ficheros(REPO + d)).concat(['next.config.js', 'next.config.mjs'].filter(f => existsSync(REPO + f)).map(f => REPO + f))
ver('control: hay fuente que mirar (globals.css entre ellos)', todos.length > 50 && todos.some(p => p.endsWith('styles/globals.css')), String(todos.length))
const conGoogle = todos.filter(p => /fonts\.(googleapis|gstatic)\.com/.test(readFileSync(p, 'utf8'))).map(p => path.relative(REPO, p))
oraculo('CF01', 'ningun fichero de la app pide fonts.googleapis.com ni fonts.gstatic.com', conGoogle.length === 0, JSON.stringify(conGoogle))

titulo('globals.css: dos @font-face de Montserrat, locales')
const css = fuente('styles/globals.css')
const caras = [...css.matchAll(/@font-face\s*\{([^}]*)\}/g)].map(m => ({ familia: /font-family:\s*'([^']+)'/.exec(m[1])?.[1], src: /url\('([^']+)'\)/.exec(m[1])?.[1], peso: /font-weight:\s*([^;]+);/.exec(m[1])?.[1]?.trim() }))
oraculo('CF01', 'Montserrat 300–900 en /fonts/montserrat-latin-ext.woff2 y /fonts/montserrat-latin.woff2', JSON.stringify(caras) === JSON.stringify([{ familia: 'Montserrat', src: '/fonts/montserrat-latin-ext.woff2', peso: '300 900' }, { familia: 'Montserrat', src: '/fonts/montserrat-latin.woff2', peso: '300 900' }]), JSON.stringify(caras))

titulo('los woff2 son los de Google v31, y la licencia esta')
const malos = Object.entries(SHA).filter(([f, h]) => !existsSync(REPO + 'public/fonts/' + f) || sha(REPO + 'public/fonts/' + f) !== h).map(([f]) => f)
oraculo('CF01', 'public/fonts/ con los dos woff2 byte a byte (sha256) y en formato WOFF2', malos.length === 0 && Object.keys(SHA).every(f => readFileSync(REPO + 'public/fonts/' + f).subarray(0, 4).toString() === 'wOF2'), JSON.stringify(malos))
const ofl = existsSync(REPO + 'public/fonts/OFL-Montserrat.txt') ? readFileSync(REPO + 'public/fonts/OFL-Montserrat.txt', 'utf8') : ''
oraculo('CF01', 'public/fonts/OFL-Montserrat.txt con la SIL Open Font License', /SIL OPEN FONT LICENSE/i.test(ofl) && /Montserrat/.test(ofl), String(ofl.length))
fin()
