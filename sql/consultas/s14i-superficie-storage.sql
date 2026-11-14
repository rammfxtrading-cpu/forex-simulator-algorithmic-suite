-- ============================================================================
-- CONSULTA DE SOLO LECTURA · S14i · la SUPERFICIE de las tablas de Storage que
-- alcanzan mercado-001 (su INSERT, la sonda, el recuento del ciclo de vida) y
-- un DELETE futuro del bucket (CTO 14-nov, orden 1-257; Astra CORTESTOR1-01 y
-- -02; revisor r4q R4Q-01 a -04)
--
-- Para storage.buckets, storage.objects, storage.bucket_lifecycle_states,
-- storage.s3_multipart_uploads y storage.s3_multipart_uploads_parts:
--   1 tabla        relkind, particion, metodo, herencia, dueño, rls
--   2 indice       pg_get_indexdef y, por columna, la clase de operadores
--                  (esquema, nombre, oid, familia y su oid, metodo) y la
--                  colacion (oid, esquema, nombre, proveedor, determinista)
--   3 soporte      por cada familia de esas clases: las funciones de soporte
--                  (pg_amproc) y operadores (pg_amop, y la funcion de cada uno)
--                  que NO son del sistema (oid >= 16384)
--   4 colacion     la de cada columna de las cinco tablas, por su identidad
--   5 estadistica  (R4Q-01) cada estadistica extendida (CREATE STATISTICS) de
--                  las cinco tablas, con su definicion y lo que llama (funciones
--                  y operadores de pg_depend que no son del sistema). Lo
--                  esperado: ninguna
--   6 ciclo        storage.bucket_lifecycle_states: sus disparadores (tambien
--                  los internos, sin el oid del nombre), reglas y politicas
--   7 resumen      cuantos objetos de la superficie no son del sistema
--
-- NO cambia nada: una transaccion READ ONLY (BEGIN READ ONLY … ROLLBACK, como la
-- s14e del ciclo de vida, revisiones-suite/2026-10-31-corte-simulador/sql/
-- s14e-lifecycle-storage.sql, que dio filas en el editor el 12-nov, y la s16h; la
-- s14e-internos del repo no lo lleva), con la guarda de la s16h (si el editor
-- ejecutara cada orden por separado, falla cerrada: «pegala ENTERA»), con el
-- search_path fijado a pg_catalog, pg_temp (ningun operador ni
-- funcion de public puede sustituir a los del sistema) y UNA sola SELECT, sin
-- escrituras ni EXECUTE; ademas, todos sus operadores van calificados
-- (OPERATOR(pg_catalog.…)). Solo catalogo. Ensayada
-- (pruebas/s14i-superficie-storage.mjs). Se pega como postgres en el editor
-- SQL de Supabase, ANTES de la Fase 0. Acaba en «FIN | s14i | consulta».
-- ============================================================================
begin read only;
set local search_path = pg_catalog, pg_temp;
with -- la guarda (como la s16h): falla cerrada si no estamos dentro de la transaccion READ ONLY de arriba (si el editor
-- ejecutara cada orden por separado, el SET LOCAL no valdria). El texto depende de un valor de ejecucion (si fuera
-- constante, PostgreSQL lo convertiria al planificar y la guarda saltaria siempre); operadores y conversion calificados
guarda as (select case when pg_catalog.current_setting('transaction_read_only') OPERATOR(pg_catalog.=) 'on' then true
                       else ('s14i: pegala ENTERA, con su BEGIN READ ONLY, su SET LOCAL y su ROLLBACK (transaction_read_only='
                             OPERATOR(pg_catalog.||) pg_catalog.current_setting('transaction_read_only') OPERATOR(pg_catalog.||) ')')::pg_catalog.bool end ok),
rel as (
  select c.oid, c.relname::pg_catalog.text tabla, c.relkind, c.relispartition, c.relam, c.relowner, c.relrowsecurity, c.relforcerowsecurity
    from pg_catalog.pg_class c
   where c.oid operator(pg_catalog.=) any (array[pg_catalog.to_regclass('storage.buckets'), pg_catalog.to_regclass('storage.objects'), pg_catalog.to_regclass('storage.bucket_lifecycle_states'),
                           pg_catalog.to_regclass('storage.s3_multipart_uploads'), pg_catalog.to_regclass('storage.s3_multipart_uploads_parts')]::pg_catalog.oid[])
),
idx as (
  select r.tabla, ic.relname::pg_catalog.text indice, i.indexrelid, i.indclass::pg_catalog.oid[] clases, i.indcollation::pg_catalog.oid[] colaciones
    from rel r join pg_catalog.pg_index i on i.indrelid operator(pg_catalog.=) r.oid join pg_catalog.pg_class ic on ic.oid operator(pg_catalog.=) i.indexrelid
),
cl as (
  select x.tabla, x.indice, k.n, o.oid, o.opcnamespace, o.opcname, o.opcfamily, o.opcmethod
    from idx x, pg_catalog.unnest(x.clases) with ordinality k(oc, n) join pg_catalog.pg_opclass o on o.oid operator(pg_catalog.=) k.oc
),
fam as (select distinct opcfamily from cl),
ajenos as (
  select f.opcfamily, pg_catalog.concat('funcion de soporte ', p.pronamespace::pg_catalog.regnamespace::pg_catalog.text, '.', p.proname, '(', pg_catalog.pg_get_function_identity_arguments(p.oid), ')') que
    from fam f join pg_catalog.pg_amproc ap on ap.amprocfamily operator(pg_catalog.=) f.opcfamily join pg_catalog.pg_proc p on p.oid operator(pg_catalog.=) ap.amproc
   where ap.amproc::pg_catalog.oid operator(pg_catalog.>=) '16384'::pg_catalog.oid
  union all
  select f.opcfamily, pg_catalog.concat('operador ', o.oprnamespace::pg_catalog.regnamespace::pg_catalog.text, '.', o.oprname, '(', pg_catalog.format_type(o.oprleft, null), ',', pg_catalog.format_type(o.oprright, null),
                                        ') (funcion ', (select pg_catalog.concat(q.pronamespace::pg_catalog.regnamespace::pg_catalog.text, '.', q.proname) from pg_catalog.pg_proc q where q.oid operator(pg_catalog.=) o.oprcode), ')')
    from fam f join pg_catalog.pg_amop ao on ao.amopfamily operator(pg_catalog.=) f.opcfamily join pg_catalog.pg_operator o on o.oid operator(pg_catalog.=) ao.amopopr
   where o.oid operator(pg_catalog.>=) '16384'::pg_catalog.oid or o.oprcode::pg_catalog.oid operator(pg_catalog.>=) '16384'::pg_catalog.oid
),
est as (
  select r.tabla, s.oid, s.stxnamespace, s.stxname from rel r join pg_catalog.pg_statistic_ext s on s.stxrelid operator(pg_catalog.=) r.oid
)
select seccion, objeto, detalle from (
  -- 1 tablas
  select 1 o, r.tabla k, 0 s, 'tabla' seccion, pg_catalog.concat('storage.', r.tabla) objeto,
         pg_catalog.concat('relkind=', r.relkind::pg_catalog.text, ' · particion=', r.relispartition::pg_catalog.text,
           ' · metodo=', coalesce((select a.amname::pg_catalog.text from pg_catalog.pg_am a where a.oid operator(pg_catalog.=) r.relam), '-'),
           ' · hereda=', (select pg_catalog.count(*) from pg_catalog.pg_inherits i where i.inhrelid operator(pg_catalog.=) r.oid)::pg_catalog.text,
           ' · heredan=', (select pg_catalog.count(*) from pg_catalog.pg_inherits i where i.inhparent operator(pg_catalog.=) r.oid)::pg_catalog.text,
           ' · dueño=', pg_catalog.pg_get_userbyid(r.relowner), ' · rls=', r.relrowsecurity::pg_catalog.text, ' · forzada=', r.relforcerowsecurity::pg_catalog.text) detalle
    from rel r
  union all
  -- 2 indices, con su clase de operadores y su colacion por columna
  select 2, x.tabla, 0, 'indice', pg_catalog.concat('storage.', x.tabla, ' · ', x.indice), pg_catalog.pg_get_indexdef(x.indexrelid)
    from idx x
  union all
  select 2, c.tabla, c.n::pg_catalog.int4, 'clase', pg_catalog.concat('storage.', c.tabla, ' · ', c.indice, ' · columna ', c.n::pg_catalog.text),
         pg_catalog.concat(c.opcnamespace::pg_catalog.regnamespace::pg_catalog.text, '.', c.opcname, ' (oid ', c.oid::pg_catalog.text, ') · familia ',
           (select pg_catalog.concat(f.opfnamespace::pg_catalog.regnamespace::pg_catalog.text, '.', f.opfname) from pg_catalog.pg_opfamily f where f.oid operator(pg_catalog.=) c.opcfamily),
           ' (oid ', c.opcfamily::pg_catalog.text, ')', ' · metodo ', (select a.amname::pg_catalog.text from pg_catalog.pg_am a where a.oid operator(pg_catalog.=) c.opcmethod),
           case when c.oid operator(pg_catalog.>=) '16384'::pg_catalog.oid or c.opcfamily operator(pg_catalog.>=) '16384'::pg_catalog.oid then ' · NO ES DEL SISTEMA' else ' · del sistema' end)
    from cl c
  union all
  select 2, x.tabla, 100 operator(pg_catalog.+) k.n::pg_catalog.int4, 'colacion-indice', pg_catalog.concat('storage.', x.tabla, ' · ', x.indice, ' · columna ', k.n::pg_catalog.text),
         pg_catalog.concat('oid=', co.oid::pg_catalog.text, ' · esquema=', co.collnamespace::pg_catalog.regnamespace::pg_catalog.text, ' · nombre=', co.collname,
           ' · proveedor=', co.collprovider::pg_catalog.text, ' · determinista=', co.collisdeterministic::pg_catalog.text,
           case when co.oid operator(pg_catalog.>=) '16384'::pg_catalog.oid then ' · NO ES DEL SISTEMA' else ' · del sistema' end)
    from idx x, pg_catalog.unnest(x.colaciones) with ordinality k(oc, n) join pg_catalog.pg_collation co on co.oid operator(pg_catalog.=) k.oc
  union all
  -- 3 funciones de soporte y operadores de las familias que no son del sistema
  select 3, '', 0, 'soporte', (select pg_catalog.concat(f.opfnamespace::pg_catalog.regnamespace::pg_catalog.text, '.', f.opfname) from pg_catalog.pg_opfamily f where f.oid operator(pg_catalog.=) a.opcfamily),
         pg_catalog.concat(a.que, ' · NO ES DEL SISTEMA')
    from ajenos a
  union all
  -- 4 colacion de cada columna, por su identidad
  select 4, r.tabla, a.attnum::pg_catalog.int4, 'colacion', pg_catalog.concat('storage.', r.tabla, '.', a.attname),
         pg_catalog.concat('oid=', co.oid::pg_catalog.text, ' · esquema=', co.collnamespace::pg_catalog.regnamespace::pg_catalog.text, ' · nombre=', co.collname,
           ' · proveedor=', co.collprovider::pg_catalog.text, ' · determinista=', co.collisdeterministic::pg_catalog.text,
           ' · locale=', coalesce(pg_catalog.to_jsonb(co) operator(pg_catalog.->>) 'colllocale', pg_catalog.to_jsonb(co) operator(pg_catalog.->>) 'colliculocale', pg_catalog.to_jsonb(co) operator(pg_catalog.->>) 'collcollate', '-'))
    from rel r join pg_catalog.pg_attribute a on a.attrelid operator(pg_catalog.=) r.oid and a.attnum operator(pg_catalog.>) 0::pg_catalog.int2 and not a.attisdropped
         join pg_catalog.pg_collation co on co.oid operator(pg_catalog.=) a.attcollation
  union all
  -- 5 (R4Q-01) estadisticas extendidas y lo que llaman
  select 5, e.tabla, 0, 'estadistica', pg_catalog.concat('storage.', e.tabla, ' · ', e.stxnamespace::pg_catalog.regnamespace::pg_catalog.text, '.', e.stxname),
         pg_catalog.concat(pg_catalog.pg_get_statisticsobjdef(e.oid), ' · NO SE ACREDITA NINGUNA')
    from est e
  union all
  select 5, e.tabla, 1, 'estadistica-llama', pg_catalog.concat('storage.', e.tabla, ' · ', e.stxname),
         pg_catalog.concat(pg_catalog.pg_describe_object(d.refclassid, d.refobjid, 0), ' · NO ES DEL SISTEMA')
    from est e join pg_catalog.pg_depend d on d.classid operator(pg_catalog.=) 'pg_catalog.pg_statistic_ext'::pg_catalog.regclass::pg_catalog.oid and d.objid operator(pg_catalog.=) e.oid
   where d.refclassid operator(pg_catalog.=) any (array['pg_catalog.pg_proc'::pg_catalog.regclass, 'pg_catalog.pg_operator'::pg_catalog.regclass]::pg_catalog.oid[])
     and d.refobjid operator(pg_catalog.>=) '16384'::pg_catalog.oid
  union all
  -- 6 bucket_lifecycle_states: disparadores (sin el oid del nombre), reglas y politicas
  select 6, '', 0, 'ciclo', case when t.tgisinternal then 'disparador interno' else 'disparador' end,
         pg_catalog.concat(pg_catalog.regexp_replace(pg_catalog.pg_get_triggerdef(t.oid), '"RI_ConstraintTrigger_[ac]_[0-9]+"', '"RI_ConstraintTrigger_*"'), ' · habilitado=', t.tgenabled::pg_catalog.text)
    from rel r join pg_catalog.pg_trigger t on t.tgrelid operator(pg_catalog.=) r.oid where r.tabla operator(pg_catalog.=) 'bucket_lifecycle_states'
  union all
  select 6, '', 1, 'ciclo', pg_catalog.concat('regla ', w.rulename), 'en storage.bucket_lifecycle_states'
    from rel r join pg_catalog.pg_rewrite w on w.ev_class operator(pg_catalog.=) r.oid where r.tabla operator(pg_catalog.=) 'bucket_lifecycle_states'
  union all
  select 6, '', 2, 'ciclo', pg_catalog.concat('politica ', p.polname), 'en storage.bucket_lifecycle_states'
    from rel r join pg_catalog.pg_policy p on p.polrelid operator(pg_catalog.=) r.oid where r.tabla operator(pg_catalog.=) 'bucket_lifecycle_states'
  union all
  -- 7 resumen
  select 7, '', 0, 'resumen', 'superficie',
         pg_catalog.concat((select pg_catalog.count(*) from rel)::pg_catalog.text, ' tablas · ', (select pg_catalog.count(*) from idx)::pg_catalog.text, ' indices · clases que no son del sistema: ',
           (select pg_catalog.count(*) from cl where cl.oid operator(pg_catalog.>=) '16384'::pg_catalog.oid or cl.opcfamily operator(pg_catalog.>=) '16384'::pg_catalog.oid)::pg_catalog.text,
           ' · funciones y operadores de sus familias que no son del sistema: ', (select pg_catalog.count(*) from ajenos)::pg_catalog.text,
           ' · colaciones de indice que no son del sistema: ', (select pg_catalog.count(*) from idx x, pg_catalog.unnest(x.colaciones) k(oc) where k.oc operator(pg_catalog.>=) '16384'::pg_catalog.oid)::pg_catalog.text,
           ' · columnas con una colacion distinta de pg_catalog."default" (oid 100): ',
           (select pg_catalog.count(*) from rel r join pg_catalog.pg_attribute a on a.attrelid operator(pg_catalog.=) r.oid and a.attnum operator(pg_catalog.>) 0::pg_catalog.int2 and not a.attisdropped
             where a.attcollation operator(pg_catalog.<>) '0'::pg_catalog.oid and a.attcollation operator(pg_catalog.<>) '100'::pg_catalog.oid)::pg_catalog.text,
           ' · estadisticas extendidas: ', (select pg_catalog.count(*) from est)::pg_catalog.text)
  union all
  select 9, '', 0, 'FIN', 's14i', 'consulta'
) x where (select g.ok from guarda g) order by o, k collate "C", s, objeto collate "C", detalle collate "C";
rollback;
