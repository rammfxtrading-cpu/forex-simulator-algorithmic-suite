-- ============================================================================
-- CONSULTA DE SOLO LECTURA · S14 · Storage y el bucket «mercado» (etapa 2)
--
-- Diseño revisiones/2026-10-12-diseno-sim-004-y-motor-v1.md, p.7–p.8: antes
-- de aplicar sql/mercado-001-bucket.sql (¿choca «mercado» con algo? ¿alguna
-- politica de storage.objects podria abrirlo?) y despues (¿quedo privado?
-- ¿que hay publicado?). Se pega como postgres en el editor SQL de Supabase.
--
-- NO cambia nada: UNA sola SELECT, sin escrituras ni EXECUTE. Nada que editar.
-- Revisor r4q, ronda 2: va dentro de BEGIN READ ONLY … ROLLBACK con el search_path
-- fijado a pg_catalog, pg_temp (los operadores que quedan sin calificar resuelven en
-- pg_catalog: antes, con el del editor, uno de coincidencia exacta de public se
-- ejecutaba) y con la guarda de la s16h («pegala ENTERA»). LIMITE: la consulta lee
-- filas de storage.buckets y storage.objects, asi que el planificador evalua las
-- expresiones de sus indices y estadisticas aunque la superficie diga PARAR; con
-- READ ONLY, una pieza ajena que escriba falla, pero una que no escriba corre.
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
--   2 rls         storage.objects · rls=true|false; y (CTO 13-nov, ronda 2)
--                 storage.buckets: rls, forzada y cuantas politicas, y cada
--                 una («politica-buckets»: orden, roles, USING y WITH CHECK)
--   2 superficie  (CTO 14-nov, orden 1-257) clases de operadores (funciones y
--                 operadores) y colaciones de los indices de storage.buckets,
--                 storage.objects y storage.bucket_lifecycle_states, del
--                 sistema; colacion de cada columna, pg_catalog."default"; y
--                 storage.bucket_lifecycle_states contra la s14e: cada
--                 problema «NO ACREDITADA …» y «(resumen)» con PARAR
--   2 estructura  (CTO 13-nov; 14-nov: tambien bucket_lifecycle_states) cada tabla: normal (relkind r, no particion,
--                 heap, sin herencia) o «NO ACREDITADA … PARAR»
--   2 privilegio  (CTO 13-nov, ronda 4) si quien corre tiene en cada tabla
--                 UPDATE, DELETE, TRUNCATE o MAINTAIN (lo que pide el LOCK
--                 de mercado-001); sin ninguno, «… no se podra tomar: PARAR»
--   2 quien       si quien corre es superusuario o BYPASSRLS (mercado-001 lo
--                 exige antes del INSERT)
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
--   2 expresion   (CTO 13-nov, orden 1-251) lo que ejecuta un INSERT sin
--                 ser disparador ni regla: tablas, columnas con DEFAULT o
--                 generadas, restricciones, indices, tipos y dominios, y lo
--                 que llaman (pg_depend), contra la lista EXACTA de la s14h
--                 del 13-nov (el mismo bloque que mercado-001): cada
--                 diferencia «NO ACREDITADA (difiere: …)» y el «(resumen)»
--                 con PARAR si hay alguna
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
begin read only;
-- revisor r4q, ronda 2: lo primero, el search_path de pg_catalog: ningun operador ni funcion de otro esquema (public)
-- puede sustituir a los del sistema en esta consulta, aunque alguno quede sin calificar
set local search_path = pg_catalog, pg_temp;
with recursive
-- la guarda (como la s16h): falla cerrada si no estamos dentro de la transaccion READ ONLY de arriba (si el editor
-- ejecutara cada orden por separado, el SET LOCAL no valdria). El texto depende de un valor de ejecucion (si fuera
-- constante, PostgreSQL lo convertiria al planificar y la guarda saltaria siempre); operadores y conversion calificados
guarda as (select case when pg_catalog.current_setting('transaction_read_only') OPERATOR(pg_catalog.=) 'on' then true
                       else ('s14: pegala ENTERA, con su BEGIN READ ONLY, su SET LOCAL y su ROLLBACK (transaction_read_only='
                             OPERATOR(pg_catalog.||) pg_catalog.current_setting('transaction_read_only') OPERATOR(pg_catalog.||) ')')::pg_catalog.bool end ok),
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
-- CTO 13-nov (orden 1-251; hallazgo del revisor interno del r4p): LO QUE EJECUTA UN INSERT SIN SER DISPARADOR NI
-- REGLA. Un CHECK, un DEFAULT, una columna generada, un indice de expresion o de predicado, un dominio o un tipo con
-- funciones propias corren con el INSERT del bucket (o con el del centinela de la sonda). Se acredita por LISTA EXACTA,
-- por clase, lo que midio la s14h de produccion del 13-nov (sql/consultas/salidas/s14h-expresiones-storage-2026-11-13.csv):
-- tabla (dueño y numero de columnas), columna (tipo, NOT NULL, colacion, identidad, generada y DEFAULT o expresion),
-- restriccion (pg_get_constraintdef), indice (pg_get_indexdef), tipo fuera de pg_catalog y restriccion de dominio, y
-- «llama» (lo que cada expresion llama segun pg_depend: funciones, operadores y relaciones). Las filas son las de la
-- s14h, texto a texto (la misma construccion). Una de mas, una de menos o una distinta: NO ACREDITADA. En produccion
-- ninguna expresion llama a una funcion que no sea del sistema: cualquiera que aparezca es una fila de mas y aborta.
-- LIMITE (el de la s14h): lo del sistema (now(), nextval(), los operadores de initdb) no esta en pg_depend; se ve en el
-- texto de la columna, la restriccion o el indice, que tambien se compara
xp_acreditadas (seccion, objeto, detalle) as (values
  ('tabla'::text, 'storage.buckets'::text, 'relkind=r · dueño=supabase_storage_admin · columnas=14'::text),
  ('tabla', 'storage.objects', 'relkind=r · dueño=supabase_storage_admin · columnas=15'),
  ('columna', 'storage.buckets.id', 'text · clase=b · esquema del tipo=pg_catalog · not null · colacion=default'),
  ('columna', 'storage.buckets.name', 'text · clase=b · esquema del tipo=pg_catalog · not null · colacion=default'),
  ('columna', 'storage.buckets.owner', 'uuid · clase=b · esquema del tipo=pg_catalog'),
  ('columna', 'storage.buckets.created_at', 'timestamp with time zone · clase=b · esquema del tipo=pg_catalog · DEFAULT now()'),
  ('columna', 'storage.buckets.updated_at', 'timestamp with time zone · clase=b · esquema del tipo=pg_catalog · DEFAULT now()'),
  ('columna', 'storage.buckets.public', 'boolean · clase=b · esquema del tipo=pg_catalog · DEFAULT false'),
  ('columna', 'storage.buckets.avif_autodetection', 'boolean · clase=b · esquema del tipo=pg_catalog · DEFAULT false'),
  ('columna', 'storage.buckets.file_size_limit', 'bigint · clase=b · esquema del tipo=pg_catalog'),
  ('columna', 'storage.buckets.allowed_mime_types', 'text[] · clase=b · esquema del tipo=pg_catalog · colacion=default'),
  ('columna', 'storage.buckets.owner_id', 'text · clase=b · esquema del tipo=pg_catalog · colacion=default'),
  ('columna', 'storage.buckets.type', 'storage.buckettype · clase=e · esquema del tipo=storage · not null · DEFAULT ''STANDARD''::storage.buckettype'),
  ('columna', 'storage.buckets.versioning_status', 'text · clase=b · esquema del tipo=pg_catalog · not null · colacion=default · DEFAULT ''DISABLED''::text'),
  ('columna', 'storage.buckets.lifecycle_configuration', 'jsonb · clase=b · esquema del tipo=pg_catalog'),
  ('columna', 'storage.buckets.lifecycle_configuration_generation', 'uuid · clase=b · esquema del tipo=pg_catalog'),
  ('columna', 'storage.objects.id', 'uuid · clase=b · esquema del tipo=pg_catalog · not null · DEFAULT gen_random_uuid()'),
  ('columna', 'storage.objects.bucket_id', 'text · clase=b · esquema del tipo=pg_catalog · colacion=default'),
  ('columna', 'storage.objects.name', 'text · clase=b · esquema del tipo=pg_catalog · colacion=default'),
  ('columna', 'storage.objects.owner', 'uuid · clase=b · esquema del tipo=pg_catalog'),
  ('columna', 'storage.objects.created_at', 'timestamp with time zone · clase=b · esquema del tipo=pg_catalog · DEFAULT now()'),
  ('columna', 'storage.objects.updated_at', 'timestamp with time zone · clase=b · esquema del tipo=pg_catalog · DEFAULT now()'),
  ('columna', 'storage.objects.last_accessed_at', 'timestamp with time zone · clase=b · esquema del tipo=pg_catalog · DEFAULT now()'),
  ('columna', 'storage.objects.metadata', 'jsonb · clase=b · esquema del tipo=pg_catalog'),
  ('columna', 'storage.objects.path_tokens', 'text[] · clase=b · esquema del tipo=pg_catalog · colacion=default · GENERADA=s · expresion string_to_array(name, ''/''::text)'),
  ('columna', 'storage.objects.version', 'text · clase=b · esquema del tipo=pg_catalog · colacion=default'),
  ('columna', 'storage.objects.owner_id', 'text · clase=b · esquema del tipo=pg_catalog · colacion=default'),
  ('columna', 'storage.objects.user_metadata', 'jsonb · clase=b · esquema del tipo=pg_catalog'),
  ('columna', 'storage.objects.archived_at', 'timestamp with time zone · clase=b · esquema del tipo=pg_catalog'),
  ('columna', 'storage.objects.is_delete_marker', 'boolean · clase=b · esquema del tipo=pg_catalog · not null · DEFAULT false'),
  ('columna', 'storage.objects.is_versioned', 'boolean · clase=b · esquema del tipo=pg_catalog · not null · DEFAULT false'),
  ('restriccion', 'storage.buckets · buckets_lifecycle_configuration_pair_check', 'tipo=c · CHECK (((lifecycle_configuration IS NULL) = (lifecycle_configuration_generation IS NULL))) · validada=true · diferible=false · sin herencia=false'),
  ('restriccion', 'storage.buckets · buckets_lifecycle_configuration_shape_check', 'tipo=c · CHECK (((lifecycle_configuration IS NULL) OR ((jsonb_typeof(lifecycle_configuration) = ''object''::text) AND (lifecycle_configuration ? ''rules''::text) AND
CASE
    WHEN (jsonb_typeof((lifecycle_configuration -> ''rules''::text)) = ''array''::text) THEN ((jsonb_array_length((lifecycle_configuration -> ''rules''::text)) >= 1) AND (jsonb_array_length((lifecycle_configuration -> ''rules''::text)) <= 1000))
    ELSE false
END))) · validada=true · diferible=false · sin herencia=false'),
  ('restriccion', 'storage.buckets · buckets_lifecycle_configuration_standard_only_check', 'tipo=c · CHECK (((type = ''STANDARD''::storage.buckettype) OR ((lifecycle_configuration IS NULL) AND (lifecycle_configuration_generation IS NULL)))) · validada=true · diferible=false · sin herencia=false'),
  ('restriccion', 'storage.buckets · buckets_pkey', 'tipo=p · PRIMARY KEY (id) · validada=true · diferible=false · sin herencia=true'),
  ('restriccion', 'storage.buckets · buckets_versioning_standard_only_check', 'tipo=c · CHECK (((type = ''STANDARD''::storage.buckettype) OR (versioning_status = ''DISABLED''::text))) · validada=true · diferible=false · sin herencia=false'),
  ('restriccion', 'storage.buckets · buckets_versioning_status_check', 'tipo=c · CHECK ((versioning_status = ANY (ARRAY[''DISABLED''::text, ''ENABLED''::text, ''SUSPENDED''::text]))) · validada=true · diferible=false · sin herencia=false'),
  ('restriccion', 'storage.objects · objects_bucketId_fkey', 'tipo=f · FOREIGN KEY (bucket_id) REFERENCES storage.buckets(id) · validada=true · diferible=false · sin herencia=true'),
  ('restriccion', 'storage.objects · objects_pkey', 'tipo=p · PRIMARY KEY (id) · validada=true · diferible=false · sin herencia=true'),
  ('indice', 'storage.buckets · bname', 'CREATE UNIQUE INDEX bname ON storage.buckets USING btree (name) · unico=true · primario=false · valido=true'),
  ('indice', 'storage.buckets · buckets_pkey', 'CREATE UNIQUE INDEX buckets_pkey ON storage.buckets USING btree (id) · unico=true · primario=true · valido=true'),
  ('indice', 'storage.objects · idx_objects_bucket_id_name', 'CREATE INDEX idx_objects_bucket_id_name ON storage.objects USING btree (bucket_id, name COLLATE "C") · unico=false · primario=false · valido=true'),
  ('indice', 'storage.objects · idx_objects_bucket_id_name_lower', 'CREATE INDEX idx_objects_bucket_id_name_lower ON storage.objects USING btree (bucket_id, lower(name) COLLATE "C") · CON EXPRESION · unico=false · primario=false · valido=true'),
  ('indice', 'storage.objects · idx_objects_current_version', 'CREATE UNIQUE INDEX idx_objects_current_version ON storage.objects USING btree (bucket_id, name COLLATE "C") WHERE (archived_at IS NULL) · CON PREDICADO · unico=true · primario=false · valido=true'),
  ('indice', 'storage.objects · idx_objects_delete_markers', 'CREATE INDEX idx_objects_delete_markers ON storage.objects USING btree (bucket_id, name COLLATE "C") WHERE is_delete_marker · CON PREDICADO · unico=false · primario=false · valido=true'),
  ('indice', 'storage.objects · idx_objects_null_version', 'CREATE UNIQUE INDEX idx_objects_null_version ON storage.objects USING btree (bucket_id, name COLLATE "C") WHERE (NOT is_versioned) · CON PREDICADO · unico=true · primario=false · valido=true'),
  ('indice', 'storage.objects · name_prefix_search', 'CREATE INDEX name_prefix_search ON storage.objects USING btree (name text_pattern_ops) · unico=false · primario=false · valido=true'),
  ('indice', 'storage.objects · objects_archived_due_idx', 'CREATE INDEX objects_archived_due_idx ON storage.objects USING btree (bucket_id, archived_at, name COLLATE "C") INCLUDE (id, version, is_delete_marker) WHERE (archived_at IS NOT NULL) · CON PREDICADO · unico=false · primario=false · valido=true'),
  ('indice', 'storage.objects · objects_archived_order_uq', 'CREATE UNIQUE INDEX objects_archived_order_uq ON storage.objects USING btree (bucket_id, name COLLATE "C", archived_at) WHERE (archived_at IS NOT NULL) · CON PREDICADO · unico=true · primario=false · valido=true'),
  ('indice', 'storage.objects · objects_bucket_id_name_version_key', 'CREATE UNIQUE INDEX objects_bucket_id_name_version_key ON storage.objects USING btree (bucket_id, name COLLATE "C", version) NULLS NOT DISTINCT · unico=true · primario=false · valido=true'),
  ('indice', 'storage.objects · objects_pkey', 'CREATE UNIQUE INDEX objects_pkey ON storage.objects USING btree (id) · unico=true · primario=true · valido=true'),
  ('tipo', 'storage.buckettype', 'clase=e · esquema=storage · dueño=supabase_storage_admin · etiquetas={STANDARD,ANALYTICS,VECTOR}'),
  ('llama', 'restriccion · storage.objects · objects_bucketId_fkey', 'relacion → storage.buckets_pkey (relkind=i, dueño=supabase_storage_admin)')
),
xp_rel as (
  select c.oid, c.relname::text tabla from pg_catalog.pg_class c
   where c.oid operator(pg_catalog.=) any (array[pg_catalog.to_regclass('storage.buckets'), pg_catalog.to_regclass('storage.objects')]::pg_catalog.oid[])
),
xp_col as (
  select r.tabla, a.attnum, a.attname::text columna, a.atttypid, a.atttypmod, a.attnotnull, a.attidentity::text identidad,
         a.attgenerated::text generada, a.attcollation, a.attrelid
    from xp_rel r join pg_catalog.pg_attribute a on a.attrelid operator(pg_catalog.=) r.oid and a.attnum operator(pg_catalog.>) 0 and not a.attisdropped
),
xp_tipos (oid) as (
  select c.atttypid from xp_col c
  union
  select x.y from xp_tipos t join pg_catalog.pg_type ty on ty.oid operator(pg_catalog.=) t.oid,
         lateral (values (case when ty.typbasetype operator(pg_catalog.<>) '0'::pg_catalog.oid then ty.typbasetype end), (case when ty.typelem operator(pg_catalog.<>) '0'::pg_catalog.oid then ty.typelem end)) x(y)
   where x.y is not null
),
xp_obj as (
  select 'restriccion'::text clase, 'pg_catalog.pg_constraint'::pg_catalog.regclass::pg_catalog.oid cat, k.oid, r.tabla, k.conname::text nombre
    from xp_rel r join pg_catalog.pg_constraint k on k.conrelid operator(pg_catalog.=) r.oid
  union all
  select case when a.attgenerated operator(pg_catalog.<>) '' then 'generada' else 'default' end, 'pg_catalog.pg_attrdef'::pg_catalog.regclass::pg_catalog.oid, d.oid, r.tabla, a.attname::text
    from xp_rel r join pg_catalog.pg_attrdef d on d.adrelid operator(pg_catalog.=) r.oid
         join pg_catalog.pg_attribute a on a.attrelid operator(pg_catalog.=) d.adrelid and a.attnum operator(pg_catalog.=) d.adnum
  union all
  select 'indice', 'pg_catalog.pg_class'::pg_catalog.regclass::pg_catalog.oid, i.indexrelid, r.tabla, ic.relname::text
    from xp_rel r join pg_catalog.pg_index i on i.indrelid operator(pg_catalog.=) r.oid join pg_catalog.pg_class ic on ic.oid operator(pg_catalog.=) i.indexrelid
  union all
  select 'tipo', 'pg_catalog.pg_type'::pg_catalog.regclass::pg_catalog.oid, t.oid, '-', pg_catalog.format_type(t.oid, null)
    from xp_tipos t join pg_catalog.pg_type ty on ty.oid operator(pg_catalog.=) t.oid where ty.typnamespace operator(pg_catalog.<>) 'pg_catalog'::pg_catalog.regnamespace::pg_catalog.oid
  union all
  select 'restriccion de dominio', 'pg_catalog.pg_constraint'::pg_catalog.regclass::pg_catalog.oid, k.oid, pg_catalog.format_type(k.contypid, null), k.conname::text
    from xp_tipos t join pg_catalog.pg_constraint k on k.contypid operator(pg_catalog.=) t.oid
),
xp_dep as (
  select e.clase, e.tabla, e.nombre, 'funcion'::text via, d.refobjid fn, null::pg_catalog.oid rl
    from xp_obj e join pg_catalog.pg_depend d on d.classid operator(pg_catalog.=) e.cat and d.objid operator(pg_catalog.=) e.oid and d.refclassid operator(pg_catalog.=) 'pg_catalog.pg_proc'::pg_catalog.regclass::pg_catalog.oid
  union
  select e.clase, e.tabla, e.nombre, pg_catalog.concat('operador ', o.oprnamespace::pg_catalog.regnamespace::text, '.', o.oprname), o.oprcode::pg_catalog.oid, null
    from xp_obj e join pg_catalog.pg_depend d on d.classid operator(pg_catalog.=) e.cat and d.objid operator(pg_catalog.=) e.oid and d.refclassid operator(pg_catalog.=) 'pg_catalog.pg_operator'::pg_catalog.regclass::pg_catalog.oid
         join pg_catalog.pg_operator o on o.oid operator(pg_catalog.=) d.refobjid
  union
  select e.clase, e.tabla, e.nombre, 'relacion', null, d.refobjid
    from xp_obj e join pg_catalog.pg_depend d on d.classid operator(pg_catalog.=) e.cat and d.objid operator(pg_catalog.=) e.oid and d.refclassid operator(pg_catalog.=) 'pg_catalog.pg_class'::pg_catalog.regclass::pg_catalog.oid
   where not exists (select 1 from xp_rel r where r.oid operator(pg_catalog.=) d.refobjid)
),
xp_ficha as (
  select p.oid,
         pg_catalog.concat(n.nspname, '.', p.proname, '(', pg_catalog.pg_get_function_identity_arguments(p.oid), ') returns ', coalesce(pg_catalog.pg_get_function_result(p.oid), '-'),
           ' · ', l.lanname, ' · SECURITY ', case when p.prosecdef then 'DEFINER' else 'INVOKER' end, ' · dueño=', pg_catalog.pg_get_userbyid(p.proowner),
           ' · proconfig=', coalesce(p.proconfig::text, '-'), ' · volatilidad=', p.provolatile::text, ' · prokind=', p.prokind::text,
           ' · md5 del cuerpo ', pg_catalog.left(pg_catalog.md5(coalesce(p.prosrc, '')), 12), ' (completo ', pg_catalog.md5(coalesce(p.prosrc, '')), ')') texto
    from pg_catalog.pg_proc p join pg_catalog.pg_namespace n on n.oid operator(pg_catalog.=) p.pronamespace join pg_catalog.pg_language l on l.oid operator(pg_catalog.=) p.prolang
   where exists (select 1 from xp_dep x where x.fn operator(pg_catalog.=) p.oid)
),
-- las filas de la s14h, la misma construccion (con concat y operadores calificados)
xp_filas (seccion, objeto, detalle) as (
  select 'tabla', pg_catalog.concat('storage.', r.tabla),
         pg_catalog.concat('relkind=', c.relkind::text, ' · dueño=', pg_catalog.pg_get_userbyid(c.relowner), ' · columnas=', (select pg_catalog.count(*) from xp_col x where x.tabla operator(pg_catalog.=) r.tabla))
    from xp_rel r join pg_catalog.pg_class c on c.oid operator(pg_catalog.=) r.oid
  union all
  select 'columna', pg_catalog.concat('storage.', x.tabla, '.', x.columna),
         pg_catalog.concat(pg_catalog.format_type(x.atttypid, x.atttypmod), ' · clase=', ty.typtype::text, ' · esquema del tipo=', ty.typnamespace::pg_catalog.regnamespace::text,
           case when x.attnotnull then ' · not null' else '' end,
           case when x.attcollation operator(pg_catalog.<>) '0'::pg_catalog.oid then pg_catalog.concat(' · colacion=', (select co.collname::text from pg_catalog.pg_collation co where co.oid operator(pg_catalog.=) x.attcollation)) else '' end,
           case when x.identidad operator(pg_catalog.<>) '' then pg_catalog.concat(' · identidad=', x.identidad) else '' end,
           case when x.generada operator(pg_catalog.<>) '' then pg_catalog.concat(' · GENERADA=', x.generada) else '' end,
           case when d.adbin is null then '' else pg_catalog.concat(case when x.generada operator(pg_catalog.<>) '' then ' · expresion ' else ' · DEFAULT ' end, pg_catalog.pg_get_expr(d.adbin, d.adrelid)) end)
    from xp_col x join pg_catalog.pg_type ty on ty.oid operator(pg_catalog.=) x.atttypid
         left join pg_catalog.pg_attrdef d on d.adrelid operator(pg_catalog.=) x.attrelid and d.adnum operator(pg_catalog.=) x.attnum
  union all
  select 'restriccion', pg_catalog.concat('storage.', r.tabla, ' · ', k.conname),
         pg_catalog.concat('tipo=', k.contype::text, ' · ', pg_catalog.pg_get_constraintdef(k.oid), ' · validada=', k.convalidated::text,
           ' · diferible=', k.condeferrable::text, case when k.condeferred then ' (inicialmente diferida)' else '' end, ' · sin herencia=', k.connoinherit::text)
    from xp_rel r join pg_catalog.pg_constraint k on k.conrelid operator(pg_catalog.=) r.oid
  union all
  select 'indice', pg_catalog.concat('storage.', r.tabla, ' · ', ic.relname),
         pg_catalog.concat(pg_catalog.pg_get_indexdef(i.indexrelid), case when i.indexprs is not null then ' · CON EXPRESION' else '' end,
           case when i.indpred is not null then ' · CON PREDICADO' else '' end,
           ' · unico=', i.indisunique::text, ' · primario=', i.indisprimary::text, ' · valido=', i.indisvalid::text)
    from xp_rel r join pg_catalog.pg_index i on i.indrelid operator(pg_catalog.=) r.oid join pg_catalog.pg_class ic on ic.oid operator(pg_catalog.=) i.indexrelid
  union all
  select 'tipo', pg_catalog.format_type(t.oid, null),
         pg_catalog.concat('clase=', ty.typtype::text, ' · esquema=', ty.typnamespace::pg_catalog.regnamespace::text, ' · dueño=', pg_catalog.pg_get_userbyid(ty.typowner),
           case when ty.typtype operator(pg_catalog.=) 'd' then pg_catalog.concat(' · base=', pg_catalog.format_type(ty.typbasetype, ty.typtypmod), case when ty.typnotnull then ' · not null' else '' end,
                                                         ' · DEFAULT ', coalesce(pg_catalog.pg_get_expr(ty.typdefaultbin, 0), '-')) else '' end,
           case when ty.typtype operator(pg_catalog.=) 'e' then pg_catalog.concat(' · etiquetas=', coalesce((select pg_catalog.array_agg(v.enumlabel::text order by v.enumsortorder) from pg_catalog.pg_enum v where v.enumtypid operator(pg_catalog.=) t.oid)::text, '{}')) else '' end)
    from xp_tipos t join pg_catalog.pg_type ty on ty.oid operator(pg_catalog.=) t.oid where ty.typnamespace operator(pg_catalog.<>) 'pg_catalog'::pg_catalog.regnamespace::pg_catalog.oid
  union all
  select 'restriccion de dominio', pg_catalog.concat(pg_catalog.format_type(k.contypid, null), ' · ', k.conname),
         pg_catalog.concat('tipo=', k.contype::text, ' · ', pg_catalog.pg_get_constraintdef(k.oid), ' · validada=', k.convalidated::text)
    from xp_tipos t join pg_catalog.pg_constraint k on k.contypid operator(pg_catalog.=) t.oid
  union all
  select 'llama', pg_catalog.concat(x.clase, ' · ', case when x.clase operator(pg_catalog.=) any (array['restriccion', 'default', 'generada', 'indice']) then pg_catalog.concat('storage.', x.tabla, ' · ')
                                                        when x.tabla operator(pg_catalog.=) '-' then '' else pg_catalog.concat(x.tabla, ' · ') end, x.nombre),
         pg_catalog.concat(x.via, ' → ', coalesce(f.texto, case when x.rl is not null then (select pg_catalog.format('%I.%I (relkind=%s, dueño=%s)', (select n.nspname from pg_catalog.pg_namespace n where n.oid operator(pg_catalog.=) c.relnamespace), c.relname, c.relkind::text, pg_catalog.pg_get_userbyid(c.relowner)) from pg_catalog.pg_class c where c.oid operator(pg_catalog.=) x.rl) else '-' end))
    from xp_dep x left join xp_ficha f on f.oid operator(pg_catalog.=) x.fn
),
-- la diferencia, en las dos direcciones, fila a fila (seccion, objeto y detalle)
xp_diferencias (seccion, objeto, difiere) as (
  select f.seccion, f.objeto, pg_catalog.concat('no esta en la lista de la s14h del 13-nov: ', pg_catalog.left(f.detalle, 200))
    from xp_filas f where not exists (select 1 from xp_acreditadas a where a.seccion operator(pg_catalog.=) f.seccion and a.objeto operator(pg_catalog.=) f.objeto and a.detalle operator(pg_catalog.=) f.detalle)
  union all
  select a.seccion, a.objeto, pg_catalog.concat('falta o es distinta; la s14h del 13-nov midio: ', pg_catalog.left(a.detalle, 200))
    from xp_acreditadas a where not exists (select 1 from xp_filas f where a.seccion operator(pg_catalog.=) f.seccion and a.objeto operator(pg_catalog.=) f.objeto and a.detalle operator(pg_catalog.=) f.detalle)
),
-- CTO 14-nov (orden 1-257; Astra CORTESTOR1-01 y -02): LA SUPERFICIE. Lo que ejecutan el INSERT del bucket, el
-- centinela de la sonda y el recuento del ciclo de vida sin ser disparador ni expresion de la lista; y lo que alcanzaria
-- en storage.bucket_lifecycle_states un DELETE del bucket (su CASCADE). NO cubre lo que ese DELETE comprobaria en
-- storage.s3_multipart_uploads y storage.s3_multipart_uploads_parts (sus FK NO ACTION): mercado-001 no borra; un borrado
-- futuro tendria que re-acreditarlas (la s14i las enseña):
-- las clases de operadores de los indices (sus funciones de soporte, pg_amproc, y sus operadores, pg_amop) y las
-- colaciones. Regla general, sin medir: en storage.buckets, storage.objects y storage.bucket_lifecycle_states todo eso
-- tiene que ser DEL SISTEMA (oid < FirstNormalObjectId, 16384: lo de initdb); y la colacion de cada columna, por su
-- IDENTIDAD, pg_catalog."default" (oid 100), proveedor por defecto y determinista, o ninguna. Y de
-- storage.bucket_lifecycle_states (no esta en la s14h), la lista EXACTA de la s14e del 12-nov: dueño y RLS, columnas
-- con su DEFAULT, restricciones, los dos disparadores internos de su FK, y su indice (el de la PK; derivado, lo confirma
-- la s14i); ningun disparador propio, regla ni politica, y ninguna dependencia de una funcion u operador que no sea
-- del sistema. Una pieza de mas, de menos o distinta: NO ACREDITADA
sp_rel as (
  select c.oid, c.relname::text tabla, c.relowner, c.relrowsecurity, c.relforcerowsecurity from pg_catalog.pg_class c
   where c.oid operator(pg_catalog.=) any (array[pg_catalog.to_regclass('storage.buckets'), pg_catalog.to_regclass('storage.objects'), pg_catalog.to_regclass('storage.bucket_lifecycle_states')]::pg_catalog.oid[])
),
sp_idx as (
  select r.tabla, ic.relname::text indice, i.indexrelid, i.indclass::pg_catalog.oid[] clases, i.indcollation::pg_catalog.oid[] colaciones, ic.relam
    from sp_rel r join pg_catalog.pg_index i on i.indrelid operator(pg_catalog.=) r.oid join pg_catalog.pg_class ic on ic.oid operator(pg_catalog.=) i.indexrelid
),
sp_cl as (
  select x.tabla, x.indice, k.oc, o.opcfamily, pg_catalog.concat(o.opcnamespace::pg_catalog.regnamespace::text, '.', o.opcname) nombre
    from sp_idx x, pg_catalog.unnest(x.clases) k(oc) join pg_catalog.pg_opclass o on o.oid operator(pg_catalog.=) k.oc
),
sp_lc_acreditadas (seccion, objeto, detalle) as (values
  ('tabla'::text, 'storage.bucket_lifecycle_states'::text, 'dueño=supabase_storage_admin · rls=true · forzada=false'::text),
  ('columna', 'bucket_id', 'text not null'),
  ('columna', 'claim_id', 'uuid'),
  ('columna', 'claim_until', 'timestamp with time zone'),
  ('columna', 'continuation', 'jsonb'),
  ('columna', 'failure_count', 'integer not null · por defecto 0'),
  ('columna', 'generation', 'uuid'),
  ('columna', 'last_completed_at', 'timestamp with time zone'),
  ('columna', 'last_error', 'jsonb'),
  ('columna', 'last_result', 'jsonb'),
  ('columna', 'last_started_at', 'timestamp with time zone'),
  ('columna', 'last_success_at', 'timestamp with time zone'),
  ('columna', 'next_run_at', 'timestamp with time zone'),
  ('columna', 'updated_at', 'timestamp with time zone not null · por defecto now()'),
  ('restriccion', 'bucket_lifecycle_continuation_object_check', 'CHECK (((continuation IS NULL) OR (jsonb_typeof(continuation) = ''object''::text)))'),
  ('restriccion', 'bucket_lifecycle_failure_count_check', 'CHECK ((failure_count >= 0))'),
  ('restriccion', 'bucket_lifecycle_last_result_object_check', 'CHECK (((last_result IS NULL) OR (jsonb_typeof(last_result) = ''object''::text)))'),
  ('restriccion', 'bucket_lifecycle_recovery_due_check', 'CHECK (((next_run_at IS NOT NULL) OR (NOT jsonb_path_exists(COALESCE(continuation, ''{}''::jsonb), ''$."batch"."inFlight"''::jsonpath))))'),
  ('restriccion', 'bucket_lifecycle_states_bucket_id_fkey', 'FOREIGN KEY (bucket_id) REFERENCES storage.buckets(id) ON DELETE CASCADE'),
  ('restriccion', 'bucket_lifecycle_states_pkey', 'PRIMARY KEY (bucket_id)'),
  ('disparador interno', 'CREATE CONSTRAINT TRIGGER "RI_ConstraintTrigger_*" AFTER INSERT ON storage.bucket_lifecycle_states FROM storage.buckets NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION "RI_FKey_check_ins"()', 'CREATE CONSTRAINT TRIGGER "RI_ConstraintTrigger_*" AFTER INSERT ON storage.bucket_lifecycle_states FROM storage.buckets NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION "RI_FKey_check_ins"() · habilitado=O'),
  ('disparador interno', 'CREATE CONSTRAINT TRIGGER "RI_ConstraintTrigger_*" AFTER UPDATE ON storage.bucket_lifecycle_states FROM storage.buckets NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION "RI_FKey_check_upd"()', 'CREATE CONSTRAINT TRIGGER "RI_ConstraintTrigger_*" AFTER UPDATE ON storage.bucket_lifecycle_states FROM storage.buckets NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION "RI_FKey_check_upd"() · habilitado=O'),
  ('indice', 'bucket_lifecycle_states_pkey', 'CREATE UNIQUE INDEX bucket_lifecycle_states_pkey ON storage.bucket_lifecycle_states USING btree (bucket_id)')
),
sp_lc_filas (seccion, objeto, detalle) as (
  select 'tabla', 'storage.bucket_lifecycle_states', pg_catalog.concat('dueño=', pg_catalog.pg_get_userbyid(r.relowner), ' · rls=', r.relrowsecurity::text, ' · forzada=', r.relforcerowsecurity::text)
    from sp_rel r where r.tabla operator(pg_catalog.=) 'bucket_lifecycle_states'
  union all
  select 'columna', a.attname::text,
         pg_catalog.concat(pg_catalog.format_type(a.atttypid, a.atttypmod), case when a.attnotnull then ' not null' else '' end,
           case when d.adbin is null then '' else pg_catalog.concat(' · por defecto ', pg_catalog.pg_get_expr(d.adbin, d.adrelid)) end)
    from sp_rel r join pg_catalog.pg_attribute a on a.attrelid operator(pg_catalog.=) r.oid and a.attnum operator(pg_catalog.>) 0 and not a.attisdropped
         left join pg_catalog.pg_attrdef d on d.adrelid operator(pg_catalog.=) a.attrelid and d.adnum operator(pg_catalog.=) a.attnum
   where r.tabla operator(pg_catalog.=) 'bucket_lifecycle_states'
  union all
  select 'restriccion', k.conname::text, pg_catalog.pg_get_constraintdef(k.oid)
    from sp_rel r join pg_catalog.pg_constraint k on k.conrelid operator(pg_catalog.=) r.oid where r.tabla operator(pg_catalog.=) 'bucket_lifecycle_states'
  union all
  select case when t.tgisinternal then 'disparador interno' else 'disparador' end,
         pg_catalog.regexp_replace(pg_catalog.pg_get_triggerdef(t.oid), '"RI_ConstraintTrigger_[ac]_[0-9]+"', '"RI_ConstraintTrigger_*"'),
         pg_catalog.concat(pg_catalog.regexp_replace(pg_catalog.pg_get_triggerdef(t.oid), '"RI_ConstraintTrigger_[ac]_[0-9]+"', '"RI_ConstraintTrigger_*"'), ' · habilitado=', t.tgenabled::text)
    from sp_rel r join pg_catalog.pg_trigger t on t.tgrelid operator(pg_catalog.=) r.oid where r.tabla operator(pg_catalog.=) 'bucket_lifecycle_states'
  union all
  select 'regla', w.rulename::text, 'no se acredita ninguna'
    from sp_rel r join pg_catalog.pg_rewrite w on w.ev_class operator(pg_catalog.=) r.oid where r.tabla operator(pg_catalog.=) 'bucket_lifecycle_states'
  union all
  select 'politica', p.polname::text, 'no se acredita ninguna'
    from sp_rel r join pg_catalog.pg_policy p on p.polrelid operator(pg_catalog.=) r.oid where r.tabla operator(pg_catalog.=) 'bucket_lifecycle_states'
  union all
  select 'indice', x.indice, pg_catalog.pg_get_indexdef(x.indexrelid) from sp_idx x where x.tabla operator(pg_catalog.=) 'bucket_lifecycle_states'
),
sp_problemas (tabla, objeto, difiere) as (
  -- 1 los indices de las tres tablas: metodo, clases de operadores (y su familia), funciones de soporte, operadores y
  --   colaciones, del sistema
  select x.tabla, pg_catalog.concat('indice ', x.indice), pg_catalog.concat('metodo de acceso que no es del sistema: ', a.amname)
    from sp_idx x join pg_catalog.pg_am a on a.oid operator(pg_catalog.=) x.relam where x.relam operator(pg_catalog.>=) '16384'::pg_catalog.oid
  union all
  select c.tabla, pg_catalog.concat('indice ', c.indice), pg_catalog.concat('clase de operadores que no es del sistema: ', c.nombre)
    from sp_cl c where c.oc operator(pg_catalog.>=) '16384'::pg_catalog.oid or c.opcfamily operator(pg_catalog.>=) '16384'::pg_catalog.oid
  union all
  select c.tabla, pg_catalog.concat('indice ', c.indice), pg_catalog.concat('funcion de soporte que no es del sistema (', c.nombre, '): ', ap.amproc::pg_catalog.regprocedure::text)
    from sp_cl c join pg_catalog.pg_amproc ap on ap.amprocfamily operator(pg_catalog.=) c.opcfamily where ap.amproc::pg_catalog.oid operator(pg_catalog.>=) '16384'::pg_catalog.oid
  union all
  select c.tabla, pg_catalog.concat('indice ', c.indice), pg_catalog.concat('operador que no es del sistema (', c.nombre, '): ', o.oid::pg_catalog.regoperator::text)
    from sp_cl c join pg_catalog.pg_amop ao on ao.amopfamily operator(pg_catalog.=) c.opcfamily join pg_catalog.pg_operator o on o.oid operator(pg_catalog.=) ao.amopopr
   where o.oid operator(pg_catalog.>=) '16384'::pg_catalog.oid or o.oprcode::pg_catalog.oid operator(pg_catalog.>=) '16384'::pg_catalog.oid
  union all
  select x.tabla, pg_catalog.concat('indice ', x.indice), pg_catalog.concat('colacion que no es del sistema: ', co.collnamespace::pg_catalog.regnamespace::text, '.', co.collname)
    from sp_idx x, pg_catalog.unnest(x.colaciones) k(oc) join pg_catalog.pg_collation co on co.oid operator(pg_catalog.=) k.oc where k.oc operator(pg_catalog.>=) '16384'::pg_catalog.oid
  union all
  -- 2 la colacion de cada columna, por su identidad: pg_catalog."default" (oid 100) o ninguna
  select r.tabla, pg_catalog.concat('columna ', a.attname),
         pg_catalog.concat('colacion ', co.collnamespace::pg_catalog.regnamespace::text, '.', co.collname, ' (oid ', a.attcollation::text, ', proveedor ', co.collprovider::text,
                           ', determinista ', co.collisdeterministic::text, '): solo se acredita pg_catalog."default" (oid 100)')
    from sp_rel r join pg_catalog.pg_attribute a on a.attrelid operator(pg_catalog.=) r.oid and a.attnum operator(pg_catalog.>) 0 and not a.attisdropped
         join pg_catalog.pg_collation co on co.oid operator(pg_catalog.=) a.attcollation
   where a.attcollation operator(pg_catalog.<>) '100'::pg_catalog.oid
  union all
  select '-', 'colacion pg_catalog."default"', 'no es la del sistema (oid 100, pg_catalog, proveedor por defecto, determinista)'
   where not exists (select 1 from pg_catalog.pg_collation co where co.oid operator(pg_catalog.=) '100'::pg_catalog.oid and co.collnamespace operator(pg_catalog.=) 'pg_catalog'::pg_catalog.regnamespace::pg_catalog.oid
                      and co.collname operator(pg_catalog.=) 'default' and co.collprovider operator(pg_catalog.=) 'd' and co.collisdeterministic)
  union all
  -- 3 storage.bucket_lifecycle_states: la lista exacta de la s14e, en las dos direcciones
  select 'bucket_lifecycle_states', pg_catalog.concat(f.seccion, ' ', f.objeto), pg_catalog.concat('no esta en lo medido (s14e del 12-nov): ', pg_catalog.left(f.detalle, 200))
    from sp_lc_filas f where not exists (select 1 from sp_lc_acreditadas a where a.seccion operator(pg_catalog.=) f.seccion and a.objeto operator(pg_catalog.=) f.objeto and a.detalle operator(pg_catalog.=) f.detalle)
  union all
  select 'bucket_lifecycle_states', pg_catalog.concat(a.seccion, ' ', a.objeto), pg_catalog.concat('falta o es distinta; la s14e del 12-nov midio: ', pg_catalog.left(a.detalle, 200))
    from sp_lc_acreditadas a where not exists (select 1 from sp_lc_filas f where a.seccion operator(pg_catalog.=) f.seccion and a.objeto operator(pg_catalog.=) f.objeto and a.detalle operator(pg_catalog.=) f.detalle)
  union all
  -- 4 lo que sus restricciones, DEFAULT e indices llaman (pg_depend): nada que no sea del sistema
  select 'bucket_lifecycle_states', pg_catalog.concat('depende de ', d.refclassid::pg_catalog.regclass::text, ' ', d.refobjid::text),
         pg_catalog.concat('una funcion u operador que no es del sistema: ',
           case when d.refclassid operator(pg_catalog.=) 'pg_catalog.pg_proc'::pg_catalog.regclass::pg_catalog.oid then d.refobjid::pg_catalog.regprocedure::text else d.refobjid::pg_catalog.regoperator::text end)
    from sp_rel r join pg_catalog.pg_depend d
         on (d.classid operator(pg_catalog.=) 'pg_catalog.pg_constraint'::pg_catalog.regclass::pg_catalog.oid and d.objid operator(pg_catalog.=) any (array(select k.oid from pg_catalog.pg_constraint k where k.conrelid operator(pg_catalog.=) r.oid)))
         or (d.classid operator(pg_catalog.=) 'pg_catalog.pg_attrdef'::pg_catalog.regclass::pg_catalog.oid and d.objid operator(pg_catalog.=) any (array(select ad.oid from pg_catalog.pg_attrdef ad where ad.adrelid operator(pg_catalog.=) r.oid)))
         or (d.classid operator(pg_catalog.=) 'pg_catalog.pg_class'::pg_catalog.regclass::pg_catalog.oid and d.objid operator(pg_catalog.=) any (array(select i.indexrelid from pg_catalog.pg_index i where i.indrelid operator(pg_catalog.=) r.oid)))
   where r.tabla operator(pg_catalog.=) 'bucket_lifecycle_states'
     and d.refclassid operator(pg_catalog.=) any (array['pg_catalog.pg_proc'::pg_catalog.regclass, 'pg_catalog.pg_operator'::pg_catalog.regclass]::pg_catalog.oid[]) and d.refobjid operator(pg_catalog.>=) '16384'::pg_catalog.oid
  union all
  -- 5 (revisor r4q, R4Q-01) las ESTADISTICAS EXTENDIDAS de las tres tablas: el planificador pliega sus expresiones (y
  --   ejecuta sus funciones) en cualquier consulta sobre la tabla, sin ANALYZE. Lo acreditado: NINGUNA
  select r.tabla, pg_catalog.concat('estadistica ', s.stxnamespace::pg_catalog.regnamespace::text, '.', s.stxname),
         pg_catalog.concat('no se acredita ninguna: ', pg_catalog.pg_get_statisticsobjdef(s.oid))
    from sp_rel r join pg_catalog.pg_statistic_ext s on s.stxrelid operator(pg_catalog.=) r.oid
  union all
  -- 6 (R4Q-01, red general) lo que depende de una de las tres tablas (restricciones, DEFAULT, indices y estadisticas) y
  --   llama a una funcion u operador que no es del sistema, por pg_depend
  select r.tabla, pg_catalog.concat('depende de la tabla: ', pg_catalog.pg_describe_object(d1.classid, d1.objid, 0)),
         pg_catalog.concat('llama a ', pg_catalog.pg_describe_object(d2.refclassid, d2.refobjid, 0), ', que no es del sistema')
    from sp_rel r join pg_catalog.pg_depend d1 on d1.refclassid operator(pg_catalog.=) 'pg_catalog.pg_class'::pg_catalog.regclass::pg_catalog.oid and d1.refobjid operator(pg_catalog.=) r.oid
         join pg_catalog.pg_depend d2 on d2.classid operator(pg_catalog.=) d1.classid and d2.objid operator(pg_catalog.=) d1.objid
   where d1.classid operator(pg_catalog.=) any (array['pg_catalog.pg_constraint'::pg_catalog.regclass, 'pg_catalog.pg_attrdef'::pg_catalog.regclass, 'pg_catalog.pg_class'::pg_catalog.regclass, 'pg_catalog.pg_statistic_ext'::pg_catalog.regclass]::pg_catalog.oid[])
     and d2.refclassid operator(pg_catalog.=) any (array['pg_catalog.pg_proc'::pg_catalog.regclass, 'pg_catalog.pg_operator'::pg_catalog.regclass]::pg_catalog.oid[]) and d2.refobjid operator(pg_catalog.>=) '16384'::pg_catalog.oid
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
         'public=' || b.public::text || ' · file_size_limit=' || coalesce(b.file_size_limit::text, '-') || ' · allowed_mime_types=' || coalesce(b.allowed_mime_types::text, '-')
         || ' · objetos=' || (select count(*) from storage.objects x where x.bucket_id = b.id)::text
         || ' · bytes=' || (select coalesce(sum((x.metadata ->> 'size')::bigint), 0) from storage.objects x where x.bucket_id = b.id)::text detalle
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
              else (select 'rls=' || c.relrowsecurity::text || ' · politicas=' || (select count(*) from pg_catalog.pg_policy p where p.polrelid = c.oid)::text
                           || ' · disparadores=' || (select count(*) from pg_catalog.pg_trigger g where g.tgrelid = c.oid and not g.tgisinternal)::text
                           || ' · reglas=' || (select count(*) from pg_catalog.pg_rewrite w where w.ev_class = c.oid)::text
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
  select 2, 1, 'rls', 'storage.objects', 'rls=' || c.relrowsecurity::text from pg_catalog.pg_class c where c.oid = pg_catalog.to_regclass('storage.objects')
  union all
  -- CTO 13-nov (orden 1-251, ronda 2 del revisor): la ESTRUCTURA de las dos tablas (la misma expresion que mercado-001):
  -- tabla normal, no particion, metodo heap y sin herencia; si no, PARAR
  select 2, 1, 'estructura', 'storage.' || e.tabla,
         case when e.problema operator(pg_catalog.=) '' then 'tabla normal: relkind r, no particion, metodo heap, sin pg_inherits · acreditada (CTO 13-nov)'
              else 'NO ACREDITADA: ' || e.problema || ': mercado-001 abortaria; PARAR' end
    from (select c.relname::text tabla,
           pg_catalog.concat_ws(', ',
             case when c.relkind operator(pg_catalog.<>) 'r' then pg_catalog.concat('relkind=', c.relkind::text) end,
             case when c.relispartition then 'es una particion de otra tabla' end,
             case when c.relam is distinct from (select a.oid from pg_catalog.pg_am a where a.amname operator(pg_catalog.=) 'heap') then pg_catalog.concat('metodo de acceso=', coalesce((select a.amname::text from pg_catalog.pg_am a where a.oid operator(pg_catalog.=) c.relam), '-')) end,
             case when exists (select 1 from pg_catalog.pg_inherits i where i.inhrelid operator(pg_catalog.=) c.oid) then pg_catalog.concat('hereda de ', (select pg_catalog.string_agg(i.inhparent::pg_catalog.regclass::text, ', ') from pg_catalog.pg_inherits i where i.inhrelid operator(pg_catalog.=) c.oid), ' (pg_inherits)') end,
             case when exists (select 1 from pg_catalog.pg_inherits i where i.inhparent operator(pg_catalog.=) c.oid) then pg_catalog.concat('heredan de ella: ', (select pg_catalog.string_agg(i.inhrelid::pg_catalog.regclass::text, ', ') from pg_catalog.pg_inherits i where i.inhparent operator(pg_catalog.=) c.oid), ' (pg_inherits)') end) problema
      from pg_catalog.pg_class c where c.oid operator(pg_catalog.=) any (array[pg_catalog.to_regclass('storage.buckets'), pg_catalog.to_regclass('storage.objects'), pg_catalog.to_regclass('storage.bucket_lifecycle_states')]::pg_catalog.oid[])) e
  union all
  -- y la RLS de storage.buckets con sus politicas (informacion: mercado-001 exige superusuario o BYPASSRLS antes del INSERT,
  -- asi que no se evaluan; quien corre esta consulta, tambien)
  select 2, 1, 'rls', 'storage.buckets', pg_catalog.concat('rls=', c.relrowsecurity::text, ' · forzada=', c.relforcerowsecurity::text,
         ' · politicas=', (select pg_catalog.count(*) from pg_catalog.pg_policy p where p.polrelid operator(pg_catalog.=) c.oid)::text)
    from pg_catalog.pg_class c where c.oid operator(pg_catalog.=) pg_catalog.to_regclass('storage.buckets')
  union all
  select 2, 1, 'politica-buckets', p.polname::text,
         pg_catalog.concat(case p.polcmd when 'r' then 'SELECT' when 'a' then 'INSERT' when 'w' then 'UPDATE' when 'd' then 'DELETE' else 'ALL' end,
           ' · ', case when p.polpermissive then 'PERMISSIVE' else 'RESTRICTIVE' end,
           ' · roles=', case when p.polroles operator(pg_catalog.=) '{0}'::pg_catalog.oid[] then '{public}' else (select pg_catalog.concat('{', pg_catalog.string_agg(r.rolname::text, ',' order by r.rolname), '}') from pg_catalog.pg_roles r where r.oid operator(pg_catalog.=) any (p.polroles)) end,
           ' · USING ', coalesce(pg_catalog.pg_get_expr(p.polqual, p.polrelid), '-'), ' · WITH CHECK ', coalesce(pg_catalog.pg_get_expr(p.polwithcheck, p.polrelid), '-'))
    from pg_catalog.pg_policy p where p.polrelid operator(pg_catalog.=) pg_catalog.to_regclass('storage.buckets')
  union all
  -- CTO 13-nov (ronda 4 del revisor): el privilegio que pide el LOCK … IN SHARE UPDATE EXCLUSIVE MODE de mercado-001 en
  -- cada tabla (UPDATE, DELETE, TRUNCATE o MAINTAIN; MAINTAIN solo existe desde PostgreSQL 17). Sin ninguno: PARAR
  select 2, 1, 'privilegio', pg_catalog.concat('storage.', x.t),
         pg_catalog.concat('UPDATE=', x.u::text, ' · DELETE=', x.d::text, ' · TRUNCATE=', x.tr::text, ' · MAINTAIN=', coalesce(x.m::text, '(no existe en esta version)'),
           case when x.u or x.d or x.tr or coalesce(x.m, false) then ' · el LOCK de mercado-001 se puede tomar'
                else ' · NINGUNO: el LOCK de mercado-001 no se podra tomar: PARAR' end)
    from (select y.t, pg_catalog.has_table_privilege(current_user, y.r, 'UPDATE') u, pg_catalog.has_table_privilege(current_user, y.r, 'DELETE') d,
                 pg_catalog.has_table_privilege(current_user, y.r, 'TRUNCATE') tr,
                 case when pg_catalog.current_setting('server_version_num')::int operator(pg_catalog.>=) 170000 then pg_catalog.has_table_privilege(current_user, y.r, 'MAINTAIN') end m
            from (values ('buckets', pg_catalog.to_regclass('storage.buckets')), ('objects', pg_catalog.to_regclass('storage.objects'))) y(t, r)
           where y.r is not null) x
  union all
  -- CTO 14-nov (orden 1-257): y storage.bucket_lifecycle_states, que mercado-001 bloquea en ACCESS SHARE (pide SELECT)
  select 2, 1, 'privilegio', 'storage.bucket_lifecycle_states',
         pg_catalog.concat('SELECT=', pg_catalog.has_table_privilege(current_user, c.oid, 'SELECT')::text,
           case when pg_catalog.has_table_privilege(current_user, c.oid, 'SELECT') then ' · el LOCK de mercado-001 (ACCESS SHARE) se puede tomar'
                else ' · NINGUNO: el LOCK de mercado-001 (ACCESS SHARE) no se podra tomar: PARAR' end)
    from pg_catalog.pg_class c where c.oid operator(pg_catalog.=) pg_catalog.to_regclass('storage.bucket_lifecycle_states')
  union all
  select 2, 1, 'quien', current_user::text,
         case when coalesce((select r.rolsuper or r.rolbypassrls from pg_catalog.pg_roles r where r.rolname operator(pg_catalog.=) current_user), false) then 'superusuario o BYPASSRLS: mercado-001 lo exige (y no evalua las politicas de storage.buckets)'
              else 'ni superusuario ni BYPASSRLS: mercado-001 abortaria (lo exige antes del INSERT)' end
  union all
  select 2, 1, 'contexto', 'lista blanca', case when c.problemas = '' then 'acreditada: search_path empieza por pg_catalog; no existe ningun operador = de otro esquema que acepte texto (los de esta consulta resuelven en pg_catalog: search_path fijado); texteq; bucket_id text con la colacion por defecto'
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
         'storage.objects: ' || (select count(*) from internos where tabla = 'objects')::text || ' · storage.buckets: ' || (select count(*) from internos where tabla = 'buckets')::text
         || ' · acreditados: ' || (select count(*) from internos_veredicto where acreditado)::text || ' de ' || (select count(*) from internos_acreditados)::text
         || case when exists (select 1 from internos_veredicto where not acreditado) or exists (select 1 from internos_cuenta where n <> 1)
                 then ': NO ACREDITADOS (lista exacta de la s14e del 16-oct y la s14 del 12-nov); PARAR' else ': la lista exacta (s14e del 16-oct; CTO 12-nov, s14 y s14e del 12-nov)' end
  union all
  select 2, 2, 'disparador', '(reglas)',
         (select count(*) from reglas)::text || ' reglas (pg_rewrite) en storage.objects y storage.buckets'
         || case when exists (select 1 from reglas) then ': NO ACREDITADAS (lo acreditado es ninguna); PARAR' else ': ninguna, como lo acreditado (CTO 16-oct)' end
  union all
  -- CTO 14-nov (orden 1-257): la SUPERFICIE (clases de operadores, colaciones y storage.bucket_lifecycle_states)
  select 2, 5, 'superficie', 'storage.' || p.tabla || ' · ' || p.objeto, 'NO ACREDITADA (difiere: ' || p.difiere || ')' from sp_problemas p
  union all
  select 2, 6, 'superficie', '(resumen)',
         pg_catalog.concat((select pg_catalog.count(*) from sp_problemas)::text, ' problemas · clases de operadores, sus funciones y operadores, colaciones y estadisticas de storage.buckets, storage.objects y storage.bucket_lifecycle_states, del sistema; colacion de las columnas, pg_catalog."default"; storage.bucket_lifecycle_states, ', (select pg_catalog.count(*) from sp_lc_filas)::text, ' piezas, ', (select pg_catalog.count(*) from sp_lc_acreditadas)::text, ' en la lista (s14e)')
         || case when exists (select 1 from sp_problemas) then ': NO ACREDITADA; PARAR' else ': acreditada (CTO 14-nov)' end
  union all
  -- CTO 13-nov (orden 1-251): las expresiones (CHECK, DEFAULT, generadas, indices, tipos, dominios y lo que llaman) por
  -- lista exacta de la s14h del 13-nov: cada diferencia, y el resumen
  select 2, 5, 'expresion', x.seccion || ' · ' || x.objeto, 'NO ACREDITADA (difiere: ' || x.difiere || ')' from xp_diferencias x
  union all
  select 2, 6, 'expresion', '(resumen)',
         pg_catalog.concat((select pg_catalog.count(*) from xp_filas)::text, ' piezas medidas (tablas, columnas, restricciones, indices, tipos, dominios y lo que llaman) · en la lista: ',
           (select pg_catalog.count(*) from xp_acreditadas)::text, ' · diferencias: ', (select pg_catalog.count(*) from xp_diferencias)::text)
         || case when exists (select 1 from xp_diferencias) then ': NO ACREDITADAS (lista exacta de la s14h del 13-nov); PARAR' else ': la lista exacta de la s14h (CTO 13-nov)' end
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
         'storage.objects: ' || (count(*) filter (where v.tgrelid = pg_catalog.to_regclass('storage.objects')))::text
         || ' (' || (count(*) filter (where v.tgrelid = pg_catalog.to_regclass('storage.objects') and v.tgtype & 1 = 0))::text || ' por sentencia)'
         || ' · storage.buckets: ' || (count(*) filter (where v.tgrelid = pg_catalog.to_regclass('storage.buckets')))::text
         || ' · sin acreditar: ' || (count(*) filter (where not v.acreditado) + (select count(*) from faltan) + (select count(*) from otros))::text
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
  select 4, 1, 'mercado', split_part(m.name, '/', 2), 'trozos=' || (count(*) filter (where m.name ~ '\.bin\.br$'))::text || ' · bytes=' || (sum(m.bytes) filter (where m.name ~ '\.bin\.br$'))::text
         || ' · manifiestos=' || (count(*) filter (where m.name ~ '/manifiestos/'))::text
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
) x where (select g.ok from guarda g) order by o, objeto collate "C", s, detalle;
rollback;
