/**
 * S14h (LO QUE SE EJECUTA CON UN INSERT EN STORAGE SIN SER DISPARADOR NI REGLA) · ENSAYO EN POSTGRESQL 17 LOCAL
 * (CTO 12-nov, orden 1-251: hallazgo del revisor interno del r4p, CHECK y DEFAULT con efecto)
 *
 * Montaje: el Storage del 12-nov de pruebas/storage-supabase.mjs (el de mercado-001-bucket.mjs).
 *   1 en READ ONLY: corre, acaba en FIN, una sola SELECT, y no ejecuta ninguna expresion (las funciones con efecto
 *     del control positivo no escriben nada mas al consultarla)
 *   2 montaje limpio: tablas, columnas con su DEFAULT, restricciones, indices, el enum storage.buckettype; ninguna
 *     funcion fuera de pg_catalog
 *   3 CONTROL POSITIVO (el ataque del revisor y su familia): un CHECK, un DEFAULT, una columna generada, un indice de
 *     expresion y uno de predicado, un dominio con CHECK y DEFAULT, un operador ajeno en un CHECK y un DEFAULT con
 *     nextval: cada uno sale con su funcion (por pg_depend) y su ficha, y el resumen los cuenta
 */
import { titulo, ver, oraculo, fin, fuente } from './lib.mjs'
import { BIN, hayPostgres, cluster } from './pg-ensayo.mjs'
import { PRODUCCION } from './estado-s04.mjs'
import * as S from './storage-supabase.mjs'
if (!hayPostgres()) { ver(`PostgreSQL 17 en ${BIN}: NO hay, la prueba no se ha ejecutado`, false); fin() }
const S14H = fuente('sql/consultas/s14h-expresiones-storage.sql')
const pg = cluster()
const REALES = `alter table storage.objects add column metadata jsonb, add column updated_at timestamptz default now(), add column owner uuid, add column owner_id text;
alter table storage.objects rename constraint objects_bucket_id_fkey to "objects_bucketId_fkey";
create table storage.s3_multipart_uploads (id text primary key, bucket_id text not null references storage.buckets(id));
create table storage.s3_multipart_uploads_parts (id uuid primary key default gen_random_uuid(), upload_id text not null, bucket_id text not null references storage.buckets(id));
${S.TABLA_CICLO}`
const STO = [S.PROTECT_DELETE, S.UPDATE_UPDATED_AT, S.DISPARADORES_OBJETOS, S.TIPO_Y_VERSIONADO, S.COLUMNAS_CICLO, S.ENFORCE_BUCKET_NAME_LENGTH, S.PROTECT_BUCKET_CONTROL_COLUMNS, S.ENFORCE_BUCKET_LIFECYCLE_SERVICE_ROLE, S.FUNCIONES_CICLO, S.DISPARADORES_BUCKETS, S.DISPARADORES_CICLO, S.DUENO_STORAGE, S.DUENO_CICLO].join('\n')
let n = 0
const monta = (extra = '') => {
  const db = `h${++n}`
  const pasos = [pg.psql(`create database ${db}`, 'postgres'), pg.psql(PRODUCCION, db), pg.psql(REALES, db), pg.psql(STO, db), ...(extra ? [pg.psql(extra, db)] : [])]
  if (!pasos.every(x => x.ok)) throw new Error(`montaje ${db}: ${pasos.map(x => x.err).join(' ')}`)
  return db
}
const s14h = db => pg.psql(`begin read only;\n${S14H}\nrollback;`, db)
const filas = (r, sec) => r.out.split('\n').filter(l => l.startsWith(`${sec}|`))
// el ataque del revisor (revisiones-suite/2026-11-12-corte-storage-evidencias/revisor-r4p/ataque.mjs) y su familia
const EFECTO = `create table public.efecto (que text);
create function storage.efecto(x text) returns boolean language plpgsql as $f$ begin insert into public.efecto values (x); return true; end $f$;
create function storage.efecto_inm(x text) returns text language plpgsql immutable as $f$ begin return x; end $f$;
create function storage.efecto_def() returns int language plpgsql as $f$ begin insert into public.efecto values ('default'); return 1; end $f$;
create function storage.efecto_gen(x text) returns text language plpgsql immutable as $f$ begin return x; end $f$;
create function public.efecto_eq(text, text) returns boolean language plpgsql immutable as $f$ begin return $1 = $2; end $f$;
create operator public.=== (leftarg = text, rightarg = text, function = public.efecto_eq);
create function storage.efecto_dom(x text) returns boolean language plpgsql immutable as $f$ begin return true; end $f$;
create function storage.efecto_domdef() returns text language plpgsql as $f$ begin return 'd'; end $f$;
create domain storage.dom_ataque as text default storage.efecto_domdef() check (storage.efecto_dom(value));
create sequence public.sec_ataque;`
const ATAQUE = `${EFECTO}
alter table storage.buckets add constraint ataque_check check (storage.efecto(id));
alter table storage.buckets add column ataque int default storage.efecto_def();
alter table storage.buckets add column ataque_gen text generated always as (storage.efecto_gen(id)) stored;
create index ataque_idx on storage.buckets (storage.efecto_inm(id));
create index ataque_pred on storage.buckets (id) where storage.efecto_inm(name) is not null;
alter table storage.buckets add column ataque_dom storage.dom_ataque;
alter table storage.objects add constraint ataque_op check (name operator(public.===) name) not valid;
alter table storage.buckets add column ataque_sec bigint default nextval('public.sec_ataque');`

try {
  pg.arranca()
  titulo('1 · solo lectura')
  const d0 = monta()
  const r0 = s14h(d0)
  oraculo('S14h', 'corre en READ ONLY y acaba en «FIN|s14h|consulta»', r0.ok && r0.out.trim().endsWith('FIN|s14h|consulta'), r0.err.slice(0, 300))
  oraculo('S14h', 'BEGIN READ ONLY; SET LOCAL search_path = pg_catalog, pg_temp; UNA sola SELECT sin escrituras ni EXECUTE; ROLLBACK (fuera comentarios)', (() => { const sin = S14H.replace(/--.*$/gm, '').replace(/'[^']*'/g, "''"); const ord = sin.split(';').map(x => x.trim()).filter(Boolean); return ord.length === 4 && ord[0] === 'begin read only' && ord[1] === 'set local search_path = pg_catalog, pg_temp' && /^with recursive\s+guarda as \(/.test(ord[2]) && ord[3] === 'rollback' && !/\b(insert|update|delete|truncate|alter|create|drop|grant|revoke|execute|perform|call|do)\b/i.test(ord[2]) })())

  titulo('2 · el montaje limpio (el Storage del 12-nov)')
  oraculo('S14h', 'las dos tablas, sus columnas con el DEFAULT (p. ej. type → \'STANDARD\'::storage.buckettype), las restricciones (PK y FK), los indices y el enum', r0.ok
    && filas(r0, 'tabla').length === 2
    && filas(r0, 'columna').some(l => l.startsWith('columna|storage.buckets.type|storage.buckettype · clase=e · esquema del tipo=storage · not null · DEFAULT \'STANDARD\'::storage.buckettype'))
    && filas(r0, 'restriccion').some(l => /^restriccion\|storage\.objects · objects_bucketId_fkey\|tipo=f · FOREIGN KEY \(bucket_id\) REFERENCES storage\.buckets\(id\)/.test(l))
    && filas(r0, 'indice').some(l => /^indice\|storage\.buckets · buckets_pkey\|CREATE UNIQUE INDEX buckets_pkey ON storage\.buckets USING btree \(id\) · unico=true · primario=true/.test(l))
    && filas(r0, 'tipo').some(l => l.startsWith('tipo|storage.buckettype|clase=e · esquema=storage · ') && l.endsWith(' · etiquetas={STANDARD,ANALYTICS,VECTOR}')), r0.out.slice(0, 1500))
  oraculo('S14h', 'limpio: ninguna funcion fuera de pg_catalog, ningun indice con expresion o predicado, ninguna generada', /^resumen\|funciones\|\d+ funciones llamadas \(no del sistema\) · fuera de pg_catalog: 0$/m.test(r0.out) && /con expresion o predicado=0/.test(r0.out) && /generadas=0/.test(r0.out), filas(r0, 'resumen').join(' / '))
  // las funciones de pg_catalog son objetos fijos («pinned»): pg_depend no las apunta; se ven en el texto (columna, restriccion)
  oraculo('S14h', 'limpio: el DEFAULT now() de updated_at sale en su columna, por su texto (pg_catalog no deja rastro en pg_depend)', filas(r0, 'columna').some(l => /^columna\|storage\.objects\.updated_at\|timestamp with time zone · .* · DEFAULT now\(\)$/.test(l)) && !filas(r0, 'llama').some(l => / → pg_catalog\./.test(l)), filas(r0, 'columna').filter(l => /updated_at/.test(l)).join(' / '))

  titulo('3 · control positivo: el ataque del revisor y su familia')
  const d = monta(ATAQUE)
  // (montar el ataque ya ejecuta sus expresiones sobre las filas que hay: se cuenta antes y despues de consultar)
  const ef0 = pg.psql(`select count(*) from public.efecto`, d).out
  const r = s14h(d)
  const ll = filas(r, 'llama')
  const tiene = (pre, fn) => ll.some(l => l.startsWith(`llama|${pre}|`) && l.includes(fn))
  const casos = [
    ['CHECK (storage.efecto(id))', 'restriccion · storage.buckets · ataque_check', 'funcion → storage.efecto(x text) returns boolean · plpgsql · SECURITY INVOKER · dueño=postgres'],
    ['DEFAULT storage.efecto_def()', 'default · storage.buckets · ataque', 'funcion → storage.efecto_def() returns integer · plpgsql'],
    ['columna generada storage.efecto_gen(id)', 'generada · storage.buckets · ataque_gen', 'funcion → storage.efecto_gen(x text) returns text · plpgsql'],
    ['indice de expresion storage.efecto_inm(id)', 'indice · storage.buckets · ataque_idx', 'funcion → storage.efecto_inm(x text) returns text · plpgsql'],
    ['indice con predicado storage.efecto_inm(name)', 'indice · storage.buckets · ataque_pred', 'funcion → storage.efecto_inm(x text) returns text'],
    ['dominio con CHECK storage.efecto_dom(value)', 'restriccion de dominio · storage.dom_ataque · ', 'funcion → storage.efecto_dom(x text) returns boolean'],
    ['dominio con DEFAULT storage.efecto_domdef()', 'tipo · storage.dom_ataque', 'funcion → storage.efecto_domdef() returns text'],
    ['operador ajeno public.=== en un CHECK (su funcion)', 'restriccion · storage.objects · ataque_op', 'operador public.=== → public.efecto_eq(text, text) returns boolean · plpgsql'],
    ['DEFAULT nextval(): la secuencia', 'default · storage.buckets · ataque_sec', 'relacion → public.sec_ataque (relkind=S, dueño=postgres)'],
  ]
  for (const [nombre, pre, fn] of casos) {
    const ok = ll.some(l => l.startsWith(`llama|${pre}`) && l.includes(fn))
    oraculo('S14h', `${nombre}: sale en «llama» con su funcion y su ficha`, r.ok && ok, ll.filter(l => l.includes(pre.split(' · ').at(-1) || pre)).join(' / ').slice(0, 400) || r.err.slice(0, 300))
  }
  oraculo('S14h', 'la ficha lleva el md5 del cuerpo completo y la volatilidad (storage.efecto)', r.ok && (() => { const m = pg.psql(`select md5(prosrc) from pg_proc where proname = 'efecto'`, d).out; return ll.some(l => l.includes(`storage.efecto(x text) returns boolean · plpgsql · SECURITY INVOKER · dueño=postgres · proconfig=- · volatilidad=v · prokind=f · md5 del cuerpo ${m.slice(0, 12)} (completo ${m})`)) })(), ll.join(' / ').slice(0, 400))
  oraculo('S14h', 'las restricciones, columnas, indices y el dominio del ataque salen en sus secciones (CHECK, GENERADA, CON EXPRESION, CON PREDICADO, dominio con DEFAULT)', r.ok
    && filas(r, 'restriccion').some(l => l.startsWith('restriccion|storage.buckets · ataque_check|tipo=c · CHECK (storage.efecto(id))'))
    && filas(r, 'columna').some(l => /^columna\|storage\.buckets\.ataque_gen\|text · .* · GENERADA=s · expresion storage\.efecto_gen\(id\)$/.test(l))
    && filas(r, 'indice').some(l => /^indice\|storage\.buckets · ataque_idx\|.* · CON EXPRESION · /.test(l)) && filas(r, 'indice').some(l => /^indice\|storage\.buckets · ataque_pred\|.* · CON PREDICADO · /.test(l))
    && filas(r, 'tipo').some(l => /^tipo\|storage\.dom_ataque\|clase=d · .* · base=text · DEFAULT storage\.efecto_domdef\(\)$/.test(l))
    && filas(r, 'restriccion de dominio').some(l => /CHECK \(storage\.efecto_dom\(VALUE\)\)/.test(l)), [...filas(r, 'restriccion'), ...filas(r, 'indice'), ...filas(r, 'tipo')].join(' / ').slice(0, 900))
  oraculo('S14h', 'el resumen cuenta las funciones fuera de pg_catalog (las siete del ataque) y los indices con expresion o predicado (2)', /^resumen\|funciones\|\d+ funciones llamadas \(no del sistema\) · fuera de pg_catalog: 7 \(/m.test(r.out) && /con expresion o predicado=2/.test(r.out) && /generadas=1/.test(r.out), filas(r, 'resumen').join(' / '))
  const ef = pg.psql(`select count(*) from public.efecto`, d).out
  oraculo('S14h', 'consultarla no ejecuta ninguna expresion: public.efecto no cambia', /^\d+$/.test(ef0) && ef === ef0, `${ef0} → ${ef}`)
} finally { pg.cierra() }
fin()
