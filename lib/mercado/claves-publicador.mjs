// lib/mercado/claves-publicador.mjs — DE DONDE LEEN SUS CLAVES los scripts del mercado v1 (orden 1-193, P6, del CTO).
//   · En Actions (el mercado diario, P3): del ENTORNO (los secretos del repo), como hasta ahora.
//   · Fuera de Actions (la Fase 0 y el corte, en el Mac): SOLO de un fichero TEMPORAL fuera del repo, ~/.publicador.env, con
//     permisos 600, fichero normal (no un enlace), de este usuario y fuera del repo. NUNCA de .env.local (ni de ningun
//     fichero del repo): si no esta ~/.publicador.env, PARA y lo dice.
//   · Al terminar la sesion (siempre, tambien tras un PARAR): node scripts/mercado-v1-borra-claves.mjs lo borra y COMPRUEBA
//     que ya no existe («CLAVES BORRADAS»).
// Los mensajes nunca llevan un valor: solo nombres de variable, la ruta y los permisos.
import fs from 'fs'
import os from 'os'
import path from 'path'

export const NOMBRE = '.publicador.env'
export const fichero = (home = os.homedir()) => path.join(home, NOMBRE)
const dentro = (p, dir) => { const r = path.relative(dir, p); return r === '' || (!r.startsWith('..') && !path.isAbsolute(r)) }

// → { origen: 'entorno' | 'fichero', env } (env: las variables a usar). Lanza con un mensaje sin valores
export function leeClaves({ env = process.env, home = os.homedir(), repo, hayClave }) {
  if (env.NEXT_PUBLIC_SUPABASE_URL && hayClave(env)) return { origen: 'entorno', env }
  const f = fichero(home)
  let st
  try { st = fs.lstatSync(f) } catch { throw new Error(`no hay claves: ni en el entorno ni en ${f} (fichero temporal, permisos 600; nunca .env.local). Se crea antes de la sesion y se borra al terminar: node scripts/mercado-v1-borra-claves.mjs`) }
  if (st.isSymbolicLink() || !st.isFile()) throw new Error(`${f} no es un fichero normal (¿un enlace?): no se lee`)
  if ((st.mode & 0o777) !== 0o600) throw new Error(`${f} tiene permisos ${(st.mode & 0o777).toString(8)}, no 600: no se lee (chmod 600)`)
  if (typeof process.getuid === 'function' && st.uid !== process.getuid()) throw new Error(`${f} no es de este usuario: no se lee`)
  if (repo) { const real = fs.realpathSync(f), raiz = fs.realpathSync(repo); if (dentro(real, raiz)) throw new Error(`${f} esta dentro del repo: no se lee (tiene que estar fuera)`) }
  const vars = fs.readFileSync(f, 'utf8').split('\n').map(l => l.trim()).filter(l => l && !l.startsWith('#'))
    .reduce((a, l) => { const eq = l.indexOf('='); if (eq > 0) a[l.slice(0, eq).trim()] = l.slice(eq + 1).trim().replace(/^["']|["']$/g, ''); return a }, {})
  if (!vars.NEXT_PUBLIC_SUPABASE_URL || !hayClave(vars)) throw new Error(`${f} no tiene NEXT_PUBLIC_SUPABASE_URL y la clave de servidor (las variables de lib/claveServidor.cjs)`)
  return { origen: 'fichero', env: vars }
}

// borra ~/.publicador.env y comprueba que ya no existe → { estaba, borrado }
export function borraClaves({ home = os.homedir() } = {}) {
  const f = fichero(home)
  let estaba = true
  try { fs.lstatSync(f) } catch { estaba = false }
  fs.rmSync(f, { force: true })
  let sigue = true
  try { fs.lstatSync(f) } catch { sigue = false }
  return { fichero: f, estaba, borrado: !sigue }
}
