-- ============================================================================
-- CONSULTA DE SOLO LECTURA · S14h · lo que se ejecuta con un INSERT en
-- storage.buckets y storage.objects SIN ser un disparador ni una regla
-- (CTO 12-nov, orden 1-251; hallazgo del revisor interno del r4p: un CHECK o
-- un DEFAULT con una funcion con efecto pasa por mercado-001 sin verse)
--
-- Para storage.buckets y storage.objects:
--   1 tabla        relkind, dueño, columnas
--   2 columna      tipo (format_type), clase de tipo (base, enum, dominio,
--                  compuesto…) y su esquema, NOT NULL, colacion, identidad
--                  (attidentity), generada (attgenerated) y el DEFAULT o la
--                  expresion generada tal como la escribe PostgreSQL
--   2 colacion     (CTO 14-nov, orden 1-257) la colacion de cada columna y
--                  de cada columna de indice por su IDENTIDAD: oid, esquema,
--                  nombre, proveedor, determinista (y locale en las columnas)
--   3 restriccion  cada una de pg_constraint (PK, FK, UNIQUE, CHECK, EXCLUDE,
--                  NOT NULL si las hay como restriccion): tipo,
--                  pg_get_constraintdef, validada, diferible, sin herencia
--   4 indice       cada uno, pg_get_indexdef, y si tiene EXPRESION o
--                  PREDICADO (marcados), unico, primario, valido
--   5 tipo         cada tipo que usan las columnas y que NO es de pg_catalog
--                  (enum, dominio, compuesto, base), y los tipos de los que
--                  derivan (base de un dominio, elemento de un array), con su
--                  esquema y dueño; de un dominio, su DEFAULT y sus CHECK
--   6 llama        para CADA expresion (restriccion de la tabla o del
--                  dominio, DEFAULT o columna generada, indice, tipo), lo que
--                  llama segun pg_depend (no por el texto): funciones de
--                  pg_proc, y los operadores (pg_operator) con la funcion que
--                  ejecutan; y las relaciones de las que depende (p. ej. la
--                  secuencia de un nextval). Cada funcion con su ficha:
--                  firma, lenguaje, SECURITY, dueño, proconfig, volatilidad y
--                  md5 de prosrc (12 hex y completo). LIMITE: las funciones
--                  y operadores del sistema (los de initdb, «pinned») no
--                  dejan rastro en pg_depend: now(), nextval()… solo se ven
--                  en el TEXTO de la columna, restriccion o indice (arriba);
--                  todo lo creado despues (Supabase, extensiones, usuarios)
--                  si sale aqui
--   7 resumen      cuantas de cada clase, y cuantas funciones fuera de
--                  pg_catalog
--
-- NO cambia nada: UNA sola SELECT, sin escrituras ni EXECUTE ni set_config.
-- Revisor r4q (R4Q-02): sin operadores que un operador de coincidencia exacta de
-- public pudiera sustituir con el search_path del editor (comparaciones de oid
-- calificadas y con tipos exactos; las concatenaciones, text || text).
-- Ensayada en READ ONLY (pruebas/s14h-expresiones-storage.mjs). Solo
-- catalogo: sin datos de filas. Se pega como postgres en el editor SQL de
-- Supabase. Acaba en «FIN | s14h | consulta».
-- ============================================================================
begin read only;
-- revisor r4q, ronda 2: lo primero, el search_path de pg_catalog: ningun operador ni funcion de otro esquema (public)
-- puede sustituir a los del sistema en esta consulta, aunque alguno quede sin calificar
set local search_path = pg_catalog, pg_temp;
with recursive
-- la guarda (como la s16h): falla cerrada si no estamos dentro de la transaccion READ ONLY de arriba (si el editor
-- ejecutara cada orden por separado, el SET LOCAL no valdria). El texto depende de un valor de ejecucion (si fuera
-- constante, PostgreSQL lo convertiria al planificar y la guarda saltaria siempre); operadores y conversion calificados
guarda as (select case when pg_catalog.current_setting('transaction_read_only') OPERATOR(pg_catalog.=) 'on' then true
                       else ('s14h: pegala ENTERA, con su BEGIN READ ONLY, su SET LOCAL y su ROLLBACK (transaction_read_only='
                             OPERATOR(pg_catalog.||) pg_catalog.current_setting('transaction_read_only') OPERATOR(pg_catalog.||) ')')::pg_catalog.bool end ok),
rel as (
  select c.oid, c.relname::text tabla from pg_catalog.pg_class c
   where c.oid operator(pg_catalog.=) any (array[pg_catalog.to_regclass('storage.buckets'), pg_catalog.to_regclass('storage.objects')]::pg_catalog.oid[])
),
col as (
  select r.tabla, a.attnum, a.attname::text columna, a.atttypid, a.atttypmod, a.attnotnull, a.attidentity::text identidad,
         a.attgenerated::text generada, a.attcollation, a.attrelid
    from rel r join pg_catalog.pg_attribute a on a.attrelid = r.oid and a.attnum > 0 and not a.attisdropped
),
-- los tipos de las columnas y los tipos de los que derivan (base de un dominio, elemento de un array)
tipos (oid) as (
  select distinct atttypid from col
  union
  select x.y from tipos t join pg_catalog.pg_type ty on ty.oid = t.oid,
         lateral (values (case when ty.typbasetype operator(pg_catalog.<>) '0'::pg_catalog.oid then ty.typbasetype end), (case when ty.typelem operator(pg_catalog.<>) '0'::pg_catalog.oid then ty.typelem end)) x(y)
   where x.y is not null
),
-- cada expresion que se puede ejecutar con un INSERT (o con la sonda): (clase, catalogo, oid, tabla, nombre)
expr as (
  select 'restriccion' clase, 'pg_catalog.pg_constraint'::pg_catalog.regclass::pg_catalog.oid cat, k.oid, r.tabla, k.conname::text nombre
    from rel r join pg_catalog.pg_constraint k on k.conrelid = r.oid
  union all
  select case when a.attgenerated <> '' then 'generada' else 'default' end, 'pg_catalog.pg_attrdef'::pg_catalog.regclass::pg_catalog.oid, d.oid, r.tabla, a.attname::text
    from rel r join pg_catalog.pg_attrdef d on d.adrelid = r.oid
         join pg_catalog.pg_attribute a on a.attrelid = d.adrelid and a.attnum = d.adnum
  union all
  select 'indice', 'pg_catalog.pg_class'::pg_catalog.regclass::pg_catalog.oid, i.indexrelid, r.tabla, ic.relname::text
    from rel r join pg_catalog.pg_index i on i.indrelid = r.oid join pg_catalog.pg_class ic on ic.oid = i.indexrelid
  union all
  select 'tipo', 'pg_catalog.pg_type'::pg_catalog.regclass::pg_catalog.oid, t.oid, '-', pg_catalog.format_type(t.oid, null)
    from tipos t join pg_catalog.pg_type ty on ty.oid = t.oid where ty.typnamespace operator(pg_catalog.<>) 'pg_catalog'::pg_catalog.regnamespace::pg_catalog.oid
  union all
  select 'restriccion de dominio', 'pg_catalog.pg_constraint'::pg_catalog.regclass::pg_catalog.oid, k.oid, pg_catalog.format_type(k.contypid, null), k.conname::text
    from tipos t join pg_catalog.pg_constraint k on k.contypid = t.oid
),
-- lo que llama cada expresion, por pg_depend: funciones directas y las de los operadores; y las relaciones
dep as (
  select e.clase, e.tabla, e.nombre, 'funcion' via, p.oid fn, null::pg_catalog.oid rl
    from expr e join pg_catalog.pg_depend d on d.classid = e.cat and d.objid = e.oid and d.refclassid operator(pg_catalog.=) 'pg_catalog.pg_proc'::pg_catalog.regclass::pg_catalog.oid
         join pg_catalog.pg_proc p on p.oid = d.refobjid
  union
  select e.clase, e.tabla, e.nombre, 'operador ' || o.oprnamespace::pg_catalog.regnamespace::text || '.' || o.oprname, o.oprcode::pg_catalog.oid, null
    from expr e join pg_catalog.pg_depend d on d.classid = e.cat and d.objid = e.oid and d.refclassid operator(pg_catalog.=) 'pg_catalog.pg_operator'::pg_catalog.regclass::pg_catalog.oid
         join pg_catalog.pg_operator o on o.oid = d.refobjid
  union
  select e.clase, e.tabla, e.nombre, 'relacion', null, d.refobjid
    from expr e join pg_catalog.pg_depend d on d.classid = e.cat and d.objid = e.oid and d.refclassid operator(pg_catalog.=) 'pg_catalog.pg_class'::pg_catalog.regclass::pg_catalog.oid
   where d.refobjid not in (select oid from rel)
),
ficha as (
  select p.oid,
         n.nspname || '.' || p.proname || '(' || pg_catalog.pg_get_function_identity_arguments(p.oid) || ') returns ' || coalesce(pg_catalog.pg_get_function_result(p.oid), '-')
         || ' · ' || l.lanname || ' · SECURITY ' || case when p.prosecdef then 'DEFINER' else 'INVOKER' end
         || ' · dueño=' || pg_catalog.pg_get_userbyid(p.proowner) || ' · proconfig=' || coalesce(p.proconfig::text, '-')
         || ' · volatilidad=' || p.provolatile::text || ' · prokind=' || p.prokind::text
         || ' · md5 del cuerpo ' || pg_catalog.left(pg_catalog.md5(coalesce(p.prosrc, '')), 12) || ' (completo ' || pg_catalog.md5(coalesce(p.prosrc, '')) || ')' texto,
         n.nspname = 'pg_catalog' de_catalogo
    from pg_catalog.pg_proc p join pg_catalog.pg_namespace n on n.oid = p.pronamespace join pg_catalog.pg_language l on l.oid = p.prolang
   where p.oid in (select fn from dep where fn is not null)
)
select seccion, objeto, detalle from (
  -- 1 tablas
  select 1 o, r.tabla k, 0 s, 'tabla' seccion, 'storage.' || r.tabla objeto,
         'relkind=' || c.relkind::text || ' · dueño=' || pg_catalog.pg_get_userbyid(c.relowner) || ' · columnas=' || (select count(*) from col x where x.tabla = r.tabla)::text detalle
    from rel r join pg_catalog.pg_class c on c.oid = r.oid
  union all
  -- 2 columnas
  select 2, x.tabla, x.attnum, 'columna', 'storage.' || x.tabla || '.' || x.columna,
         pg_catalog.format_type(x.atttypid, x.atttypmod) || ' · clase=' || ty.typtype::text || ' · esquema del tipo=' || ty.typnamespace::pg_catalog.regnamespace::text
         || case when x.attnotnull then ' · not null' else '' end
         || case when x.attcollation operator(pg_catalog.<>) '0'::pg_catalog.oid then ' · colacion=' || (select co.collname::text from pg_catalog.pg_collation co where co.oid = x.attcollation) else '' end
         || case when x.identidad <> '' then ' · identidad=' || x.identidad else '' end
         || case when x.generada <> '' then ' · GENERADA=' || x.generada else '' end
         || coalesce(case when x.generada <> '' then ' · expresion ' else ' · DEFAULT ' end || pg_catalog.pg_get_expr(d.adbin, d.adrelid), '')
    from col x join pg_catalog.pg_type ty on ty.oid = x.atttypid
         left join pg_catalog.pg_attrdef d on d.adrelid = x.attrelid and d.adnum = x.attnum
  union all
  -- 2b (CTO 14-nov, orden 1-257; Astra CORTESTOR1-02) la colacion de cada columna y de cada columna de indice, por su
  -- IDENTIDAD: oid, esquema, nombre, proveedor, determinista y locale (lo que trae pg_collation en esta version)
  select 2, x.tabla, 1000 + x.attnum, 'colacion', 'storage.' || x.tabla || '.' || x.columna,
         'oid=' || co.oid::text || ' · esquema=' || co.collnamespace::pg_catalog.regnamespace::text || ' · nombre=' || co.collname
         || ' · proveedor=' || co.collprovider::text || ' · determinista=' || co.collisdeterministic::text
         || ' · locale=' || coalesce(pg_catalog.to_jsonb(co) ->> 'colllocale', pg_catalog.to_jsonb(co) ->> 'colliculocale', pg_catalog.to_jsonb(co) ->> 'collcollate', '-')
    from col x join pg_catalog.pg_collation co on co.oid = x.attcollation
  union all
  select 4, r.tabla, 1, 'colacion', 'storage.' || r.tabla || ' · ' || ic.relname || ' · columna ' || k.n::text,
         'oid=' || co.oid::text || ' · esquema=' || co.collnamespace::pg_catalog.regnamespace::text || ' · nombre=' || co.collname
         || ' · proveedor=' || co.collprovider::text || ' · determinista=' || co.collisdeterministic::text
    from rel r join pg_catalog.pg_index i on i.indrelid = r.oid join pg_catalog.pg_class ic on ic.oid = i.indexrelid,
         pg_catalog.unnest(i.indcollation::pg_catalog.oid[]) with ordinality k(oc, n) join pg_catalog.pg_collation co on co.oid = k.oc
  union all
  -- 3 restricciones de las tablas
  select 3, r.tabla, 0, 'restriccion', 'storage.' || r.tabla || ' · ' || k.conname,
         'tipo=' || k.contype::text || ' · ' || pg_catalog.pg_get_constraintdef(k.oid) || ' · validada=' || k.convalidated::text
         || ' · diferible=' || k.condeferrable::text || case when k.condeferred then ' (inicialmente diferida)' else '' end || ' · sin herencia=' || k.connoinherit::text
    from rel r join pg_catalog.pg_constraint k on k.conrelid = r.oid
  union all
  -- 4 indices
  select 4, r.tabla, 0, 'indice', 'storage.' || r.tabla || ' · ' || ic.relname,
         pg_catalog.pg_get_indexdef(i.indexrelid)
         || case when i.indexprs is not null then ' · CON EXPRESION' else '' end || case when i.indpred is not null then ' · CON PREDICADO' else '' end
         || ' · unico=' || i.indisunique::text || ' · primario=' || i.indisprimary::text || ' · valido=' || i.indisvalid::text
    from rel r join pg_catalog.pg_index i on i.indrelid = r.oid join pg_catalog.pg_class ic on ic.oid = i.indexrelid
  union all
  -- 5 tipos fuera de pg_catalog (y los dominios con su DEFAULT y sus CHECK)
  select 5, pg_catalog.format_type(t.oid, null), 0, 'tipo', pg_catalog.format_type(t.oid, null),
         'clase=' || ty.typtype::text || ' · esquema=' || ty.typnamespace::pg_catalog.regnamespace::text || ' · dueño=' || pg_catalog.pg_get_userbyid(ty.typowner)
         || case when ty.typtype = 'd' then ' · base=' || pg_catalog.format_type(ty.typbasetype, ty.typtypmod) || case when ty.typnotnull then ' · not null' else '' end
                                             || ' · DEFAULT ' || coalesce(pg_catalog.pg_get_expr(ty.typdefaultbin, 0), '-') else '' end
         || case when ty.typtype = 'e' then ' · etiquetas=' || coalesce((select pg_catalog.array_agg(v.enumlabel::text order by v.enumsortorder) from pg_catalog.pg_enum v where v.enumtypid = t.oid)::text, '{}') else '' end
    from tipos t join pg_catalog.pg_type ty on ty.oid = t.oid where ty.typnamespace operator(pg_catalog.<>) 'pg_catalog'::pg_catalog.regnamespace::pg_catalog.oid
  union all
  select 5, pg_catalog.format_type(k.contypid, null), 1, 'restriccion de dominio', pg_catalog.format_type(k.contypid, null) || ' · ' || k.conname,
         'tipo=' || k.contype::text || ' · ' || pg_catalog.pg_get_constraintdef(k.oid) || ' · validada=' || k.convalidated::text
    from tipos t join pg_catalog.pg_constraint k on k.contypid = t.oid
  union all
  -- 6 lo que llama cada expresion (pg_depend), con la ficha de cada funcion
  select 6, x.clase || x.tabla || x.nombre, 0, 'llama', x.clase || ' · ' || case when x.clase in ('restriccion', 'default', 'generada', 'indice') then 'storage.' || x.tabla || ' · ' when x.tabla = '-' then '' else x.tabla || ' · ' end || x.nombre,
         x.via || ' → ' || coalesce(f.texto, case when x.rl is not null then (select pg_catalog.format('%I.%I (relkind=%s, dueño=%s)', (select n.nspname from pg_catalog.pg_namespace n where n.oid = c.relnamespace), c.relname, c.relkind::text, pg_catalog.pg_get_userbyid(c.relowner)) from pg_catalog.pg_class c where c.oid = x.rl) else '-' end)
    from dep x left join ficha f on f.oid = x.fn
  union all
  -- 7 resumen
  select 7, '', 0, 'resumen', 'clases',
         'restricciones=' || (select count(*) from expr where clase = 'restriccion')::text || ' · defaults=' || (select count(*) from expr where clase = 'default')::text
         || ' · generadas=' || (select count(*) from expr where clase = 'generada')::text || ' · indices=' || (select count(*) from expr where clase = 'indice')::text
         || ' · con expresion o predicado=' || (select count(*) from rel r join pg_catalog.pg_index i on i.indrelid = r.oid where i.indexprs is not null or i.indpred is not null)::text
         || ' · tipos fuera de pg_catalog=' || (select count(*) from expr where clase = 'tipo')::text || ' · restricciones de dominio=' || (select count(*) from expr where clase = 'restriccion de dominio')::text
  union all
  select 7, '', 1, 'resumen', 'funciones',
         (select count(*) from ficha)::text || ' funciones llamadas (no del sistema) · fuera de pg_catalog: ' || (select count(*) from ficha where not de_catalogo)::text
         || coalesce(' (' || (select pg_catalog.string_agg(pg_catalog.split_part(f.texto, ' · ', 1), ', ' order by f.texto) from ficha f where not f.de_catalogo) || ')', '')
  union all
  select 9, '', 0, 'FIN', 's14h', 'consulta'
) x where (select g.ok from guarda g) order by o, k collate "C", s, objeto collate "C", detalle collate "C";
rollback;
