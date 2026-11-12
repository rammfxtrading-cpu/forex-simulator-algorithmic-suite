-- ============================================================================
-- CONSULTA DE SOLO LECTURA · S14 · Storage y el bucket «mercado» (etapa 2)
--
-- Diseño revisiones/2026-10-12-diseno-sim-004-y-motor-v1.md, p.7–p.8: antes
-- de aplicar sql/mercado-001-bucket.sql (¿choca «mercado» con algo? ¿alguna
-- politica de storage.objects podria abrirlo?) y despues (¿quedo privado?
-- ¿que hay publicado?). Se pega como postgres en el editor SQL de Supabase.
--
-- NO cambia nada: UNA sola SELECT, sin escrituras ni EXECUTE. Nada que editar.
-- Ensayada dentro de una transaccion READ ONLY (pruebas/mercado-001-
-- bucket.mjs). Acaba en «FIN | s14 | consulta».
--
-- Nada personal: de los buckets ajenos solo cuentas y bytes, nunca nombres de
-- objetos. Del bucket mercado, solo agregados por par y la fecha del puntero.
-- Del texto de las politicas, los UUID y los correos salen como <uuid> y
-- <email>.
--
-- Que trae, por este orden:
--   1 bucket      cada bucket: publico, limite, tipos MIME, objetos y bytes
--   2 rls         storage.objects · rls=true|false
--   2 contexto    si la lista blanca se puede acreditar (E2R2-01): search_path
--                 que empieza por pg_catalog, ningun operador «=» ajeno que
--                 acepte texto, texteq, bucket_id text con la colacion por
--                 defecto. Si no: «NO ACREDITADO: …» y mercado-001 abortaria
--   1 columnas-bucket  (CTO 15-oct, s14d) el valor por defecto de type y de
--                 versioning_status y los valores del enum storage.buckettype:
--                 «acreditado (s14d, 15-oct)» si son los medidos
--                 ('STANDARD'::storage.buckettype, 'DISABLED'::text, y el
--                 array EXACTO {STANDARD,ANALYTICS,VECTOR} en el orden de
--                 enumsortorder, E2R8-02); si no, «NO ACREDITADO …: PARAR»
--   1 cerrojo     public.mercado_cerrojo (E2R3-01, sql/mercado-000-cerrojo.sql):
--                 si existe, su RLS, politicas, disparadores, reglas, permisos
--                 directos y EFECTIVOS (E2R4-01: con herencia y pertenencias,
--                 la misma regla que la guarda de mercado-000), su dueño y si
--                 anon, authenticated o service_role pueden actuar como el
--                 (E2R5-01), y su veredicto. Y «roles»: el dueño (o el que
--                 sera: quien ejecuta), los atributos de anon, authenticated y
--                 service_role, y si authenticator puede actuar como el dueño;
--                 con cualquier problema, «PARAR» y el motivo (E2R5-01, CTO);
--                 si no, si el nombre esta libre. Y «por defecto»: los
--                 privilegios por defecto del creador en public y globales; sin
--                 la tabla, si dan algo a un rol que mercado-000 no revoca,
--                 «OTROS ROLES … PARAR». Y «pertenencias»: de que roles son
--                 miembros anon, authenticated y service_role
--   2 disparador  cada disparador de storage.objects y (CTO 14-oct) de
--                 storage.buckets, donde mercado-001 inserta el bucket: momento, ordenes, por
--                 fila o por sentencia, funcion, si es del esquema storage o
--                 AJENA, lenguaje, SECURITY, dueño, proconfig, volatilidad y md5 (12 hex),
--                 y un resumen. La sonda de mercado-001 los dispara (por fila,
--                 los del centinela; por sentencia, todos los de INSERT, UPDATE
--                 y DELETE: E2R3-03): el runbook PARA ante cualquiera hasta que
--                 el CTO lo acredite como estandar y sin efectos externos.
--                 Cada uno dice «acreditado (CTO 14-oct)» o «acreditado (CTO
--                 12-nov)» (quien lo acredito, columna «cuando») si coinciden
--                 tabla, nombre, definicion exacta, habilitado y md5 COMPLETO de
--                 su funcion con la lista «acreditados» (los dos de
--                 storage.objects de la s14b y los cinco de storage.buckets de
--                 la s14c del 14-oct; CTO 12-nov, orden 1-248: los cuatro nuevos
--                 de storage.buckets y el cuerpo nuevo de
--                 enforce_bucket_lifecycle_service_role, de la Fase 0) y,
--                 E2R7-01 (CTO 15-oct), el contexto de esa funcion: lenguaje,
--                 SECURITY, dueño, proconfig, volatilidad y firma (la fila los
--                 enseña); si no, «NO ACREDITADO (difiere: …)». El bloque es el
--                 mismo texto que en mercado-001, que aborta con lo mismo. De las funciones no acreditadas
--                 de storage.buckets sale el cuerpo linea a linea («cuerpo»).
--                 PRESENCIA EXACTA (CTO 15-oct, tras Astra r8): uno de la
--                 lista que no esta sale «FALTA: … NO ACREDITADO (difiere:
--                 falta)» y cuenta como sin acreditar (sin ninguno, los once).
--                 REGLAS (CTO 16-oct): cada regla (pg_rewrite) de las dos
--                 tablas sale «regla <nombre> · NO ACREDITADO (difiere: regla
--                 <evento>: no se acredita ninguna)»; lo acreditado es ninguna.
--                 INTERNOS (E2R8-01, CTO 16-oct, s14e): los disparadores
--                 internos de las dos tablas, por lista exacta en las dos
--                 direcciones (los diez RI_FKey_* de las cuatro FK a
--                 storage.buckets(id); la cuarta, la de
--                 storage.bucket_lifecycle_states ON DELETE CASCADE, CTO
--                 12-nov): cada uno «interno … · acreditado (s14e, 16-oct)» o
--                 «(CTO 12-nov)»; uno de mas o uno de menos, NO ACREDITADO.
--                 La fila «(internos)» los cuenta.
--                 FIJADAS (CTO 12-nov, orden 1-249): las funciones que un
--                 disparador llama por su nombre (reconcile_lifecycle_state),
--                 con su ficha de la s14e del 12-nov (ACL incluida): «funcion …
--                 · fijada · acreditado (CTO 12-nov)»; si difiere, falta, o hay
--                 una llamada por nombre sin fijar, NO ACREDITADO y PARAR.
--                 La fila «(reglas)» las cuenta. El resumen cuenta los dos
--                 sitios y los sin acreditar (reglas incluidas): PARAR
--   3 politica    cada politica de storage.objects: orden, PERMISSIVE o
--                 RESTRICTIVE, roles y veredicto con la MISMA lista blanca
--                 que la guarda de mercado-001 (el bloque «clasificador» es
--                 identico en los dos ficheros): «reconocida: solo <bucket>» o
--                 «NO RECONOCIDA: mercado-001 abortaria»; debajo, el texto de
--                 su USING y de su WITH CHECK tal como lo escribe PostgreSQL
--   3 escritura   las politicas UPDATE/DELETE/ALL aplicables a anon,
--                 authenticated o public (E2R2-02): con alguna, mercado-001
--                 abortaria antes de la sonda
--   4 mercado     si existe: trozos y manifiestos por par, el puntero
--                 (v1/actual.json) y su ultima actualizacion, las constancias
--                 de liberacion (v1/_liberados/), objetos fuera de v1/ y, si
--                 los hubiera, objetos del protocolo anterior del cerrojo
--                 (v1/_cerrojo.json, v1/_congelado)
-- ============================================================================
with recursive
-- >>> clasificador (identico en sql/mercado-001-bucket.sql y sql/consultas/s14-mercado-storage.sql)
-- E2R2-01 (Astra, CTO 14-oct): el texto de una politica no dice que operador
-- ejecuta: «bucket_id = 'x'::text» puede ser un «=» de otro esquema si el
-- search_path lo pone delante. El veredicto se acredita en tres sitios:
--   · ctx: el search_path empieza por pg_catalog, sin un esquema temporal delante
--     (E2R3-02; mercado-001 lo fija; si s14 se corre con otro, no concluye); ningun operador «=» fuera de pg_catalog
--     acepta text, varchar, bpchar, name, unknown, un dominio sobre ellos o un
--     pseudotipo; pg_catalog.=(text,text) es texteq; bucket_id es text con la
--     colacion por defecto, y esa colacion es determinista. Si algo falla, TODAS
--     las politicas quedan sin reconocer (falla cerrado);
--   · el texto, como lo escribe pg_get_expr con ese contexto (un operador ajeno
--     saldria como OPERATOR(esquema.=));
--   · el arbol de la expresion (pg_policy): todos sus operadores (:opno) son de
--     pg_catalog, esta texteq, y no hay listas de operadores (:opnos).
ctx as (
  select pg_catalog.concat_ws('; ',
    case when (select s.n from pg_catalog.unnest(pg_catalog.current_schemas(true)) with ordinality s(n, k)
                order by s.k limit 1) OPERATOR(pg_catalog.<>) 'pg_catalog'
         then 'el search_path (' || pg_catalog.array_to_string(pg_catalog.current_schemas(true), ',') || ') no empieza por pg_catalog (un esquema temporal delante cuenta: ejecutar en una sesion nueva)' end,
    (select 'operador = fuera de pg_catalog que acepta texto: ' || pg_catalog.string_agg(z.nombre, ', ' order by z.nombre) from (
     select n.nspname || '.=(' || pg_catalog.format_type(o.oprleft, null) || ',' || pg_catalog.format_type(o.oprright, null) || ')' nombre
       from pg_catalog.pg_operator o join pg_catalog.pg_namespace n on n.oid = o.oprnamespace
      where o.oprname = '=' and o.oprnamespace <> 'pg_catalog'::pg_catalog.regnamespace
        and exists (select 1 from pg_catalog.pg_type y where y.oid in (o.oprleft, o.oprright)
                     and (y.oid in (25, 1043, 1042, 19, 705) or y.typtype = 'p' or (y.typtype = 'd' and y.typbasetype in (25, 1043, 1042, 19, 705))))) z
     having count(*) > 0),
    case when not exists (select 1 from pg_catalog.pg_operator o where o.oid = 'pg_catalog.=(text,text)'::pg_catalog.regoperator and o.oprcode = 'pg_catalog.texteq'::pg_catalog.regproc)
         then 'pg_catalog.=(text,text) no es texteq' end,
    case when not exists (select 1 from pg_catalog.pg_attribute a where a.attrelid = pg_catalog.to_regclass('storage.objects') and a.attname = 'bucket_id' and not a.attisdropped and a.atttypid = 25 and a.attcollation = 100)
         then 'storage.objects.bucket_id no es text con la colacion por defecto' end,
    case when not exists (select 1 from pg_catalog.pg_collation c where c.oid = 100 and c.collisdeterministic)
         then 'la colacion por defecto no es determinista' end
  ) problemas
),
pol as (
  select p.polname::pg_catalog.text policyname,
         case p.polcmd when 'r' then 'SELECT' when 'a' then 'INSERT' when 'w' then 'UPDATE' when 'd' then 'DELETE' else 'ALL' end cmd,
         case when p.polpermissive then 'PERMISSIVE' else 'RESTRICTIVE' end permissive,
         case when p.polroles OPERATOR(pg_catalog.=) '{0}'::pg_catalog.oid[] then '{public}'
              else '{' || (select pg_catalog.string_agg(r.rolname::pg_catalog.text, ',' order by r.rolname) from pg_catalog.pg_roles r where r.oid = any (p.polroles)) || '}' end roles,
         p.polroles,
         pg_catalog.pg_get_expr(p.polqual, p.polrelid) qual, pg_catalog.pg_get_expr(p.polwithcheck, p.polrelid) with_check,
         p.polqual::pg_catalog.text nqual, p.polwithcheck::pg_catalog.text nwith
    from pg_catalog.pg_policy p where p.polrelid = pg_catalog.to_regclass('storage.objects')
),
ex as (
  select policyname, 'USING' cual, qual t, nqual nodo from pol where qual is not null
  union all
  select policyname, 'WITH CHECK', with_check, nwith from pol where with_check is not null
),
-- caracter a caracter: d0/d1 = profundidad de parentesis antes/despues, q = comilla abierta
car (policyname, cual, t, i, c, d0, d1, q) as (
  select policyname, cual, t, 1, pg_catalog.left(t, 1), 0,
         case pg_catalog.left(t, 1) when '(' then 1 when ')' then -1 else 0 end,
         case when pg_catalog.left(t, 1) in ('''', '"') then pg_catalog.left(t, 1) else '' end
    from ex where t <> ''
  union all
  select policyname, cual, t, i + 1, pg_catalog.substr(t, i + 1, 1), d1,
         d1 + case when q <> '' then 0 when pg_catalog.substr(t, i + 1, 1) = '(' then 1 when pg_catalog.substr(t, i + 1, 1) = ')' then -1 else 0 end,
         case when q = '' and pg_catalog.substr(t, i + 1, 1) in ('''', '"') then pg_catalog.substr(t, i + 1, 1) when q <> '' and pg_catalog.substr(t, i + 1, 1) = q then '' else q end
    from car where i < pg_catalog.length(t)
),
-- esqueleto: lo que queda a profundidad 0-1; una conjuncion de nivel superior es «(() AND () ...)»
forma as (
  select policyname, cual,
         pg_catalog.string_agg(case when least(d0, d1) <= 1 then c else '' end, '' order by i) esqueleto,
         pg_catalog.bool_and(d1 >= 1 or i = pg_catalog.length(t)) envuelta,
         pg_catalog.max(case when i = pg_catalog.length(t) then d1::pg_catalog.text || '|' || q end) final
    from car group by policyname, cual
),
-- el arbol: operadores de fuera de pg_catalog, texteq presente, listas de operadores
arbol as (
  select e.policyname, e.cual,
         e.nodo OPERATOR(pg_catalog.~) (':opno ' || ('pg_catalog.=(text,text)'::pg_catalog.regoperator)::pg_catalog.oid::pg_catalog.text || ' ')
         and e.nodo OPERATOR(pg_catalog.!~) ':opnos '
         and not exists (select 1 from pg_catalog.regexp_matches(e.nodo, ':opno ([0-9]+) ', 'g') m(x)
                          where not exists (select 1 from pg_catalog.pg_operator o where o.oid = m.x[1]::pg_catalog.oid and o.oprnamespace = 'pg_catalog'::pg_catalog.regnamespace)) ok
    from ex e
),
exp_ok as (
  select e.policyname, e.cual,
         case
           when (select problemas from ctx) <> '' then null
           when not (select a.ok from arbol a where a.policyname = e.policyname and a.cual = e.cual) then null
           when e.t ~ '''mercado''' then null
           when e.t ~ '^\(bucket_id = ''[^'']*''::text\)$' then pg_catalog.substring(e.t, '^\(bucket_id = ''([^'']*)''::text\)$')
           when f.envuelta and f.final = '0|' and f.esqueleto ~ '^\(\(\)( AND \(\))+\)$' then
             (select pg_catalog.min(pg_catalog.substring(pg_catalog.substr(g.t, g.i), '^\(bucket_id = ''([^'']*)''::text\)'))
                from car g where g.policyname = e.policyname and g.cual = e.cual and g.c = '(' and g.d0 = 1 and g.d1 = 2)
         end bucket
    from ex e left join forma f on f.policyname = e.policyname and f.cual = e.cual
),
veredicto as (
  select p.policyname, p.cmd, p.permissive, p.roles, p.qual, p.with_check,
         case when (p.cmd = 'INSERT' and p.with_check is null) or (p.cmd <> 'INSERT' and p.qual is null) then null
              when exists (select 1 from exp_ok e where e.policyname = p.policyname and e.bucket is null) then null
              else (select pg_catalog.string_agg(distinct e.bucket, ', ') from exp_ok e where e.policyname = p.policyname) end buckets
    from pol p
),
-- E2R2-02 (CTO 14-oct): politicas de ESCRITURA (UPDATE, DELETE, ALL), de cualquier
-- bucket, aplicables a anon, authenticated o public (directamente o por
-- pertenencia): con alguna, mercado-001 no ejecuta la sonda y aborta
escritura as (
  select p.policyname, p.cmd, p.roles from pol p
   where p.cmd in ('UPDATE', 'DELETE', 'ALL')
     and (0::pg_catalog.oid = any (p.polroles)
          or exists (select 1 from pg_catalog.pg_roles r, pg_catalog.unnest(p.polroles) x(rol)
                      where r.rolname in ('anon', 'authenticated') and pg_catalog.pg_has_role(r.oid, x.rol, 'MEMBER')))
)
-- <<< clasificador
,
-- >>> acreditados (identico en sql/mercado-001-bucket.sql y sql/consultas/s14-mercado-storage.sql)
-- Los disparadores que el CTO ha acreditado (14-oct, s14b y s14c de produccion: estandar de Supabase y sin efectos
-- externos), cada uno con la FICHA COMPLETA de la funcion a la que apunta (tgfoid, no por nombre): md5 COMPLETO del
-- cuerpo y, E2R7-01 (Astra r7, CTO 15-oct), lenguaje, SECURITY INVOKER/DEFINER, dueño, proconfig completo (search_path
-- incluido), volatilidad y la firma con sus argumentos y lo que devuelve. Un disparador de la lista con cualquier
-- diferencia (o no habilitado 'O') es NO ACREDITADO, con lo que difiere: s14 manda PARAR y mercado-001 aborta.
-- CTO 12-nov (orden 1-248, con la s14, s14b, s14c y s14e de la Fase 0 del 12-nov): Supabase cambio Storage. Entran los
-- cuatro disparadores nuevos de storage.buckets y el cuerpo nuevo de enforce_bucket_lifecycle_service_role (c517694a…,
-- antes 7691066f…). «cuando» dice quien lo acredito y con que medida. Los atributos de las cinco piezas del 12-nov
-- (STRICT, LEAKPROOF, PARALLEL, COST, ROWS y el md5 de pg_get_functiondef, «def=») los MIDIO la s14f del 12-nov
-- (orden 1-250: sql/consultas/salidas/s14f-atributos-funciones-storage-2026-11-12-transcrita.csv): coinciden con el ensayo
acreditados (tabla, nombre, definicion, md5, lenguaje, seguridad, dueno, proconfig, volatilidad, firma, atributos, cuando) as (values
  ('objects'::text, 'protect_objects_delete'::text, 'CREATE TRIGGER protect_objects_delete BEFORE DELETE ON storage.objects FOR EACH STATEMENT EXECUTE FUNCTION storage.protect_delete()'::text, '998d324ea2b1abc49351e8c2367b5796'::text,
   'plpgsql'::text, 'INVOKER'::text, 'supabase_storage_admin'::text, '-'::text, 'v'::text, 'storage.protect_delete() returns trigger'::text, 'strict=false|leakproof=false|parallel=u|kind=f|retset=false|ret=trigger|nargs=0|modes=-|names=-|defaults=-|ndefaults=0|cost=100|rows=0|def=4371ae544fb1ef704f9c5d42265ac324'::text, 'CTO 14-oct'::text),
  ('objects', 'update_objects_updated_at', 'CREATE TRIGGER update_objects_updated_at BEFORE UPDATE ON storage.objects FOR EACH ROW EXECUTE FUNCTION storage.update_updated_at_column()', '7596e66a7698d5a6b5129c5ce9b24c5f',
   'plpgsql', 'INVOKER', 'supabase_storage_admin', '-', 'v', 'storage.update_updated_at_column() returns trigger', 'strict=false|leakproof=false|parallel=u|kind=f|retset=false|ret=trigger|nargs=0|modes=-|names=-|defaults=-|ndefaults=0|cost=100|rows=0|def=bfecc08a6034296258f0c3e10193076c', 'CTO 14-oct'),
  -- los cinco de storage.buckets (CTO 14-oct, s14c; el 12-nov, protect_bucket_control_update_role con el cuerpo nuevo)
  ('buckets', 'enforce_bucket_name_length_trigger', 'CREATE TRIGGER enforce_bucket_name_length_trigger BEFORE INSERT OR UPDATE OF name ON storage.buckets FOR EACH ROW EXECUTE FUNCTION storage.enforce_bucket_name_length()', 'bd3d77a2603f7f344035a81def5502fa',
   'plpgsql', 'INVOKER', 'supabase_storage_admin', '-', 'v', 'storage.enforce_bucket_name_length() returns trigger', 'strict=false|leakproof=false|parallel=u|kind=f|retset=false|ret=trigger|nargs=0|modes=-|names=-|defaults=-|ndefaults=0|cost=100|rows=0|def=11b3bd509f6b254ec1cd859e712e8c78', 'CTO 14-oct'),
  ('buckets', 'protect_bucket_control_insert', 'CREATE TRIGGER protect_bucket_control_insert BEFORE INSERT ON storage.buckets FOR EACH ROW EXECUTE FUNCTION storage.protect_bucket_control_columns(''service_role'')', '7870415452678f5aa85f91dde952ef12',
   'plpgsql', 'INVOKER', 'supabase_storage_admin', '{search_path=pg_catalog}', 'v', 'storage.protect_bucket_control_columns() returns trigger', 'strict=false|leakproof=false|parallel=u|kind=f|retset=false|ret=trigger|nargs=0|modes=-|names=-|defaults=-|ndefaults=0|cost=100|rows=0|def=7c31ae406e2f6281ead4009fff69fc68', 'CTO 14-oct'),
  ('buckets', 'protect_bucket_control_update', 'CREATE TRIGGER protect_bucket_control_update BEFORE UPDATE OF lifecycle_configuration, lifecycle_configuration_generation ON storage.buckets FOR EACH ROW EXECUTE FUNCTION storage.protect_bucket_control_columns()', '7870415452678f5aa85f91dde952ef12',
   'plpgsql', 'INVOKER', 'supabase_storage_admin', '{search_path=pg_catalog}', 'v', 'storage.protect_bucket_control_columns() returns trigger', 'strict=false|leakproof=false|parallel=u|kind=f|retset=false|ret=trigger|nargs=0|modes=-|names=-|defaults=-|ndefaults=0|cost=100|rows=0|def=7c31ae406e2f6281ead4009fff69fc68', 'CTO 14-oct'),
  ('buckets', 'protect_bucket_control_update_role', 'CREATE TRIGGER protect_bucket_control_update_role AFTER UPDATE OF lifecycle_configuration, lifecycle_configuration_generation ON storage.buckets FOR EACH ROW EXECUTE FUNCTION storage.enforce_bucket_lifecycle_service_role(''service_role'')', 'c517694a5eaa460a5516815ab42e1424',
   'plpgsql', 'INVOKER', 'supabase_storage_admin', '{search_path=pg_catalog}', 'v', 'storage.enforce_bucket_lifecycle_service_role() returns trigger', 'strict=false|leakproof=false|parallel=u|kind=f|retset=false|ret=trigger|nargs=0|modes=-|names=-|defaults=-|ndefaults=0|cost=100|rows=0|def=b4b21fec5ffef02e74e2477049138937', 'CTO 12-nov'),
  ('buckets', 'protect_buckets_delete', 'CREATE TRIGGER protect_buckets_delete BEFORE DELETE ON storage.buckets FOR EACH STATEMENT EXECUTE FUNCTION storage.protect_delete()', '998d324ea2b1abc49351e8c2367b5796',
   'plpgsql', 'INVOKER', 'supabase_storage_admin', '-', 'v', 'storage.protect_delete() returns trigger', 'strict=false|leakproof=false|parallel=u|kind=f|retset=false|ret=trigger|nargs=0|modes=-|names=-|defaults=-|ndefaults=0|cost=100|rows=0|def=4371ae544fb1ef704f9c5d42265ac324', 'CTO 14-oct'),
  -- los cuatro nuevos de storage.buckets (CTO 12-nov, orden 1-248: s14b y s14c del 12-nov; la s14e, sin red ni extensiones).
  -- Con el INSERT de mercado (ciclo de vida NULL, versioning DISABLED) solo dispara wake_lifecycle_on_policy_write, y
  -- wake_lifecycle_state devuelve NEW sin llamar a nada; los otros tres, solo con UPDATE de esas columnas o con DELETE
  ('buckets', 'enforce_versioning_status_transition', 'CREATE TRIGGER enforce_versioning_status_transition BEFORE UPDATE OF versioning_status ON storage.buckets FOR EACH ROW EXECUTE FUNCTION storage.enforce_versioning_status_transition()', '4cc0836bc06678a1abf7c410df0872ff',
   'plpgsql', 'INVOKER', 'supabase_storage_admin', '-', 'v', 'storage.enforce_versioning_status_transition() returns trigger', 'strict=false|leakproof=false|parallel=u|kind=f|retset=false|ret=trigger|nargs=0|modes=-|names=-|defaults=-|ndefaults=0|cost=100|rows=0|def=47dc86fbd138d125125250b28b31d7ff', 'CTO 12-nov'),
  ('buckets', 'protect_active_lifecycle_states', 'CREATE TRIGGER protect_active_lifecycle_states BEFORE DELETE ON storage.buckets FOR EACH ROW EXECUTE FUNCTION storage.protect_active_lifecycle_states()', 'ce85f784575599c82dbd0e279c552124',
   'plpgsql', 'DEFINER', 'supabase_storage_admin', '{search_path=pg_catalog}', 'v', 'storage.protect_active_lifecycle_states() returns trigger', 'strict=false|leakproof=false|parallel=u|kind=f|retset=false|ret=trigger|nargs=0|modes=-|names=-|defaults=-|ndefaults=0|cost=100|rows=0|def=fce9d03398ec222c77feec887c25c384', 'CTO 12-nov'),
  ('buckets', 'wake_lifecycle_on_policy_write', 'CREATE TRIGGER wake_lifecycle_on_policy_write AFTER INSERT OR UPDATE OF lifecycle_configuration_generation ON storage.buckets FOR EACH ROW EXECUTE FUNCTION storage.wake_lifecycle_state()', '1fcec20f577b1adcedc870f7d8679e74',
   'plpgsql', 'DEFINER', 'supabase_storage_admin', '{search_path=pg_catalog}', 'v', 'storage.wake_lifecycle_state() returns trigger', 'strict=false|leakproof=false|parallel=u|kind=f|retset=false|ret=trigger|nargs=0|modes=-|names=-|defaults=-|ndefaults=0|cost=100|rows=0|def=326028b9d567ca2de47e9ecf67a4553b', 'CTO 12-nov'),
  ('buckets', 'wake_lifecycle_on_versioning_enable', 'CREATE TRIGGER wake_lifecycle_on_versioning_enable AFTER UPDATE OF versioning_status ON storage.buckets FOR EACH ROW WHEN ((new.lifecycle_configuration IS NOT NULL)) EXECUTE FUNCTION storage.wake_lifecycle_state()', '1fcec20f577b1adcedc870f7d8679e74',
   'plpgsql', 'DEFINER', 'supabase_storage_admin', '{search_path=pg_catalog}', 'v', 'storage.wake_lifecycle_state() returns trigger', 'strict=false|leakproof=false|parallel=u|kind=f|retset=false|ret=trigger|nargs=0|modes=-|names=-|defaults=-|ndefaults=0|cost=100|rows=0|def=326028b9d567ca2de47e9ecf67a4553b', 'CTO 12-nov')
),
-- cada disparador de storage.objects y storage.buckets con la ficha de SU funcion (la de tgfoid)
fichas as (
  select r.relname::text tabla, t.tgname::text nombre, t.tgrelid, t.tgtype, t.tgenabled::text habilitado,
         n.nspname::text esquema, f.proname::text funcion, f.prosrc,
         pg_catalog.pg_get_triggerdef(t.oid) definicion, pg_catalog.md5(coalesce(f.prosrc, '')) md5,
         l.lanname::text lenguaje, case when f.prosecdef then 'DEFINER' else 'INVOKER' end seguridad,
         pg_catalog.pg_get_userbyid(f.proowner)::text dueno, coalesce(f.proconfig::text, '-') proconfig, f.provolatile::text volatilidad,
         n.nspname || '.' || f.proname || '(' || pg_catalog.pg_get_function_identity_arguments(f.oid) || ') returns ' || pg_catalog.pg_get_function_result(f.oid) firma,
         -- CTO 16-oct (la familia de E3R2-01): TODOS los atributos de pg_proc que cambian la ejecucion y el md5 de
         -- pg_get_functiondef completo (incluye STRICT, LEAKPROOF, PARALLEL, COST, ROWS y SET); calificado (R9I-02)
         pg_catalog.concat_ws('|', pg_catalog.concat('strict=', f.proisstrict::pg_catalog.text), pg_catalog.concat('leakproof=', f.proleakproof::pg_catalog.text), pg_catalog.concat('parallel=', f.proparallel::pg_catalog.text), pg_catalog.concat('kind=', f.prokind::pg_catalog.text), pg_catalog.concat('retset=', f.proretset::pg_catalog.text), pg_catalog.concat('ret=', pg_catalog.format_type(f.prorettype, null)), pg_catalog.concat('nargs=', f.pronargs::pg_catalog.text), pg_catalog.concat('modes=', coalesce(f.proargmodes::pg_catalog.text, '-')), pg_catalog.concat('names=', coalesce(f.proargnames::pg_catalog.text, '-')), pg_catalog.concat('defaults=', coalesce(pg_catalog.pg_get_expr(f.proargdefaults, 0), '-')), pg_catalog.concat('ndefaults=', f.pronargdefaults::pg_catalog.text), pg_catalog.concat('cost=', f.procost::pg_catalog.text), pg_catalog.concat('rows=', f.prorows::pg_catalog.text), pg_catalog.concat('def=', pg_catalog.md5(pg_catalog.pg_get_functiondef(f.oid)))) atributos
    from pg_catalog.pg_trigger t join pg_catalog.pg_class r on r.oid = t.tgrelid
         join pg_catalog.pg_proc f on f.oid = t.tgfoid join pg_catalog.pg_namespace n on n.oid = f.pronamespace join pg_catalog.pg_language l on l.oid = f.prolang
   where t.tgrelid in (pg_catalog.to_regclass('storage.objects'), pg_catalog.to_regclass('storage.buckets')) and not t.tgisinternal
),
-- el veredicto: «difiere» es '' solo si el disparador esta en la lista y coincide en todo
veredictos as (
  select x.*, (x.difiere = '') acreditado from (
    select d.*, a.tabla is not null en_lista, a.cuando,
           case when a.tabla is null then 'no esta en la lista acreditada'
                else pg_catalog.concat_ws(', ',
                       case when d.definicion is distinct from a.definicion then 'definicion' end,
                       case when d.habilitado is distinct from 'O' then 'habilitado' end,
                       case when d.md5 is distinct from a.md5 then 'md5' end,
                       case when d.lenguaje is distinct from a.lenguaje then 'lenguaje' end,
                       case when d.seguridad is distinct from a.seguridad then 'seguridad' end,
                       case when d.dueno is distinct from a.dueno then 'dueño' end,
                       case when d.proconfig is distinct from a.proconfig then 'proconfig' end,
                       case when d.volatilidad is distinct from a.volatilidad then 'volatilidad' end,
                       case when d.firma is distinct from a.firma then 'firma' end,
                       case when d.atributos is distinct from a.atributos then 'atributos' end) end difiere
      from fichas d left join acreditados a on a.tabla = d.tabla and a.nombre = d.nombre) x
),
-- presencia exacta (CTO 15-oct, tras Astra r8): un disparador de la lista que NO esta en su tabla tambien es NO
-- ACREDITADO (difiere: falta). El conjunto tiene que ser exactamente el acreditado: ni uno mas (veredictos) ni uno menos
faltan as (
  select a.tabla, a.nombre from acreditados a
   where not exists (select 1 from fichas d where d.tabla = a.tabla and d.nombre = a.nombre)
),
-- reglas (CTO 16-oct, ronda 9 del revisor interno): una regla de pg_rewrite en storage.objects o storage.buckets
-- equivale a un disparador que no ve ninguna guarda; entran en la presencia exacta y lo acreditado es NINGUNA
-- (una vista tiene la suya, _RETURN). Cualquiera, NO ACREDITADA: s14 manda PARAR y mercado-001 aborta
reglas as (
  select r.relname::text tabla, w.rulename::text nombre,
         pg_catalog.concat(case w.ev_type when '1' then 'SELECT' when '2' then 'UPDATE' when '3' then 'INSERT' when '4' then 'DELETE' else w.ev_type::text end,
                           case when w.is_instead then ' INSTEAD' else '' end, ' · habilitada=', w.ev_enabled::text) detalle
    from pg_catalog.pg_rewrite w join pg_catalog.pg_class r on r.oid = w.ev_class
   where w.ev_class in (pg_catalog.to_regclass('storage.objects'), pg_catalog.to_regclass('storage.buckets'))
),
-- E2R8-01 (Astra r8; CTO 16-oct, con la s14e de produccion): los disparadores INTERNOS de las dos tablas, por lista
-- EXACTA en las dos direcciones. Los ocho medidos son los de integridad referencial de las tres claves foraneas a
-- storage.buckets(id): funcion de pg_catalog (lenguaje internal), restriccion (tipo f), tabla relacionada, momento y
-- ordenes, habilitado 'O'. El nombre (RI_ConstraintTrigger_…) lleva un oid y no se usa. Uno de mas (otra FK, un
-- disparador marcado interno, otra accion) o uno de menos (una FK quitada): NO ACREDITADO, PARAR y aborto
-- CTO 12-nov (orden 1-248, s14 y s14e del 12-nov): entra la cuarta FK, storage.bucket_lifecycle_states(bucket_id) →
-- storage.buckets(id) ON DELETE CASCADE (RI_FKey_cascade_del y RI_FKey_noaction_upd en storage.buckets). Es la UNICA
-- con ON DELETE CASCADE: las otras tres siguen NO ACTION (fk_medida mira la accion de cada tabla)
internos_acreditados (tabla, funcion, restriccion, relacionada, disparo, cuando) as (values
  ('buckets'::text, 'pg_catalog.RI_FKey_noaction_del'::text, 'objects_bucketId_fkey'::text, 'storage.objects'::text, 'AFTER DELETE · por fila'::text, 's14e, 16-oct'::text),
  ('buckets', 'pg_catalog.RI_FKey_noaction_upd', 'objects_bucketId_fkey', 'storage.objects', 'AFTER UPDATE · por fila', 's14e, 16-oct'),
  ('buckets', 'pg_catalog.RI_FKey_noaction_del', 's3_multipart_uploads_bucket_id_fkey', 'storage.s3_multipart_uploads', 'AFTER DELETE · por fila', 's14e, 16-oct'),
  ('buckets', 'pg_catalog.RI_FKey_noaction_upd', 's3_multipart_uploads_bucket_id_fkey', 'storage.s3_multipart_uploads', 'AFTER UPDATE · por fila', 's14e, 16-oct'),
  ('buckets', 'pg_catalog.RI_FKey_noaction_del', 's3_multipart_uploads_parts_bucket_id_fkey', 'storage.s3_multipart_uploads_parts', 'AFTER DELETE · por fila', 's14e, 16-oct'),
  ('buckets', 'pg_catalog.RI_FKey_noaction_upd', 's3_multipart_uploads_parts_bucket_id_fkey', 'storage.s3_multipart_uploads_parts', 'AFTER UPDATE · por fila', 's14e, 16-oct'),
  ('buckets', 'pg_catalog.RI_FKey_cascade_del', 'bucket_lifecycle_states_bucket_id_fkey', 'storage.bucket_lifecycle_states', 'AFTER DELETE · por fila', 'CTO 12-nov'),
  ('buckets', 'pg_catalog.RI_FKey_noaction_upd', 'bucket_lifecycle_states_bucket_id_fkey', 'storage.bucket_lifecycle_states', 'AFTER UPDATE · por fila', 'CTO 12-nov'),
  ('objects', 'pg_catalog.RI_FKey_check_ins', 'objects_bucketId_fkey', 'storage.buckets', 'AFTER INSERT · por fila', 's14e, 16-oct'),
  ('objects', 'pg_catalog.RI_FKey_check_upd', 'objects_bucketId_fkey', 'storage.buckets', 'AFTER UPDATE · por fila', 's14e, 16-oct')
),
internos as (
  -- R9I-02 (revisor interno): sin operadores sin calificar en lo nuevo (un «||» o un «&» ajenos de public, sin
  -- coincidencia exacta en pg_catalog, ganarian con el search_path del editor): pg_catalog.concat y operator(pg_catalog.…)
  select x.*,
         pg_catalog.concat_ws(', ',
           case when x.tgqual is not null then 'WHEN' end,
           case when x.nargs operator(pg_catalog.<>) 0 then 'argumentos' end,
           case when x.ncols is not null then 'columnas' end,
           case when not x.fk_coherente then 'tablas de la FK' end,
           case when not x.indice then 'indice' end,
           case when not x.diferible then 'diferible' end,
           case when not x.fk_medida then 'definicion de la FK' end) forma
    from (
      select r.relname::text tabla, pg_catalog.concat(n.nspname, '.', f.proname) funcion, coalesce(k.conname::text, '-') restriccion,
             case when rr.oid is null then '-' else pg_catalog.concat(rn.nspname, '.', rr.relname) end relacionada,
             pg_catalog.concat(
               case when (t.tgtype::pg_catalog.int4 operator(pg_catalog.&) 2) operator(pg_catalog.<>) 0 then 'BEFORE' when (t.tgtype::pg_catalog.int4 operator(pg_catalog.&) 64) operator(pg_catalog.<>) 0 then 'INSTEAD OF' else 'AFTER' end, ' ',
               pg_catalog.concat_ws('/', case when (t.tgtype::pg_catalog.int4 operator(pg_catalog.&) 4) operator(pg_catalog.<>) 0 then 'INSERT' end, case when (t.tgtype::pg_catalog.int4 operator(pg_catalog.&) 8) operator(pg_catalog.<>) 0 then 'DELETE' end,
                                        case when (t.tgtype::pg_catalog.int4 operator(pg_catalog.&) 16) operator(pg_catalog.<>) 0 then 'UPDATE' end, case when (t.tgtype::pg_catalog.int4 operator(pg_catalog.&) 32) operator(pg_catalog.<>) 0 then 'TRUNCATE' end),
               ' · ', case when (t.tgtype::pg_catalog.int4 operator(pg_catalog.&) 1) operator(pg_catalog.<>) 0 then 'por fila' else 'por sentencia' end) disparo,
             t.tgenabled::text habilitado, l.lanname::text lenguaje, coalesce(k.contype::text, '-') tipo,
             -- R9I-01 (revisor interno): la FORMA de un interno de integridad referencial. Sin WHEN, sin argumentos ni
             -- columnas, con las tablas, el indice y lo diferible de SU restriccion, y la FK tal como la midio la s14e:
             -- (bucket_id) → storage.buckets (id), NO ACTION en los dos sentidos (salvo ON DELETE CASCADE la del ciclo de vida, CTO
             -- 12-nov), no diferible y validada
             t.tgqual, t.tgnargs::pg_catalog.int4 nargs, case when t.tgattr::pg_catalog.text operator(pg_catalog.=) '' then null else t.tgattr::pg_catalog.text end ncols,
             coalesce(k.oid is not null and ((t.tgrelid operator(pg_catalog.=) k.conrelid and t.tgconstrrelid operator(pg_catalog.=) k.confrelid)
                                           or (t.tgrelid operator(pg_catalog.=) k.confrelid and t.tgconstrrelid operator(pg_catalog.=) k.conrelid)), false) fk_coherente,
             coalesce(t.tgconstrindid operator(pg_catalog.=) k.conindid, false) indice,
             coalesce(t.tgdeferrable operator(pg_catalog.=) k.condeferrable and t.tginitdeferred operator(pg_catalog.=) k.condeferred, false) diferible,
             coalesce(k.contype operator(pg_catalog.=) 'f' and k.confrelid operator(pg_catalog.=) pg_catalog.to_regclass('storage.buckets')
                      and (select pg_catalog.array_agg(a.attname::text order by u.n) from pg_catalog.unnest(k.conkey) with ordinality u(c, n) join pg_catalog.pg_attribute a on a.attrelid operator(pg_catalog.=) k.conrelid and a.attnum operator(pg_catalog.=) u.c) operator(pg_catalog.=) array['bucket_id']::pg_catalog.text[]
                      and (select pg_catalog.array_agg(a.attname::text order by u.n) from pg_catalog.unnest(k.confkey) with ordinality u(c, n) join pg_catalog.pg_attribute a on a.attrelid operator(pg_catalog.=) k.confrelid and a.attnum operator(pg_catalog.=) u.c) operator(pg_catalog.=) array['id']::pg_catalog.text[]
                      -- CTO 12-nov: ON DELETE CASCADE solo la de storage.bucket_lifecycle_states (s14e del 12-nov); las otras, NO ACTION
                      and k.confupdtype operator(pg_catalog.=) 'a'
                      and k.confdeltype operator(pg_catalog.=) (case when k.conrelid operator(pg_catalog.=) pg_catalog.to_regclass('storage.bucket_lifecycle_states') then 'c' else 'a' end)::pg_catalog."char"
                      and not k.condeferrable and k.convalidated
                      -- R9J-01 (revisor interno): los operadores de igualdad que ejecuta el RI, los de pg_catalog para text,
                      -- y el indice, el de la clave primaria de storage.buckets
                      and k.conpfeqop operator(pg_catalog.=) array['pg_catalog.=(text,text)'::pg_catalog.regoperator::pg_catalog.oid]
                      and k.conppeqop operator(pg_catalog.=) array['pg_catalog.=(text,text)'::pg_catalog.regoperator::pg_catalog.oid]
                      and k.conffeqop operator(pg_catalog.=) array['pg_catalog.=(text,text)'::pg_catalog.regoperator::pg_catalog.oid]
                      and k.conindid operator(pg_catalog.=) (select x.indexrelid from pg_catalog.pg_index x where x.indrelid operator(pg_catalog.=) pg_catalog.to_regclass('storage.buckets') and x.indisprimary), false) fk_medida
        from pg_catalog.pg_trigger t join pg_catalog.pg_class r on r.oid = t.tgrelid
             join pg_catalog.pg_proc f on f.oid = t.tgfoid join pg_catalog.pg_namespace n on n.oid = f.pronamespace join pg_catalog.pg_language l on l.oid = f.prolang
             left join pg_catalog.pg_constraint k on k.oid = t.tgconstraint
             left join pg_catalog.pg_class rr on rr.oid = t.tgconstrrelid left join pg_catalog.pg_namespace rn on rn.oid = rr.relnamespace
       where t.tgrelid in (pg_catalog.to_regclass('storage.objects'), pg_catalog.to_regclass('storage.buckets')) and t.tgisinternal) x
),
internos_veredicto as (
  select i.*, (i.forma operator(pg_catalog.=) '' and i.habilitado operator(pg_catalog.=) 'O' and i.lenguaje operator(pg_catalog.=) 'internal' and i.tipo operator(pg_catalog.=) 'f'
               and exists (select 1 from internos_acreditados a
                            where a.tabla operator(pg_catalog.=) i.tabla and a.funcion operator(pg_catalog.=) i.funcion and a.restriccion operator(pg_catalog.=) i.restriccion
                              and a.relacionada operator(pg_catalog.=) i.relacionada and a.disparo operator(pg_catalog.=) i.disparo)) acreditado,
         (select a.cuando from internos_acreditados a
           where a.tabla operator(pg_catalog.=) i.tabla and a.funcion operator(pg_catalog.=) i.funcion and a.restriccion operator(pg_catalog.=) i.restriccion
             and a.relacionada operator(pg_catalog.=) i.relacionada and a.disparo operator(pg_catalog.=) i.disparo) cuando
    from internos i
),
-- R9I-01: CUENTA exacta. Cada entrada de la lista, con exactamente un interno acreditado (0: falta; 2 o mas: repetido)
internos_cuenta as (
  select a.*, (select pg_catalog.count(*) from internos_veredicto i
                where i.acreditado and i.tabla operator(pg_catalog.=) a.tabla and i.funcion operator(pg_catalog.=) a.funcion and i.restriccion operator(pg_catalog.=) a.restriccion
                  and i.relacionada operator(pg_catalog.=) a.relacionada and i.disparo operator(pg_catalog.=) a.disparo)::pg_catalog.int4 n
    from internos_acreditados a
),
-- CTO 12-nov (orden 1-249): FUNCIONES FIJADAS. Las que un disparador acreditado llama POR SU NOMBRE (storage.x( en su
-- cuerpo: wake_lifecycle_state → reconcile_lifecycle_state) no son de ningun disparador y la lista de arriba no las ve.
-- Cada una, con la ficha completa de la s14e del 12-nov (firma, md5 COMPLETO, lenguaje, SECURITY, dueño, proconfig,
-- volatilidad y ACL) y los atributos («def=») de la s14g del 12-nov (orden 1-250: sql/consultas/salidas/
-- s14g-atributos-reconcile-2026-11-12-transcrita.csv, coinciden con el ensayo). Por
-- nombre: TODAS las funciones de ese nombre tienen que coincidir (otra sobrecarga difiere en la firma); ninguna: falta.
-- Y una llamada por nombre que NO esta en esta lista tambien es NO ACREDITADA (llamadas)
fijadas_acreditadas (funcion, firma, md5, lenguaje, seguridad, dueno, proconfig, volatilidad, acl, atributos, cuando) as (values
  ('storage.reconcile_lifecycle_state'::text, 'storage.reconcile_lifecycle_state(target_bucket_id text, policy_changed boolean) returns void'::text, '568b64543cf9c6705d3ed7c41b63150d'::text,
   'plpgsql'::text, 'DEFINER'::text, 'supabase_storage_admin'::text, '{search_path=pg_catalog}'::text, 'v'::text, '{supabase_storage_admin=X/supabase_storage_admin,service_role=X/supabase_storage_admin}'::text,
   'strict=false|leakproof=false|parallel=u|kind=f|retset=false|ret=void|nargs=2|modes=-|names={target_bucket_id,policy_changed}|defaults=-|ndefaults=0|cost=100|rows=0|def=271a57ecfb24df02a5d9100c2a801323'::text, 'CTO 12-nov'::text)
),
fijadas as (
  select x.*, (x.difiere operator(pg_catalog.=) '') acreditado from (
    select a.funcion, a.cuando, m.firma,
           case when m.firma is null then 'falta'
                else pg_catalog.concat_ws(', ',
                       case when m.firma is distinct from a.firma then 'firma' end,
                       case when m.md5 is distinct from a.md5 then 'md5' end,
                       case when m.lenguaje is distinct from a.lenguaje then 'lenguaje' end,
                       case when m.seguridad is distinct from a.seguridad then 'seguridad' end,
                       case when m.dueno is distinct from a.dueno then 'dueño' end,
                       case when m.proconfig is distinct from a.proconfig then 'proconfig' end,
                       case when m.volatilidad is distinct from a.volatilidad then 'volatilidad' end,
                       case when m.acl is distinct from a.acl then 'acl' end,
                       case when m.atributos is distinct from a.atributos then 'atributos' end) end difiere
      from fijadas_acreditadas a left join (
        select pg_catalog.concat(n.nspname, '.', f.proname) funcion,
               pg_catalog.concat(n.nspname, '.', f.proname, '(', pg_catalog.pg_get_function_identity_arguments(f.oid), ') returns ', pg_catalog.pg_get_function_result(f.oid)) firma,
               pg_catalog.md5(coalesce(f.prosrc, '')) md5, l.lanname::text lenguaje, case when f.prosecdef then 'DEFINER' else 'INVOKER' end seguridad,
               pg_catalog.pg_get_userbyid(f.proowner)::text dueno, coalesce(f.proconfig::text, '-') proconfig, f.provolatile::text volatilidad,
               coalesce(f.proacl::text, '-') acl,
               pg_catalog.concat_ws('|', pg_catalog.concat('strict=', f.proisstrict::pg_catalog.text), pg_catalog.concat('leakproof=', f.proleakproof::pg_catalog.text), pg_catalog.concat('parallel=', f.proparallel::pg_catalog.text), pg_catalog.concat('kind=', f.prokind::pg_catalog.text), pg_catalog.concat('retset=', f.proretset::pg_catalog.text), pg_catalog.concat('ret=', pg_catalog.format_type(f.prorettype, null)), pg_catalog.concat('nargs=', f.pronargs::pg_catalog.text), pg_catalog.concat('modes=', coalesce(f.proargmodes::pg_catalog.text, '-')), pg_catalog.concat('names=', coalesce(f.proargnames::pg_catalog.text, '-')), pg_catalog.concat('defaults=', coalesce(pg_catalog.pg_get_expr(f.proargdefaults, 0), '-')), pg_catalog.concat('ndefaults=', f.pronargdefaults::pg_catalog.text), pg_catalog.concat('cost=', f.procost::pg_catalog.text), pg_catalog.concat('rows=', f.prorows::pg_catalog.text), pg_catalog.concat('def=', case when f.prokind operator(pg_catalog.=) 'a' then '(agregado)' else pg_catalog.md5(pg_catalog.pg_get_functiondef(f.oid)) end)) atributos
          from pg_catalog.pg_proc f join pg_catalog.pg_namespace n on n.oid = f.pronamespace join pg_catalog.pg_language l on l.oid = f.prolang
         -- solo las de la lista; y pg_get_functiondef no admite agregados (el plan puede calcular la fila antes de filtrar)
         where pg_catalog.concat(n.nspname, '.', f.proname) operator(pg_catalog.=) any (select a2.funcion from fijadas_acreditadas a2)) m
        on m.funcion operator(pg_catalog.=) a.funcion) x
),
-- las funciones de storage que los cuerpos de los disparadores (los de la lista y los que no) llaman por su nombre
-- (por el texto «storage.x(»: conservador, tambien cuenta un «INSERT INTO storage.t (columnas)»; falla cerrado)
llamadas as (
  select distinct pg_catalog.lower(m.x[1]) funcion
    from fichas d, pg_catalog.regexp_matches(coalesce(d.prosrc, ''), '(storage\.[a-z_0-9]+)\s*\(', 'gi') m(x)
),
-- lo que no es un disparador de la lista y tampoco se acredita: (tabla, objeto, difiere)
otros as (
  select g.tabla, pg_catalog.concat('regla ', g.nombre) objeto, pg_catalog.concat('regla ', g.detalle, ': no se acredita ninguna') difiere from reglas g
  union all
  select i.tabla, pg_catalog.concat('interno ', i.funcion, ' · ', i.restriccion),
         pg_catalog.concat('interno ', i.disparo, ' · relacionada=', i.relacionada, ' · habilitado=', i.habilitado, ' · lenguaje=', i.lenguaje,
                           case when i.forma operator(pg_catalog.<>) '' then pg_catalog.concat(' · forma: ', i.forma) else '' end,
                           ': no esta en la lista de internos acreditados (s14e 16-oct, CTO 12-nov)')
    from internos_veredicto i where not i.acreditado
  union all
  select c.tabla, pg_catalog.concat('interno ', c.funcion, ' · ', c.restriccion),
         case when c.n operator(pg_catalog.=) 0 then pg_catalog.concat('falta (interno ', c.disparo, ' de la lista: ', c.cuando, ')')
              else pg_catalog.concat('repetido (', c.n, ' internos ', c.disparo, ' para una sola entrada de la lista: ', c.cuando, ')') end
    from internos_cuenta c where c.n operator(pg_catalog.<>) 1
  union all
  -- CTO 12-nov (orden 1-249): las funciones fijadas que no coinciden (o faltan), y las llamadas por nombre sin fijar
  select 'buckets', pg_catalog.concat('funcion ', j.funcion), j.difiere from fijadas j where not j.acreditado
  union all
  select 'buckets', pg_catalog.concat('funcion ', l.funcion), 'no esta en la lista de funciones fijadas (la llama por su nombre un disparador de storage)'
    from llamadas l where not exists (select 1 from fijadas_acreditadas a where a.funcion operator(pg_catalog.=) l.funcion)
)
-- <<< acreditados
, m as (
  select o.name, o.updated_at, coalesce((o.metadata ->> 'size')::bigint, 0) bytes
    from storage.objects o where o.bucket_id = 'mercado'
),
texto as (
  select policyname, s, cual, regexp_replace(regexp_replace(regexp_replace(t, '\s+', ' ', 'g'),
           '[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}', '<uuid>', 'g'),
           '[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+', '<email>', 'g') t
    from (select policyname, 2 s, 'USING' cual, qual t from veredicto union all select policyname, 3, 'WITH CHECK', with_check from veredicto) x
),
-- E2R4-01 (Astra, CTO 14-oct): los permisos EFECTIVOS del cerrojo, con la misma
-- regla que la guarda de sql/mercado-000-cerrojo.sql: con herencia y
-- pertenencias (los privilegios de cualquier rol del que sean miembros)
cer as (
  select c.oid, c.relowner, c.relacl from pg_catalog.pg_class c where c.oid = pg_catalog.to_regclass('public.mercado_cerrojo')
),
cer_privs as (
  select pr from pg_catalog.unnest(array['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER']
                                   || case when pg_catalog.current_setting('server_version_num')::int >= 170000 then array['MAINTAIN'] else array[]::text[] end) pr
),
cer_ef as (
  select u.u, u.n, coalesce((select pg_catalog.string_agg(p.pr, ',' order by p.pr) from cer_privs p
                              where case when u.u = 'PUBLIC' then pg_catalog.has_table_privilege('public', cer.oid, p.pr)
                                         else exists (select 1 from pg_catalog.pg_roles r where pg_catalog.pg_has_role(u.u, r.oid, 'MEMBER')
                                                                                            and pg_catalog.has_table_privilege(r.oid, cer.oid, p.pr)) end), '-') ef
    from cer, pg_catalog.unnest(array['PUBLIC', 'anon', 'authenticated', 'service_role']) with ordinality u(u, n)
),
cer_acl as (
  select case when x.grantee = 0 then 'PUBLIC' else x.grantee::pg_catalog.regrole::text end quien, x.grantee, x.privilege_type, x.is_grantable, cer.relowner
    from cer, pg_catalog.aclexplode(cer.relacl) x
),
cer_perm as (
  select (select pg_catalog.string_agg(a.quien || ':' || a.privilege_type, ',' order by a.quien, a.privilege_type) from cer_acl a where a.grantee <> a.relowner) permisos,
         (select pg_catalog.string_agg(distinct a.quien, ',') from cer_acl a where a.grantee not in (a.relowner, 'service_role'::pg_catalog.regrole)) ajenos,
         (select pg_catalog.string_agg(e.u || '=' || e.ef, ' ' order by e.n) from cer_ef e) efectivos,
         (select pg_catalog.bool_and(case when e.u = 'service_role' then e.ef = 'DELETE,INSERT,SELECT' else e.ef = '-' end) from cer_ef e)
         and coalesce((select pg_catalog.string_agg(a.privilege_type, ',' order by a.privilege_type) from cer_acl a where a.grantee = 'service_role'::pg_catalog.regrole), '-') = 'DELETE,INSERT,SELECT'
         and not exists (select 1 from cer_acl a where a.grantee = 'service_role'::pg_catalog.regrole and a.is_grantable) efectivos_ok,
         -- E2R5-01: quien puede actuar como el dueño (concede lo que quiera aunque su ACL este vacio)
         (select pg_catalog.string_agg(u.u, ',' order by u.n) from cer, pg_catalog.unnest(array['anon', 'authenticated', 'service_role', 'authenticator']) with ordinality u(u, n)
           where pg_catalog.to_regrole(u.u) is not null and pg_catalog.pg_has_role(u.u, cer.relowner, 'MEMBER')) como_dueno
),
-- E2R5-01 completo (CTO 14-oct): el dueño (si no hay tabla, el que sera: quien ejecuta), los atributos de los
-- roles de la API y quien puede actuar como el dueño, authenticator incluido (PostgREST entra con el). La misma
-- regla que mercado-000: con cualquier problema, PARAR
roles_chk as (
  select d.oid dueno, d.rolname dueno_nombre,
         pg_catalog.concat_ws('; ',
           case when current_user in ('anon', 'authenticated', 'service_role', 'authenticator') then 'quien ejecuta es ' || current_user || ', un rol de la API' end,
           case when d.rolname <> current_user then 'el dueño es ' || d.rolname || ' y no quien ejecuta (' || current_user || ')' end,
           (select pg_catalog.string_agg(r.rolname || ' tiene ' || a.atributo, '; ' order by r.rolname, a.atributo)
              from pg_catalog.pg_roles r, lateral (values ('SUPERUSER', r.rolsuper), ('CREATEROLE', r.rolcreaterole),
                                                          ('BYPASSRLS', r.rolbypassrls and r.rolname <> 'service_role')) a(atributo, tiene)
             where r.rolname in ('anon', 'authenticated', 'service_role') and a.tiene),
           (select pg_catalog.string_agg(u.u || ' puede actuar como el dueño (' || d.rolname || ')', '; ' order by u.n)
              from pg_catalog.unnest(array['anon', 'authenticated', 'service_role', 'authenticator']) with ordinality u(u, n)
             where pg_catalog.to_regrole(u.u) is not null and pg_catalog.pg_has_role(u.u, d.oid, 'MEMBER'))) problemas
    from pg_catalog.pg_roles d
   where d.oid = coalesce((select relowner from cer), (select oid from pg_catalog.pg_roles where rolname = current_user))
),
-- los privilegios por defecto del creador (el dueño del cerrojo; si no existe,
-- quien corre s14, que es quien correra mercado-000) en public y globales
cer_def as (
  select r.rolname, d.defaclnamespace, x.grantee,
         case when x.grantee = 0 then 'PUBLIC' else x.grantee::pg_catalog.regrole::text end quien, x.privilege_type
    from pg_catalog.pg_roles r
    join pg_catalog.pg_default_acl d on d.defaclrole = r.oid and d.defaclobjtype = 'r' and d.defaclnamespace in (0, 'public'::pg_catalog.regnamespace)
    cross join lateral pg_catalog.aclexplode(d.defaclacl) x
   where r.oid = coalesce((select relowner from cer), (select oid from pg_catalog.pg_roles where rolname = current_user))
)
select seccion, objeto, detalle from (
  select 1 o, 1 s, 'bucket' seccion, b.id objeto,
         'public=' || b.public || ' · file_size_limit=' || coalesce(b.file_size_limit::text, '-') || ' · allowed_mime_types=' || coalesce(b.allowed_mime_types::text, '-')
         || ' · objetos=' || (select count(*) from storage.objects x where x.bucket_id = b.id)
         || ' · bytes=' || (select coalesce(sum((x.metadata ->> 'size')::bigint), 0) from storage.objects x where x.bucket_id = b.id) detalle
    from storage.buckets b
  union all
  select 1, 1, 'bucket', 'mercado', 'NO EXISTE' where not exists (select 1 from storage.buckets where id = 'mercado' or name = 'mercado')
  union all
  -- CTO 15-oct (s14d): los valores por defecto de type y versioning_status y el enum storage.buckettype, como los
  -- midio la s14d. mercado-001 no fija esas columnas: si cambian, NO ACREDITADO y PARAR
  select 1, 1, 'columnas-bucket', e.columna,
         'por defecto ' || coalesce((select pg_catalog.pg_get_expr(d.adbin, d.adrelid) from pg_catalog.pg_attribute a join pg_catalog.pg_attrdef d on d.adrelid = a.attrelid and d.adnum = a.attnum
                                     where a.attrelid = pg_catalog.to_regclass('storage.buckets') and a.attname = e.columna and not a.attisdropped), '(ninguno)')
         || case when (select pg_catalog.pg_get_expr(d.adbin, d.adrelid) from pg_catalog.pg_attribute a join pg_catalog.pg_attrdef d on d.adrelid = a.attrelid and d.adnum = a.attnum
                        where a.attrelid = pg_catalog.to_regclass('storage.buckets') and a.attname = e.columna and not a.attisdropped) is not distinct from e.medido
                 then ' · acreditado (s14d, 15-oct)' else ' · NO ACREDITADO (s14d: ' || e.medido || '): PARAR' end
    from (values ('type', '''STANDARD''::storage.buckettype'), ('versioning_status', '''DISABLED''::text')) e(columna, medido)
  union all
  -- R9-01 (revisor interno, ronda 9): la columna type tiene que ser DE ese tipo, storage.buckettype (no text, ni un
  -- dominio sobre el enum, ni otro enum), como la midio la s14d; la misma expresion que en mercado-001
  select 1, 1, 'columnas-bucket', 'type (su tipo)',
         coalesce((select pg_catalog.format_type(a.atttypid, a.atttypmod) from pg_catalog.pg_attribute a where a.attrelid = pg_catalog.to_regclass('storage.buckets') and a.attname = 'type' and not a.attisdropped), '(no existe)')
         || case when coalesce((select a.atttypid from pg_catalog.pg_attribute a where a.attrelid = pg_catalog.to_regclass('storage.buckets') and a.attname = 'type' and not a.attisdropped) operator(pg_catalog.=) pg_catalog.to_regtype('storage.buckettype'), false)
                 then ' · acreditado (s14d, 15-oct)' else ' · NO ACREDITADO (s14d: storage.buckettype): PARAR' end
  union all
  -- E2R8-02 (Astra r8, CTO 15-oct): el ARRAY EXACTO de etiquetas en el orden de enumsortorder, comparado con el
  -- operador de pg_catalog (no con uno ajeno de text[]); la misma expresion que en mercado-001. Se enseña como array
  -- (las etiquetas con coma o comillas salen entre comillas): «STANDARD» + «ANALYTICS,VECTOR» ya no se confunde con tres
  select 1, 1, 'columnas-bucket', 'storage.buckettype',
         coalesce((select pg_catalog.array_agg(v.enumlabel::pg_catalog.text order by v.enumsortorder) from pg_catalog.pg_enum v where v.enumtypid = pg_catalog.to_regtype('storage.buckettype'))::pg_catalog.text, '(no es un enum o no existe)')
         || case when coalesce((select pg_catalog.array_agg(v.enumlabel::pg_catalog.text order by v.enumsortorder) from pg_catalog.pg_enum v where v.enumtypid = pg_catalog.to_regtype('storage.buckettype')) operator(pg_catalog.=) array['STANDARD', 'ANALYTICS', 'VECTOR']::pg_catalog.text[], false)
                 then ' · acreditado (s14d, 15-oct)' else ' · NO ACREDITADO (s14d: {STANDARD,ANALYTICS,VECTOR}): PARAR' end
  union all
  -- E2R3-01: el cerrojo del publicador, en la base (sql/mercado-000-cerrojo.sql)
  select 1, 2, 'cerrojo', 'public.mercado_cerrojo',
         case when pg_catalog.to_regclass('public.mercado_cerrojo') is null then
                case when exists (select 1 from pg_catalog.pg_class c where c.relnamespace = 'public'::pg_catalog.regnamespace and c.relname in ('mercado_cerrojo', 'mercado_cerrojo_pkey'))
                       or exists (select 1 from pg_catalog.pg_type y where y.typnamespace = 'public'::pg_catalog.regnamespace and y.typname in ('mercado_cerrojo', '_mercado_cerrojo'))
                     then 'NO EXISTE, pero el nombre esta OCUPADO (indice o tipo): mercado-000 abortaria'
                     else 'NO EXISTE (mercado-000 sin aplicar); el nombre esta libre' end
              else (select 'rls=' || c.relrowsecurity || ' · politicas=' || (select count(*) from pg_catalog.pg_policy p where p.polrelid = c.oid)
                           || ' · disparadores=' || (select count(*) from pg_catalog.pg_trigger g where g.tgrelid = c.oid and not g.tgisinternal)
                           || ' · reglas=' || (select count(*) from pg_catalog.pg_rewrite w where w.ev_class = c.oid)
                           || ' · permisos=' || coalesce(k.permisos, '-')
                           || ' · efectivos: ' || k.efectivos
                           || ' · dueño=' || c.relowner::pg_catalog.regrole::text
                           || case when k.efectivos_ok and k.ajenos is null and k.como_dueno is null and x.problemas = '' then ' · permisos acreditados'
                                   else ' · PERMISOS NO ACREDITADOS' || coalesce(' (ajenos: ' || k.ajenos || ')', '')
                                        || coalesce(' (pueden actuar como el dueño: ' || k.como_dueno || ')', '')
                                        || case when x.problemas <> '' then ' (roles: ' || x.problemas || ')' else '' end || ': mercado-000 abortaria; PARAR (E2R4-01, E2R5-01)' end
                      from pg_catalog.pg_class c, cer_perm k, roles_chk x where c.oid = pg_catalog.to_regclass('public.mercado_cerrojo')) end
  union all
  -- E2R5-01: quien ejecuta y sera el dueño (o el dueño), los atributos de los roles de la API y authenticator
  select 1, 2, 'cerrojo', 'roles',
         case when exists (select 1 from cer) then 'dueño=' else 'dueño que sera (quien ejecuta)=' end || x.dueno_nombre
         || ' · ' || (select pg_catalog.string_agg(r.rolname || ': ' || coalesce(nullif(pg_catalog.concat_ws(',', case when r.rolsuper then 'SUPERUSER' end, case when r.rolcreaterole then 'CREATEROLE' end,
                                                                                   case when r.rolbypassrls then 'BYPASSRLS' || case when r.rolname = 'service_role' then ' (el de Supabase: se informa)' else '' end end), ''), '-'),
                                                  ' · ' order by r.rolname)
                       from pg_catalog.pg_roles r where r.rolname in ('anon', 'authenticated', 'service_role'))
         || ' · authenticator: ' || case when pg_catalog.to_regrole('authenticator') is null then 'no existe (en Supabase deberia: avisar al CTO)'
                                         when pg_catalog.pg_has_role('authenticator', x.dueno, 'MEMBER') then 'PUEDE ACTUAR COMO EL DUEÑO'
                                         else 'no puede actuar como el dueño' end
         || case when x.problemas <> '' then ' · PARAR: ' || x.problemas || ': mercado-000 abortaria (E2R5-01)' else '' end
    from roles_chk x
  union all
  -- E2R4-01: de que roles son miembros (con o sin herencia) anon, authenticated y service_role:
  -- sus privilegios en el cerrojo cuentan como suyos (mercado-000 los comprueba)
  select 1, 2, 'cerrojo', 'pertenencias',
         (select pg_catalog.string_agg(u.u || ': ' || coalesce((select pg_catalog.string_agg(r.rolname, ',' order by r.rolname) from pg_catalog.pg_roles r
                                                                 where r.rolname <> u.u and pg_catalog.pg_has_role(u.u, r.oid, 'MEMBER')), '-'), ' · ' order by u.n)
            from pg_catalog.unnest(array['anon', 'authenticated', 'service_role']) with ordinality u(u, n)
           where pg_catalog.to_regrole(u.u) is not null)
  union all
  -- E2R4-01: de donde vienen los grants de una tabla nueva: los privilegios por defecto del creador
  select 1, 2, 'cerrojo', 'por defecto',
         (select r.rolname from pg_catalog.pg_roles r where r.oid = coalesce((select relowner from cer), (select oid from pg_catalog.pg_roles where rolname = current_user)))
         || ': en public: ' || coalesce((select pg_catalog.string_agg(g, '; ' order by g) from (select d.quien || '=' || pg_catalog.string_agg(d.privilege_type, ',' order by d.privilege_type) g
                                                                                                  from cer_def d where d.defaclnamespace <> 0 group by d.quien) a), '-')
         || ' · global: ' || coalesce((select pg_catalog.string_agg(g, '; ' order by g) from (select d.quien || '=' || pg_catalog.string_agg(d.privilege_type, ',' order by d.privilege_type) g
                                                                                               from cer_def d where d.defaclnamespace = 0 group by d.quien) a), '-')
         || case when not exists (select 1 from cer)
                  and exists (select 1 from cer_def d, pg_catalog.pg_roles r where r.rolname = d.rolname and d.grantee not in (0, r.oid, 'anon'::pg_catalog.regrole, 'authenticated'::pg_catalog.regrole, 'service_role'::pg_catalog.regrole))
                 then ' · OTROS ROLES (' || (select pg_catalog.string_agg(distinct d.quien, ',') from cer_def d, pg_catalog.pg_roles r where r.rolname = d.rolname and d.grantee not in (0, r.oid, 'anon'::pg_catalog.regrole, 'authenticated'::pg_catalog.regrole, 'service_role'::pg_catalog.regrole))
                      || '): mercado-000 abortaria (no se les revoca a ciegas); PARAR (E2R4-01)'
                 else '' end
  union all
  select 2, 1, 'rls', 'storage.objects', 'rls=' || c.relrowsecurity from pg_catalog.pg_class c where c.oid = pg_catalog.to_regclass('storage.objects')
  union all
  select 2, 1, 'contexto', 'lista blanca', case when c.problemas = '' then 'acreditada: search_path empieza por pg_catalog; ningun operador = ajeno que acepte texto; texteq; bucket_id text con la colacion por defecto'
                                                  else 'NO ACREDITADO: ' || c.problemas || ': mercado-001 abortaria' end from ctx c
  union all
  -- E2R3-02: catalogos calificados (una tabla temporal pg_trigger no los sombrea)
  -- E2R3-03: la sonda dispara los de INSERT (el centinela), UPDATE y DELETE, por fila y por sentencia
  -- CTO 14-oct (s14b, s14c): tambien los de storage.buckets, donde mercado-001 inserta el bucket; y cada uno
  -- dice si el CTO lo ha acreditado: por tabla, nombre, definicion exacta (pg_get_triggerdef), habilitado y
  -- md5 COMPLETO del cuerpo de su funcion. Lo que no coincide en todo, NO ACREDITADO: PARAR
  select 2, 2, 'disparador', case when v.tabla = 'objects' then v.nombre else 'buckets.' || v.nombre end,
         case when v.tgtype & 2 = 2 then 'BEFORE' when v.tgtype & 64 = 64 then 'INSTEAD OF' else 'AFTER' end || ' '
         || pg_catalog.concat_ws('/', case when v.tgtype & 4 = 4 then 'INSERT' end, case when v.tgtype & 8 = 8 then 'DELETE' end, case when v.tgtype & 16 = 16 then 'UPDATE' end, case when v.tgtype & 32 = 32 then 'TRUNCATE' end)
         || ' · ' || case when v.tgtype & 1 = 1 then 'por fila' else 'POR SENTENCIA' end || ' · ' || v.esquema || '.' || v.funcion || case when v.habilitado = 'D' then ' · desactivado' else '' end
         || ' · ' || case when v.esquema = 'storage' then 'funcion de storage' else 'FUNCION AJENA (fuera de storage)' end
         || ' · ' || v.lenguaje || ' · SECURITY ' || v.seguridad || ' · dueño=' || v.dueno || ' · proconfig=' || v.proconfig || ' · volatilidad=' || v.volatilidad
         || ' · md5 del cuerpo ' || pg_catalog.left(v.md5, 12)
         || case when v.acreditado then ' · acreditado (' || v.cuando || ')' else ' · NO ACREDITADO (difiere: ' || v.difiere || ')' end
    from veredictos v
  union all
  -- presencia exacta (CTO 15-oct, tras Astra r8): uno de la lista que no esta en su tabla
  select 2, 2, 'disparador', case when f.tabla = 'objects' then f.nombre else 'buckets.' || f.nombre end,
         'FALTA: no esta en storage.' || f.tabla || ' · NO ACREDITADO (difiere: falta)'
    from faltan f
  union all
  -- reglas (CTO 16-oct): lo acreditado es ninguna; cada una sale aqui y cuenta como sin acreditar
  select 2, 2, 'disparador', case when o.tabla = 'objects' then o.objeto else 'buckets.' || o.objeto end,
         'storage.' || o.tabla || ' · NO ACREDITADO (difiere: ' || o.difiere || ')'
    from otros o
  union all
  -- E2R8-01 (CTO 16-oct): los internos acreditados, cada uno con su ficha; los que no lo estan salen arriba (otros)
  select 2, 2, 'disparador', case when i.tabla = 'objects' then '' else 'buckets.' end || 'interno ' || i.funcion || ' · ' || i.restriccion,
         i.disparo || ' · relacionada=' || i.relacionada || ' · habilitado=' || i.habilitado || ' · lenguaje=' || i.lenguaje || ' · acreditado (' || i.cuando || ')'
    from internos_veredicto i where i.acreditado
  union all
  -- CTO 12-nov (orden 1-249): las funciones fijadas acreditadas (las que no, salen arriba, en otros)
  select 2, 2, 'disparador', 'buckets.funcion ' || j.funcion, j.firma || ' · fijada · acreditado (' || j.cuando || ')'
    from fijadas j where j.acreditado
  union all
  select 2, 2, 'disparador', '(internos)',
         'storage.objects: ' || (select count(*) from internos where tabla = 'objects') || ' · storage.buckets: ' || (select count(*) from internos where tabla = 'buckets')
         || ' · acreditados: ' || (select count(*) from internos_veredicto where acreditado) || ' de ' || (select count(*) from internos_acreditados)
         || case when exists (select 1 from internos_veredicto where not acreditado) or exists (select 1 from internos_cuenta where n <> 1)
                 then ': NO ACREDITADOS (lista exacta de la s14e del 16-oct y la s14 del 12-nov); PARAR' else ': la lista exacta (s14e del 16-oct; CTO 12-nov, s14 y s14e del 12-nov)' end
  union all
  select 2, 2, 'disparador', '(reglas)',
         (select count(*) from reglas)::text || ' reglas (pg_rewrite) en storage.objects y storage.buckets'
         || case when exists (select 1 from reglas) then ': NO ACREDITADAS (lo acreditado es ninguna); PARAR' else ': ninguna, como lo acreditado (CTO 16-oct)' end
  union all
  -- el cuerpo de cada funcion NO acreditada que dispara un disparador de storage.buckets (CTO 14-oct), linea a linea
  select 2, 3, 'cuerpo', x.fn || ' ' || pg_catalog.lpad(c.i::text, 3, '0'), c.linea
    from (select distinct n.nspname || '.' || f.proname fn, f.prosrc
            from pg_catalog.pg_trigger t join pg_catalog.pg_proc f on f.oid = t.tgfoid join pg_catalog.pg_namespace n on n.oid = f.pronamespace
           where t.tgrelid = pg_catalog.to_regclass('storage.buckets') and not t.tgisinternal
             and pg_catalog.md5(coalesce(f.prosrc, '')) not in (select a.md5 from acreditados a)) x,
         pg_catalog.regexp_split_to_table(coalesce(x.prosrc, ''), E'\n') with ordinality c(linea, i)
  union all
  select 2, 2, 'disparador', '(resumen)',
         'storage.objects: ' || count(*) filter (where v.tgrelid = pg_catalog.to_regclass('storage.objects'))
         || ' (' || count(*) filter (where v.tgrelid = pg_catalog.to_regclass('storage.objects') and v.tgtype & 1 = 0) || ' por sentencia)'
         || ' · storage.buckets: ' || count(*) filter (where v.tgrelid = pg_catalog.to_regclass('storage.buckets'))
         || ' · sin acreditar: ' || (count(*) filter (where not v.acreditado) + (select count(*) from faltan) + (select count(*) from otros))
         || case when count(*) filter (where not v.acreditado) + (select count(*) from faltan) + (select count(*) from otros) > 0
                 then ': la sonda y el INSERT del bucket de mercado-001 los disparan; PARAR hasta que el CTO acredite cada uno como estandar de Supabase y sin efectos externos'
                 else ': todos acreditados por el CTO (s14b y s14c del 14-oct; s14, s14b, s14c y s14e del 12-nov)' end
    from veredictos v
  union all
  select 3, 1, 'politica', v.policyname, v.cmd || ' · ' || v.permissive || ' · ' || v.roles || ' · '
         || case when v.buckets is not null then 'reconocida: solo ' || v.buckets
                 when (select c.problemas from ctx c) <> '' then 'NO RECONOCIDA (contexto no acreditado): mercado-001 abortaria'
                 else 'NO RECONOCIDA: mercado-001 abortaria' end
    from veredicto v
  union all
  select 3, x.s, 'politica', x.policyname, x.cual || ': ' || coalesce(x.t, '(sin expresion)') from texto x
  union all
  select 3, 1, 'politica', '(ninguna)', 'storage.objects no tiene politicas' where not exists (select 1 from pol)
  union all
  select 3, 4, 'escritura', w.policyname, w.cmd || ' · ' || w.roles || ' · se aplica a anon/authenticated/public: mercado-001 abortaria antes de la sonda' from escritura w
  union all
  select 3, 4, 'escritura', '(ninguna)', 'ninguna politica UPDATE/DELETE/ALL aplicable a anon, authenticated o public' where not exists (select 1 from escritura)
  union all
  select 4, 1, 'mercado', split_part(m.name, '/', 2), 'trozos=' || count(*) filter (where m.name ~ '\.bin\.br$') || ' · bytes=' || sum(m.bytes) filter (where m.name ~ '\.bin\.br$')
         || ' · manifiestos=' || count(*) filter (where m.name ~ '/manifiestos/')
    from m where m.name ~ '^v1/[A-Z]{6}/' group by split_part(m.name, '/', 2)
  union all
  select 4, 1, 'mercado', 'puntero', coalesce((select 'v1/actual.json · actualizado ' || to_char(m.updated_at at time zone 'UTC', 'YYYY-MM-DD HH24:MI:SS') || ' UTC' from m where m.name = 'v1/actual.json'), 'no hay')
   where exists (select 1 from storage.buckets where id = 'mercado')
  union all
  select 4, 1, 'mercado', 'protocolo anterior', 'HAY ' || pg_catalog.string_agg(m.name, ', ') || ': el cerrojo ya no vive en Storage (E2R3-01); no se usa: avisar al CTO'
    from m where m.name in ('v1/_cerrojo.json', 'v1/_congelado') having count(*) > 0
  union all
  select 4, 1, 'mercado', 'liberaciones', count(*)::text || ' constancia(s) en v1/_liberados/ (scripts/mercado-v1-liberar-cerrojo.mjs)' from m where m.name ~ '^v1/_liberados/' having count(*) > 0
  union all
  select 4, 1, 'mercado', 'fuera de v1/', count(*)::text from m where m.name !~ '^v1/' having count(*) > 0
  union all
  select 5, 1, 'FIN', 's14', 'consulta'
) x order by o, objeto collate "C", s, detalle;
