-- ============================================================================
-- mercado-001-bucket — el bucket PRIVADO «mercado» del mercado v1 (etapa 2)
--
-- POR QUE EXISTE. Diseño revisiones/2026-10-12-diseno-sim-004-y-motor-v1.md,
-- p.7 y p.8 (CTO 13-oct): los trozos, los manifiestos y el puntero del mercado
-- v1 viven en un bucket privado propio, «mercado», con el prefijo v1/. Los
-- escribe y lee solo service_role (publicador, verificador y, en la etapa 3,
-- los endpoints), que no pasa por la RLS.
--
-- QUE HACE: una fila en storage.buckets: id = name = 'mercado', public =
-- false, file_size_limit = 5 MB (5.242.880 bytes), allowed_mime_types NULL.
-- NADA MAS: ni politicas sobre storage.objects ni grants (sin el si explicito
-- del CTO).
--
-- GUARDAS (aborta sin tocar nada, con «mercado-001:» en el error):
--   · storage.buckets o storage.objects no existen;
--   · ESTRUCTURA y BYPASSRLS (CTO 13-nov, ronda 2 del revisor): antes de nada,
--     storage.buckets y storage.objects tienen que ser tablas normales
--     (relkind r, no particion, metodo heap, sin pg_inherits en ningun
--     sentido), y quien ejecuta, superusuario o BYPASSRLS (si no, el INSERT
--     evaluaria las politicas RLS de storage.buckets);
--   · la RLS de storage.objects esta apagada (sin ella, un bucket privado se
--     lee por la API con cualquier JWT);
--   · CONTEXTO (Astra E2R2-01, CTO 14-oct): lo primero, el search_path de la
--     transaccion queda en «pg_catalog, pg_temp» (para que pg_get_expr califique
--     cualquier operador ajeno) y lock_timeout en 5 s. Aborta si existe algun
--     operador «=» fuera de pg_catalog que acepte text, varchar, bpchar, name,
--     unknown, un dominio sobre ellos o un pseudotipo, si pg_catalog.=(text,text)
--     no es texteq, o si bucket_id no es text con la colacion por defecto
--     (determinista). Falla cerrado: lo que no se puede acreditar, aborta;
--   · CAPA 1, LISTA BLANCA (Astra E2-01, CTO 14-oct; falla cerrada): cada
--     politica de storage.objects tiene que ser RECONOCIDA. Lo es solo si
--     cada expresion suya (USING y WITH CHECK) es, tal como la escribe
--     PostgreSQL (pg_policies), o bien exactamente
--         (bucket_id = '<b>'::text)
--     o bien una conjuncion de nivel superior ((A) AND (B) [AND ...]) en la
--     que alguno de los terminos es exactamente esa comparacion; '<b>' es un
--     literal sin comillas dentro y distinto de 'mercado', y la expresion no
--     nombra 'mercado' en ningun sitio. Ademas, la expresion que el comando
--     exige tiene que existir (USING en SELECT, UPDATE, DELETE y ALL; WITH
--     CHECK en INSERT). Todo lo demas —IS FALSE, CASE, OR, NOT, funciones o
--     subconsultas alrededor de la comparacion, la comparacion al reves,
--     ANY, COLLATE, una conjuncion anidada, una politica sin expresion,
--     tambien las RESTRICTIVE— es NO RECONOCIDA y aborta. Y el ARBOL de cada
--     expresion (pg_policy) tiene que tener solo operadores de pg_catalog, con
--     texteq entre ellos (E2R2-01). El clasificador es el mismo texto que en
--     s14 (pruebas/mercado-001-bucket.mjs comprueba que es identico);
--   · PRECONDICION DE LA SONDA (Astra E2R2-02, CTO 14-oct): si alguna politica
--     UPDATE, DELETE o ALL de storage.objects, de CUALQUIER bucket, se aplica a
--     anon, authenticated o public (directamente o por pertenencia), aborta con
--     la lista: no se ejecuta nada sobre filas de otros buckets; decide el CTO;
--   · ya existe un bucket con id o nombre «mercado» y OTRA forma (publico,
--     otro limite, tipos MIME, o id y nombre distintos);
--   · CAPA 2, SONDA (CTO 14-oct): con el bucket ya insertado y dentro de la
--     misma transaccion, un objeto CENTINELA inventado en «mercado»; como anon
--     y como authenticated (SET LOCAL ROLE, con request.jwt.claims de un sub
--     aleatorio, dueño del centinela), un SELECT de ese objeto y un UPDATE y
--     un DELETE SOLO DEL CENTINELA (WHERE por su id; E2R2-02: la precondicion
--     ya garantiza que no hay politicas de escritura para esos roles), cada
--     uno en su subtransaccion deshecha; si el centinela fue leido,
--     marcado o borrado, aborta. Si alguno falla por algo que no sea la falta de
--     permiso sobre storage.objects o el esquema storage, aborta tambien
--     («sonda no concluyente»: p. ej. un disparador). El centinela se deshace
--     siempre (ROLLBACK de su subtransaccion) y se comprueba que no queda y
--     que el rol vuelve a ser el de antes. No crea politicas ni grants.
--     protect_delete (Astra/CTO 14-oct, s14b de produccion): Supabase tiene en
--     storage.objects el disparador protect_objects_delete (BEFORE DELETE, por
--     sentencia, storage.protect_delete), que lanza 42501 «Direct deletion from
--     storage tables is not allowed» ANTES de la RLS salvo que el ajuste
--     storage.allow_delete_query valga 'true'. Sin mas, el DELETE de la sonda
--     fallaria siempre por el disparador y no probaria la RLS. Por eso: la
--     sonda EXIGE que protect_objects_delete exista con esa forma y este
--     habilitado (si no, aborta: no seria el Storage medido); el ajuste ya
--     'true' al empezar tambien aborta (protect_delete estaria apagado para
--     todos); SOLO para la sentencia DELETE del centinela, y dentro de su
--     subtransaccion, la sonda pone storage.allow_delete_query = 'true' (local
--     a la transaccion, como hace la API de Storage) y lo repone justo despues;
--     la subtransaccion se deshace igual, y al acabar se comprueba que el
--     ajuste no ha quedado en 'true'. Un 42501 con el mensaje de protect_delete
--     NUNCA cuenta como «la RLS bloquea»: es «sonda no concluyente». Antes de
--     la sonda, la funcion del disparador tiene que tener el md5 COMPLETO
--     acreditado (s14b); si no, «protect_delete ha cambiado: re-acreditar».
--     Despues, la prueba FUNCIONAL (CTO): un DELETE directo de una fila que no
--     existe tiene que fallar con el error de protect_delete; si no, aborta. El
--     informe lo dice en la fila «protect_delete». (En PostgreSQL el ajuste, ya
--     fijado en la sesion, vuelve a '' y no a NULL: por eso la prueba es
--     funcional y no del valor.)
--   · E2R7-01 (Astra r7, CTO 15-oct): ANTES de insertar el bucket (su INSERT
--     dispara los de storage.buckets) y antes de la sonda, cada disparador de
--     la lista acreditada (los dos de storage.objects y los nueve de
--     storage.buckets: cinco del 14-oct y cuatro del 12-nov) tiene que
--     coincidir en TODO con su ficha: definicion,
--     habilitado 'O', md5 completo y el contexto de la funcion a la que apunta
--     (lenguaje, SECURITY INVOKER, dueño, proconfig completo con su
--     search_path, volatilidad y firma). Si no, aborta: «disparadores de
--     storage NO ACREDITADOS: <cual> (difiere: <que>)». El bloque «acreditados»
--     es el mismo texto que en s14 (la prueba lo compara byte a byte). Un
--     disparador que NO esta en la lista tambien aborta (CTO 15-oct: fallar
--     cerrado, igual que s14 manda PARAR): «(difiere: no esta en la lista
--     acreditada)».
--   · POSTCONDICION (CTO 15-oct, con la s14d): type y versioning_status tienen
--     valor por defecto ('STANDARD' y 'DISABLED'), asi que el INSERT no los
--     fija; despues del INSERT, y tambien si el bucket ya existia (CTO
--     15-oct: la reejecucion), se lee la fila y tiene que tener
--     type = 'STANDARD', versioning_status = 'DISABLED' y las dos columnas de
--     ciclo de vida a NULL. Si no: «el bucket mercado no es el esperado (…)» y
--     aborta todo. s14 acredita esos dos valores por defecto y el enum.
--   · PRESENCIA EXACTA (CTO 15-oct, tras Astra r8): uno de los once de la
--     lista que falte tambien aborta, «(difiere: falta)».
--   · REGLAS (CTO 16-oct): una regla (pg_rewrite) en storage.objects o
--     storage.buckets tambien aborta, antes del INSERT: lo acreditado es
--     ninguna, «regla <nombre> (difiere: regla <evento>: no se acredita
--     ninguna)». Es el mismo bloque que s14 (CTE «reglas» y «otros»).
--   · INTERNOS (E2R8-01, CTO 16-oct, con la s14e de produccion): los
--     disparadores internos de las dos tablas tienen que ser EXACTAMENTE los
--     diez RI_FKey_* de las cuatro FK a storage.buckets(id) (funcion, tabla,
--     restriccion, tabla relacionada, momento, habilitado 'O'; la cuarta, la de
--     storage.bucket_lifecycle_states, ON DELETE CASCADE: CTO 12-nov). Uno de mas o
--     uno de menos aborta antes del INSERT: «interno <funcion> · <restriccion>
--     (difiere: …)». El mismo bloque que s14.
--   · STORAGE DEL 12-NOV (CTO, orden 1-248; s14, s14b, s14c y s14e de la Fase
--     0): Supabase añadio el ciclo de vida de los buckets. Acreditados para
--     el bucket mercado (INSERT con el ciclo de vida NULL y versioning
--     DISABLED): wake_lifecycle_on_policy_write (AFTER INSERT; con el ciclo de
--     vida NULL, wake_lifecycle_state devuelve NEW sin llamar a
--     reconcile_lifecycle_state), enforce_versioning_status_transition y
--     wake_lifecycle_on_versioning_enable (solo UPDATE de versioning_status),
--     protect_active_lifecycle_states (BEFORE DELETE: solo bloquea si hay
--     filas activas en storage.bucket_lifecycle_states), el cuerpo nuevo de
--     enforce_bucket_lifecycle_service_role (solo UPDATE del ciclo de vida) y
--     la FK de storage.bucket_lifecycle_states (ON DELETE CASCADE). Y (orden
--     1-249) FIJADA storage.reconcile_lifecycle_state (la llama
--     wake_lifecycle_state por su nombre) con su ficha de la s14e, ACL
--     incluida: si falta, difiere, o un disparador llama por su nombre a otra
--     funcion de storage sin fijar, aborta antes del INSERT. Ninguna
--     funcion de storage nombra pg_net, http ni dblink (s14e).
--   · CICLO DE VIDA (CTO 12-nov, condicion 1 de la orden 1-248): DESPUES del
--     INSERT (y tambien si el bucket ya existia), storage.bucket_lifecycle_states
--     tiene que tener 0 filas del bucket mercado; si no, aborta: «el INSERT
--     del bucket ha dejado N filas de mercado …». Para que ese 0 valga, antes
--     de contar: la tabla existe y quien ejecuta puede leerla (SELECT); que
--     no le filtre la RLS (superusuario o BYPASSRLS, como el postgres de s06)
--     se exige al principio. Si no, aborta: no se puede comprobar. La VUELTA ATRAS (condicion 2) no
--     esta aqui: mercado-001 no tiene vuelta atras en SQL (se deja inerte).
--   · SUPERFICIE (CTO 14-nov, orden 1-257; Astra CORTESTOR1-01 y -02): en
--     storage.buckets, storage.objects y storage.bucket_lifecycle_states, los
--     metodos, clases de operadores (y sus funciones de soporte y operadores) y
--     colaciones de sus indices, del sistema (oid < 16384); la colacion de cada
--     columna, por su identidad, pg_catalog."default" (oid 100); y de
--     bucket_lifecycle_states la lista exacta de la s14e (dueño, RLS, columnas
--     con DEFAULT, restricciones, sus dos disparadores internos, su indice) sin
--     disparadores propios, reglas, politicas ni dependencias de funciones u
--     operadores que no sean del sistema. Si no: «superficie de storage NO
--     ACREDITADA …», antes del INSERT. Revisor r4q (R4Q-01): tambien sus
--     ESTADISTICAS EXTENDIDAS (lo acreditado: ninguna) y, por pg_depend, nada
--     de lo que depende de las tres tablas puede llamar a una funcion u
--     operador que no sea del sistema. El recuento de la condicion 1 no usa
--     indices, pero al planificarlo PostgreSQL evalua las expresiones de los
--     indices y estadisticas de la tabla. bucket_lifecycle_states entra en la
--     ESTRUCTURA y en el LOCK, solo en ACCESS SHARE (postgres solo tiene SELECT
--     en ella), que NO frena un CREATE INDEX o CREATE STATISTICS de su dueño:
--     por eso (R4Q-03) la huella de su superficie se vuelve a tomar despues del
--     recuento y, si cambio, aborta. LIMITE: lo que esa pieza nueva ejecutara
--     al planificar el recuento corrio una vez, en esta transaccion, que se
--     deshace (lo no transaccional, como un nextval, no). Y NO cubre lo que un
--     DELETE del bucket comprobaria en storage.s3_multipart_uploads(_parts).
--   · EXPRESIONES (CTO 13-nov, orden 1-251; hallazgo del revisor interno del
--     r4p): CHECK, DEFAULT, columnas generadas, indices de expresion o de
--     predicado, tipos y dominios de storage.buckets y storage.objects, y lo
--     que llaman (pg_depend), por LISTA EXACTA de la s14h del 13-nov; una
--     pieza de mas, de menos o distinta, o una funcion que no sea del sistema
--     llamada por una expresion, aborta antes del INSERT: «expresiones de
--     storage NO ACREDITADAS …». Despues de las guardas del tipo y del enum.
--   · ENUM (E2R8-02, CTO 15-oct): antes del INSERT, el array EXACTO de
--     etiquetas de storage.buckettype en el orden de enumsortorder tiene que
--     ser {STANDARD,ANALYTICS,VECTOR} (s14d); si no, aborta: «el enum
--     storage.buckettype no es el acreditado: …». La misma expresion que s14.
--     LO QUE EL ROLLBACK NO DESHACE (E2R2-02): el INSERT del centinela y las
--     ordenes de la sonda disparan los disparadores de storage.objects (por
--     fila, los del centinela; por sentencia, todos los de UPDATE y DELETE);
--     lo transaccional se deshace, pero no lo que no lo es (una secuencia que
--     avanza, una llamada fuera de la base). Por eso s14 los enseña antes y el
--     runbook para si hay alguno que no sea de Supabase Storage.
-- IDEMPOTENTE: si ya existe con esta misma forma, no lo toca, lo dice y
-- vuelve a pasar las dos capas.
--
-- COMO SE APLICA: entera, en el editor SQL de Supabase (como postgres): dos
-- SET LOCAL (statement_timeout 30 s y lock_timeout 5 s: valen si el editor lo
-- ejecuta todo en una transaccion, que es lo que hace con un texto de varias
-- ordenes; en psql sin BEGIN avisan y no hacen nada), un DO (atomico: o todo o
-- nada; fija dentro lock_timeout, que si vale ahi) y una SELECT de informe que
-- acaba en «FIN | mercado-001 aplicada» y dice los limites que vio. Ensayada en PostgreSQL 17 local
-- (pruebas/mercado-001-bucket.mjs), como superusuario y como un postgres no
-- superusuario con bypassrls (s06), con cada guarda en rojo. Antes y despues:
-- la consulta s14 (solo lectura), que enseña el texto de cada politica.
-- BLOQUEO (CTO 13-nov, ronda 3 del revisor y orden 1-255): lo primero del DO,
-- tras fijar lock_timeout (5 s), es LOCK TABLE storage.buckets,
-- storage.objects IN SHARE UPDATE EXCLUSIVE MODE hasta el final de la
-- transaccion. POR QUE ESE MODO (el mas bajo que choca con todo lo que cambia
-- lo acreditado; tabla de conflictos de PostgreSQL 17):
--   orden que cambia lo acreditado          bloqueo que pide   ¿choca con SUE?
--   ALTER TABLE ADD CONSTRAINT (CHECK…),
--     ADD/ALTER COLUMN, SET/DROP DEFAULT,
--     OWNER, ENABLE/FORCE RLS               ACCESS EXCLUSIVE   si
--   ATTACH PARTITION (la tabla enganchada)  ACCESS EXCLUSIVE   si
--   CREATE POLICY / ALTER POLICY, CREATE RULE ACCESS EXCLUSIVE si
--   ALTER TABLE ADD FOREIGN KEY             SHARE ROW EXCLUSIVE si
--   CREATE TRIGGER, ENABLE/DISABLE TRIGGER  SHARE ROW EXCLUSIVE si
--   CREATE INDEX                            SHARE              si
--   CREATE INDEX CONCURRENTLY, INHERIT /
--     CREATE TABLE … INHERITS (en el padre),
--     ATTACH PARTITION (en el padre),
--     VALIDATE CONSTRAINT                   SHARE UPDATE EXCLUSIVE si
--   INSERT / UPDATE / DELETE (subidas)      ROW EXCLUSIVE      NO
--   SELECT                                  ACCESS SHARE       NO
-- SHARE UPDATE EXCLUSIVE choca consigo mismo y con SHARE, SHARE ROW
-- EXCLUSIVE, EXCLUSIVE y ACCESS EXCLUSIVE; uno mas bajo (ROW EXCLUSIVE o
-- ROW SHARE) dejaria pasar CREATE INDEX CONCURRENTLY o el INHERIT.
-- QUE ESPERA MIENTRAS TANTO (mercado-001 dura en local menos de un segundo
-- desde el LOCK hasta el COMMIT; ver pruebas/mercado-001-bucket.mjs, 21):
-- solo los cambios de esquema de esas dos tablas, CREATE INDEX y VACUUM o
-- ANALYZE manuales (el autovacuum se cancela solo y vuelve luego). Las
-- SUBIDAS y BORRADOS de Storage (imagenes del Hub o del Macro, el mercado,
-- forex-data) NO esperan: un INSERT, UPDATE o DELETE no choca con ese modo.
-- Lo que el bloqueo NO cubre (no toca la tabla): un CREATE OR REPLACE de una
-- funcion acreditada o un cambio de un tipo; los ve el md5 y la ficha, en el
-- momento en que se comprueban. Si en 5 s no consigue el bloqueo, aborta sin
-- crear nada: «Storage ocupado: repite en un minuto». NO comprobado en local:
-- que postgres de Supabase tenga en las dos tablas el privilegio que LOCK pide
-- para ese modo (UPDATE, DELETE, TRUNCATE o MAINTAIN); si no, aborta igual.
-- NO comprobado en local: si el editor de Supabase deja a postgres insertar en
-- storage.buckets y storage.objects y hacer SET LOCAL ROLE anon/authenticated
-- (en otras migraciones lo hizo: sql/ del simulador, k.4). Los disparadores de
-- storage.objects de produccion se midieron con s14b (14-oct) y el ensayo usa
-- sus cuerpos byte a byte (pruebas/storage-supabase.mjs); los de
-- storage.buckets, que dispara el INSERT del bucket, los enseña s14c y el
-- runbook para hasta que el CTO los acredite. Si el editor rechaza el INSERT en
-- storage.buckets: alternativa del panel en el runbook (decision 4 del CTO).
-- ============================================================================
set local statement_timeout = '30s';
set local lock_timeout = '5s';
do $m$
declare
  b record;
  malas text;
  yo text := current_user;
  sub uuid;
  centinela text;
  cid uuid;
  sin_acreditar text;
  de_escritura text;
  con_owner boolean;
  con_owner_id boolean;
  rol text;
  op text;
  k bigint;
  alcance text := '';
  dudas text := '';
  ajuste_inicio text;
  ajuste_previo text;
  no_acreditados text;
  estructura_mal text;
  expresiones_no text;
  superficie_no text;
  huella_lc_antes text;
  huella_lc_despues text;
  creada jsonb;
begin
  -- E2R2-01: contexto de resolucion fijo antes de inspeccionar nada; E2R2-02: esperas acotadas
  perform pg_catalog.set_config('search_path', 'pg_catalog, pg_temp', true);
  perform pg_catalog.set_config('lock_timeout', '5s', true);
  -- BLOQUEO (CTO 13-nov, ronda 3 del revisor interno; orden 1-255): antes de TODAS las guardas, storage.buckets y
  -- storage.objects en SHARE UPDATE EXCLUSIVE (el modo mas bajo que choca con todo cambio de lo acreditado: ver la
  -- cabecera) hasta el final de la transaccion. Las escrituras (subidas) de otras apps no esperan. Con el lock_timeout
  -- de arriba (5 s): si no lo consigue, aborta sin crear nada
  if pg_catalog.to_regclass('storage.buckets') is null or pg_catalog.to_regclass('storage.objects') is null or pg_catalog.to_regclass('storage.bucket_lifecycle_states') is null then
    raise exception 'mercado-001: no existen storage.buckets, storage.objects o storage.bucket_lifecycle_states';
  end if;
  begin
    lock table storage.buckets, storage.objects in share update exclusive mode;
    -- CTO 14-nov (orden 1-257): y la del ciclo de vida, que alcanzan el recuento y un CASCADE, en ACCESS SHARE: es el unico
    -- modo que permite el SELECT (en produccion postgres solo tiene SELECT en ella, s14e). Choca con todo lo que pide
    -- ACCESS EXCLUSIVE (ALTER TABLE, DROP, CREATE POLICY o RULE, ATTACH); NO con CREATE INDEX, CREATE TRIGGER ni CREATE
    -- STATISTICS (los puede hacer solo su dueño, supabase_storage_admin). El recuento no usa sus indices, pero el
    -- planificador SI evalua las expresiones y predicados de todos ellos y de sus estadisticas: por eso la huella de la
    -- superficie se vuelve a tomar despues del recuento y, si cambio, aborta (R4Q-03; ver el limite alli)
    lock table storage.bucket_lifecycle_states in access share mode;
  exception when lock_not_available then
    raise exception 'mercado-001: Storage ocupado: otra sesion cambia storage.buckets o storage.objects (no se pudo bloquear en 5 s: %); repite en un minuto; no se crea nada', sqlerrm;
  when insufficient_privilege then
    raise exception 'mercado-001: % no puede bloquear storage.buckets, storage.objects o storage.bucket_lifecycle_states (%): falta el privilegio que pide el LOCK (UPDATE, DELETE, TRUNCATE o MAINTAIN en las dos primeras; SELECT en la tercera); no se crea nada', current_user, sqlerrm;
  end;
  sub := gen_random_uuid();
  centinela := 'v1/_sonda-mercado-001-' || md5(clock_timestamp()::text || random()::text);
  if to_regclass('storage.buckets') is null or to_regclass('storage.objects') is null then
    raise exception 'mercado-001: no existen storage.buckets o storage.objects';
  end if;
  if not (select c.relrowsecurity from pg_class c where c.oid = 'storage.objects'::regclass) then
    raise exception 'mercado-001: la RLS de storage.objects esta apagada: un bucket privado no lo seria';
  end if;
  -- ESTRUCTURA (CTO 13-nov, orden 1-251, ronda 2 del revisor interno): una particion, una tabla particionada o con herencia
  -- evalua con el INSERT expresiones (la restriccion de particion de su padre, p. ej.) que ni la s14h ni la lista de
  -- expresiones ven. Las dos tablas: tabla normal (relkind r), no particion, metodo heap y sin pg_inherits en ningun
  -- sentido. Antes de nada (del INSERT del bucket y del centinela de la sonda). La misma expresion que s14
  select pg_catalog.string_agg(pg_catalog.concat('storage.', e.tabla, ': ', e.problema), '; ' order by e.tabla) into estructura_mal
    from (select c.relname::text tabla,
           pg_catalog.concat_ws(', ',
             case when c.relkind operator(pg_catalog.<>) 'r' then pg_catalog.concat('relkind=', c.relkind::text) end,
             case when c.relispartition then 'es una particion de otra tabla' end,
             case when c.relam is distinct from (select a.oid from pg_catalog.pg_am a where a.amname operator(pg_catalog.=) 'heap') then pg_catalog.concat('metodo de acceso=', coalesce((select a.amname::text from pg_catalog.pg_am a where a.oid operator(pg_catalog.=) c.relam), '-')) end,
             case when exists (select 1 from pg_catalog.pg_inherits i where i.inhrelid operator(pg_catalog.=) c.oid) then pg_catalog.concat('hereda de ', (select pg_catalog.string_agg(i.inhparent::pg_catalog.regclass::text, ', ') from pg_catalog.pg_inherits i where i.inhrelid operator(pg_catalog.=) c.oid), ' (pg_inherits)') end,
             case when exists (select 1 from pg_catalog.pg_inherits i where i.inhparent operator(pg_catalog.=) c.oid) then pg_catalog.concat('heredan de ella: ', (select pg_catalog.string_agg(i.inhrelid::pg_catalog.regclass::text, ', ') from pg_catalog.pg_inherits i where i.inhparent operator(pg_catalog.=) c.oid), ' (pg_inherits)') end) problema
      from pg_catalog.pg_class c where c.oid operator(pg_catalog.=) any (array[pg_catalog.to_regclass('storage.buckets'), pg_catalog.to_regclass('storage.objects'), pg_catalog.to_regclass('storage.bucket_lifecycle_states')]::pg_catalog.oid[])) e
   where e.problema operator(pg_catalog.<>) '';
  if estructura_mal is not null or (select pg_catalog.count(*) from pg_catalog.pg_class c where c.oid operator(pg_catalog.=) any (array[pg_catalog.to_regclass('storage.buckets'), pg_catalog.to_regclass('storage.objects'), pg_catalog.to_regclass('storage.bucket_lifecycle_states')]::pg_catalog.oid[])) operator(pg_catalog.<>) 3 then
    raise exception 'mercado-001: storage.buckets, storage.objects y storage.bucket_lifecycle_states tienen que ser tablas normales, sin particiones ni herencia: %; no se crea nada; decide el CTO', coalesce(estructura_mal, 'falta una');
  end if;
  -- BYPASSRLS (CTO 13-nov, ronda 2 del revisor): quien ejecuta tiene que ser superusuario o BYPASSRLS ANTES del INSERT: si
  -- no, con el INSERT del bucket se evaluarian las politicas RLS de storage.buckets (y sus funciones), y el recuento de
  -- storage.bucket_lifecycle_states (condicion 1) no seria fiable. La s14 enseña esas politicas
  if not coalesce((select r.rolsuper or r.rolbypassrls from pg_catalog.pg_roles r where r.rolname operator(pg_catalog.=) current_user), false) then
    raise exception 'mercado-001: % no es superusuario ni BYPASSRLS: con el INSERT se evaluarian las politicas RLS de storage.buckets y el recuento de storage.bucket_lifecycle_states no seria fiable; no se crea nada', current_user;
  end if;

  -- CONTEXTO, CAPA 1 y PRECONDICION: el mismo bloque que s14
  select x.problemas, x.malas, x.escrituras into sin_acreditar, malas, de_escritura
    from (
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
select (select c.problemas from ctx c) problemas,
       (select string_agg(v.policyname || ' (' || v.cmd || ')', ', ' order by v.policyname) from veredicto v where v.buckets is null) malas,
       (select string_agg(w.policyname || ' (' || w.cmd || ' · ' || w.roles || ')', ', ' order by w.policyname) from escritura w) escrituras
    ) x;
  if sin_acreditar <> '' then
    raise exception 'mercado-001: no se puede acreditar la lista blanca: %. No se crea nada; decide el CTO', sin_acreditar;
  end if;
  if malas is not null then
    raise exception 'mercado-001: politicas de storage.objects NO RECONOCIDAS (podrian aplicarse al bucket mercado): %. Su texto, en s14; las decide el CTO; no se crea nada', malas;
  end if;
  if de_escritura is not null then
    raise exception 'mercado-001: politicas de ESCRITURA en storage.objects aplicables a anon, authenticated o public: %. La sonda no se ejecuta sobre otros buckets; no se crea nada; decide el CTO', de_escritura;
  end if;

  -- protect_delete (CTO 14-oct): el disparador de Supabase tiene que estar, con su forma y habilitado
  if not exists (select 1 from pg_catalog.pg_trigger t join pg_catalog.pg_proc f on f.oid = t.tgfoid join pg_catalog.pg_namespace n on n.oid = f.pronamespace
                  where t.tgrelid = 'storage.objects'::regclass and t.tgname = 'protect_objects_delete' and not t.tgisinternal
                    and t.tgenabled in ('O', 'A') and n.nspname = 'storage' and f.proname = 'protect_delete'
                    and t.tgtype & 1 = 0 and t.tgtype & 2 = 2 and t.tgtype & 8 = 8) then
    raise exception 'mercado-001: falta el disparador protect_objects_delete de Supabase en storage.objects (BEFORE DELETE por sentencia, storage.protect_delete) o esta desactivado: la sonda no seria la del Storage medido; no se crea nada; decide el CTO';
  end if;
  -- CTO 14-oct (3b): la funcion de ese disparador tiene que ser la ACREDITADA, por su md5 completo (s14b)
  if (select pg_catalog.md5(coalesce(f.prosrc, '')) from pg_catalog.pg_trigger t join pg_catalog.pg_proc f on f.oid = t.tgfoid
       where t.tgrelid = 'storage.objects'::regclass and t.tgname = 'protect_objects_delete' and not t.tgisinternal)
     is distinct from '998d324ea2b1abc49351e8c2367b5796' then
    raise exception 'mercado-001: protect_delete ha cambiado: re-acreditar (su md5 no es el de la s14b del 14-oct); no se crea nada';
  end if;
  -- E2R7-01 (Astra r7, CTO 15-oct): ANTES de tocar storage.buckets (su INSERT dispara los de INSERT), cada disparador
  -- de la lista acreditada tiene que coincidir en todo con su ficha: definicion, habilitado, md5 y el contexto de la
  -- funcion (lenguaje, SECURITY, dueño, proconfig, volatilidad, firma). El bloque es el mismo texto que en s14
  -- CTO 13-nov (orden 1-251): la misma consulta da tambien las expresiones no acreditadas (tabla = 'expresion'); su
  -- aborto va despues de las guardas del tipo y del enum, y antes del INSERT
  select string_agg(case when v.tabla = 'objects' then v.nombre else 'buckets.' || v.nombre end || ' (difiere: ' || v.difiere || ')', ', ' order by v.tabla, v.nombre) filter (where v.tabla <> 'expresion' and v.tabla <> 'superficie'),
         string_agg(v.nombre || ' (difiere: ' || v.difiere || ')', ', ' order by v.nombre, v.difiere) filter (where v.tabla = 'expresion'),
         string_agg(v.nombre || ' (difiere: ' || v.difiere || ')', ', ' order by v.nombre, v.difiere) filter (where v.tabla = 'superficie')
    into no_acreditados, expresiones_no, superficie_no
    from (with recursive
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
select v.tabla, v.nombre, v.difiere from veredictos v
   where not v.acreditado
 union all
select f.tabla, f.nombre, 'falta' from faltan f
 union all
select o.tabla, o.objeto, o.difiere from otros o
 union all
select 'expresion', x.seccion || ' ' || x.objeto, x.difiere from xp_diferencias x
 union all
select 'superficie', p.tabla || ' · ' || p.objeto, p.difiere from sp_problemas p) v;
  if no_acreditados is not null then
    raise exception 'mercado-001: disparadores de storage NO ACREDITADOS: %. Su ficha, en s14; re-acreditar con el CTO; no se crea nada', no_acreditados;
  end if;
  -- R9-01 (revisor interno, ronda 9): la columna type tiene que ser DE ese tipo (no text, ni un dominio, ni otro enum);
  -- la misma expresion que en s14. Antes del INSERT
  if not coalesce((select a.atttypid from pg_catalog.pg_attribute a where a.attrelid = pg_catalog.to_regclass('storage.buckets') and a.attname = 'type' and not a.attisdropped) operator(pg_catalog.=) pg_catalog.to_regtype('storage.buckettype'), false) then
    raise exception 'mercado-001: la columna type de storage.buckets no es del tipo storage.buckettype (es %): la s14d (15-oct) midio storage.buckettype; no se crea nada',
      coalesce((select pg_catalog.format_type(a.atttypid, a.atttypmod) from pg_catalog.pg_attribute a where a.attrelid = pg_catalog.to_regclass('storage.buckets') and a.attname = 'type' and not a.attisdropped), '(no existe)');
  end if;
  -- E2R8-02 (Astra r8, CTO 15-oct): el enum storage.buckettype tiene que ser EXACTAMENTE el de la s14d, el array de
  -- etiquetas en el orden de enumsortorder; la misma expresion que en s14. Antes del INSERT: si no, no se crea nada
  if not coalesce((select pg_catalog.array_agg(v.enumlabel::pg_catalog.text order by v.enumsortorder) from pg_catalog.pg_enum v where v.enumtypid = pg_catalog.to_regtype('storage.buckettype')) operator(pg_catalog.=) array['STANDARD', 'ANALYTICS', 'VECTOR']::pg_catalog.text[], false) then
    raise exception 'mercado-001: el enum storage.buckettype no es el acreditado: %; la s14d (15-oct) midio {STANDARD,ANALYTICS,VECTOR}; no se crea nada',
      coalesce((select pg_catalog.array_agg(v.enumlabel::pg_catalog.text order by v.enumsortorder) from pg_catalog.pg_enum v where v.enumtypid = pg_catalog.to_regtype('storage.buckettype'))::pg_catalog.text, '(no es un enum o no existe)');
  end if;
  -- EXPRESIONES (CTO 13-nov, orden 1-251): lo que el INSERT ejecuta sin ser disparador ni regla (CHECK, DEFAULT, columnas
  -- generadas, indices, tipos y dominios, y lo que llaman) tiene que ser EXACTAMENTE lo de la s14h del 13-nov. Antes del INSERT
  if expresiones_no is not null then
    raise exception 'mercado-001: expresiones de storage NO ACREDITADAS (lista exacta de la s14h del 13-nov): %. Su detalle, en s14; re-acreditar con el CTO; no se crea nada', expresiones_no;
  end if;
  -- SUPERFICIE (CTO 14-nov, orden 1-257; Astra CORTESTOR1-01 y -02): clases de operadores, sus funciones y operadores, y
  -- colaciones del sistema en las tres tablas (la de las columnas, pg_catalog."default" por su identidad), y la lista
  -- exacta de storage.bucket_lifecycle_states. Antes del INSERT
  if superficie_no is not null then
    raise exception 'mercado-001: superficie de storage NO ACREDITADA: %. Su detalle, en s14; re-acreditar con el CTO; no se crea nada', superficie_no;
  end if;
  -- R4Q-03 (revisor r4q): la HUELLA de la superficie de bucket_lifecycle_states (indices con sus clases y colaciones,
  -- estadisticas, disparadores, reglas, politicas y restricciones) tal como la acaban de acreditar las guardas; se vuelve
  -- a tomar DESPUES del recuento: el ACCESS SHARE no frena un CREATE INDEX ni un CREATE STATISTICS de su dueño
  select pg_catalog.md5(pg_catalog.concat_ws(' ¦ ',
    (select pg_catalog.string_agg(pg_catalog.concat(pg_catalog.pg_get_indexdef(i.indexrelid), '/', i.indclass::pg_catalog.text, '/', i.indcollation::pg_catalog.text), ' ; ' order by i.indexrelid) from pg_catalog.pg_index i where i.indrelid operator(pg_catalog.=) pg_catalog.to_regclass('storage.bucket_lifecycle_states')),
    (select pg_catalog.string_agg(pg_catalog.pg_get_statisticsobjdef(s.oid), ' ; ' order by s.oid) from pg_catalog.pg_statistic_ext s where s.stxrelid operator(pg_catalog.=) pg_catalog.to_regclass('storage.bucket_lifecycle_states')),
    (select pg_catalog.string_agg(pg_catalog.concat(g.tgname, '/', g.tgfoid::pg_catalog.text, '/', g.tgenabled::pg_catalog.text), ' ; ' order by g.oid) from pg_catalog.pg_trigger g where g.tgrelid operator(pg_catalog.=) pg_catalog.to_regclass('storage.bucket_lifecycle_states')),
    (select pg_catalog.string_agg(w.rulename::pg_catalog.text, ' ; ' order by w.oid) from pg_catalog.pg_rewrite w where w.ev_class operator(pg_catalog.=) pg_catalog.to_regclass('storage.bucket_lifecycle_states')),
    (select pg_catalog.string_agg(p.polname::pg_catalog.text, ' ; ' order by p.oid) from pg_catalog.pg_policy p where p.polrelid operator(pg_catalog.=) pg_catalog.to_regclass('storage.bucket_lifecycle_states')),
    (select pg_catalog.string_agg(pg_catalog.concat(k.conname, '/', pg_catalog.pg_get_constraintdef(k.oid)), ' ; ' order by k.oid) from pg_catalog.pg_constraint k where k.conrelid operator(pg_catalog.=) pg_catalog.to_regclass('storage.bucket_lifecycle_states'))))
    into huella_lc_antes;

  select * into b from storage.buckets where id = 'mercado' or name = 'mercado' limit 1;
  if found then
    if b.id = 'mercado' and b.name = 'mercado' and b.public = false and b.file_size_limit = 5242880 and b.allowed_mime_types is null
       and (select count(*) from storage.buckets where id = 'mercado' or name = 'mercado') = 1 then
      raise notice 'mercado-001: el bucket mercado ya existe con esta forma; no se toca nada';
    else
      raise exception 'mercado-001: ya existe un bucket mercado con otra forma (id=%, name=%, public=%, file_size_limit=%, allowed_mime_types=%)',
        b.id, b.name, b.public, b.file_size_limit, b.allowed_mime_types;
    end if;
  else
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values ('mercado', 'mercado', false, 5242880, null);
  end if;
  -- POSTCONDICION (CTO 15-oct, con la s14d; SIEMPRE, tambien si el bucket ya existia): type y versioning_status no se fijan (tienen valor por defecto,
  -- 'STANDARD' y 'DISABLED'); la fila, creada o ya existente, tiene que tenerlos, y el ciclo de vida a NULL. Por jsonb: si falta una
  -- columna, falta su clave y se aborta aqui. Pero puede abortar ANTES, en el INSERT, dentro de un disparador acreditado que lee NEW
  -- («record "new" has no field …», Astra r8): falla cerrado igual, con otro mensaje; este comentario no promete cual
  select pg_catalog.to_jsonb(x) into creada from storage.buckets x where x.id = 'mercado';
  if creada ->> 'type' is distinct from 'STANDARD' or creada ->> 'versioning_status' is distinct from 'DISABLED'
     or not (creada ? 'lifecycle_configuration' and creada ? 'lifecycle_configuration_generation')
     or creada -> 'lifecycle_configuration' is distinct from 'null'::jsonb or creada -> 'lifecycle_configuration_generation' is distinct from 'null'::jsonb then
    raise exception 'mercado-001: el bucket mercado no es el esperado (type=%, versioning_status=%, lifecycle_configuration=%, lifecycle_configuration_generation=%): se esperaba type=STANDARD, versioning_status=DISABLED (los valores por defecto de la s14d del 15-oct) y el ciclo de vida a NULL; no se crea nada',
      coalesce(creada ->> 'type', 'NULL'), coalesce(creada ->> 'versioning_status', 'NULL'), coalesce(creada ->> 'lifecycle_configuration', 'NULL'), coalesce(creada ->> 'lifecycle_configuration_generation', 'NULL');
  end if;
  -- CICLO DE VIDA (CTO 12-nov, orden 1-248, condicion 1): DESPUES del INSERT (y si ya existia), 0 filas de mercado en
  -- storage.bucket_lifecycle_states. Antes de contar, que el 0 valga: la tabla existe y quien ejecuta tiene SELECT (que la
  -- RLS no le filtre, superusuario o BYPASSRLS, se exige al principio). Por EXECUTE: el texto no depende de que la tabla exista
  if pg_catalog.to_regclass('storage.bucket_lifecycle_states') is null then
    raise exception 'mercado-001: no existe storage.bucket_lifecycle_states (la s14e del 12-nov la midio): no se puede comprobar el ciclo de vida del bucket; no se crea nada';
  end if;
  if not pg_catalog.has_table_privilege(pg_catalog.to_regclass('storage.bucket_lifecycle_states'), 'SELECT') then
    raise exception 'mercado-001: % no puede leer storage.bucket_lifecycle_states (SELECT): no se puede comprobar el ciclo de vida del bucket; no se crea nada', current_user;
  end if;
  -- CTO 14-nov (Astra CORTESTOR1-01): el recuento NO usa los indices de la tabla (ni sus clases de operadores): la
  -- expresion (bucket_id || '') no es indexable, asi que es un recorrido de la tabla con textcat y texteq del sistema.
  -- Ojo (revisor r4q, R4Q-03): al planificarlo, PostgreSQL SI evalua las expresiones y predicados constantes de los
  -- indices y de las estadisticas de la tabla; lo que habia lo acreditaron las guardas y lo que entre ahora lo ve la huella
  execute 'select pg_catalog.count(*) from storage.bucket_lifecycle_states where (bucket_id operator(pg_catalog.||) '''') operator(pg_catalog.=) $1' into k using 'mercado';
  if k operator(pg_catalog.<>) 0 then
    raise exception 'mercado-001: el bucket mercado tiene % filas en storage.bucket_lifecycle_states tras el INSERT (se esperaban 0: CTO 12-nov, condicion 1); no se crea nada', k;
  end if;
  -- R4Q-03: la misma huella, despues del recuento. Si otra sesion cambio la superficie de bucket_lifecycle_states entre las
  -- guardas y el recuento, aborta: no se deja aplicada (LIMITE: lo que el planificador del recuento ya ejecuto de esa pieza
  -- nueva corrio una vez, dentro de esta transaccion, que se deshace; lo que no es transaccional no se deshace)
  select pg_catalog.md5(pg_catalog.concat_ws(' ¦ ',
    (select pg_catalog.string_agg(pg_catalog.concat(pg_catalog.pg_get_indexdef(i.indexrelid), '/', i.indclass::pg_catalog.text, '/', i.indcollation::pg_catalog.text), ' ; ' order by i.indexrelid) from pg_catalog.pg_index i where i.indrelid operator(pg_catalog.=) pg_catalog.to_regclass('storage.bucket_lifecycle_states')),
    (select pg_catalog.string_agg(pg_catalog.pg_get_statisticsobjdef(s.oid), ' ; ' order by s.oid) from pg_catalog.pg_statistic_ext s where s.stxrelid operator(pg_catalog.=) pg_catalog.to_regclass('storage.bucket_lifecycle_states')),
    (select pg_catalog.string_agg(pg_catalog.concat(g.tgname, '/', g.tgfoid::pg_catalog.text, '/', g.tgenabled::pg_catalog.text), ' ; ' order by g.oid) from pg_catalog.pg_trigger g where g.tgrelid operator(pg_catalog.=) pg_catalog.to_regclass('storage.bucket_lifecycle_states')),
    (select pg_catalog.string_agg(w.rulename::pg_catalog.text, ' ; ' order by w.oid) from pg_catalog.pg_rewrite w where w.ev_class operator(pg_catalog.=) pg_catalog.to_regclass('storage.bucket_lifecycle_states')),
    (select pg_catalog.string_agg(p.polname::pg_catalog.text, ' ; ' order by p.oid) from pg_catalog.pg_policy p where p.polrelid operator(pg_catalog.=) pg_catalog.to_regclass('storage.bucket_lifecycle_states')),
    (select pg_catalog.string_agg(pg_catalog.concat(k.conname, '/', pg_catalog.pg_get_constraintdef(k.oid)), ' ; ' order by k.oid) from pg_catalog.pg_constraint k where k.conrelid operator(pg_catalog.=) pg_catalog.to_regclass('storage.bucket_lifecycle_states'))))
    into huella_lc_despues;
  if huella_lc_despues is distinct from huella_lc_antes then
    raise exception 'mercado-001: storage.bucket_lifecycle_states cambio durante mercado-001 (indices, estadisticas, disparadores, reglas, politicas o restricciones): otra sesion la toco entre las guardas y el recuento; no se crea nada; repite y mira la s14';
  end if;

  -- CAPA 2: sonda con un centinela que se deshace
  ajuste_inicio := pg_catalog.current_setting('storage.allow_delete_query', true);
  if ajuste_inicio = 'true' then
    raise exception 'mercado-001: storage.allow_delete_query ya vale true al empezar: protect_delete no protege nada en esta sesion; no se crea nada; decide el CTO';
  end if;
  select exists (select 1 from pg_attribute where attrelid = 'storage.objects'::regclass and attname = 'owner' and not attisdropped) into con_owner;
  select exists (select 1 from pg_attribute where attrelid = 'storage.objects'::regclass and attname = 'owner_id' and not attisdropped) into con_owner_id;
  begin
    begin
      execute format('insert into storage.objects (bucket_id, name%s%s) values ($1, $2%s%s) returning id',
        case when con_owner then ', owner' else '' end, case when con_owner_id then ', owner_id' else '' end,
        case when con_owner then ', $3' else '' end, case when con_owner_id then ', $3::text' else '' end)
        into cid using 'mercado', centinela, sub;
    exception when others then
      raise exception 'mercado-001: sonda no concluyente: no se pudo crear el centinela (%: %); no se crea nada', sqlstate, sqlerrm;
    end;
    foreach rol in array array['anon', 'authenticated'] loop
      foreach op in array array['SELECT', 'UPDATE', 'DELETE'] loop
        begin
          execute format('set local role %I', rol);
          perform set_config('request.jwt.claims', case rol when 'anon' then json_build_object('role', rol) else json_build_object('role', rol, 'sub', sub) end::text, true);
          perform set_config('request.jwt.claim.role', rol, true);
          perform set_config('request.jwt.claim.sub', case rol when 'anon' then '' else sub::text end, true);
          -- UPDATE y DELETE SOLO DEL CENTINELA (E2R2-02): nada sobre otros
          -- buckets. Con WHERE, PostgreSQL exige ademas las politicas SELECT: lo
          -- que una UPDATE/DELETE abierta permitiria lo cierra la precondicion.
          -- Lo que alcanzan se mira despues como el rol de partida; todo se
          -- deshace al salir.
          if op = 'SELECT' then
            execute 'select count(*) from storage.objects where bucket_id = $1 and name = $2' into k using 'mercado', centinela;
          elsif op = 'UPDATE' then
            execute 'update storage.objects set metadata = $1 where id = $2' using jsonb_build_object('sonda_mercado_001', centinela), cid;
            execute format('set local role %I', yo);
            execute 'select count(*) from storage.objects where bucket_id = $1 and name = $2 and metadata ->> ''sonda_mercado_001'' = $2' into k using 'mercado', centinela;
          else
            -- protect_delete (CTO 14-oct): el ajuste SOLO para esta sentencia, como la API de Storage; se repone
            -- justo despues y la subtransaccion se deshace igual. Asi lo que se prueba es la RLS
            ajuste_previo := pg_catalog.current_setting('storage.allow_delete_query', true);
            perform pg_catalog.set_config('storage.allow_delete_query', 'true', true);
            execute 'delete from storage.objects where id = $1' using cid;
            perform pg_catalog.set_config('storage.allow_delete_query', coalesce(ajuste_previo, ''), true);
            execute format('set local role %I', yo);
            execute 'select 1 - count(*) from storage.objects where bucket_id = $1 and name = $2' into k using 'mercado', centinela;
          end if;
          if k > 0 then alcance := alcance || rol || ' ' || op || '; '; end if;
          raise exception using errcode = 'MR002', message = 'mercado-001: operacion de la sonda deshecha';
        exception
          when sqlstate 'MR002' then null;
          when insufficient_privilege then
            if sqlerrm ~ '^Direct deletion from storage tables' then
              -- el 42501 de protect_delete NUNCA es «la RLS bloquea» (CTO 14-oct)
              dudas := dudas || rol || ' ' || op || ': 42501 con el mensaje de protect_delete (' || sqlerrm || '): no prueba la RLS; ';
            elsif sqlerrm !~ '^permission denied for (table objects|schema storage)$' then
              dudas := dudas || rol || ' ' || op || ': ' || sqlstate || ' ' || sqlerrm || '; ';
            end if;
          when others then
            dudas := dudas || rol || ' ' || op || ': ' || sqlstate || ' ' || sqlerrm || '; ';
        end;
      end loop;
    end loop;
    raise exception using errcode = 'MR001', message = 'mercado-001: centinela deshecho';
  exception when sqlstate 'MR001' then null;
  end;
  if current_user::text <> yo then
    raise exception 'mercado-001: tras la sonda el rol es % y no %; no se crea nada', current_user, yo;
  end if;
  if pg_catalog.current_setting('storage.allow_delete_query', true) = 'true' then
    raise exception 'mercado-001: tras la sonda storage.allow_delete_query vale true; no se crea nada';
  end if;
  -- CTO 14-oct (3a): la prueba FUNCIONAL de que protect_delete vuelve a proteger. Un DELETE directo, como quien
  -- ejecuta, de una fila que no existe: tiene que fallar con el error de protect_delete (es por sentencia: salta
  -- aunque no haya filas). Si pasa, o falla por otra cosa, aborta
  begin
    execute 'delete from storage.objects where id = $1' using gen_random_uuid();
    raise exception using errcode = 'MR003', message = 'mercado-001: tras la sonda, un DELETE directo de prueba NO lo para protect_delete; no se crea nada';
  exception
    when insufficient_privilege then
      if sqlerrm !~ '^Direct deletion from storage tables is not allowed' then
        raise exception 'mercado-001: tras la sonda, el DELETE directo de prueba fallo por otra cosa (%: %), no por protect_delete; no se crea nada', sqlstate, sqlerrm;
      end if;
  end;
  if exists (select 1 from storage.objects where bucket_id = 'mercado' and name = centinela) then
    raise exception 'mercado-001: el centinela de la sonda no se ha deshecho; no se crea nada';
  end if;
  if alcance <> '' then
    raise exception 'mercado-001: la sonda ALCANZA el bucket mercado: %no se crea nada', alcance;
  end if;
  if dudas <> '' then
    raise exception 'mercado-001: sonda no concluyente: %no se crea nada', dudas;
  end if;

  -- comprobacion final
  if (select count(*) from storage.buckets where id = 'mercado' and name = 'mercado' and public = false and file_size_limit = 5242880 and allowed_mime_types is null) <> 1 then
    raise exception 'mercado-001: el bucket no ha quedado como debe';
  end if;
end $m$;

select seccion, detalle from (
  select 1 o, 'bucket' seccion, b.id || ' · public=' || b.public || ' · file_size_limit=' || coalesce(b.file_size_limit::text, '-')
         || ' · allowed_mime_types=' || coalesce(b.allowed_mime_types::text, '-') detalle
    from storage.buckets b where b.id = 'mercado'
  union all
  -- CTO 15-oct: lo que la postcondicion exige (despues del INSERT); aqui, lo que tiene la fila
  select 1, 'postcondicion', 'bucket mercado · type=' || coalesce(j ->> 'type', 'NULL') || ' · versioning_status=' || coalesce(j ->> 'versioning_status', 'NULL')
         || ' · lifecycle_configuration=' || coalesce(j ->> 'lifecycle_configuration', 'NULL') || ' · lifecycle_configuration_generation=' || coalesce(j ->> 'lifecycle_configuration_generation', 'NULL')
    from (select to_jsonb(b) j from storage.buckets b where b.id = 'mercado') y
  union all
  select 2, 'rls', 'storage.objects · rls=' || c.relrowsecurity from pg_class c where c.oid = 'storage.objects'::regclass
  union all
  select 3, 'politicas de storage.objects', count(*)::text || ' (todas reconocidas: si no, no se habria llegado aqui)' from pg_policies p where p.schemaname = 'storage' and p.tablename = 'objects'
  union all
  select 4, 'sonda', 'anon y authenticated no alcanzan un centinela de mercado (SELECT, UPDATE y DELETE del centinela; el DELETE con storage.allow_delete_query=true solo en su sentencia, para probar la RLS y no protect_delete); centinela deshecho; ninguna politica de escritura para ellos'
  union all
  -- CTO 14-oct (3a): si el DO llego al final, el DELETE directo de prueba tras la sonda lo paro protect_delete
  select 4, 'protect_delete', 'tras la sonda, un DELETE directo de prueba (fila inexistente) fallo con el error de protect_delete: vuelve a proteger · md5 acreditado 998d324ea2b1abc49351e8c2367b5796'
  union all
  select 4, 'limites', 'lock_timeout=' || current_setting('lock_timeout') || ' · statement_timeout=' || current_setting('statement_timeout') || ' (en el editor, una sola transaccion: 5s y 30s; dentro del DO, lock_timeout=5s siempre)'
  union all
  select 5, 'objetos en mercado', count(*)::text from storage.objects o where o.bucket_id = 'mercado'
  union all
  select 6, 'FIN', 'mercado-001 aplicada'
) x order by o, detalle;
