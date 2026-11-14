-- ============================================================================
-- CONSULTA DE SOLO LECTURA · mercado-r5-catalogo · el catalogo CRUDO de Storage
-- para el corte del bucket «mercado» (contrato r5 del corte-storage, ronda 4:
-- revisiones-suite/2026-11-14-corte-storage-r5-contrato-r4.md, § 1).
--
-- Se pega ENTERA en el editor SQL de PRODUCCION (pasos P2 y P6 de la hoja).
-- NO cambia nada: BEGIN READ ONLY, UNA sola SELECT y ROLLBACK.
--
-- Que lee: SOLO columnas crudas de pg_class, pg_namespace, pg_policy,
-- pg_trigger, pg_proc, pg_roles y pg_auth_members, unidas por oid. NINGUNA
-- fila de storage.*. NINGUN descompilador (pg_get_expr, pg_get_triggerdef,
-- pg_get_functiondef, format_type, ::regclass, ::regtype…).
-- Funciones, lista CERRADA: md5, count, string_agg, array_agg,
-- current_setting (guarda), now y AT TIME ZONE (la hora), y las conversiones
-- a texto de tipos internos del catalogo (oid, oid[], name, bool, "char",
-- int2, pg_node_tree, timestamp) y de texto a bool (la guarda que aborta).
-- Todos los operadores, calificados con pg_catalog (tambien si se pega sin el
-- SET LOCAL: la guarda lo detecta y aborta).
--
-- Que comprueba (si algo falla, ERROR con el motivo: PARAR y copiar el texto):
--   · que corre dentro del BEGIN READ ONLY de arriba («pegala ENTERA»);
--   · que existen storage.objects y storage.buckets (tablas normales), anon,
--     authenticated, authenticator y supabase_storage_admin;
--   · que la RLS esta activada en las dos tablas;
--   · CERO politicas aplicables a los roles cliente en las dos tablas: una
--     politica es aplicable si sus roles (polroles) incluyen PUBLIC (oid 0), un
--     rol del CIERRE o un oid que no es ningun rol. Sin mirar su predicado;
--   · que ningun rol del CIERRE es superusuario, BYPASSRLS ni dueño de las tablas.
-- El CIERRE: las raices (anon, authenticated y todo rol ALCANZABLE desde
-- authenticator o supabase_storage_admin, salvo los ADMINISTRATIVOS
-- service_role, authenticator y supabase_storage_admin), mas todo rol del que
-- sean miembros, directa o indirectamente, por TODAS las aristas de
-- pg_auth_members (sin mirar INHERIT ni SET). Un administrativo alcanzable desde
-- un cliente SI entra (por la recursion).
--
-- Que trae (seccion | objeto | detalle):
--   tabla       storage.<t> | oid, force, dueño (oid)
--   rls         storage.<t> | true/false
--   rol         <nombre>    | oid, super, bypass               (TODOS los roles)
--   arista      <rol>><miembro> | roleid, member              (TODAS)
--   politica    <tabla>/<nombre> | cmd, permisiva, roles (oids crudos), md5 de USING y de WITH CHECK
--   disparador  <tabla>/<nombre> | habilitado, tipo, funcion (oid), nargs, md5 de sus argumentos, md5 del prosrc
--   politicas-cliente | storage | 0
--   roles-cliente     | cierre  | ok
--   cierre      <nombre>    | oid                              (informativo)
--   hora        transaccion | AAAA-MM-DD HH:MM:SS… (UTC)        (fuera de la huella)
--   huella      catalogo    | md5 de las filas tabla, rls, rol, arista, politica y disparador
--   FIN         mercado-r5-catalogo | solo lectura
-- La puerta (scripts/mercado-v1-puerta.mjs) recalcula el cierre, la condicion
-- y la huella desde esas filas crudas del CSV: no se fia de las de resumen.
-- ============================================================================
begin read only;
set local search_path = pg_catalog, pg_temp;
with recursive
ro as (select pg_catalog.current_setting('transaction_read_only') v),
tab as (
  select c.oid, c.relname::pg_catalog.text nombre, c.relrowsecurity rls, c.relforcerowsecurity fuerza, c.relowner dueno
    from pg_catalog.pg_class c
    join pg_catalog.pg_namespace n on n.oid OPERATOR(pg_catalog.=) c.relnamespace
   where n.nspname OPERATOR(pg_catalog.=) 'storage'::pg_catalog.name
     and (c.relname OPERATOR(pg_catalog.=) 'objects'::pg_catalog.name or c.relname OPERATOR(pg_catalog.=) 'buckets'::pg_catalog.name)
     and c.relkind OPERATOR(pg_catalog.=) 'r'::pg_catalog."char"),
rol as (select r.oid, r.rolname::pg_catalog.text nombre, r.rolsuper, r.rolbypassrls from pg_catalog.pg_roles r),
ari as (select m.roleid, m.member from pg_catalog.pg_auth_members m),
adm as (select r.oid from rol r
         where r.nombre OPERATOR(pg_catalog.=) 'service_role'::pg_catalog.text
            or r.nombre OPERATOR(pg_catalog.=) 'authenticator'::pg_catalog.text
            or r.nombre OPERATOR(pg_catalog.=) 'supabase_storage_admin'::pg_catalog.text),
pri as (select r.oid from rol r
         where r.nombre OPERATOR(pg_catalog.=) 'authenticator'::pg_catalog.text
            or r.nombre OPERATOR(pg_catalog.=) 'supabase_storage_admin'::pg_catalog.text),
-- todo lo ALCANZABLE desde los principales, por todas las aristas (tambien a traves de un administrativo)
alcanzable(oid) as (
  select p.oid from pri p
  union
  select a.roleid from ari a join alcanzable l on a.member OPERATOR(pg_catalog.=) l.oid),
raiz as (
  select r.oid from rol r
   where r.nombre OPERATOR(pg_catalog.=) 'anon'::pg_catalog.text or r.nombre OPERATOR(pg_catalog.=) 'authenticated'::pg_catalog.text
  union
  select l.oid from alcanzable l
   where not exists (select 1 from adm d where d.oid OPERATOR(pg_catalog.=) l.oid)),
cierre(oid) as (
  select z.oid from raiz z
  union
  select a.roleid from ari a join cierre c on a.member OPERATOR(pg_catalog.=) c.oid),
pol as (
  select t.nombre tabla, p.polname::pg_catalog.text nombre, p.polcmd, p.polpermissive, p.polroles, p.polqual, p.polwithcheck
    from pg_catalog.pg_policy p join tab t on t.oid OPERATOR(pg_catalog.=) p.polrelid),
aplicable as (
  select p.tabla, p.nombre from pol p
   where 0::pg_catalog.oid OPERATOR(pg_catalog.=) any (p.polroles)
      or exists (select 1 from cierre c where c.oid OPERATOR(pg_catalog.=) any (p.polroles))
      or not (p.polroles OPERATOR(pg_catalog.<@) (select pg_catalog.array_agg(r.oid) from rol r))),
malrol as (
  select r.nombre OPERATOR(pg_catalog.||) ' (super/bypassrls)' m from rol r join cierre c on c.oid OPERATOR(pg_catalog.=) r.oid
   where r.rolsuper or r.rolbypassrls
  union all
  select 'dueño de storage.' OPERATOR(pg_catalog.||) t.nombre from tab t join cierre c on c.oid OPERATOR(pg_catalog.=) t.dueno),
falta as (
  select x.n from (values ('anon'::pg_catalog.text), ('authenticated'), ('authenticator'), ('supabase_storage_admin')) x(n)
   where not exists (select 1 from rol r where r.nombre OPERATOR(pg_catalog.=) x.n)
  union all
  select 'storage.' OPERATOR(pg_catalog.||) x.n from (values ('objects'::pg_catalog.text), ('buckets')) x(n)
   where not exists (select 1 from tab t where t.nombre OPERATOR(pg_catalog.=) x.n)
  union all
  select 'la RLS de storage.' OPERATOR(pg_catalog.||) t.nombre from tab t where not t.rls),
-- la guarda: el texto de cada motivo depende de valores de ejecucion (una constante se convertiria al planificar y
-- la guarda saltaria siempre). Si algo falla, la conversion a bool da ERROR con el motivo y no sale ninguna fila
guarda as (select case
  when (select v from ro) OPERATOR(pg_catalog.<>) 'on'::pg_catalog.text
    then ('mercado-r5-catalogo: pegala ENTERA, con su BEGIN READ ONLY, su SET LOCAL y su ROLLBACK (transaction_read_only='
          OPERATOR(pg_catalog.||) (select v from ro) OPERATOR(pg_catalog.||) ')')::pg_catalog.bool
  when exists (select 1 from falta)
    then ('mercado-r5-catalogo: PARAR, falta: '
          OPERATOR(pg_catalog.||) (select pg_catalog.string_agg(f.n, ', ' order by f.n collate pg_catalog."C") from falta f))::pg_catalog.bool
  when exists (select 1 from aplicable)
    then ('mercado-r5-catalogo: PARAR, politicas aplicables a roles cliente: '
          OPERATOR(pg_catalog.||) (select pg_catalog.string_agg(a.tabla OPERATOR(pg_catalog.||) '/' OPERATOR(pg_catalog.||) a.nombre, ', '
                                    order by a.tabla collate pg_catalog."C", a.nombre collate pg_catalog."C") from aplicable a))::pg_catalog.bool
  when exists (select 1 from malrol)
    then ('mercado-r5-catalogo: PARAR, roles cliente que se saltan la RLS: '
          OPERATOR(pg_catalog.||) (select pg_catalog.string_agg(r.m, ', ' order by r.m collate pg_catalog."C") from malrol r))::pg_catalog.bool
  else true end ok),
filas as (
  select 'tabla'::pg_catalog.text s, 'storage.' OPERATOR(pg_catalog.||) t.nombre o,
         'oid=' OPERATOR(pg_catalog.||) t.oid::pg_catalog.text OPERATOR(pg_catalog.||) ';force=' OPERATOR(pg_catalog.||) t.fuerza::pg_catalog.text
         OPERATOR(pg_catalog.||) ';dueno=' OPERATOR(pg_catalog.||) t.dueno::pg_catalog.text d
    from tab t
  union all
  select 'rls', 'storage.' OPERATOR(pg_catalog.||) t.nombre, t.rls::pg_catalog.text from tab t
  union all
  select 'rol', r.nombre,
         'oid=' OPERATOR(pg_catalog.||) r.oid::pg_catalog.text OPERATOR(pg_catalog.||) ';super=' OPERATOR(pg_catalog.||) r.rolsuper::pg_catalog.text
         OPERATOR(pg_catalog.||) ';bypass=' OPERATOR(pg_catalog.||) r.rolbypassrls::pg_catalog.text
    from rol r
  union all
  select 'arista', coalesce(rr.nombre, '?') OPERATOR(pg_catalog.||) '>' OPERATOR(pg_catalog.||) coalesce(rm.nombre, '?'),
         'roleid=' OPERATOR(pg_catalog.||) a.roleid::pg_catalog.text OPERATOR(pg_catalog.||) ';member=' OPERATOR(pg_catalog.||) a.member::pg_catalog.text
    from ari a
    left join rol rr on rr.oid OPERATOR(pg_catalog.=) a.roleid
    left join rol rm on rm.oid OPERATOR(pg_catalog.=) a.member
  union all
  select 'politica', 'storage.' OPERATOR(pg_catalog.||) p.tabla OPERATOR(pg_catalog.||) '/' OPERATOR(pg_catalog.||) p.nombre,
         'cmd=' OPERATOR(pg_catalog.||) p.polcmd::pg_catalog.text OPERATOR(pg_catalog.||) ';permisiva=' OPERATOR(pg_catalog.||) p.polpermissive::pg_catalog.text
         OPERATOR(pg_catalog.||) ';roles=' OPERATOR(pg_catalog.||) p.polroles::pg_catalog.text
         OPERATOR(pg_catalog.||) ';using=' OPERATOR(pg_catalog.||) coalesce(pg_catalog.md5(p.polqual::pg_catalog.text), '-')
         OPERATOR(pg_catalog.||) ';check=' OPERATOR(pg_catalog.||) coalesce(pg_catalog.md5(p.polwithcheck::pg_catalog.text), '-')
    from pol p
  union all
  select 'disparador', 'storage.' OPERATOR(pg_catalog.||) t.nombre OPERATOR(pg_catalog.||) '/' OPERATOR(pg_catalog.||) g.tgname::pg_catalog.text,
         'habilitado=' OPERATOR(pg_catalog.||) g.tgenabled::pg_catalog.text OPERATOR(pg_catalog.||) ';tipo=' OPERATOR(pg_catalog.||) g.tgtype::pg_catalog.text
         OPERATOR(pg_catalog.||) ';funcion=' OPERATOR(pg_catalog.||) g.tgfoid::pg_catalog.text OPERATOR(pg_catalog.||) ';nargs=' OPERATOR(pg_catalog.||) g.tgnargs::pg_catalog.text
         OPERATOR(pg_catalog.||) ';args=' OPERATOR(pg_catalog.||) pg_catalog.md5(g.tgargs)
         OPERATOR(pg_catalog.||) ';prosrc=' OPERATOR(pg_catalog.||) coalesce(pg_catalog.md5(f.prosrc), '-')
    from pg_catalog.pg_trigger g
    join tab t on t.oid OPERATOR(pg_catalog.=) g.tgrelid
    left join pg_catalog.pg_proc f on f.oid OPERATOR(pg_catalog.=) g.tgfoid)
select seccion, objeto, detalle from (
  select 1 k, f.s seccion, f.o objeto, f.d detalle from filas f
  union all
  select 2, 'politicas-cliente', 'storage', (select pg_catalog.count(*) from aplicable)::pg_catalog.text
  union all
  select 2, 'roles-cliente', 'cierre', 'ok'
  union all
  select 3, 'cierre', r.nombre, 'oid=' OPERATOR(pg_catalog.||) r.oid::pg_catalog.text from rol r join cierre c on c.oid OPERATOR(pg_catalog.=) r.oid
  union all
  select 4, 'hora', 'transaccion', (pg_catalog.now() at time zone 'UTC')::pg_catalog.text
  union all
  select 5, 'huella', 'catalogo',
         pg_catalog.md5(pg_catalog.string_agg(f.s OPERATOR(pg_catalog.||) '|' OPERATOR(pg_catalog.||) f.o OPERATOR(pg_catalog.||) '|' OPERATOR(pg_catalog.||) f.d, E'\n'
                        order by f.s collate pg_catalog."C", f.o collate pg_catalog."C", f.d collate pg_catalog."C"))
    from filas f
  union all
  select 6, 'FIN', 'mercado-r5-catalogo', 'solo lectura'
) x where (select g.ok from guarda g)
order by x.k, x.seccion collate pg_catalog."C", x.objeto collate pg_catalog."C", x.detalle collate pg_catalog."C";
rollback;
