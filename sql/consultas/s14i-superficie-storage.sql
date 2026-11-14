-- ============================================================================
-- CONSULTA DE SOLO LECTURA · S14i · la SUPERFICIE de las tablas de Storage que
-- alcanzan mercado-001 (su INSERT, la sonda, el recuento del ciclo de vida) y
-- un CASCADE futuro (CTO 14-nov, orden 1-257; Astra CORTESTOR1-01 y -02)
--
-- Para storage.buckets, storage.objects, storage.bucket_lifecycle_states,
-- storage.s3_multipart_uploads y storage.s3_multipart_uploads_parts:
--   1 tabla        relkind, particion, metodo, herencia, dueño, rls
--   2 indice       pg_get_indexdef y, por columna, la clase de operadores
--                  (esquema, nombre, oid, familia y su oid, metodo) y la
--                  colacion (oid, esquema, nombre, proveedor, determinista)
--   3 soporte      por cada familia de esas clases: cuantas funciones de
--                  soporte (pg_amproc) y operadores (pg_amop, y la funcion de
--                  cada uno) NO son del sistema (oid >= 16384), y cuales
--   4 colacion     la de cada columna de las cinco tablas, por su identidad
--   5 ciclo        storage.bucket_lifecycle_states: sus disparadores (tambien
--                  los internos, sin el oid del nombre), reglas y politicas
--   6 resumen      cuantos objetos de la superficie no son del sistema
--
-- NO cambia nada: UNA sola SELECT, sin escrituras ni EXECUTE ni set_config.
-- Ensayada en READ ONLY (pruebas/s14i-superficie-storage.mjs). Solo
-- catalogo. Se pega como postgres en el editor SQL de Supabase, ANTES de la
-- Fase 0. Acaba en «FIN | s14i | consulta».
-- ============================================================================
with rel as (
  select c.oid, c.relname::text tabla, c.relkind, c.relispartition, c.relam, c.relowner, c.relrowsecurity, c.relforcerowsecurity
    from pg_catalog.pg_class c
   where c.oid = any (array[pg_catalog.to_regclass('storage.buckets'), pg_catalog.to_regclass('storage.objects'), pg_catalog.to_regclass('storage.bucket_lifecycle_states'),
                           pg_catalog.to_regclass('storage.s3_multipart_uploads'), pg_catalog.to_regclass('storage.s3_multipart_uploads_parts')]::pg_catalog.oid[])
),
idx as (
  select r.tabla, ic.relname::text indice, i.indexrelid, i.indclass::pg_catalog.oid[] clases, i.indcollation::pg_catalog.oid[] colaciones
    from rel r join pg_catalog.pg_index i on i.indrelid = r.oid join pg_catalog.pg_class ic on ic.oid = i.indexrelid
),
cl as (
  select x.tabla, x.indice, k.n, o.oid, o.opcnamespace, o.opcname, o.opcfamily, o.opcmethod
    from idx x, pg_catalog.unnest(x.clases) with ordinality k(oc, n) join pg_catalog.pg_opclass o on o.oid = k.oc
),
fam as (select distinct opcfamily from cl),
ajenos as (
  select f.opcfamily, 'funcion de soporte ' || p.pronamespace::pg_catalog.regnamespace::text || '.' || p.proname || '(' || pg_catalog.pg_get_function_identity_arguments(p.oid) || ')' que
    from fam f join pg_catalog.pg_amproc ap on ap.amprocfamily = f.opcfamily join pg_catalog.pg_proc p on p.oid = ap.amproc where ap.amproc::pg_catalog.oid >= 16384
  union all
  select f.opcfamily, 'operador ' || o.oprnamespace::pg_catalog.regnamespace::text || '.' || o.oprname || '(' || pg_catalog.format_type(o.oprleft, null) || ',' || pg_catalog.format_type(o.oprright, null) || ') (funcion ' || (select q.pronamespace::pg_catalog.regnamespace::text || '.' || q.proname from pg_catalog.pg_proc q where q.oid = o.oprcode) || ')'
    from fam f join pg_catalog.pg_amop ao on ao.amopfamily = f.opcfamily join pg_catalog.pg_operator o on o.oid = ao.amopopr
   where o.oid >= 16384 or o.oprcode::pg_catalog.oid >= 16384
)
select seccion, objeto, detalle from (
  -- 1 tablas
  select 1 o, r.tabla k, 0 s, 'tabla' seccion, 'storage.' || r.tabla objeto,
         'relkind=' || r.relkind::text || ' · particion=' || r.relispartition::text || ' · metodo=' || coalesce((select a.amname::text from pg_catalog.pg_am a where a.oid = r.relam), '-')
         || ' · hereda=' || (select count(*) from pg_catalog.pg_inherits i where i.inhrelid = r.oid) || ' · heredan=' || (select count(*) from pg_catalog.pg_inherits i where i.inhparent = r.oid)
         || ' · dueño=' || pg_catalog.pg_get_userbyid(r.relowner) || ' · rls=' || r.relrowsecurity::text || ' · forzada=' || r.relforcerowsecurity::text detalle
    from rel r
  union all
  -- 2 indices, con su clase de operadores y su colacion por columna
  select 2, x.tabla, 0, 'indice', 'storage.' || x.tabla || ' · ' || x.indice, pg_catalog.pg_get_indexdef(x.indexrelid)
    from idx x
  union all
  select 2, c.tabla, c.n::int, 'clase', 'storage.' || c.tabla || ' · ' || c.indice || ' · columna ' || c.n,
         c.opcnamespace::pg_catalog.regnamespace::text || '.' || c.opcname || ' (oid ' || c.oid::text || ') · familia '
         || (select f.opfnamespace::pg_catalog.regnamespace::text || '.' || f.opfname from pg_catalog.pg_opfamily f where f.oid = c.opcfamily) || ' (oid ' || c.opcfamily::text || ')'
         || ' · metodo ' || (select a.amname::text from pg_catalog.pg_am a where a.oid = c.opcmethod)
         || case when c.oid >= 16384 or c.opcfamily >= 16384 then ' · NO ES DEL SISTEMA' else ' · del sistema' end
    from cl c
  union all
  select 2, x.tabla, 100 + k.n::int, 'colacion-indice', 'storage.' || x.tabla || ' · ' || x.indice || ' · columna ' || k.n,
         'oid=' || co.oid::text || ' · esquema=' || co.collnamespace::pg_catalog.regnamespace::text || ' · nombre=' || co.collname
         || ' · proveedor=' || co.collprovider::text || ' · determinista=' || co.collisdeterministic::text
         || case when co.oid >= 16384 then ' · NO ES DEL SISTEMA' else ' · del sistema' end
    from idx x, pg_catalog.unnest(x.colaciones) with ordinality k(oc, n) join pg_catalog.pg_collation co on co.oid = k.oc
  union all
  -- 3 funciones de soporte y operadores de las familias que no son del sistema
  select 3, '', 0, 'soporte', (select f.opfnamespace::pg_catalog.regnamespace::text || '.' || f.opfname from pg_catalog.pg_opfamily f where f.oid = a.opcfamily), a.que || ' · NO ES DEL SISTEMA'
    from ajenos a
  union all
  -- 4 colacion de cada columna, por su identidad
  select 4, r.tabla, a.attnum::int, 'colacion', 'storage.' || r.tabla || '.' || a.attname,
         'oid=' || co.oid::text || ' · esquema=' || co.collnamespace::pg_catalog.regnamespace::text || ' · nombre=' || co.collname
         || ' · proveedor=' || co.collprovider::text || ' · determinista=' || co.collisdeterministic::text
         || ' · locale=' || coalesce(pg_catalog.to_jsonb(co) ->> 'colllocale', pg_catalog.to_jsonb(co) ->> 'colliculocale', pg_catalog.to_jsonb(co) ->> 'collcollate', '-')
    from rel r join pg_catalog.pg_attribute a on a.attrelid = r.oid and a.attnum > 0 and not a.attisdropped
         join pg_catalog.pg_collation co on co.oid = a.attcollation
  union all
  -- 5 bucket_lifecycle_states: disparadores (sin el oid del nombre), reglas y politicas
  select 5, '', 0, 'ciclo', 'disparador' || case when t.tgisinternal then ' interno' else '' end,
         pg_catalog.regexp_replace(pg_catalog.pg_get_triggerdef(t.oid), '"RI_ConstraintTrigger_[ac]_[0-9]+"', '"RI_ConstraintTrigger_*"') || ' · habilitado=' || t.tgenabled::text
    from rel r join pg_catalog.pg_trigger t on t.tgrelid = r.oid where r.tabla = 'bucket_lifecycle_states'
  union all
  select 5, '', 1, 'ciclo', 'regla ' || w.rulename, 'en storage.bucket_lifecycle_states'
    from rel r join pg_catalog.pg_rewrite w on w.ev_class = r.oid where r.tabla = 'bucket_lifecycle_states'
  union all
  select 5, '', 2, 'ciclo', 'politica ' || p.polname, 'en storage.bucket_lifecycle_states'
    from rel r join pg_catalog.pg_policy p on p.polrelid = r.oid where r.tabla = 'bucket_lifecycle_states'
  union all
  -- 6 resumen
  select 6, '', 0, 'resumen', 'superficie',
         (select count(*) from rel)::text || ' tablas · ' || (select count(*) from idx) || ' indices · clases que no son del sistema: '
         || (select count(*) from cl where cl.oid >= 16384 or cl.opcfamily >= 16384) || ' · funciones y operadores de sus familias que no son del sistema: ' || (select count(*) from ajenos)
         || ' · colaciones de indice que no son del sistema: ' || (select count(*) from idx x, pg_catalog.unnest(x.colaciones) k(oc) where k.oc >= 16384)
         || ' · columnas con una colacion distinta de pg_catalog."default" (oid 100): '
         || (select count(*) from rel r join pg_catalog.pg_attribute a on a.attrelid = r.oid and a.attnum > 0 and not a.attisdropped where a.attcollation <> 0 and a.attcollation <> 100)
  union all
  select 9, '', 0, 'FIN', 's14i', 'consulta'
) x order by o, k collate "C", s, objeto collate "C", detalle collate "C";
