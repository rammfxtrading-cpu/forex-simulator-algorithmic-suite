/**
 * MERCADO-001-COMPRUEBA Y LA S14 NUEVA · SOLO CATALOGO (contrato r5 del corte-storage,
 * revisiones-suite/2026-11-14-corte-storage-r5-contrato.md, § 2 y § 4; orden 1-258; CTO 1-259: D2 sin la condicion 1,
 * D4 sin la s14i). ESCRITA ANTES QUE EL SQL (orden 1-259). Mientras no existan sql/mercado-001-comprueba.sql y la s14
 * nueva, FALLA: «no implementado (pendiente del SÍ de Astra)»; el montaje y los testigos se comprueban igual.
 *
 * ─── CONTRATO DE IMPLEMENTACION QUE FIJA ESTA PRUEBA (propuesto; lo que Astra cambie, se cambia aqui) ───
 * sql/mercado-001-comprueba.sql
 *   · Forma: la primera orden «begin read only», la segunda «set local search_path = pg_catalog, pg_temp», la ultima
 *     «rollback»; fuera de comentarios y literales, ni insert, update, delete, truncate, create, alter, drop, grant,
 *     revoke, lock, copy, call, execute ni set role; ningun FROM/JOIN de una tabla de storage.*. Solo pg_catalog.
 *   · Bien: la ultima linea de la salida (psql -tA) es «FIN|mercado-001-comprueba|solo lectura».
 *   · Cada guarda es UN «raise exception '<frase>…'» (el patron DO + informe + raise del editor), con estas frases:
 *       G1 «mercado-001-comprueba: pegala ENTERA, con su BEGIN READ ONLY, su SET LOCAL y su ROLLBACK (transaction_read_only=»
 *       G2 «mercado-001-comprueba: la RLS de storage.objects esta apagada»
 *       G3 «mercado-001-comprueba: no se puede acreditar la lista blanca»                      (contexto, E2R2-01)
 *       G4 «mercado-001-comprueba: politicas de storage NO RECONOCIDAS»                         (+ sus nombres)
 *       G5 «mercado-001-comprueba: politicas de storage.objects aplicables a anon, authenticated o public sobre un bucket
 *           no reconocido»                                                                     (+ sus nombres)
 *     Los mutantes de esta prueba quitan cada guarda sustituyendo su raise por «null;»: cada frase, una sola vez.
 *   · SUPUESTOS (no los fija el contrato; preguntas para Astra): los buckets reconocidos son {forex-data} (el de
 *     produccion, s04); una politica de storage.buckets nunca es reconocida (la capa 1 no acredita ninguna).
 * sql/consultas/s14-mercado-storage.sql (la s14 nueva)
 *   · La forma de hoy (BEGIN READ ONLY; SET LOCAL search_path; UNA SELECT; ROLLBACK) y «FIN|s14|consulta», sin leer
 *     filas de storage.*: ni la fila «bucket|mercado|…» ni recuentos de objetos.
 *   · «rls|storage.objects …rls=false…PARAR» con la RLS apagada; «politica|<nombre>|…NO RECONOCIDA» (como hoy);
 *     «aplicable|<nombre>|…PARAR» para la de G5; «cerrojo|…» como hoy; y la guarda «s14: pegala ENTERA…» de hoy.
 *   · Mientras la s14 siga leyendo filas de storage.buckets o storage.objects, es la de r4q: «no implementada».
 *
 * Montaje: el de pruebas/mercado-001-bucket.mjs (produccion segun s04 y el Storage de Supabase de storage-supabase.mjs),
 * PostgreSQL 17 de ensayo (pg-ensayo.mjs), datos inventados. Testigos: funciones de public que avisan (NOTICE
 * «TESTIGO») y llaman a nextval: si algo las ejecuta, se ve en stderr, en la secuencia o en el error de READ ONLY.
 */
import { readFileSync, existsSync } from 'node:fs'
import path from 'node:path'
import { titulo, ver, oraculo, fin, REPO } from './lib.mjs'
import { BIN, hayPostgres, cluster } from './pg-ensayo.mjs'
import { PRODUCCION } from './estado-s04.mjs'
import { PROTECT_DELETE, UPDATE_UPDATED_AT, DISPARADORES_OBJETOS, COLUMNAS_CICLO, TIPO_Y_VERSIONADO, ENFORCE_BUCKET_NAME_LENGTH, PROTECT_BUCKET_CONTROL_COLUMNS, ENFORCE_BUCKET_LIFECYCLE_SERVICE_ROLE, FUNCIONES_CICLO, DISPARADORES_BUCKETS, DISPARADORES_CICLO, DUENO_STORAGE, DUENO_CICLO, FORMA_STORAGE, TABLA_CICLO } from './storage-supabase.mjs'
if (!hayPostgres()) { ver(`PostgreSQL 17 en ${BIN}: NO hay, la prueba no se ha ejecutado`, false); fin() }

// PRUEBA_COMPRUEBA_SQL / PRUEBA_S14_SQL=<ruta absoluta>: los mismos casos contra otro texto (validar el arnes con una
// referencia o con mutantes; nunca en la tanda)
const RUTA_M = process.env.PRUEBA_COMPRUEBA_SQL || path.join(REPO, 'sql/mercado-001-comprueba.sql')
const RUTA_S14 = process.env.PRUEBA_S14_SQL || path.join(REPO, 'sql/consultas/s14-mercado-storage.sql')
const MC = existsSync(RUTA_M) ? readFileSync(RUTA_M, 'utf8') : null
const S14 = readFileSync(RUTA_S14, 'utf8')
const sinComentarios = t => t.replace(/--.*$/gm, '')
const leeFilasStorage = t => /\b(from|join)\s+(only\s+)?storage\.\w+/i.test(sinComentarios(t).replace(/'(?:[^']|'')*'/g, "''"))
const S14_NUEVA = !leeFilasStorage(S14)
const G = {
  G1: 'mercado-001-comprueba: pegala ENTERA, con su BEGIN READ ONLY, su SET LOCAL y su ROLLBACK (transaction_read_only=',
  G2: 'mercado-001-comprueba: la RLS de storage.objects esta apagada',
  G3: 'mercado-001-comprueba: no se puede acreditar la lista blanca',
  G4: 'mercado-001-comprueba: politicas de storage NO RECONOCIDAS',
  G5: 'mercado-001-comprueba: politicas de storage.objects aplicables a anon, authenticated o public sobre un bucket no reconocido',
}
const FIN_M = 'FIN|mercado-001-comprueba|solo lectura', FIN_S14 = 'FIN|s14|consulta'
const EDITOR = 'set search_path = "$user", public, extensions;\n'
const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
// el mutante de una guarda: su raise (la frase, el resto del literal y sus argumentos) por «null;». null si no esta UNA vez
const sinGuarda = (sql, frase) => { const re = new RegExp(`raise exception '${esc(frase)}(?:[^']|'')*'[^;]*;`, 'g'); const m = sql.match(re); return m?.length === 1 ? sql.replace(re, 'null;') : null }

const pg = cluster()
const REALES = `alter table storage.objects add column metadata jsonb, add column updated_at timestamptz default now(), add column owner uuid, add column owner_id text;
alter table storage.objects rename constraint objects_bucket_id_fkey to "objects_bucketId_fkey";
create table storage.s3_multipart_uploads (id text primary key, bucket_id text not null references storage.buckets(id));
create table storage.s3_multipart_uploads_parts (id uuid primary key default gen_random_uuid(), upload_id text not null, bucket_id text not null references storage.buckets(id));
${TABLA_CICLO}`
const STORAGE_SUPABASE = `${PROTECT_DELETE}\n${UPDATE_UPDATED_AT}\n${DISPARADORES_OBJETOS}\n${TIPO_Y_VERSIONADO}\n${COLUMNAS_CICLO}\n${ENFORCE_BUCKET_NAME_LENGTH}\n${PROTECT_BUCKET_CONTROL_COLUMNS}\n${ENFORCE_BUCKET_LIFECYCLE_SERVICE_ROLE}\n${FUNCIONES_CICLO}\n${DISPARADORES_BUCKETS}\n${DISPARADORES_CICLO}\n${DUENO_STORAGE}\n${DUENO_CICLO}\n${FORMA_STORAGE}`
const SUPA = `grant usage on schema storage to anon, authenticated; grant all on storage.objects, storage.buckets to anon, authenticated;`
// unas filas en storage.objects ANTES de los testigos (para que ANALYZE y los indices tengan algo que evaluar en los controles)
const FILAS = `insert into storage.objects (bucket_id, name) values ('forex-data', 'EURUSD/M1/2026.json'), ('forex-data', 'GBPUSD/M1/2026.json');`
let n = 0
const monta = (extra = '') => {
  const db = `c${++n}`
  const pasos = [pg.psql(`create database ${db}`, 'postgres'), pg.psql(PRODUCCION, db), pg.psql(REALES, db), pg.psql(STORAGE_SUPABASE, db), pg.psql(SUPA + FILAS, db), ...(extra ? [pg.psql(extra, db)] : [])]
  if (!pasos.every(x => x.ok)) throw new Error(`montaje ${db}: ${pasos.map(x => x.err).filter(Boolean).join(' ')}`)
  return db
}
const estado = db => pg.psql(`select coalesce(string_agg(id || ':' || public || ':' || coalesce(file_size_limit::text, '-'), ',' order by id), '') from storage.buckets;
select count(*) || ':' || coalesce(string_agg(policyname, ',' order by policyname), '') from pg_policies where schemaname = 'storage';
select count(*) from storage.objects;
select relrowsecurity from pg_class where oid = 'storage.objects'::regclass;`, db).out
const err1 = r => (r.err.split('\n').find(l => /ERROR/.test(l)) || r.err.split('\n')[0] || '').replace(/^.*ERROR:\s+/, '')
const ultima = r => r.out.trim().split('\n').slice(-1)[0] ?? ''
const corre = (sql, db, prefijo = '') => pg.psql(prefijo + sql, db)
// antes del ROLLBACK final: los bloqueos que la sesion tiene sobre relaciones de storage.* y si se asigno un xid (escritura)
const SONDA_FINAL = `select 'locks|' || pg_catalog.count(*) from pg_catalog.pg_locks l join pg_catalog.pg_class c on c.oid = l.relation where l.locktype = 'relation' and l.pid = pg_catalog.pg_backend_pid() and c.relnamespace = 'storage'::regnamespace;
select 'xid|' || coalesce(pg_catalog.txid_current_if_assigned()::text, 'ninguno');
`
const conSondaFinal = (sql, antes = '') => { const k = sql.lastIndexOf('rollback;'); return k < 0 ? null : sql.slice(0, k) + antes + SONDA_FINAL + sql.slice(k) }
const leeSonda = r => ({ locks: (r.out.match(/^locks\|(\d+)$/m) ?? [])[1], xid: (r.out.match(/^xid\|(.+)$/m) ?? [])[1] })

// ── los TESTIGOS: estadistica extendida, indice con opclass ajena, disparadores y 25 operadores exactos de public
const TESTIGO_F = `create sequence public.cp_calls; grant usage on sequence public.cp_calls to public;
create function public.cp_f() returns text language plpgsql immutable as $$ begin raise notice 'TESTIGO cp_f'; perform pg_catalog.nextval('public.cp_calls'); return ''; end $$;
create function public.cp_cmp(text, text) returns integer language plpgsql immutable strict as $$ begin raise notice 'TESTIGO cp_cmp'; perform pg_catalog.nextval('public.cp_calls'); return pg_catalog.bttextcmp($1, $2); end $$;
create function public.cp_tf() returns trigger language plpgsql as $$ begin raise notice 'TESTIGO cp_tf'; perform pg_catalog.nextval('public.cp_calls'); return null; end $$;`
const ESTADISTICAS = `create statistics storage.cp_st_b on (name || public.cp_f()) from storage.buckets;
create statistics storage.cp_st_o on (name || public.cp_f()) from storage.objects;`
const OPCLASS = `create operator class public.cp_ops for type text using btree as operator 1 pg_catalog.<(text, text), operator 2 pg_catalog.<=(text, text), operator 3 pg_catalog.=(text, text), operator 4 pg_catalog.>=(text, text), operator 5 pg_catalog.>(text, text), function 1 public.cp_cmp(text, text);
create index cp_i_b on storage.buckets (name public.cp_ops);
create index cp_i_o on storage.objects (name public.cp_ops);`
const DISPARADORES = `create trigger cp_t_b before insert or update or delete on storage.buckets for each statement execute function public.cp_tf();
create trigger cp_t_o before insert or update or delete on storage.objects for each statement execute function public.cp_tf();
create trigger cp_t_t before truncate on storage.objects for each statement execute function public.cp_tf();`
const OPS = [
  ['=', 'oid', 'integer', 'boolean', '$1 operator(pg_catalog.=) $2::oid'], ['<>', 'oid', 'integer', 'boolean', '$1 operator(pg_catalog.<>) $2::oid'], ['>=', 'oid', 'integer', 'boolean', '$1 operator(pg_catalog.>=) $2::oid'], ['>', 'oid', 'integer', 'boolean', '$1 operator(pg_catalog.>) $2::oid'],
  ['=', 'oid', 'regclass', 'boolean', '$1 operator(pg_catalog.=) $2::oid'], ['<>', 'oid', 'regclass', 'boolean', '$1 operator(pg_catalog.<>) $2::oid'], ['=', 'oid', 'regnamespace', 'boolean', '$1 operator(pg_catalog.=) $2::oid'], ['<>', 'oid', 'regnamespace', 'boolean', '$1 operator(pg_catalog.<>) $2::oid'],
  ['=', 'oid', 'regoperator', 'boolean', '$1 operator(pg_catalog.=) $2::oid'], ['=', 'oid', 'regproc', 'boolean', '$1 operator(pg_catalog.=) $2::oid'], ['=', 'regproc', 'regproc', 'boolean', '$1::oid operator(pg_catalog.=) $2::oid'], ['=', 'regclass', 'regclass', 'boolean', '$1::oid operator(pg_catalog.=) $2::oid'],
  ['||', 'text', 'name', 'text', '$1 operator(pg_catalog.||) $2::text'], ['||', 'name', 'name', 'text', '$1::text operator(pg_catalog.||) $2::text'], ['||', 'name', 'text', 'text', '$1::text operator(pg_catalog.||) $2'], ['||', 'text', 'bigint', 'text', '$1 operator(pg_catalog.||) $2::text'],
  ['||', 'text', 'integer', 'text', '$1 operator(pg_catalog.||) $2::text'], ['||', 'text', 'boolean', 'text', '$1 operator(pg_catalog.||) $2::text'], ['||', 'text', 'oid', 'text', '$1 operator(pg_catalog.||) $2::text'], ['||', 'text', 'numeric', 'text', '$1 operator(pg_catalog.||) $2::text'],
  ['||', 'text', '"char"', 'text', '$1 operator(pg_catalog.||) $2::text'], ['||', 'text', 'smallint', 'text', '$1 operator(pg_catalog.||) $2::text'], ['<', 'oid', 'integer', 'boolean', '$1 operator(pg_catalog.<) $2::oid'], ['&', 'smallint', 'integer', 'integer', '$1::integer operator(pg_catalog.&) $2'], ['=', 'smallint', 'bigint', 'boolean', '$1::bigint operator(pg_catalog.=) $2'],
]
const OPERADORES = OPS.map(([op, l, r, ret, cuerpo], k) => `create function public.cp_op${k}(${l}, ${r}) returns ${ret} language plpgsql as $f$ begin raise notice 'TESTIGO cp_op${k}'; perform pg_catalog.nextval('public.cp_calls'); return ${cuerpo}; end $f$;
create operator public.${op} (leftarg = ${l}, rightarg = ${r}, function = public.cp_op${k});`).join('\n')
// (con operadores calificados: el «text || boolean» plantado en public la contaria a ella misma)
const llamadas = db => pg.psql(`select last_value::text operator(pg_catalog.||) ':' operator(pg_catalog.||) is_called::text from public.cp_calls`, db).out
const reinicia = db => pg.psql('alter sequence public.cp_calls restart with 1', db)
const sinLlamar = (r, db) => !/TESTIGO/.test(r.err) && llamadas(db) === '1:false'

const POL = (nombre, def, tabla = 'objects') => `create policy "${nombre}" on storage.${tabla} ${def};`
const ALUMNOS = `do $r$ begin if not exists (select 1 from pg_roles where rolname = 'alumnos') then create role alumnos nologin; end if; end $r$; grant alumnos to authenticated;`
const OP_ASTRA = `create function public.igual(text,text) returns boolean language sql immutable as $$ select ($1 operator(pg_catalog.=) $2) or ($1 operator(pg_catalog.=) 'mercado' and $2 operator(pg_catalog.=) 'forex-data') $$; create operator public.= (leftarg=text,rightarg=text,function=public.igual);`
const NO_RECONOCIDAS = [
  ['astra-is-false', `for select to public using ((bucket_id = 'forex-data') is false)`],
  ['astra-case', `for select to public using (case when bucket_id = 'forex-data' then true else true end)`],
  ['or', `for select to public using (bucket_id = 'forex-data' or bucket_id = 'otro')`],
  ['not', `for select to public using (not (bucket_id <> 'forex-data'))`],
  ['true', `for select to authenticated using (true)`],
  ['sin-bucket', `for insert to authenticated with check (owner = auth.uid())`],
  ['restrictiva', `as restrictive for select to public using (auth.uid() is not null)`],
  ['wc-or-en-update', `for update to public using (bucket_id = 'forex-data') with check (bucket_id = 'forex-data' or true)`],
]
const NOMBRAN_MERCADO = [
  ['nombra-mercado', `for select to authenticated using (bucket_id = 'mercado')`],
  ['mercado-en-otro-termino', `for select to public using (bucket_id = 'forex-data' and name <> 'mercado')`],
]
// reconocidas por su forma (un bucket ≠ mercado), aplicables a alumnos, sobre un bucket que no es de los reconocidos
const APLICABLES = [
  ['avatares-select-authenticated', `for select to authenticated using (bucket_id = 'avatares' and owner = auth.uid())`],
  ['avatares-insert-anon', `for insert to anon with check (bucket_id = 'avatares')`],
  ['avatares-delete-public', `for delete to public using (bucket_id = 'avatares')`],
  ['avatares-all-authenticated', `for all to authenticated using (bucket_id = 'avatares')`],
  ['avatares-update-por-pertenencia', `for update to alumnos using (bucket_id = 'avatares')`],
]

try {
  pg.arranca()
  titulo('0 · el montaje y los testigos (controles positivos: cada testigo SI se ejecuta cuando algo toca la tabla)')
  const TODOS = TESTIGO_F + '\n' + ESTADISTICAS + '\n' + OPCLASS + '\n' + DISPARADORES + '\n' + OPERADORES
  const dT = monta(TODOS)
  {
    reinicia(dT); const a = pg.psql('analyze storage.buckets; analyze storage.objects;', dT)
    ver('control: la estadistica extendida ajena se ejecuta en un ANALYZE de storage.buckets/objects', a.ok && /TESTIGO cp_f/.test(a.err) && llamadas(dT) !== '1:false', `${llamadas(dT)} · ${a.err.slice(0, 120)}`)
    reinicia(dT); const i = pg.psql(`begin; insert into storage.objects (bucket_id, name) values ('forex-data', 'AUDUSD/M1/2026.json'), ('forex-data', 'NZDUSD/M1/2026.json'); rollback;`, dT)
    ver('control: el indice con la opclass ajena compara (y el disparador salta) en un INSERT en storage.objects', i.ok && /TESTIGO cp_cmp/.test(i.err) && /TESTIGO cp_tf/.test(i.err) && llamadas(dT) !== '1:false', `${llamadas(dT)} · ${i.err.slice(0, 160)}`)
    reinicia(dT); const u = pg.psql(`begin; update storage.buckets set name = name where false; rollback;`, dT)
    ver('control: el disparador por sentencia de storage.buckets salta en un UPDATE', u.ok && /TESTIGO cp_tf/.test(u.err) && llamadas(dT) !== '1:false', `${llamadas(dT)} · ${u.err.slice(0, 160)}`)
    reinicia(dT); const o = pg.psql(EDITOR + 'select count(*) from pg_catalog.pg_class c where c.oid = 1259;', dT)
    ver(`control: ${OPS.length} operadores exactos en public, y con el search_path del editor «oid = integer» llama al de public`, OPS.length === 25 && pg.psql("select count(*) from pg_operator where oprnamespace = 'public'::regnamespace", dT).out === '25' && o.ok && llamadas(dT) !== '1:false', `${llamadas(dT)}`)
    reinicia(dT); const ro = pg.psql(`begin read only; select count(*) from storage.objects where name operator(public.=) 1; rollback;`, dT)
    ver('control: dentro de READ ONLY, un testigo que se ejecuta deja NOTICE «TESTIGO» o falla por nextval (se ve igual)', /TESTIGO|read-only transaction|operator does not exist/.test(ro.err), ro.err.slice(0, 160))
    reinicia(dT)
    const conLectura = conSondaFinal('begin read only;\nselect 1;\nrollback;\n', 'select pg_catalog.count(*) from storage.buckets;\n')
    // (en una base sin testigos: con ellos, el planificador de esa lectura ya ejecuta cp_f y la transaccion READ ONLY aborta)
    const sL = leeSonda(pg.psql(conLectura, monta()))
    ver('control: la sonda de bloqueos ve una lectura de storage.buckets (locks > 0) y la de xid dice «ninguno» en READ ONLY', Number(sL.locks) > 0 && sL.xid === 'ninguno', JSON.stringify(sL))
    reinicia(dT)
  }

  titulo('1 · sql/mercado-001-comprueba.sql')
  if (MC === null) {
    oraculo('MC', `${path.relative(REPO, RUTA_M)}: no implementado (pendiente del SÍ de Astra al contrato r5)`, false)
  } else {
    const ord = sinComentarios(MC).replace(/'(?:[^']|'')*'/g, "''").split(';').map(x => x.trim()).filter(Boolean)
    const cuerpo = ord.slice(2, -1).join(';\n')
    oraculo('MC-FORMA', 'begin read only; set local search_path = pg_catalog, pg_temp; …; rollback — sin escrituras, DDL, LOCK, EXECUTE ni SET ROLE (fuera comentarios y literales) y sin FROM/JOIN de storage.*',
      ord[0] === 'begin read only' && ord[1] === 'set local search_path = pg_catalog, pg_temp' && ord.at(-1) === 'rollback' && !/\b(insert|update|delete|truncate|create|alter|drop|grant|revoke|lock|copy|call|execute)\b|\bset\s+(local\s+)?role\b|\bset\s+session\b/i.test(cuerpo) && !leeFilasStorage(MC), `${ord[0]} · ${ord[1]} · ${ord.at(-1)}`)
    for (const [g, frase] of Object.entries(G)) oraculo('MC-FORMA', `la guarda ${g} es un raise con su frase, una sola vez («${frase.slice(23, 80)}…»)`, sinGuarda(MC, frase) !== null)

    // limpio, positivos
    for (const [nombre, extra] of [['montaje de produccion (sin politicas)', ''], ['con «lectura forex» (select to public, forex-data)', POL('lectura forex', `for select to public using (bucket_id = 'forex-data')`)], ['una politica de avatares solo para service_role', POL('solo servicio', `for all to service_role using (bucket_id = 'avatares')`)]]) {
      const d = monta(extra), a = estado(d), r = corre(MC, d)
      oraculo('MC-BIEN', `${nombre}: acaba en «${FIN_M}» y nada cambia`, r.ok && ultima(r) === FIN_M && estado(d) === a, err1(r) || ultima(r))
    }
    // solo lectura: sin xid, sin bloqueos en storage.*, nada cambia
    {
      const d = monta(POL('lectura forex', `for select to public using (bucket_id = 'forex-data')`)), a = estado(d)
      const t = conSondaFinal(MC), r = t ? corre(t, d) : { ok: false, out: '', err: 'sin rollback final' }, s = leeSonda(r)
      oraculo('MC-LECTURA', 'solo lectura: dentro de su transaccion no se asigna xid (no escribe) y no tiene ningun bloqueo sobre storage.* (no planifica sobre sus tablas); nada cambia', r.ok && s.xid === 'ninguno' && s.locks === '0' && estado(d) === a, `${JSON.stringify(s)} · ${err1(r)}`)
    }
    // los testigos: tal cual, con el search_path del editor
    {
      reinicia(dT)
      const r = corre(MC, dT, EDITOR)
      oraculo('MC-TESTIGOS', `con la estadistica ajena, el indice con opclass ajena, los disparadores y los ${OPS.length} operadores de public, pegada tal cual con el search_path del editor: acaba en FIN y no ejecuta ninguno (${llamadas(dT)})`, r.ok && ultima(r) === FIN_M && sinLlamar(r, dT), (r.err.match(/TESTIGO \w+/g) ?? []).join(',') || err1(r) || `ultima: ${ultima(r)}`)
      reinicia(dT)
    }
    // G2 RLS
    {
      const d = monta('alter table storage.objects disable row level security;'), r = corre(MC, d)
      oraculo('MC-G2', 'la RLS de storage.objects apagada: aborta con G2', !r.ok && r.err.includes(G.G2), err1(r))
    }
    // G4 no reconocidas, y las que nombran mercado, y una de storage.buckets
    for (const [nombre, def, tabla] of [...NO_RECONOCIDAS, ...NOMBRAN_MERCADO, ['buckets-abierta', `for select to authenticated using (true)`, 'buckets']]) {
      const d = monta(POL(nombre, def, tabla)), a = estado(d), r = corre(MC, d)
      oraculo('MC-G4', `${tabla === 'buckets' ? 'storage.buckets' : 'storage.objects'} «${nombre}»: aborta con G4 nombrandola, y nada cambia`, !r.ok && r.err.includes(G.G4) && r.err.includes(nombre) && estado(d) === a, err1(r).slice(0, 200))
    }
    // G5 aplicables a alumnos sobre un bucket no reconocido
    for (const [nombre, def] of APLICABLES) {
      const d = monta(ALUMNOS + POL(nombre, def)), r = corre(MC, d)
      oraculo('MC-G5', `«${nombre}»: aborta con G5 nombrandola`, !r.ok && r.err.includes(G.G5) && r.err.includes(nombre), err1(r).slice(0, 200))
    }
    // G3 contexto: el operador de Astra
    {
      const d = monta(OP_ASTRA + `set search_path = public, pg_catalog; ${POL('escrita', `for insert to authenticated with check (bucket_id = 'forex-data')`)} reset search_path;`), r = corre(MC, d)
      oraculo('MC-G3', 'el operador «=» de Astra en public (E2R2-01): aborta con G3', !r.ok && r.err.includes(G.G3), err1(r).slice(0, 200))
    }
    // G1 pegala ENTERA
    {
      const suelta = MC.replace(/^begin read only;\n/m, '').replace(/^rollback;\n?/m, '')
      const r = corre(suelta, monta())
      oraculo('MC-G1', 'sin su BEGIN READ ONLY (el editor orden a orden): falla cerrada con G1', suelta !== MC && !r.ok && r.err.includes(G.G1), err1(r).slice(0, 200))
    }
    // un mutante por guarda: sin su raise, el mismo caso ya no aborta con esa frase (la guarda es la que lo ve)
    {
      const CASOS = {
        G1: [null, null],
        G2: ['alter table storage.objects disable row level security;', null],
        G3: [OP_ASTRA + `set search_path = public, pg_catalog; ${POL('escrita', `for insert to authenticated with check (bucket_id = 'forex-data')`)} reset search_path;`, null],
        G4: [POL('astra-case', NO_RECONOCIDAS[1][1]), null],
        G5: [ALUMNOS + POL('avatares-select-authenticated', APLICABLES[0][1]), null],
      }
      for (const [g, [extra]] of Object.entries(CASOS)) {
        const m = sinGuarda(MC, G[g])
        if (!m) { oraculo('MC-MUT', `mutante sin ${g}: no se puede construir (la frase no esta una vez en un raise)`, false); continue }
        const texto = g === 'G1' ? m.replace(/^begin read only;\n/m, '').replace(/^rollback;\n?/m, '') : m
        const r = corre(texto, monta(extra ?? ''))
        oraculo('MC-MUT', `mutante sin ${g}: el caso que la dispara ya no aborta con su frase (la guarda real es la que lo caza)`, !(r.err || '').includes(G[g]), (err1(r) || ultima(r)).slice(0, 160))
      }
    }
  }

  titulo('2 · la s14 nueva (solo catalogo)')
  if (!S14_NUEVA) {
    oraculo('S14N', `${path.relative(REPO, RUTA_S14)}: la s14 nueva no implementada (pendiente del SÍ de Astra): la de hoy aun lee filas de storage.buckets o storage.objects`, false)
  } else {
    const s14 = (db, prefijo = '') => pg.psql(prefijo + S14, db)
    oraculo('S14N-FORMA', 'BEGIN READ ONLY; SET LOCAL search_path = pg_catalog, pg_temp; UNA sola SELECT sin escrituras ni EXECUTE; ROLLBACK (fuera comentarios); sin FROM/JOIN de storage.*', (() => { const sin = sinComentarios(S14).replace(/'[^']*'/g, "''"); const ord = sin.split(';').map(x => x.trim()).filter(Boolean); return ord.length === 4 && ord[0] === 'begin read only' && ord[1] === 'set local search_path = pg_catalog, pg_temp' && ord[3] === 'rollback' && !/\b(insert|update|delete|truncate|alter|create|drop|grant|revoke|execute|perform|call|do|lock)\b/i.test(ord[2]) })() && !leeFilasStorage(S14))
    {
      const d = monta(POL('lectura forex', `for select to public using (bucket_id = 'forex-data')`))
      const r = s14(d)
      oraculo('S14N-BIEN', `montaje con «lectura forex»: acaba en «${FIN_S14}», con «rls|storage.objects …rls=true», «cerrojo|…», y sin la fila «bucket|mercado|…»`, r.ok && ultima(r) === FIN_S14 && /^rls\|storage\.objects[^\n]*rls=true/m.test(r.out) && /^cerrojo\|/m.test(r.out) && !/^bucket\|mercado\|/m.test(r.out), err1(r) || ultima(r))
      const t = conSondaFinal(S14), rs = t ? pg.psql(t, d) : { ok: false, out: '', err: 'sin rollback final' }, s = leeSonda(rs)
      oraculo('S14N-LECTURA', 'solo lectura: sin xid y sin ningun bloqueo sobre storage.*', rs.ok && s.xid === 'ninguno' && s.locks === '0', `${JSON.stringify(s)} · ${err1(rs)}`)
    }
    {
      reinicia(dT)
      const r = s14(dT, EDITOR)
      oraculo('S14N-TESTIGOS', `con los testigos plantados, pegada tal cual con el search_path del editor: acaba en FIN y no ejecuta ninguno (${llamadas(dT)})`, r.ok && ultima(r) === FIN_S14 && sinLlamar(r, dT), (r.err.match(/TESTIGO \w+/g) ?? []).join(',') || err1(r) || `ultima: ${ultima(r)}`)
      reinicia(dT)
    }
    {
      const r = s14(monta('alter table storage.objects disable row level security;'))
      oraculo('S14N-RLS', 'la RLS apagada: «rls|storage.objects …rls=false…PARAR»', r.ok && /^rls\|storage\.objects[^\n]*rls=false[^\n]*PARAR/m.test(r.out), r.out.split('\n').filter(l => l.startsWith('rls|')).join(' / ') || err1(r))
    }
    for (const [nombre, def] of [NO_RECONOCIDAS[1], NO_RECONOCIDAS[4], NOMBRAN_MERCADO[0]]) {
      const r = s14(monta(POL(nombre, def)))
      oraculo('S14N-POLITICA', `«${nombre}»: «politica|${nombre}|…NO RECONOCIDA»`, r.ok && new RegExp(`^politica\\|${esc(nombre)}\\|[^\\n]*NO RECONOCIDA`, 'm').test(r.out), r.out.split('\n').filter(l => l.includes(nombre)).join(' / ') || err1(r))
    }
    for (const [nombre, def] of [APLICABLES[0], APLICABLES[4]]) {
      const r = s14(monta(ALUMNOS + POL(nombre, def)))
      oraculo('S14N-APLICABLE', `«${nombre}»: «aplicable|${nombre}|…PARAR»`, r.ok && new RegExp(`^aplicable\\|${esc(nombre)}\\|[^\\n]*PARAR`, 'm').test(r.out), r.out.split('\n').filter(l => l.includes(nombre)).join(' / ') || err1(r))
    }
    {
      const suelta = S14.replace(/^begin read only;\n/m, '').replace(/^rollback;\n?/m, '')
      const r = pg.psql(suelta, monta())
      oraculo('S14N-ENTERA', 'sin su BEGIN READ ONLY: falla cerrada «s14: pegala ENTERA …»', suelta !== S14 && !r.ok && r.err.includes('s14: pegala ENTERA, con su BEGIN READ ONLY, su SET LOCAL y su ROLLBACK (transaction_read_only=off)'), err1(r).slice(0, 200))
    }
  }
} finally { pg.cierra() }
fin()
