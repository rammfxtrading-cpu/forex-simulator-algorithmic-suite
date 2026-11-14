/**
 * S14i (LA SUPERFICIE DE STORAGE: CLASES DE OPERADORES, COLACIONES Y EL CICLO DE VIDA) · ENSAYO EN POSTGRESQL 17 LOCAL
 * (CTO 14-nov, orden 1-257; Astra CORTESTOR1-01 y -02)
 *
 * Montaje: el Storage del 12/13-nov de pruebas/storage-supabase.mjs (el de mercado-001-bucket.mjs).
 *   1 en READ ONLY: corre, acaba en FIN, una sola SELECT, y no ejecuta ninguna funcion de la superficie
 *   2 montaje limpio: las cinco tablas, sus indices con su clase de operadores (del sistema) y su colacion, la colacion
 *     de cada columna (pg_catalog.default, oid 100), los dos disparadores internos de bucket_lifecycle_states; el
 *     resumen en cero
 *   3 CONTROL POSITIVO (las contrapruebas de Astra): la clase de operadores propia en el indice de bucket_lifecycle_states
 *     («NO ES DEL SISTEMA» en clase y en soporte), un disparador de sentencia en esa tabla, y la colacion
 *     public."default" en storage.buckets.name; el resumen los cuenta
 */
import { titulo, ver, oraculo, fin, fuente } from './lib.mjs'
import { BIN, hayPostgres, cluster } from './pg-ensayo.mjs'
import { PRODUCCION } from './estado-s04.mjs'
import * as S from './storage-supabase.mjs'
if (!hayPostgres()) { ver(`PostgreSQL 17 en ${BIN}: NO hay, la prueba no se ha ejecutado`, false); fin() }
const S14I = fuente('sql/consultas/s14i-superficie-storage.sql')
const pg = cluster()
const REALES = `alter table storage.objects add column metadata jsonb, add column updated_at timestamptz default now(), add column owner uuid, add column owner_id text;
alter table storage.objects rename constraint objects_bucket_id_fkey to "objects_bucketId_fkey";
create table storage.s3_multipart_uploads (id text primary key, bucket_id text not null references storage.buckets(id));
create table storage.s3_multipart_uploads_parts (id uuid primary key default gen_random_uuid(), upload_id text not null, bucket_id text not null references storage.buckets(id));
${S.TABLA_CICLO}`
const STO = [S.PROTECT_DELETE, S.UPDATE_UPDATED_AT, S.DISPARADORES_OBJETOS, S.TIPO_Y_VERSIONADO, S.COLUMNAS_CICLO, S.ENFORCE_BUCKET_NAME_LENGTH, S.PROTECT_BUCKET_CONTROL_COLUMNS, S.ENFORCE_BUCKET_LIFECYCLE_SERVICE_ROLE, S.FUNCIONES_CICLO, S.DISPARADORES_BUCKETS, S.DISPARADORES_CICLO, S.DUENO_STORAGE, S.DUENO_CICLO, S.FORMA_STORAGE].join('\n')
let n = 0
const monta = (extra = '') => {
  const db = `i${++n}`
  const pasos = [pg.psql(`create database ${db}`, 'postgres'), pg.psql(PRODUCCION, db), pg.psql(REALES, db), pg.psql(STO, db), ...(extra ? [pg.psql(extra, db)] : [])]
  if (!pasos.every(x => x.ok)) throw new Error(`montaje ${db}: ${pasos.map(x => x.err).join(' ')}`)
  return db
}
const s14i = db => pg.psql(`begin read only;\n${S14I}\nrollback;`, db)
const filas = (r, sec) => r.out.split('\n').filter(l => l.startsWith(`${sec}|`))
const ASTRA = `create sequence public.astra_calls; grant usage on sequence public.astra_calls to supabase_storage_admin;
create function public.astra_cmp(text,text) returns integer language plpgsql immutable strict as $$ begin perform nextval('public.astra_calls'); return pg_catalog.bttextcmp($1,$2); end $$;
create operator class public.astra_ops for type text using btree as operator 1 < (text,text), operator 2 <= (text,text), operator 3 = (text,text), operator 4 >= (text,text), operator 5 > (text,text), function 1 public.astra_cmp(text,text);
alter table storage.bucket_lifecycle_states drop constraint bucket_lifecycle_states_pkey;
create unique index bucket_lifecycle_states_pkey on storage.bucket_lifecycle_states(bucket_id public.astra_ops);
create function public.astra_disp() returns trigger language plpgsql as $$ begin perform nextval('public.astra_calls'); return null; end $$;
create trigger astra_cascada before delete on storage.bucket_lifecycle_states for each statement execute function public.astra_disp();
create collation public."default" (provider = icu, locale = 'und-u-ks-level1', deterministic = false);
do $coll$ declare t text; begin select pg_get_triggerdef(oid) into t from pg_trigger where tgrelid = 'storage.buckets'::regclass and tgname = 'enforce_bucket_name_length_trigger';
drop trigger enforce_bucket_name_length_trigger on storage.buckets; alter table storage.buckets alter column name type text collate public."default"; execute t; end $coll$;
alter sequence public.astra_calls restart with 1;`

try {
  pg.arranca()
  titulo('1 · solo lectura')
  const d0 = monta()
  const r0 = s14i(d0)
  oraculo('S14i', 'corre en READ ONLY y acaba en «FIN|s14i|consulta»', r0.ok && r0.out.trim().endsWith('FIN|s14i|consulta'), r0.err.slice(0, 300))
  oraculo('S14i', 'una sola SELECT: sin escrituras ni EXECUTE (fuera comentarios)', (() => { const sin = S14I.replace(/--.*$/gm, '').replace(/'[^']*'/g, "''"); return !/\b(insert|update|delete|truncate|alter|create|drop|grant|revoke|execute|perform|call|do)\b/i.test(sin) && (sin.match(/;/g) || []).length === 1 })())

  titulo('2 · el montaje limpio')
  oraculo('S14i', 'las cinco tablas normales, el indice de la PK de bucket_lifecycle_states con su clase pg_catalog.text_ops (del sistema), los dos disparadores internos y el resumen en cero', r0.ok
    && filas(r0, 'tabla').length === 5 && filas(r0, 'tabla').every(l => /\|relkind=r · particion=false · metodo=heap · hereda=0 · heredan=0 · /.test(l))
    && filas(r0, 'indice').includes('indice|storage.bucket_lifecycle_states · bucket_lifecycle_states_pkey|CREATE UNIQUE INDEX bucket_lifecycle_states_pkey ON storage.bucket_lifecycle_states USING btree (bucket_id)')
    && filas(r0, 'clase').some(l => /^clase\|storage\.bucket_lifecycle_states · bucket_lifecycle_states_pkey · columna 1\|pg_catalog\.text_ops \(oid \d+\) · familia pg_catalog\.text_ops \(oid \d+\) · metodo btree · del sistema$/.test(l))
    && filas(r0, 'clase').every(l => l.endsWith(' · del sistema'))
    && filas(r0, 'ciclo').length === 2 && filas(r0, 'ciclo').every(l => l.startsWith('ciclo|disparador interno|CREATE CONSTRAINT TRIGGER "RI_ConstraintTrigger_*" AFTER '))
    && /^resumen\|superficie\|5 tablas · \d+ indices · clases que no son del sistema: 0 · funciones y operadores de sus familias que no son del sistema: 0 · colaciones de indice que no son del sistema: 0 · columnas con una colacion distinta de pg_catalog\."default" \(oid 100\): 0$/m.test(r0.out), r0.out.split('\n').filter(l => /^(tabla|resumen|ciclo)\|/.test(l)).join(' / ').slice(0, 900))
  oraculo('S14i', 'la colacion de cada columna por su identidad (storage.buckets.name: oid=100 · esquema=pg_catalog · nombre=default · proveedor=d · determinista=true)', filas(r0, 'colacion').some(l => /^colacion\|storage\.buckets\.name\|oid=100 · esquema=pg_catalog · nombre=default · proveedor=d · determinista=true · locale=/.test(l)), filas(r0, 'colacion').slice(0, 3).join(' / '))

  titulo('3 · control positivo: las contrapruebas de Astra')
  const d = monta(ASTRA)
  const c0 = pg.psql('select last_value || \':\' || is_called from public.astra_calls', d).out
  const r = s14i(d)
  const c1 = pg.psql('select last_value || \':\' || is_called from public.astra_calls', d).out
  oraculo('S14i', 'la clase de operadores propia: «public.astra_ops … NO ES DEL SISTEMA» y su funcion de soporte en «soporte»', r.ok
    && filas(r, 'clase').some(l => /^clase\|storage\.bucket_lifecycle_states · bucket_lifecycle_states_pkey · columna 1\|public\.astra_ops \(oid \d+\) · familia public\.astra_ops \(oid \d+\) · metodo btree · NO ES DEL SISTEMA$/.test(l))
    && filas(r, 'soporte').some(l => /^soporte\|public\.astra_ops\|funcion de soporte public\.astra_cmp\(text, text\) · NO ES DEL SISTEMA$/.test(l)), [...filas(r, 'clase').filter(l => /astra/.test(l)), ...filas(r, 'soporte')].join(' / ') || r.err)
  oraculo('S14i', 'el disparador de sentencia de Astra en bucket_lifecycle_states sale en «ciclo»', filas(r, 'ciclo').some(l => /^ciclo\|disparador\|CREATE TRIGGER astra_cascada BEFORE DELETE ON storage\.bucket_lifecycle_states FOR EACH STATEMENT EXECUTE FUNCTION astra_disp\(\) · habilitado=O$/.test(l)), filas(r, 'ciclo').join(' / '))
  oraculo('S14i', 'la colacion homonima: «storage.buckets.name | oid=… · esquema=public · nombre=default · proveedor=i · determinista=false»', filas(r, 'colacion').some(l => /^colacion\|storage\.buckets\.name\|oid=\d+ · esquema=public · nombre=default · proveedor=i · determinista=false · locale=und-u-ks-level1$/.test(l)), filas(r, 'colacion').filter(l => /buckets\.name/.test(l)).join(' / '))
  oraculo('S14i', 'el resumen los cuenta (1 clase, 1 funcion de soporte, 1 columna con otra colacion; el indice bname de name hereda la colacion: 1 colacion de indice)', /^resumen\|superficie\|5 tablas · \d+ indices · clases que no son del sistema: 1 · funciones y operadores de sus familias que no son del sistema: 1 · colaciones de indice que no son del sistema: 1 · columnas con una colacion distinta de pg_catalog\."default" \(oid 100\): 1$/m.test(r.out), filas(r, 'resumen').join(' / '))
  oraculo('S14i', `consultarla no ejecuta la funcion de comparacion de Astra (${c0} → ${c1})`, c0 === c1, `${c0} → ${c1}`)
} finally { pg.cierra() }
fin()
