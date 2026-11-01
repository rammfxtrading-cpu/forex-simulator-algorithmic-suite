/**
 * LAS CLAVES DEL PUBLICADOR DEL MERCADO V1 (orden 1-193, P6, del CTO): fuera de Actions, SOLO de ~/.publicador.env (fichero
 * temporal, permisos 600, normal, de este usuario, fuera del repo), NUNCA de .env.local; al terminar, borrado y comprobado
 * que ya no existe. Todo en carpetas temporales con valores INVENTADOS (ni una clave real; nada sale de la maquina).
 *   1 · sin entorno ni fichero: PARA y nombra ~/.publicador.env (y no lee el .env.local del repo, aunque lo hubiera)
 *   2 · con permisos 644, un enlace o dentro del repo: no se lee
 *   3 · 600, fuera del repo: se leen la URL y la clave (scripts/mercado-v1-dependencias.mjs claves(), el de verdad)
 *   4 · con el entorno (Actions): el entorno, sin mirar el fichero
 *   5 · scripts/mercado-v1-borra-claves.mjs: «CLAVES BORRADAS», el fichero ya no existe; otra vez, igual (no estaba)
 *   6 · ningun script del mercado v1 lee .env.local
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { titulo, ver, oraculo, fin, importa, REPO } from './lib.mjs'
const CP = await importa('lib/mercado/claves-publicador.mjs').catch(() => null)
if (!CP?.leeClaves) { for (let i = 0; i < 11; i++) oraculo('CLV', `caso ${i}: sin lib/mercado/claves-publicador.mjs no se puede`, false, 'no esta'); fin() }
const hayClave = e => !!((e.SUPABASE_SECRET_KEY ?? '').trim() || (e.SUPABASE_SERVICE_ROLE_KEY ?? '').trim())
const INVENTADA = 'NEXT_PUBLIC_SUPABASE_URL=https://inventado.supabase.prueba\nSUPABASE_SECRET_KEY=sb_secret_inventada_para_la_prueba\n'
const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'clv-')))
const home = path.join(tmp, 'home'), repo = path.join(tmp, 'repo'); fs.mkdirSync(home); fs.mkdirSync(repo)
fs.writeFileSync(path.join(repo, '.env.local'), 'NEXT_PUBLIC_SUPABASE_URL=https://del-env-local.prueba\nSUPABASE_SECRET_KEY=sb_secret_del_env_local\n')
const F = path.join(home, '.publicador.env')
const lee = (o = {}) => { try { return { ok: true, r: CP.leeClaves({ env: {}, home, repo, hayClave, ...o }) } } catch (e) { return { ok: false, m: e.message } } }
try {
  titulo('1 · sin entorno ni fichero')
  const r1 = lee()
  oraculo('CLV', '1 · PARA y nombra ~/.publicador.env (nunca .env.local), sin leer el .env.local del repo', !r1.ok && r1.m.includes(F) && /nunca \.env\.local/.test(r1.m) && !/del-env-local/.test(r1.m), r1.m)

  titulo('2 · ficheros que no se leen')
  fs.writeFileSync(F, INVENTADA, { mode: 0o644 }); fs.chmodSync(F, 0o644)
  const r2 = lee()
  oraculo('CLV', '2 · con permisos 644: no se lee (dice los permisos, no el contenido)', !r2.ok && /permisos 644, no 600/.test(r2.m) && !/inventad/.test(r2.m), r2.m)
  fs.rmSync(F); const otro = path.join(tmp, 'otro.env'); fs.writeFileSync(otro, INVENTADA, { mode: 0o600 }); fs.symlinkSync(otro, F)
  const r3 = lee()
  oraculo('CLV', '2 · un enlace: no se lee', !r3.ok && /no es un fichero normal/.test(r3.m), r3.m)
  fs.rmSync(F)
  const enRepo = path.join(repo, 'home'); fs.mkdirSync(enRepo); fs.writeFileSync(path.join(enRepo, '.publicador.env'), INVENTADA, { mode: 0o600 })
  const r4 = lee({ home: enRepo })
  oraculo('CLV', '2 · dentro del repo: no se lee', !r4.ok && /dentro del repo/.test(r4.m), r4.m)

  titulo('3 · 600 y fuera del repo: se lee (claves() de verdad)')
  fs.writeFileSync(F, INVENTADA, { mode: 0o600 }); fs.chmodSync(F, 0o600)
  const r5 = lee()
  oraculo('CLV', '3 · leeClaves: del fichero, la URL y la clave inventadas', r5.ok && r5.r.origen === 'fichero' && r5.r.env.NEXT_PUBLIC_SUPABASE_URL === 'https://inventado.supabase.prueba' && r5.r.env.SUPABASE_SECRET_KEY === 'sb_secret_inventada_para_la_prueba')
  const antes = { HOME: process.env.HOME, URL: process.env.NEXT_PUBLIC_SUPABASE_URL, S: process.env.SUPABASE_SECRET_KEY, V: process.env.SUPABASE_SERVICE_ROLE_KEY }
  process.env.HOME = home; delete process.env.NEXT_PUBLIC_SUPABASE_URL; delete process.env.SUPABASE_SECRET_KEY; delete process.env.SUPABASE_SERVICE_ROLE_KEY
  let c = null, ce = null
  try { c = (await importa('scripts/mercado-v1-dependencias.mjs')).claves() } catch (e) { ce = e.message }
  oraculo('CLV', '3 · claves() de scripts/mercado-v1-dependencias.mjs lee ~/.publicador.env', c?.url === 'https://inventado.supabase.prueba' && c?.key === 'sb_secret_inventada_para_la_prueba', ce ?? '')
  fs.rmSync(F)
  try { c = (await importa('scripts/mercado-v1-dependencias.mjs')).claves(); ce = null } catch (e) { c = null; ce = e.message }
  oraculo('CLV', '3 · y sin el fichero, claves() PARA (no busca otro: ni el .env.local del repo)', c === null && /no hay claves/.test(ce ?? ''), ce ?? JSON.stringify(c?.url))
  process.env.HOME = antes.HOME

  titulo('4 · con el entorno (Actions)')
  fs.writeFileSync(F, 'NEXT_PUBLIC_SUPABASE_URL=https://fichero.prueba\nSUPABASE_SECRET_KEY=sb_secret_fichero\n', { mode: 0o600 }); fs.chmodSync(F, 0o644)
  const r6 = lee({ env: { NEXT_PUBLIC_SUPABASE_URL: 'https://entorno.prueba', SUPABASE_SECRET_KEY: 'sb_secret_entorno' } })
  oraculo('CLV', '4 · del entorno, sin mirar el fichero (aunque tenga permisos malos)', r6.ok && r6.r.origen === 'entorno' && r6.r.env.NEXT_PUBLIC_SUPABASE_URL === 'https://entorno.prueba')

  titulo('5 · borrar al terminar')
  fs.chmodSync(F, 0o600)
  const env = { PATH: process.env.PATH, HOME: home, NODE_OPTIONS: process.env.NODE_OPTIONS ?? '' }
  const b1 = spawnSync(process.execPath, [path.join(REPO, 'scripts/mercado-v1-borra-claves.mjs')], { env, encoding: 'utf8' })
  oraculo('CLV', '5 · «CLAVES BORRADAS», codigo 0, y el fichero ya no existe', b1.status === 0 && /CLAVES BORRADAS: .*\.publicador\.env borrado y comprobado que ya no existe/.test(b1.stdout) && !fs.existsSync(F), (b1.stdout + b1.stderr).trim())
  const b2 = spawnSync(process.execPath, [path.join(REPO, 'scripts/mercado-v1-borra-claves.mjs')], { env, encoding: 'utf8' })
  oraculo('CLV', '5 · otra vez: no estaba, comprobado, codigo 0', b2.status === 0 && /no estaba; comprobado que ya no existe/.test(b2.stdout), (b2.stdout + b2.stderr).trim())

  titulo('6 · ningun script del mercado v1 lee .env.local')
  const mv1 = fs.readdirSync(path.join(REPO, 'scripts')).filter(f => /^mercado-v1-.*\.mjs$/.test(f))
  const conEnvLocal = mv1.filter(f => /readFileSync\([^)]*\.env\.local/.test(fs.readFileSync(path.join(REPO, 'scripts', f), 'utf8').replace(/\/\/.*$/gm, '')) || /'\.env\.local'/.test(fs.readFileSync(path.join(REPO, 'scripts', f), 'utf8').replace(/\/\/.*$/gm, '')))
  ver('control: hay scripts del mercado v1 que mirar', mv1.length >= 8, mv1.join(' '))
  oraculo('CLV', '6 · ninguno de scripts/mercado-v1-*.mjs abre .env.local', conEnvLocal.length === 0, conEnvLocal.join(' '))
} finally { fs.rmSync(tmp, { recursive: true, force: true }) }
fin()
