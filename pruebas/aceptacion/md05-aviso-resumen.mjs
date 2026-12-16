/**
 * MD05 · EL AVISO DEL RESUMEN DIARIO (CTO 2-256, punto 1)
 *
 * Opcion (a) para el 503 del proveedor: aceptar el retraso CON vigilancia. El
 * resumen de scripts/mercado-diario.sh avisa, por par, de:
 *   · mas de 2 dias laborables sin avanzar (CTO 2-258; la linea «ultima AAAA-MM-DD
 *     (retraso: N dia(s) de mercado)» de actualizar-diario.js, del ultimo
 *     intento del par);
 *   · cualquier HTTP 403 o 429 del proveedor («· intento i/n · HTTP 403 ·»,
 *     el log de lib/mercado/descarga.mjs) y el corte por 429.
 * Solo en el resumen: ni como se baja ni el codigo de salida cambian.
 *
 * ORACULOS con un node FALSO que imprime, por par y llamada, las lineas de un
 * guion (sin proveedor ni Storage) y una espera falsa.
 */
import { titulo, oraculo, fin, REPO } from '../lib.mjs'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
const NUEVE = ['EURUSD', 'GBPUSD', 'USDJPY', 'USDCHF', 'AUDUSD', 'USDCAD', 'NZDUSD', 'AUDCAD', 'GBPJPY']
const SCRIPT = REPO + 'scripts/mercado-diario.sh'
const hayScript = fs.existsSync(SCRIPT)

// guion: por par, una entrada por llamada: { c: codigo, l: [lineas], corte: true (429) }
const NODE_FALSO = `#!/bin/sh
par=""; prev=""
for a in "$@"; do [ "$prev" = "--pares" ] && par="$a"; prev="$a"; done
n=$(cat "$FALSO_DIR/n_$par" 2>/dev/null); n=\${n:-0}; echo $((n + 1)) > "$FALSO_DIR/n_$par"
f="$FALSO_DIR/g_\${par}_$n"
echo "  $par... resultado falso"
[ -f "$f.txt" ] && cat "$f.txt"
echo "  Transferencia (objetos anuales leidos del bucket): 1 descarga(s), 0 bytes"
[ -f "$f.429" ] && echo "=== PROVEEDOR LIMITA (HTTP 429) — job cortado en $par; no se ha pedido nada mas ==="
c=$(cat "$f.c" 2>/dev/null); exit \${c:-0}
`
const retraso = (par, dia, n) => `  ${par.padEnd(8)} ${n <= 2 ? '✓' : '⚠️'} ultima ${dia} (retraso: ${n} dia(s) de mercado)`
// los dos formatos reales de lib/mercado/descarga.mjs: el del 429 (limite del proveedor) y el de los demas
const intento = (par, dia, i, h) => h === 429
  ? `    ${par} ${dia} · intento ${i}/3 · HTTP 429 · 0 bytes · limite del proveedor · sin Retry-After · 120 ms`
  : `    ${par} ${dia} · intento ${i}/3 · HTTP ${h} · 0 bytes · servidor · 120 ms`
const normal = par => [{ c: 0, l: [retraso(par, '2026-12-01', 0)] }]

function corre(guion, { env: extra = {}, resumen = true } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'md05-'))
  fs.writeFileSync(path.join(dir, 'node'), NODE_FALSO, { mode: 0o755 })
  fs.writeFileSync(path.join(dir, 'espera'), '#!/bin/sh\nexit 0\n', { mode: 0o755 })
  for (const par of NUEVE) (guion[par] ?? normal(par)).forEach((g, n) => {
    const base = path.join(dir, `g_${par}_${n}`)
    fs.writeFileSync(base + '.txt', (g.l ?? []).join('\n') + '\n')
    fs.writeFileSync(base + '.c', String(g.c ?? 0))
    if (g.corte) fs.writeFileSync(base + '.429', '')
  })
  const sumario = path.join(dir, 'sumario.md')
  const env = { PATH: process.env.PATH, FALSO_DIR: dir, MERCADO_NODE: path.join(dir, 'node'), MERCADO_ESPERA: path.join(dir, 'espera'), MERCADO_ESTADO: path.join(dir, 'estado'), ...extra }
  for (const k of Object.keys(env)) if (env[k] === '$SUMARIO') env[k] = sumario
  const sh = args => spawnSync('sh', [SCRIPT, ...args], { cwd: REPO, env, encoding: 'utf8', timeout: 60000 })
  const pasos = NUEVE.map(p => sh(['paso', p]))
  sh(['reintento'])
  const r = sh(['resumen'])
  const bloque = (r.stdout.split('--- Avisos')[1] ?? '').split('=== codigo')[0]
  return { final: r.status, salida: r.stdout + r.stderr, bloque, avisos: bloque.split('\n').filter(l => l.includes('⚠️ AVISO')), pasos: pasos.map(p => p.status), sumario: fs.existsSync(sumario) ? fs.readFileSync(sumario, 'utf8') : null }
}
// los «no avisa» exigen ver el bloque de avisos: sin el, aprobarian en vacio contra el script viejo
const hay = x => !!x && x.bloque.includes('ninguno') || !!x && x.bloque.includes('⚠️ AVISO') || !!x && /sin medir/.test(x.bloque)
const sin = x => x ? `${x.avisos.length} aviso(s): ${x.avisos.map(s => s.trim()).join(' | ')}` : '(sin scripts/mercado-diario.sh)'

titulo('1 · todo al dia: el bloque dice «ninguno» y el codigo no cambia')
const a = hayScript ? corre({}) : null
oraculo('MD05', 'nueve pares al dia: un bloque de avisos con «ninguno» y ningun aviso', !!a && a.bloque.includes('ninguno') && a.avisos.length === 0, sin(a))
oraculo('MD05', 'el resumen sigue saliendo con 0 y su ultima linea sigue siendo «=== codigo 0 ===»', !!a && a.final === 0 && a.salida.trim().endsWith('=== codigo 0 ==='), a ? `final ${a.final}` : '')

titulo('2 · mas de 2 dias laborables sin avanzar (CTO 2-258)')
const b = hayScript ? corre({ EURUSD: [{ c: 0, l: [retraso('EURUSD', '2026-11-26', 3)] }], GBPUSD: [{ c: 0, l: [retraso('GBPUSD', '2026-11-27', 2)] }] }) : null
oraculo('MD05', '3 dias: aviso para EURUSD con la fecha y los dias', !!b && b.avisos.some(l => /EURUSD.*2026-11-26.*3 dias laborables/.test(l)), sin(b))
oraculo('MD05', '2 dias (el limite, como el «descolgado») NO avisa: solo un aviso, el de EURUSD', !!b && b.avisos.length === 1 && !b.avisos.some(l => l.includes('GBPUSD')), sin(b))
oraculo('MD05', 'el aviso no cambia el codigo: el resumen sale con 0 (el codigo lo da actualizar-diario.js)', !!b && b.final === 0, b ? `final ${b.final}` : '')
const b2 = hayScript ? corre({ EURUSD: [{ c: 2, l: [retraso('EURUSD', '2026-11-24', 5)] }, { c: 0, l: [retraso('EURUSD', '2026-12-01', 0)] }] }) : null
oraculo('MD05', 'con reintento manda su linea: 5 dias en el paso y 0 en el reintento → sin aviso de retraso', hay(b2) && b2.avisos.length === 0, sin(b2))
const b5 = hayScript ? corre({ EURUSD: [{ c: 2, l: [retraso('EURUSD', '2026-11-24', 5)] }, { c: 4, l: ['  Fatal: sin estado de los datos'] }] }) : null
oraculo('MD05', 'reintento SIN linea de retraso: vale la del paso (5 dias → aviso), no «sin medir» (revision interna R1)', !!b5 && b5.avisos.some(l => /EURUSD.*2026-11-24.*5 dias/.test(l)) && !/EURUSD: retraso sin medir/.test(b5.bloque), sin(b5))
const b3 = hayScript ? corre({ USDJPY: [{ c: 0, l: [retraso('USDJPY', '2026-11-20', 7)] }] }, { env: { AVISO_DIAS_LABORABLES: '7' } }) : null
oraculo('MD05', 'el umbral se configura (AVISO_DIAS_LABORABLES=7: 7 dias no avisan)', hay(b3) && b3.avisos.length === 0, sin(b3))
const b4 = hayScript ? corre({ USDJPY: [{ c: 0, l: [retraso('USDJPY', '2026-11-26', 3)] }] }, { env: { AVISO_DIAS_LABORABLES: 'dos' } }) : null
oraculo('MD05', 'un umbral no valido se dice y se usa 2 (3 dias avisan); los pasos no se paran', !!b4 && /no valido/.test(b4.salida) && b4.avisos.length === 1 && b4.pasos.every(c => c === 0), sin(b4))

titulo('3 · sin linea de retraso: «sin medir», no es aviso')
const c = hayScript ? corre({ NZDUSD: [{ c: 3, l: ['  NZDUSD   — sin comprobar (sin tiempo)', '  NZDUSD 2026-12-01: ✓ completo · 1380 velas · ultima 23:59'] }] }) : null
oraculo('MD05', 'NZDUSD sin linea «ultima … (retraso: …)»: «retraso sin medir», sin aviso (la «ultima 23:59» de OBJETIVOS no cuenta)', !!c && /NZDUSD: retraso sin medir/.test(c.bloque) && c.avisos.length === 0, sin(c))

titulo('4 · HTTP 403 o 429 del proveedor')
const d = hayScript ? corre({ AUDUSD: [{ c: 2, l: [intento('AUDUSD', '2026-12-01', 1, 403), retraso('AUDUSD', '2026-11-30', 1)] }, { c: 0, l: [intento('AUDUSD', '2026-12-01', 1, 403), retraso('AUDUSD', '2026-12-01', 0)] }], USDCAD: [{ c: 2, l: [intento('USDCAD', '2026-12-01', 1, 503), intento('USDCAD', '2026-12-01', 2, 503), retraso('USDCAD', '2026-11-30', 1)] }] }) : null
oraculo('MD05', '403 en el paso y en el reintento: UN aviso de AUDUSD que cuenta los 2 intentos', !!d && d.avisos.filter(l => l.includes('AUDUSD')).length === 1 && d.avisos.some(l => /AUDUSD.*HTTP 403 en 2 intento/.test(l)), sin(d))
oraculo('MD05', 'un 503 no avisa (es la opcion (a): se acepta el retraso)', hay(d) && !d.avisos.some(l => l.includes('USDCAD')), sin(d))
const d2 = hayScript ? corre({ GBPJPY: [{ c: 0, l: ['  Storage GBPJPY/M1/2026.json: HTTP 403 · leido 0 bytes', retraso('GBPJPY', '2026-12-01', 0)] }] }) : null
oraculo('MD05', 'un 403 que NO es un intento al proveedor (otra linea del log) no cuenta', hay(d2) && d2.avisos.length === 0, sin(d2))
const e = hayScript ? corre({ USDCHF: [{ c: 2, corte: true, l: [intento('USDCHF', '2026-12-01', 1, 429)] }] }) : null
oraculo('MD05', '429 con corte: aviso del 429 de USDCHF y aviso del corte', !!e && e.avisos.some(l => /USDCHF.*HTTP 429 en 1 intento/.test(l)) && e.avisos.some(l => /corte por HTTP 429/.test(l)), sin(e))
oraculo('MD05', 'con el corte, el codigo sigue siendo el de antes (2)', !!e && e.final === 2, e ? `final ${e.final}` : '')
// F1M-03 (ronda interna de la mezcla, 1-326): el aviso del corte lleva lo que apunto el sh (el par), y el 403 no toca el codigo
oraculo('MD05', 'F1M-03b: el aviso del corte dice donde se corto (USDCHF)', !!e && e.avisos.some(l => /corte por HTTP 429: .*USDCHF/.test(l)), sin(e))
const dSin403 = hayScript ? corre({ AUDUSD: [{ c: 2, l: [intento('AUDUSD', '2026-12-01', 1, 503), retraso('AUDUSD', '2026-11-30', 1)] }, { c: 0, l: [intento('AUDUSD', '2026-12-01', 1, 503), retraso('AUDUSD', '2026-12-01', 0)] }], USDCAD: [{ c: 2, l: [intento('USDCAD', '2026-12-01', 1, 503), intento('USDCAD', '2026-12-01', 2, 503), retraso('USDCAD', '2026-11-30', 1)] }] }) : null
oraculo('MD05', 'F1M-03a: con 403 el codigo final es el mismo que con 503 en su lugar', !!d && !!dSin403 && d.final === dSin403.final, d && dSin403 ? `con 403 ${d.final} · con 503 ${dSin403.final}` : '')

titulo('5 · en Actions: anotacion y resumen del job')
const f = hayScript ? corre({ EURUSD: [{ c: 0, l: [retraso('EURUSD', '2026-11-25', 4)] }] }, { env: { GITHUB_ACTIONS: 'true', GITHUB_STEP_SUMMARY: '$SUMARIO' } }) : null
oraculo('MD05', 'cada aviso sale tambien como ::warning title=Mercado diario::', !!f && /^::warning title=Mercado diario::EURUSD: ultima vela 2026-11-25, 4 dias/m.test(f.salida), '')
oraculo('MD05', 'y en el resumen del job (GITHUB_STEP_SUMMARY), con el codigo', !!f && /Mercado diario: avisos \(codigo 0\)/.test(f.sumario ?? '') && /EURUSD: ultima vela 2026-11-25/.test(f.sumario ?? ''), f?.sumario ?? '(sin sumario)')
oraculo('MD05', 'fuera de Actions no hay anotaciones', hay(b) && !/::warning/.test(b.salida), '')
const ACT = { GITHUB_ACTIONS: 'true', GITHUB_STEP_SUMMARY: '$SUMARIO' }
const g = hayScript ? corre({}, { env: ACT }) : null
oraculo('MD05', 'F1M-03c: en Actions sin avisos, el resumen del job dice «- ninguno» y no hay ::warning', !!g && /Mercado diario: avisos \(codigo 0\)\n- ninguno/.test(g.sumario ?? '') && !/::warning/.test(g.salida), g?.sumario ?? '(sin sumario)')
const h = hayScript ? corre({ USDCHF: [{ c: 2, corte: true, l: [intento('USDCHF', '2026-12-01', 1, 429)] }] }, { env: ACT }) : null
oraculo('MD05', 'F1M-03d: el titulo del resumen del job lleva el codigo real (2 con el corte)', !!h && /Mercado diario: avisos \(codigo 2\)/.test(h.sumario ?? '') && h.final === 2, h?.sumario ?? '(sin sumario)')

titulo('6 · el aviso, atado al script REAL (F1M-01 y F1M-02, ronda interna de la mezcla 1-326)')
// el guion falso de arriba imita la linea; aqui se exige que el actualizar-diario.js real la escriba IGUAL
// y que el umbral del sh sea su MAX_DIAS_MERCADO_RETRASO (si uno cambia y el otro no, md05 en rojo)
const real = fs.readFileSync(REPO + 'scripts/actualizar-diario.js', 'utf8')
oraculo('MD05', 'F1M-01: actualizar-diario.js escribe «${P} ✓|⚠️ ultima <fecha> (retraso: <N> dia(s) de mercado)», la forma que lee el sh', real.includes('console.log(`  ${P} ${ok ? \'✓\' : \'⚠️\'} ultima ${ult.toISOString().slice(0,10)} (retraso: ${retraso} dia(s) de mercado)'), '')
oraculo('MD05', 'F1M-01: el guion falso imita esa forma (dos espacios, el par a 8, la marca, la fecha y N)', retraso('EURUSD', '2026-12-01', 3) === '  EURUSD   ⚠️ ultima 2026-12-01 (retraso: 3 dia(s) de mercado)', JSON.stringify(retraso('EURUSD', '2026-12-01', 3)))
const max = (real.match(/const MAX_DIAS_MERCADO_RETRASO = (\d+)/) ?? [])[1]
const umbral = hayScript ? (fs.readFileSync(SCRIPT, 'utf8').match(/AVISO_DIAS="\$\{AVISO_DIAS_LABORABLES:-(\d+)\}"/) ?? [])[1] : null
oraculo('MD05', 'F1M-02: el umbral por defecto del aviso es MAX_DIAS_MERCADO_RETRASO de actualizar-diario.js', !!max && max === umbral, `MAX ${max} · aviso ${umbral}`)
fin()
