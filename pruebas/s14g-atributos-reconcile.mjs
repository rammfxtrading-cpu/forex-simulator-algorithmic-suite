/**
 * S14g (TODOS LOS ATRIBUTOS DE pg_proc DE storage.reconcile_lifecycle_state) · ENSAYO EN POSTGRESQL 17 LOCAL
 * (CTO 12-nov, orden 1-249: la funcion FIJADA de mercado-001 y s14; la s14f no la ve porque no es de ningun disparador)
 *
 *   1 en READ ONLY: corre, acaba en FIN; una sola SELECT
 *   2 control positivo: con la funcion del montaje (cuerpo byte a byte de la s14e del 12-nov, SECURITY DEFINER,
 *     search_path=pg_catalog, dueño supabase_storage_admin) da una fila con el md5 de prosrc medido y el md5 de
 *     pg_get_functiondef que lleva la lista de funciones fijadas de mercado-001; y (orden 1-250) la salida ENTERA es la
 *     s14g de produccion del 12-nov (transcrita del «Copy CSV» de Ramon, sql/consultas/salidas/…-transcrita.csv)
 *   3 sin la funcion: «NO EXISTE» y 0 firmas; con otra sobrecarga: dos filas y 2 firmas
 *   4 STRICT, LEAKPROOF, PARALLEL SAFE, COST, IMMUTABLE y SET cambian su campo y el md5 de pg_get_functiondef
 */
import { titulo, ver, oraculo, fin, fuente } from './lib.mjs'
import { BIN, hayPostgres, cluster, STUB } from './pg-ensayo.mjs'
import { TIPO_Y_VERSIONADO, COLUMNAS_CICLO, RECONCILE_LIFECYCLE_STATE, MD5_BUCKETS } from './storage-supabase.mjs'
if (!hayPostgres()) { ver(`PostgreSQL 17 en ${BIN}: NO hay, la prueba no se ha ejecutado`, false); fin() }
const S14G = fuente('sql/consultas/s14g-atributos-reconcile.sql')
const M1 = fuente('sql/mercado-001-bucket.sql')
const pg = cluster()
const STORAGE = `${TIPO_Y_VERSIONADO}\n${COLUMNAS_CICLO}\n${RECONCILE_LIFECYCLE_STATE}
do $r$ begin if not exists (select 1 from pg_roles where rolname = 'supabase_storage_admin') then create role supabase_storage_admin nologin; end if; end $r$;
alter function storage.reconcile_lifecycle_state(text, boolean) owner to supabase_storage_admin;`
let n = 0
const monta = (extra = '', { sin = false } = {}) => {
  const db = `g${++n}`
  const pasos = [pg.psql(`create database ${db}`, 'postgres'), pg.psql(STUB, db), ...(sin ? [] : [pg.psql(STORAGE, db)]), ...(extra ? [pg.psql(extra, db)] : [])]
  if (!pasos.every(x => x.ok)) throw new Error(`montaje ${db}: ${pasos.map(x => x.err).join(' ')}`)
  return db
}
const s14g = db => pg.psql(`begin read only;\n${S14G}\nrollback;`, db)
const funciones = r => r.out.split('\n').filter(l => l.startsWith('funcion|'))
const campo = (l, k) => new RegExp(`(?:^|[ |])${k}=([^ ]+)`).exec(l)?.[1]
try {
  pg.arranca()
  titulo('1 · solo lectura')
  const d = monta()
  const r = s14g(d)
  oraculo('S14g', 'corre en READ ONLY y acaba en «FIN|s14g|consulta»', r.ok && r.out.trim().endsWith('FIN|s14g|consulta'), r.err.slice(0, 200))
  oraculo('S14g', 'una sola SELECT: sin escrituras ni EXECUTE (fuera comentarios)', (() => { const sin = S14G.replace(/--.*$/gm, '').replace(/'[^']*'/g, "''"); return !/\b(insert|update|delete|truncate|alter|create|drop|grant|revoke|execute|perform|call|do)\b/i.test(sin) && (sin.match(/;/g) || []).length === 1 })())

  titulo('2 · control positivo: la funcion del montaje (la medida el 12-nov)')
  const fs = funciones(r)
  const claves = ['functiondef md5', 'prosrc md5', 'prokind', 'proretset', 'prorettype', 'pronargs', 'proargtypes', 'proargmodes', 'proargnames', 'proargdefaults', 'pronargdefaults', 'proisstrict', 'proleakproof', 'proparallel', 'provolatile', 'prosecdef', 'proconfig', 'procost', 'prorows', 'lenguaje', 'dueño']
  const defLista = /names=\{target_bucket_id,policy_changed\}\|defaults=-\|ndefaults=0\|cost=100\|rows=0\|def=([0-9a-f]{32})'::text, 'CTO 12-nov'::text\)/.exec(M1)?.[1]
  ver('control: la lista de funciones fijadas de mercado-001 lleva un def= para reconcile_lifecycle_state', !!defLista, defLista)
  oraculo('S14g', 'una fila con los 21 campos (mismo formato que la s14f), «1 firmas», el md5 de prosrc medido el 12-nov (568b6454…) y la ficha de la s14e', fs.length === 1 && claves.every(k => fs[0].includes(`${k}=`)) && r.out.includes('resumen|firmas|1 firmas de storage.reconcile_lifecycle_state')
    && fs[0].startsWith('funcion|storage.reconcile_lifecycle_state(target_bucket_id text, policy_changed boolean)|')
    && campo(fs[0], 'md5') !== undefined && fs[0].includes(`prosrc md5=${MD5_BUCKETS.reconcile_lifecycle_state} `) && campo(fs[0], 'prosecdef') === 'true' && campo(fs[0], 'proconfig') === '{search_path=pg_catalog}'
    && campo(fs[0], 'prorettype') === 'void' && campo(fs[0], 'provolatile') === 'v' && campo(fs[0], 'dueño') === 'supabase_storage_admin' && campo(fs[0], 'lenguaje') === 'plpgsql', fs.join(' / '))
  oraculo('S14g', 'el md5 de pg_get_functiondef del ensayo es el que lleva la lista de mercado-001 (lo que la s14g de produccion tiene que confirmar)', fs.length === 1 && fs[0].includes(`functiondef md5=${defLista} `), fs.join(' / '))
  oraculo('S14g', 'en el montaje: prokind=f, proretset=false, pronargs=2, sin STRICT ni LEAKPROOF, PARALLEL u, COST 100, ROWS 0', fs.length === 1 && campo(fs[0], 'prokind') === 'f' && campo(fs[0], 'proretset') === 'false' && campo(fs[0], 'pronargs') === '2' && campo(fs[0], 'proisstrict') === 'false' && campo(fs[0], 'proleakproof') === 'false' && campo(fs[0], 'proparallel') === 'u' && campo(fs[0], 'procost') === '100' && campo(fs[0], 'prorows') === '0', fs.join(' / '))

  // orden 1-250: la s14g de PRODUCCION del 12-nov (CSV con comillas): el montaje la reproduce fila a fila
  const leeCsv = p => { const s = fuente(p), filas = []; let fila = [], c = '', q = false
    for (let i = 0; i < s.length; i++) { const ch = s[i]
      if (q) { if (ch === '"') { if (s[i + 1] === '"') { c += '"'; i++ } else q = false } else c += ch }
      else if (ch === '"') q = true; else if (ch === ',') { fila.push(c); c = '' } else if (ch === '\r') {} else if (ch === '\n') { fila.push(c); filas.push(fila); fila = []; c = '' } else c += ch }
    if (c || fila.length) { fila.push(c); filas.push(fila) }
    return filas.slice(1) }
  const prod = leeCsv('sql/consultas/salidas/s14g-atributos-reconcile-2026-11-12-transcrita.csv').map(x => x.join('|'))
  oraculo('S14g', `la s14g del montaje es, fila a fila, la de produccion del 12-nov (${prod.length} filas: la funcion, el resumen y FIN)`, prod.length === 3 && JSON.stringify(r.out.split('\n')) === JSON.stringify(prod), r.out.split('\n').filter(x => !prod.includes(x)).concat(prod.filter(x => !r.out.includes(x)).map(x => 'falta: ' + x)).join(' / ').slice(0, 500))
  ver('control: la medida de produccion lleva el def= de la lista de mercado-001', prod.some(x => x.includes(`functiondef md5=${defLista} `)))

  titulo('3 · sin la funcion, y con otra firma')
  const r0 = s14g(monta('', { sin: true }))
  oraculo('S14g', 'sin la funcion: una fila «NO EXISTE», «0 firmas» y FIN', r0.ok && funciones(r0).join('/') === 'funcion|storage.reconcile_lifecycle_state|NO EXISTE' && r0.out.includes('resumen|firmas|0 firmas') && r0.out.trim().endsWith('FIN|s14g|consulta'), r0.out)
  const r2 = s14g(monta(`create function storage.reconcile_lifecycle_state(x text) returns void language sql as $f$ select $f$;`))
  oraculo('S14g', 'con otra sobrecarga: las dos firmas, cada una con su fila, y «2 firmas»', r2.ok && funciones(r2).length === 2 && funciones(r2).some(l => l.startsWith('funcion|storage.reconcile_lifecycle_state(x text)|')) && r2.out.includes('resumen|firmas|2 firmas'), funciones(r2).join(' / '))

  titulo('4 · cada atributo cambia su campo y el md5 de pg_get_functiondef')
  const fn = 'storage.reconcile_lifecycle_state(text, boolean)'
  const base = fs[0]
  for (const [nombre, alter, k, v] of [
    ['STRICT', 'strict', 'proisstrict', 'true'], ['LEAKPROOF', 'leakproof', 'proleakproof', 'true'], ['PARALLEL SAFE', 'parallel safe', 'proparallel', 's'],
    ['COST 7', 'cost 7', 'procost', '7'], ['IMMUTABLE', 'immutable', 'provolatile', 'i'], ['SECURITY INVOKER', 'security invoker', 'prosecdef', 'false'], ['SET work_mem', "set work_mem = '64kB'", 'proconfig', '{search_path=pg_catalog,work_mem=64kB}'],
  ]) {
    const l = funciones(s14g(monta(`alter function ${fn} ${alter};`)))[0]
    oraculo('S14g', `${nombre}: ${k}=${v} y el md5 de pg_get_functiondef cambia`, !!l && campo(l, k) === v && campo(l, 'md5') !== campo(base, 'md5'), `${l?.slice(0, 200)}`)
  }
} finally { pg.cierra() }
fin()
