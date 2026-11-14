/**
 * MERCADO-R5-CATALOGO · el SQL crudo del corte-storage (contrato r5, ronda 4, revisiones-suite/2026-11-14-corte-storage-
 * r5-contrato-r4.md, § 1, § 3 y § 7). PostgreSQL 17 de ensayo (pg-ensayo.mjs), montaje con la FORMA de Supabase (roles,
 * storage.objects/buckets con RLS, dueño supabase_storage_admin), datos inventados. Nada toca Supabase.
 *
 *   A  sin efectos: con los testigos plantados (estadistica, indice con opclass ajena, disparadores, 25 operadores de
 *      public y un tipo con funcion de salida que avisa) la consulta acaba en FIN y no ejecuta ninguno; control: pg_get_expr
 *      SI llama a la salida del tipo; pegada sin su BEGIN, aborta.
 *   B  la condicion (C2-01, C3-01): cada caso en las DOS tablas; aborta o pasa como dice el contrato. Y cuando pasa, las
 *      identidades ficticias de authenticated ven 0 filas.
 *   C  la huella (C2-03, C3-03): cambia con lo que el § 3 dice que cubre; NO cambia con lo que declara fuera.
 *   D  la lectura de la puerta (lib/mercado/catalogo-r5.mjs) recalcula condicion y huella igual que el SQL.
 *   E  mutantes del SQL: cada uno tiene que poner en ROJO al menos un caso de B o C.
 * PRUEBA_CATALOGO_SQL=<ruta absoluta>: otro texto (mutantes a mano; nunca en la tanda).
 */
import { readFileSync, writeFileSync, existsSync, mkdtempSync, rmSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import os from 'node:os'
import path from 'node:path'
import { titulo, ver, oraculo, omitido, fin, REPO } from './lib.mjs'
import { BIN, hayPostgres, cluster } from './pg-ensayo.mjs'
import { filasDeCsv, evalua } from '../lib/mercado/catalogo-r5.mjs'
if (!hayPostgres()) { ver(`PostgreSQL 17 en ${BIN}: NO hay, la prueba no se ha ejecutado`, false); fin() }

const RUTA = process.env.PRUEBA_CATALOGO_SQL || path.join(REPO, 'sql/mercado-r5-catalogo.sql')
const SQL = readFileSync(RUTA, 'utf8')
const EDITOR = 'set search_path = "$user", public, extensions;\n'

const pg = cluster()
pg.arranca()
const corre = (texto, db, csv = true) => {
  const f = path.join(pg.dir, 'c.sql'); writeFileSync(f, texto)
  const r = spawnSync(path.join(BIN, 'psql'), ['-h', pg.dir, '-p', pg.puerto, '-U', 'postgres', '-X', '-q', ...(csv ? ['--csv'] : ['-tA']), '-v', 'ON_ERROR_STOP=1', '-d', db, '-f', f],
    { env: { PATH: process.env.PATH, LC_ALL: 'en_US.UTF-8', LANG: 'en_US.UTF-8' }, encoding: 'utf8' })
  return { ok: r.status === 0, out: (r.stdout || '').trim(), err: (r.stderr || '').trim() }
}
const sql = (t, db = 'postgres') => { const r = corre(t, db, false); if (!r.ok) throw new Error(`montaje (${db}): ${r.err.split('\n')[0]}`); return r }

// ── el montaje: la forma de Supabase que importa aqui (roles cluster-wide; las tablas, en la base «molde»)
const ROLES = `create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
create role authenticator login noinherit; create role supabase_storage_admin login createrole;
grant anon, authenticated, service_role to authenticator;
grant anon, authenticated, service_role to supabase_storage_admin;
create role fijo nologin;`
const MOLDE = `create schema storage authorization supabase_storage_admin;
create table storage.buckets (id text primary key, name text, public boolean default false, file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text references storage.buckets(id), name text, owner uuid);
alter table storage.buckets owner to supabase_storage_admin; alter table storage.objects owner to supabase_storage_admin;
alter table storage.buckets enable row level security; alter table storage.objects enable row level security;
grant usage on schema storage to anon, authenticated, service_role;
grant select, insert, update, delete on storage.objects, storage.buckets to anon, authenticated, service_role;
insert into storage.buckets (id, name) values ('forex-data', 'forex-data'), ('mercado', 'mercado'), ('otro', 'otro');
insert into storage.objects (bucket_id, name) values ('mercado', 'v1/x'), ('otro', 'y');
create policy "servidor objetos" on storage.objects for all to service_role using (true);
create policy "servidor buckets" on storage.buckets for all to service_role using (true);
create function storage.tf() returns trigger language plpgsql as $$ begin return new; end $$;
create trigger tr after insert on storage.objects for each row execute function storage.tf();`
sql(ROLES)
sql('create database molde')
sql(MOLDE, 'molde')

let n = 0
// un caso: base nueva desde el molde + «pre» (en esa base), la consulta, y «deshaz» (roles: son del cluster)
function caso({ pre = '', preRoles = '', deshaz = '', texto = SQL, editor = true }) {
  const db = `c${++n}`
  sql(`create database ${db} template molde`)
  try {
    if (preRoles) sql(preRoles)
    if (pre) sql(pre, db)
    const r = corre((editor ? EDITOR : '') + texto, db)
    const acceso = r.ok ? ['objects', 'buckets'].map(t => pg.como('authenticated', 'otro-sintetico', `select count(*) from storage.${t};`, db)).join('/') : null
    return { ...r, acceso, filas: r.ok && r.out.startsWith('seccion,objeto,detalle') ? filasDeCsv(r.out) : null }
  } finally {
    sql(`drop database ${db}`)
    if (deshaz) sql(deshaz)
  }
}
const huella = r => r.filas?.find(f => f.seccion === 'huella')?.detalle ?? null
const err1 = r => (r.err.split('\n').find(l => /ERROR/.test(l)) ?? r.err.split('\n')[0] ?? '').slice(0, 200)
const ultimaFin = r => { const u = r.filas?.at(-1); return u && u.seccion === 'FIN' && u.objeto === 'mercado-r5-catalogo' }

try {
  // ───────────────────────────────── A · sin efectos
  titulo('A · la lectura cruda no ejecuta nada ajeno')
  const base = caso({})
  ver('control: la consulta pasa en el montaje limpio y acaba en FIN', base.ok && ultimaFin(base), err1(base))
  ver('control: P2 paso 4 ve «rls | storage.objects | true», «politicas-cliente | storage | 0» y «roles-cliente | cierre | ok»',
    base.ok && ['rls|storage.objects|true', 'rls|storage.buckets|true', 'politicas-cliente|storage|0', 'roles-cliente|cierre|ok'].every(l => base.filas.some(f => `${f.seccion}|${f.objeto}|${f.detalle}` === l)))
  const sinFilasStorage = !/\b(from|join)\s+(only\s+)?storage\.\w+/i.test(SQL.replace(/--.*$/gm, '').replace(/'(?:[^']|'')*'/g, "''"))
  oraculo('CAT-SIN-FILAS', 'el SQL no lee ninguna fila de storage.* (ni FROM ni JOIN)', sinFilasStorage)
  const prohibidas = ['pg_get_expr', 'pg_get_triggerdef', 'pg_get_functiondef', 'pg_get_viewdef', 'format_type', 'regclass', 'regtype', 'regproc', 'regnamespace', 'to_char', 'format(']
  const codigo = SQL.replace(/--.*$/gm, '')
  oraculo('CAT-SIN-DESCOMPILAR', 'ningun descompilador ni formateador en el codigo (fuera de comentarios)', !prohibidas.some(p => codigo.includes(p)), prohibidas.filter(p => codigo.includes(p)).join(','))
  const funciones = [...new Set([...codigo.matchAll(/pg_catalog\.([a-z_]+)\s*\(/g)].map(m => m[1]))].sort()
  const LISTA = ['array_agg', 'count', 'current_setting', 'md5', 'string_agg']
  oraculo('CAT-LISTA-CERRADA', `solo funciones de la lista cerrada (${LISTA.join(', ')}; now y AT TIME ZONE para la hora)`, funciones.every(f => LISTA.includes(f) || f === 'now'), funciones.join(','))
  // un operador sin calificar resolveria por el search_path del editor si se pega sin el SET LOCAL: en el texto no queda ninguno
  const desnudo = codigo.replace(/^set local search_path = pg_catalog, pg_temp;$/m, ' ').replace(/OPERATOR\(pg_catalog\.[^)]+\)/g, ' ').replace(/E?'(?:[^']|'')*'/g, "''").replace(/::[a-z_."\[\]]+/gi, ' ')
  oraculo('CAT-OPERADORES', 'ningun operador sin calificar (= < > | & @ !) fuera de OPERATOR(pg_catalog.…), literales y conversiones', !/[=<>|&@!]/.test(desnudo), (desnudo.match(/.{0,20}[=<>|&@!].{0,20}/) ?? [''])[0])
  const forma = codigo.trim().replace(/;\s*$/, '').split(/;\s*\n/).map(x => x.trim().toLowerCase())
  oraculo('CAT-FORMA', 'begin read only → set local search_path = pg_catalog, pg_temp → UNA select → rollback', forma.length === 4 && forma[0] === 'begin read only' && forma[1] === 'set local search_path = pg_catalog, pg_temp' && /^with recursive/.test(forma[2]) && forma[3] === 'rollback', forma.map(x => x.slice(0, 30)).join(' | '))

  const TESTIGOS = `create sequence public.cp_calls; grant usage on sequence public.cp_calls to public;
create function public.cp_f() returns text language plpgsql immutable as $$ begin raise notice 'TESTIGO cp_f'; perform pg_catalog.nextval('public.cp_calls'); return ''; end $$;
create function public.cp_cmp(text, text) returns integer language plpgsql immutable strict as $$ begin raise notice 'TESTIGO cp_cmp'; perform pg_catalog.nextval('public.cp_calls'); return pg_catalog.bttextcmp($1, $2); end $$;
create function public.cp_tf() returns trigger language plpgsql as $$ begin raise notice 'TESTIGO cp_tf'; perform pg_catalog.nextval('public.cp_calls'); return null; end $$;
create statistics storage.cp_st_b on (name || public.cp_f()) from storage.buckets;
create statistics storage.cp_st_o on (name || public.cp_f()) from storage.objects;
create operator class public.cp_ops for type text using btree as operator 1 pg_catalog.<(text, text), operator 2 pg_catalog.<=(text, text), operator 3 pg_catalog.=(text, text), operator 4 pg_catalog.>=(text, text), operator 5 pg_catalog.>(text, text), function 1 public.cp_cmp(text, text);
create index cp_i_b on storage.buckets (name public.cp_ops);
create index cp_i_o on storage.objects (name public.cp_ops);
create trigger cp_t_b before insert or update or delete on storage.buckets for each statement execute function public.cp_tf();
create trigger cp_t_o before insert or update or delete on storage.objects for each statement execute function public.cp_tf();
` + [['=', 'oid', 'oid'], ['=', 'name', 'name'], ['=', 'text', 'text'], ['=', 'oid[]', 'oid[]'], ['<@', 'oid[]', 'oid[]'], ['<>', 'text', 'text'], ['||', 'text', 'text'], ['||', 'text', 'name'], ['=', '"char"', '"char"'],
    ['=', 'oid', 'integer'], ['||', 'text', 'boolean'], ['||', 'text', 'oid'], ['||', 'text', 'smallint'], ['||', 'text', '"char"'], ['<', 'text', 'text'], ['>', 'text', 'text'], ['=', 'regrole', 'regrole'], ['=', 'smallint', 'integer'],
    ['&&', 'oid[]', 'oid[]'], ['@>', 'oid[]', 'oid[]'], ['=', 'boolean', 'boolean'], ['<', 'oid', 'oid'], ['=', 'bigint', 'bigint'], ['||', 'name', 'text']]
    .map(([op, l, r], k) => `create function public.cp_op${k}(${l}, ${r}) returns boolean language plpgsql as $f$ begin raise notice 'TESTIGO cp_op${k}'; perform pg_catalog.nextval('public.cp_calls'); return true; end $f$;
create operator public.${op} (leftarg = ${l}, rightarg = ${r}, function = public.cp_op${k});`).join('\n')
  const conTestigos = caso({ pre: TESTIGOS })
  const llamado = /TESTIGO/.test(conTestigos.err)
  oraculo('CAT-TESTIGOS', 'con los testigos plantados y el search_path del editor: acaba en FIN y no ejecuta ninguno', conTestigos.ok && ultimaFin(conTestigos) && !llamado, (conTestigos.err.match(/TESTIGO \w+/g) ?? []).join(',') || err1(conTestigos))
  // control: los testigos SI saltan cuando algo los usa (si no, «no salta» no prueba nada)
  const ctl = caso({ pre: TESTIGOS, texto: 'analyze storage.objects; insert into storage.objects (bucket_id, name) values (\'otro\', \'z\');' })
  ver('control: la estadistica, el indice y el disparador testigo SI saltan en un ANALYZE/INSERT', /TESTIGO cp_f/.test(ctl.err) && /TESTIGO cp_cmp/.test(ctl.err) && /TESTIGO cp_tf/.test(ctl.err), (ctl.err.match(/TESTIGO \w+/g) ?? []).join(','))
  const ctlOp = caso({ pre: TESTIGOS, texto: 'select 1 where 1::oid = 1::integer;' })
  ver('control: un operador de public SI salta con el search_path del editor si no se califica', /TESTIGO cp_op/.test(ctlOp.err), (ctlOp.err.match(/TESTIGO \w+/g) ?? []).join(','))

  // el tipo con funcion de salida: hace falta compilar (cc + cabeceras de PostgreSQL). Sin compilador, OMITIDO a la vista
  const tmp = mkdtempSync(path.join(os.tmpdir(), 'testigo-'))
  const so = path.join(tmp, 'tipo-testigo.so')
  const inc = spawnSync(path.join(BIN, 'pg_config'), ['--includedir-server'], { encoding: 'utf8' }).stdout?.trim()
  const cc = spawnSync('cc', ['-bundle', '-undefined', 'dynamic_lookup', '-I', inc, '-I', '/opt/homebrew/opt/gettext/include', '-o', so, path.join(REPO, 'pruebas/fixtures/tipo-testigo.c')], { encoding: 'utf8' })
  if (cc.status !== 0 || !existsSync(so)) omitido('CAT-TIPO-SALIDA', 'el tipo con funcion de salida que avisa', 'no se pudo compilar pruebas/fixtures/tipo-testigo.c: ' + (cc.stderr || cc.error?.message || '').slice(0, 120))
  else {
    const TIPO = `create type public.cp_texto;
create function public.cp_texto_in(cstring) returns public.cp_texto as 'textin' language internal immutable strict;
create function public.cp_texto_out(public.cp_texto) returns cstring as '${so}', 'testigo_out' language c immutable strict;
create type public.cp_texto (input = public.cp_texto_in, output = public.cp_texto_out, internallength = variable, alignment = int4, storage = extended);
create cast (public.cp_texto as text) without function;
create policy "tipo" on storage.objects for select to service_role using (bucket_id = ('mercado'::public.cp_texto)::text);`
    const crudo = caso({ pre: TIPO })
    const desc = caso({ pre: TIPO, texto: `select pg_get_expr(polqual, polrelid) from pg_policy where polname = 'tipo';` })
    ver('control: pg_get_expr SI llama a la salida del tipo ajeno', /TESTIGO tipo_out/.test(desc.err), desc.err.slice(0, 120))
    oraculo('CAT-TIPO-SALIDA', 'con una constante de un tipo ajeno en una politica: la lectura cruda (polqual::text) no llama a su salida y pasa', crudo.ok && ultimaFin(crudo) && !/TESTIGO/.test(crudo.err), err1(crudo) || crudo.err.slice(0, 120))
  }
  rmSync(tmp, { recursive: true, force: true })

  const sinBegin = caso({ texto: SQL.replace(/^begin read only;\n/m, '') })
  oraculo('CAT-ENTERA', 'pegada sin su BEGIN READ ONLY: ERROR «pegala ENTERA» y ninguna fila', !sinBegin.ok && /pegala ENTERA/.test(sinBegin.err), err1(sinBegin))

  // ───────────────────────────────── B · la condicion
  titulo('B · cero politicas aplicables a clientes y precondiciones de roles (C2-01, C3-01), en las DOS tablas')
  const aborta = (id, desc, c, re) => { const r = caso(c); oraculo(id, desc + ' → aborta', !r.ok && re.test(r.err), err1(r)); return r }
  const pasa = (id, desc, c) => { const r = caso(c); oraculo(id, desc + ' → pasa, y authenticated ve 0/0 filas', r.ok && ultimaFin(r) && r.acceso === '0/0', err1(r) || `acceso ${r.acceso}`); return r }
  const APL = /politicas aplicables a roles cliente/, SALTA = /se saltan la RLS/, FALTA = /falta:/
  const RES = { pasa: {}, aborta: {} }
  for (const t of ['objects', 'buckets']) {
    const col = t === 'objects' ? 'bucket_id' : 'id'
    const T = t.toUpperCase()
    RES.aborta[`sub-${t}`] = aborta(`CAT-SUB-${T}`, `${t}: politica previa para otro sub (C2-01)`, { pre: `create policy p on storage.${t} for select to authenticated using (current_setting('request.jwt.claim.sub', true) = 'otro-sintetico');` }, APL)
    aborta(`CAT-OTRO-BUCKET-${T}`, `${t}: politica de cliente solo para otro bucket`, { pre: `create policy p on storage.${t} for select to anon using (${col} = 'otro');` }, APL)
    aborta(`CAT-PUBLIC-${T}`, `${t}: politica con PUBLIC`, { pre: `create policy p on storage.${t} for select to public using (false);` }, APL)
    RES.aborta[`grant-${t}`] = aborta(`CAT-GRANT-${T}`, `${t}: politica para un rol ajeno concedido a authenticated`, { preRoles: 'create role lector nologin; grant lector to authenticated;', pre: `create policy p on storage.${t} for select to lector using (true);`, deshaz: 'drop role lector;' }, APL)
    RES.aborta[`saltos-${t}`] = aborta(`CAT-SALTOS-${T}`, `${t}: cadena de dos saltos (authenticated → l1 → l2)`, { preRoles: 'create role l1 nologin; create role l2 nologin; grant l2 to l1; grant l1 to authenticated;', pre: `create policy p on storage.${t} for select to l2 using (true);`, deshaz: 'drop role l1; drop role l2;' }, APL)
    RES.aborta[`inherit-${t}`] = aborta(`CAT-INHERIT-${T}`, `${t}: GRANT … WITH INHERIT FALSE, SET FALSE`, { preRoles: 'create role lector nologin; grant lector to authenticated with inherit false, set false;', pre: `create policy p on storage.${t} for select to lector using (true);`, deshaz: 'drop role lector;' }, APL)
    aborta(`CAT-NOINHERIT-${T}`, `${t}: authenticated NOINHERIT con un rol concedido`, { preRoles: 'create role lector nologin; grant lector to authenticated; alter role authenticated noinherit;', pre: `create policy p on storage.${t} for select to lector using (true);`, deshaz: 'drop role lector; alter role authenticated inherit;' }, APL)
    RES.aborta[`hook-${t}`] = aborta(`CAT-HOOK-AUTHENTICATOR-${T}`, `${t}: politica para un rol concedido a authenticator (hook que cambia el role)`, { preRoles: 'create role premium nologin; grant premium to authenticator;', pre: `create policy p on storage.${t} for select to premium using (true);`, deshaz: 'drop role premium;' }, APL)
    RES.aborta[`transitiva-${t}`] = aborta(`CAT-TRANSITIVA-${T}`, `${t}: politica para un rol concedido a service_role (alcanzable desde authenticator a traves de un administrativo)`, { preRoles: 'create role w nologin; grant w to service_role;', pre: `create policy p on storage.${t} for select to w using (true);`, deshaz: 'drop role w;' }, APL)
    aborta(`CAT-HOOK-STORAGEADMIN-${T}`, `${t}: politica para un rol concedido a supabase_storage_admin`, { preRoles: 'create role premium nologin; grant premium to supabase_storage_admin;', pre: `create policy p on storage.${t} for select to premium using (true);`, deshaz: 'drop role premium;' }, APL)
    RES.aborta[`dueno-${t}`] = aborta(`CAT-DUENO-${T}`, `${t}: authenticated dueño de la tabla (con FORCE tambien)`, { pre: `alter table storage.${t} owner to authenticated; alter table storage.${t} force row level security;` }, /dueño de storage/)
    aborta(`CAT-DUENO-CIERRE-${T}`, `${t}: dueño un rol del cierre (concedido a anon)`, { preRoles: 'create role d nologin; grant d to anon;', pre: `alter table storage.${t} owner to d;`, deshaz: `drop owned by d; drop role d;` }, /dueño de storage/)
    RES.aborta[`rls-${t}`] = aborta(`CAT-RLS-${T}`, `${t}: RLS apagada`, { pre: `alter table storage.${t} disable row level security;` }, /falta: la RLS de storage/)
  }
  RES.aborta.bypass = aborta('CAT-BYPASS', 'cero politicas pero authenticated BYPASSRLS', { preRoles: 'alter role authenticated bypassrls;', deshaz: 'alter role authenticated nobypassrls;' }, SALTA)
  aborta('CAT-SUPER', 'anon SUPERUSER', { preRoles: 'alter role anon superuser;', deshaz: 'alter role anon nosuperuser;' }, SALTA)
  RES.aborta.servicio = aborta('CAT-SERVICE-ALCANZABLE', 'service_role concedido a authenticated: el administrativo alcanzable SI entra (bypass)', { preRoles: 'grant service_role to authenticated;', deshaz: 'revoke service_role from authenticated;' }, /se saltan la RLS|politicas aplicables/)
  aborta('CAT-SIN-TABLA', 'falta storage.buckets', { pre: 'drop table storage.buckets cascade;' }, FALTA)
  aborta('CAT-SIN-AUTHENTICATOR', 'falta authenticator', { preRoles: 'drop role authenticator;', deshaz: 'create role authenticator login noinherit; grant anon, authenticated, service_role to authenticator;' }, FALTA)
  pasa('CAT-CERO', 'cero politicas de cliente (solo las de service_role)', {})
  pasa('CAT-PRINCIPAL-PROPIO', 'LIMITE DECLARADO (C3-01, opcion 2): politica para el propio authenticator (administrativo); la exclusion es explicita', { pre: 'create policy p on storage.objects for select to authenticator using (true);' })
  pasa('CAT-ROL-FUERA', 'politica para un rol ajeno NO concedido a ningun cliente', { preRoles: 'create role lector nologin;', pre: 'create policy p on storage.objects for select to lector using (true);', deshaz: 'drop role lector;' })

  // ───────────────────────────────── C · la huella
  titulo('C · la huella cubre lo que dice el § 3 y nada mas')
  const H0 = huella(caso({}))
  const otra = caso({})
  ver('control: dos tomas del mismo estado dan la misma huella', H0 && huella(otra) === H0, `${H0} / ${huella(otra)}`)
  const cambia = (id, desc, c, c0 = null) => { const h0 = c0 ? huella(caso(c0)) : H0; const r = caso(c); oraculo(id, `${desc}: la huella CAMBIA`, r.ok && h0 && huella(r) && huella(r) !== h0, err1(r) || `${h0} / ${huella(r)}`); return r }
  // «fijo» es un rol del montaje sin nada: conceder o cambiar el MISMO rol (crear uno nuevo ya cambia la huella por su oid)
  const RESC = {}
  RESC.grant = cambia('HU-GRANT', 'GRANT de un rol (sin politica) a authenticated', { preRoles: 'grant fijo to authenticated;', deshaz: 'revoke fijo from authenticated;' })
  RESC.grantPri = cambia('HU-GRANT-PRINCIPAL', 'GRANT de un rol a authenticator', { preRoles: 'grant fijo to authenticator;', deshaz: 'revoke fijo from authenticator;' })
  RESC.bypass = cambia('HU-BYPASS', 'BYPASSRLS en un rol fuera del cierre', { preRoles: 'alter role fijo bypassrls;', deshaz: 'alter role fijo nobypassrls;' })
  RESC.super = cambia('HU-SUPER', 'SUPERUSER en un rol fuera del cierre', { preRoles: 'alter role supabase_storage_admin superuser;', deshaz: 'alter role supabase_storage_admin nosuperuser;' })
  RESC.dueno = cambia('HU-DUENO', 'cambio de dueño de storage.buckets (a otro administrativo)', { pre: 'alter table storage.buckets owner to postgres;' })
  RESC.force = cambia('HU-FORCE', 'FORCE RLS en storage.objects', { pre: 'alter table storage.objects force row level security;' })
  RESC.pol = cambia('HU-POLITICA', 'el USING de una politica de service_role', { pre: 'alter policy "servidor objetos" on storage.objects using (bucket_id <> \'x\');' })
  RESC.polNueva = cambia('HU-POLITICA-NUEVA', 'una politica nueva de service_role', { pre: 'create policy q on storage.buckets for select to service_role using (true);' })
  RESC.trigOff = cambia('HU-DISPARADOR-OFF', 'deshabilitar un disparador', { pre: 'alter table storage.objects disable trigger tr;' })
  const TR = (args = '', momento = 'after') => ({ pre: `drop trigger tr on storage.objects; create trigger tr ${momento} insert on storage.objects for each row execute function storage.tf(${args});` })
  RESC.trigArgs = cambia('HU-DISPARADOR-ARGS', 'los ARGUMENTOS de un disparador (C3-03), frente al mismo disparador recreado sin ellos', TR("'cambio'"), TR())
  RESC.trigTipo = cambia('HU-DISPARADOR-TIPO', 'el momento de un disparador (after → before)', TR('', 'before'), TR())
  RESC.prosrc = cambia('HU-PROSRC', 'el cuerpo de la funcion de un disparador', { pre: 'create or replace function storage.tf() returns trigger language plpgsql as $$ begin return null; end $$;' })
  RESC.rolNuevo = cambia('HU-ROL-NUEVO', 'un rol nuevo sin relacion con nadie (el § 3 cubre TODOS los roles)', { preRoles: 'create role suelto nologin;', deshaz: 'drop role suelto;' })
  const when = caso({ pre: 'drop trigger tr on storage.objects; create trigger tr after insert on storage.objects for each row when (new.name is not null) execute function storage.tf();' })
  const sinWhen = caso(TR())
  oraculo('HU-LIMITE-WHEN', 'LIMITE DECLARADO del § 3: la condicion WHEN de un disparador NO cambia la huella (no se lee tgqual)', when.ok && huella(when) === huella(sinWhen), `${huella(when)} / ${huella(sinWhen)}`)

  // ───────────────────────────────── D · la puerta recalcula igual
  titulo('D · lib/mercado/catalogo-r5.mjs recalcula la condicion y la huella igual que el SQL')
  for (const [nombre, r] of [['montaje limpio', base], ['con testigos', conTestigos], ['GRANT', RESC.grant], ['args', RESC.trigArgs]]) {
    if (!r?.ok) { ver(`${nombre}: no hay salida que releer`, false); continue }
    const e = evalua(r.filas)
    oraculo(`LIB-${nombre}`, `${nombre}: sin problemas y la misma huella que el SQL`, e.problemas.length === 0 && e.huella === huella(r), e.problemas.join('; ') || `${e.huella} / ${huella(r)}`)
  }
  ver('control: el cierre recalculado del montaje es {anon, authenticated}', evalua(base.filas).cierre.join(',') === 'anon,authenticated', evalua(base.filas).cierre.join(','))

  // ───────────────────────────────── E · mutantes del SQL
  titulo('E · mutantes del SQL: cada uno, en rojo en algun caso')
  if (process.env.PRUEBA_CATALOGO_SQL) { ver('(mutantes omitidos: PRUEBA_CATALOGO_SQL)', true); fin() }
  const MUT = [
    // (con authenticated FUERA de lo que alcanzan los principales: si no, «alcanzable» ya lo cubre y el mutante no se distingue)
    ['sin el cierre recursivo', s => s.replace('select a.roleid from ari a join cierre c on a.member OPERATOR(pg_catalog.=) c.oid', 'select z.oid from raiz z where false'), { pre: `create policy p on storage.objects for select to l2 using (true);`, preRoles: 'revoke authenticated from authenticator; revoke authenticated from supabase_storage_admin; create role l1 nologin; create role l2 nologin; grant l2 to l1; grant l1 to authenticated;', deshaz: 'drop role l1; drop role l2; grant authenticated to authenticator; grant authenticated to supabase_storage_admin;' }, 'aborta'],
    ['sin las raices de los principales', s => s.replace('select p.oid from pri p', 'select p.oid from pri p where false'), { preRoles: 'create role premium nologin; grant premium to authenticator;', pre: 'create policy p on storage.buckets for select to premium using (true);', deshaz: 'drop role premium;' }, 'aborta'],
    ['raices solo directas (sin la recursion de alcanzable)', s => s.replace('select a.roleid from ari a join alcanzable l on a.member OPERATOR(pg_catalog.=) l.oid', 'select l.oid from alcanzable l where false'), { preRoles: 'create role w nologin; grant w to service_role;', pre: 'create policy p on storage.objects for select to w using (true);', deshaz: 'drop role w;' }, 'aborta'],
    ['sin PUBLIC ni huerfanos', s => s.replace('0::pg_catalog.oid OPERATOR(pg_catalog.=) any (p.polroles)', 'false').replace('or not (p.polroles OPERATOR(pg_catalog.<@) (select pg_catalog.array_agg(r.oid) from rol r))', ''), { pre: 'create policy p on storage.buckets for select to public using (false);' }, 'aborta'],
    ['sin storage.buckets', s => s.replace(`or c.relname OPERATOR(pg_catalog.=) 'buckets'::pg_catalog.name`, '').replace(`('objects'::pg_catalog.text), ('buckets')`, `('objects'::pg_catalog.text)`), { pre: 'create policy p on storage.buckets for select to anon using (true);' }, 'aborta'],
    ['sin bypassrls', s => s.replace('where r.rolsuper or r.rolbypassrls', 'where r.rolsuper'), { preRoles: 'alter role authenticated bypassrls;', deshaz: 'alter role authenticated nobypassrls;' }, 'aborta'],
    ['sin el dueño', s => s.replace('from tab t join cierre c on c.oid OPERATOR(pg_catalog.=) t.dueno', 'from tab t where false'), { pre: 'alter table storage.objects owner to authenticated;' }, 'aborta'],
    ['sin la RLS', s => s.replace('from tab t where not t.rls', 'from tab t where false'), { pre: 'alter table storage.objects disable row level security;' }, 'aborta'],
    ['huella sin aristas', s => s.replace(/union all\n  select 'arista'[\s\S]*?left join rol rm on rm\.oid OPERATOR\(pg_catalog\.=\) a\.member\n/, ''), { preRoles: 'grant fijo to authenticated;', deshaz: 'revoke fijo from authenticated;' }, 'cambia', {}],
    ['huella sin bypass', s => s.replace(`OPERATOR(pg_catalog.||) ';bypass=' OPERATOR(pg_catalog.||) r.rolbypassrls::pg_catalog.text`, ''), { preRoles: 'alter role fijo bypassrls;', deshaz: 'alter role fijo nobypassrls;' }, 'cambia', {}],
    ['huella sin args ni nargs', s => s.replace(`OPERATOR(pg_catalog.||) ';args=' OPERATOR(pg_catalog.||) pg_catalog.md5(g.tgargs)`, '').replace(`OPERATOR(pg_catalog.||) ';nargs=' OPERATOR(pg_catalog.||) g.tgnargs::pg_catalog.text`, ''), { pre: 'drop trigger tr on storage.objects; create trigger tr after insert on storage.objects for each row execute function storage.tf(\'cambio\');' }, 'cambia', { pre: 'drop trigger tr on storage.objects; create trigger tr after insert on storage.objects for each row execute function storage.tf();' }],
    ['huella sin dueño', s => s.replace(`OPERATOR(pg_catalog.||) ';dueno=' OPERATOR(pg_catalog.||) t.dueno::pg_catalog.text`, ''), { pre: 'alter table storage.buckets owner to postgres;' }, 'cambia', {}],
  ]
  for (const [nombre, m, c, espera, c0] of MUT) {
    const t = m(SQL)
    if (t === SQL) { ver(`mutante «${nombre}»: el texto no cambia (el mutante no aplica)`, false); continue }
    let rojo
    let dbg = ''
    if (espera === 'aborta') { const r = caso({ ...c, texto: t }); rojo = r.ok; dbg = err1(r) }
    else { const a = caso({ ...c0, texto: t }), b = caso({ ...c, texto: t }); rojo = a.ok && b.ok && huella(a) === huella(b); dbg = err1(a) || err1(b) || `${huella(a)} / ${huella(b)}` }
    ver(`mutante «${nombre}»: el caso que lo caza sale en ROJO`, rojo, dbg)
  }
} finally {
  pg.cierra()
}
fin()
