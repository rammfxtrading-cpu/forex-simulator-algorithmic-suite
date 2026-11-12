-- ============================================================================
-- CONSULTA DE SOLO LECTURA · S14g · todos los atributos de pg_proc de
-- storage.reconcile_lifecycle_state (CTO 12-nov, ordenes 1-249: la funcion
-- FIJADA de mercado-001 y s14)
--
-- La s14f solo mide las funciones de los disparadores (tgfoid). A
-- reconcile_lifecycle_state no la usa ningun disparador: la llama
-- wake_lifecycle_state por su nombre. La s14e del 12-nov midio su cuerpo,
-- SECURITY, dueño, proconfig, lo que devuelve, la volatilidad y la ACL; no
-- midio STRICT, LEAKPROOF, PARALLEL, COST, ROWS ni el md5 de
-- pg_get_functiondef. Esta consulta los enseña, con el MISMO formato y las
-- mismas columnas que la s14f, para cada firma de ese nombre en storage:
--   1 funcion   storage.reconcile_lifecycle_state(argumentos de identidad):
--               md5 de pg_get_functiondef, md5 de prosrc, prokind,
--               proretset, prorettype, pronargs, proargtypes, proargmodes,
--               proargnames, proargdefaults, pronargdefaults, proisstrict,
--               proleakproof, proparallel, provolatile, prosecdef,
--               proconfig, procost, prorows, lenguaje, dueño
--               (si no hay ninguna: «NO EXISTE»)
--   2 resumen   cuantas firmas
--
-- NO cambia nada: UNA sola SELECT, sin escrituras ni EXECUTE ni set_config.
-- Ensayada en READ ONLY (pruebas/s14g-atributos-reconcile.mjs). Solo
-- catalogo. Se pega como postgres en el editor SQL de Supabase, cuando el
-- CTO la pida. Acaba en «FIN | s14g | consulta».
-- ============================================================================
select seccion, objeto, detalle from (
  select 1 o, 'funcion' seccion,
         n.nspname || '.' || f.proname || '(' || pg_catalog.pg_get_function_identity_arguments(f.oid) || ')' objeto,
         'functiondef md5=' || pg_catalog.md5(pg_catalog.pg_get_functiondef(f.oid))
         || ' · prosrc md5=' || pg_catalog.md5(coalesce(f.prosrc, ''))
         || ' · prokind=' || f.prokind::text
         || ' · proretset=' || f.proretset::text
         || ' · prorettype=' || pg_catalog.format_type(f.prorettype, null)
         || ' · pronargs=' || f.pronargs::text
         || ' · proargtypes=' || coalesce(nullif(f.proargtypes::text, ''), '-')
         || ' · proargmodes=' || coalesce(f.proargmodes::text, '-')
         || ' · proargnames=' || coalesce(f.proargnames::text, '-')
         || ' · proargdefaults=' || coalesce(pg_catalog.pg_get_expr(f.proargdefaults, 0), '-')
         || ' · pronargdefaults=' || f.pronargdefaults::text
         || ' · proisstrict=' || f.proisstrict::text
         || ' · proleakproof=' || f.proleakproof::text
         || ' · proparallel=' || f.proparallel::text
         || ' · provolatile=' || f.provolatile::text
         || ' · prosecdef=' || f.prosecdef::text
         || ' · proconfig=' || coalesce(f.proconfig::text, '-')
         || ' · procost=' || f.procost::text
         || ' · prorows=' || f.prorows::text
         || ' · lenguaje=' || l.lanname
         || ' · dueño=' || pg_catalog.pg_get_userbyid(f.proowner) detalle
    from pg_catalog.pg_proc f
         join pg_catalog.pg_namespace n on n.oid = f.pronamespace
         join pg_catalog.pg_language l on l.oid = f.prolang
   where n.nspname = 'storage' and f.proname = 'reconcile_lifecycle_state'
  union all
  select 1, 'funcion', 'storage.reconcile_lifecycle_state', 'NO EXISTE'
   where not exists (select 1 from pg_catalog.pg_proc f join pg_catalog.pg_namespace n on n.oid = f.pronamespace
                      where n.nspname = 'storage' and f.proname = 'reconcile_lifecycle_state')
  union all
  select 2, 'resumen', 'firmas',
         (select count(*) from pg_catalog.pg_proc f join pg_catalog.pg_namespace n on n.oid = f.pronamespace
           where n.nspname = 'storage' and f.proname = 'reconcile_lifecycle_state')::text || ' firmas de storage.reconcile_lifecycle_state'
  union all
  select 3, 'FIN', 's14g', 'consulta'
) x order by o, objeto collate "C", detalle;
