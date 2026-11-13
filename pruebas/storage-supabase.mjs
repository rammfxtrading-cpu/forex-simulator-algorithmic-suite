// LAS FUNCIONES DE STORAGE DE SUPABASE QUE SE HAN MEDIDO EN PRODUCCION, byte a
// byte (s14b y s14c del 14-oct y, CTO 12-nov, s14, s14b, s14c y s14e de la Fase 0 del 12-nov:
// sql/consultas/salidas/). El cuerpo de cada una
// reproduce su prosrc exacto: la prueba que las usa comprueba el md5 contra el
// medido. Lo que no se ha medido no esta aqui.
export const MD5 = {
  protect_delete: '998d324ea2b1abc49351e8c2367b5796',
  update_updated_at_column: '7596e66a7698d5a6b5129c5ce9b24c5f',
}
export const PROTECT_DELETE = `create function storage.protect_delete() returns trigger language plpgsql as $f$
BEGIN
    -- Check if storage.allow_delete_query is set to 'true'
    IF COALESCE(current_setting('storage.allow_delete_query', true), 'false') != 'true' THEN
        RAISE EXCEPTION 'Direct deletion from storage tables is not allowed. Use the Storage API instead.'
            USING HINT = 'This prevents accidental data loss from orphaned objects.',
                  ERRCODE = '42501';
    END IF;
    RETURN NULL;
END;
$f$;`
export const UPDATE_UPDATED_AT = `create function storage.update_updated_at_column() returns trigger language plpgsql as $f$
BEGIN
    NEW.updated_at = now();
    RETURN NEW; 
END;
$f$;`
// los dos disparadores de storage.objects, como los enseño la s14b (pg_get_triggerdef)
export const DISPARADORES_OBJETOS = `create trigger protect_objects_delete before delete on storage.objects for each statement execute function storage.protect_delete();
create trigger update_objects_updated_at before update on storage.objects for each row execute function storage.update_updated_at_column();`
export const PROTECT_BUCKETS_DELETE = `create trigger protect_buckets_delete before delete on storage.buckets for each statement execute function storage.protect_delete();`
// la consulta que comprueba que el montaje tiene los cuerpos medidos
export const COMPRUEBA_MD5 = `select string_agg(proname || '=' || md5(prosrc), ',' order by proname) from pg_proc where pronamespace = 'storage'::regnamespace and proname in ('protect_delete', 'update_updated_at_column')`
export const MD5_ESPERADO = `protect_delete=${MD5.protect_delete},update_updated_at_column=${MD5.update_updated_at_column}`

// LAS FUNCIONES DE LOS DISPARADORES DE STORAGE.BUCKETS, byte a byte como las midio la s14c (14-oct:
// sql/consultas/salidas/s14c-disparadores-buckets-2026-10-14.csv; acreditadas por el CTO el 14-oct).
// Con su proconfig medido (search_path=pg_catalog en dos de ellas)
export const ENFORCE_BUCKET_NAME_LENGTH = `create function storage.enforce_bucket_name_length() returns trigger language plpgsql as $f$
begin
    if length(new.name) > 100 then
        raise exception 'bucket name "%" is too long (% characters). Max is 100.', new.name, length(new.name);
    end if;
    return new;
end;
$f$;`
export const PROTECT_BUCKET_CONTROL_COLUMNS = `create function storage.protect_bucket_control_columns() returns trigger language plpgsql set search_path = pg_catalog as $f$
DECLARE
  configuration_changed boolean;
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.lifecycle_configuration IS NOT NULL
       OR NEW.lifecycle_configuration_generation IS NOT NULL THEN
      IF NOT pg_has_role(current_user, TG_ARGV[0], 'MEMBER') THEN
        RAISE EXCEPTION 'only members of the configured storage service role may insert lifecycle policy state'
          USING ERRCODE = '42501',
                HINT = format(
                  'Insert with both lifecycle columns NULL and configure lifecycle through the Storage API afterward, or insert as a member of %I.',
                  TG_ARGV[0]
                );
      END IF;
    END IF;

    RETURN NEW;
  END IF;

  configuration_changed =
    OLD.lifecycle_configuration IS DISTINCT FROM NEW.lifecycle_configuration
    OR OLD.lifecycle_configuration_generation IS DISTINCT FROM NEW.lifecycle_configuration_generation;

  IF NOT configuration_changed THEN
    RETURN NEW;
  END IF;

  IF NEW.type IS DISTINCT FROM 'STANDARD' THEN
    RAISE EXCEPTION 'bucket versioning and lifecycle controls require a Standard bucket'
      USING ERRCODE = '0A000';
  END IF;

  IF NEW.lifecycle_configuration IS NULL
     AND NEW.lifecycle_configuration_generation IS NULL THEN
    RETURN NEW;
  END IF;

  IF NEW.lifecycle_configuration IS NULL
     OR NEW.lifecycle_configuration_generation IS NULL
     OR OLD.lifecycle_configuration IS NOT DISTINCT FROM NEW.lifecycle_configuration
     OR OLD.lifecycle_configuration_generation IS NOT DISTINCT FROM NEW.lifecycle_configuration_generation THEN
    RAISE EXCEPTION 'a changed lifecycle policy requires a new non-null generation'
      USING ERRCODE = '22023';
  END IF;

  RETURN NEW;
END;
$f$;`
// CTO 12-nov (orden 1-248): Supabase cambio Storage. enforce_bucket_lifecycle_service_role tiene OTRO cuerpo (7691066f… →
// c517694a…) y hay cuatro funciones nuevas (y la tabla storage.bucket_lifecycle_states). Byte a byte como las midieron
// la s14c y la s14e de la Fase 0 del 12-nov (sql/consultas/salidas/*-2026-11-12.csv), con su SECURITY y su proconfig
export const ENFORCE_BUCKET_LIFECYCLE_SERVICE_ROLE = `create function storage.enforce_bucket_lifecycle_service_role() returns trigger language plpgsql set search_path = pg_catalog as $f$
BEGIN
  IF current_user::text IS DISTINCT FROM TG_ARGV[0] THEN
    -- Keep this check AFTER caller RLS accepts the proposed row. The API
    -- recognizes this exact signal after rolling back its permission probe.
    RAISE EXCEPTION 'bucket control columns may only be changed by the configured storage service role'
      USING ERRCODE = 'PST01',
            SCHEMA = TG_TABLE_SCHEMA,
            TABLE = TG_TABLE_NAME,
            CONSTRAINT = TG_NAME;
  END IF;

  RETURN NULL;
END;
$f$;`
export const ENFORCE_VERSIONING_STATUS_TRANSITION = `create function storage.enforce_versioning_status_transition() returns trigger language plpgsql as $f$
BEGIN
    IF NEW.versioning_status = OLD.versioning_status THEN
        RETURN NEW;
    END IF;

    IF NEW.versioning_status = 'DISABLED' OR
       (OLD.versioning_status = 'DISABLED' AND NEW.versioning_status = 'SUSPENDED') THEN
        RAISE EXCEPTION 'Cannot transition bucket versioning status from % to %',
            OLD.versioning_status, NEW.versioning_status;
    END IF;

    RETURN NEW;
END;
$f$;`
export const PROTECT_ACTIVE_LIFECYCLE_STATES = `create function storage.protect_active_lifecycle_states() returns trigger language plpgsql security definer set search_path = pg_catalog as $f$
BEGIN
    IF EXISTS (
        SELECT 1 FROM storage.bucket_lifecycle_states
        WHERE bucket_id = OLD.id
          AND NOT (
              continuation IS NULL
              OR (continuation @> '{"continuationVersion": 1}' AND continuation #> '{batch,inFlight}' IS NULL)
          )
    ) THEN
        RAISE EXCEPTION 'update or delete on table "buckets" violates foreign key constraint "bucket_lifecycle_states_bucket_id_fkey" on table "bucket_lifecycle_states"'
            USING ERRCODE = 'foreign_key_violation',
                  DETAIL = format('Key (id)=(%s) is still referenced from table "bucket_lifecycle_states".', OLD.id),
                  SCHEMA = 'storage',
                  TABLE = 'bucket_lifecycle_states',
                  CONSTRAINT = 'bucket_lifecycle_states_bucket_id_fkey';
    END IF;
    RETURN OLD;
END;
$f$;`
export const WAKE_LIFECYCLE_STATE = `create function storage.wake_lifecycle_state() returns trigger language plpgsql security definer set search_path = pg_catalog as $f$
BEGIN
    IF TG_OP = 'INSERT' AND NEW.lifecycle_configuration IS NULL THEN
        RETURN NEW;
    END IF;

    PERFORM storage.reconcile_lifecycle_state(NEW.id, false);
    RETURN NEW;
END;
$f$;`
export const RECONCILE_LIFECYCLE_STATE = `create function storage.reconcile_lifecycle_state(target_bucket_id text, policy_changed boolean) returns void language plpgsql security definer set search_path = pg_catalog as $f$
DECLARE
    bucket storage.buckets%ROWTYPE;
    active boolean;
    idle boolean;
    state_generation uuid;
BEGIN
    SELECT * INTO bucket FROM storage.buckets WHERE id = target_bucket_id FOR NO KEY UPDATE;
    IF NOT FOUND THEN
        RETURN;
    END IF;

    SELECT continuation IS NULL OR (
               continuation @> '{"continuationVersion": 1}'
               AND continuation #> '{batch,inFlight}' IS NULL
           ), generation
    INTO idle, state_generation
    FROM storage.bucket_lifecycle_states
    WHERE bucket_id = target_bucket_id
    FOR UPDATE;

    IF bucket.lifecycle_configuration IS NULL THEN
        DELETE FROM storage.bucket_lifecycle_states
        WHERE bucket_id = target_bucket_id
          AND idle IS TRUE;

        UPDATE storage.bucket_lifecycle_states
        SET next_run_at = clock_timestamp(), updated_at = clock_timestamp()
        WHERE bucket_id = target_bucket_id
          AND idle IS NOT TRUE;
        RETURN;
    END IF;

    active := bucket.versioning_status <> 'DISABLED'
        AND bucket.lifecycle_configuration @> '{"rules":[{"status":"Enabled"}]}'::jsonb;

    -- The state row records the generation it was reconciled with so callers need not detect
    -- policy changes. Rows without a recorded generation keep their work.
    policy_changed := policy_changed OR (
        state_generation IS NOT NULL AND state_generation <> bucket.lifecycle_configuration_generation
    );

    INSERT INTO storage.bucket_lifecycle_states AS state (bucket_id, generation, next_run_at)
    VALUES (bucket.id, bucket.lifecycle_configuration_generation, CASE WHEN active THEN clock_timestamp() END)
    ON CONFLICT (bucket_id) DO UPDATE
    SET next_run_at = CASE
            WHEN policy_changed THEN
                CASE WHEN active OR idle IS NOT TRUE THEN clock_timestamp() END
            ELSE EXCLUDED.next_run_at
        END,
        generation = EXCLUDED.generation,
        claim_id = CASE WHEN policy_changed AND idle IS TRUE
                        THEN NULL ELSE state.claim_id END,
        claim_until = CASE WHEN policy_changed AND idle IS TRUE
                           THEN NULL ELSE state.claim_until END,
        continuation = CASE WHEN policy_changed AND idle IS TRUE
                            THEN NULL ELSE state.continuation END,
        failure_count = CASE WHEN policy_changed AND idle IS TRUE
                             THEN 0 ELSE state.failure_count END,
        last_error = CASE WHEN policy_changed AND idle IS TRUE
                          THEN NULL ELSE state.last_error END,
        updated_at = clock_timestamp()
    WHERE policy_changed OR (state.next_run_at IS NULL AND EXCLUDED.next_run_at IS NOT NULL);
END;
$f$;`
export const MD5_BUCKETS = {
  enforce_bucket_name_length: 'bd3d77a2603f7f344035a81def5502fa',
  protect_bucket_control_columns: '7870415452678f5aa85f91dde952ef12',
  // CTO 12-nov: el cuerpo cambio (7691066f4111610b457b74bdead6e80b el 14-oct); y las cuatro nuevas (s14c y s14e del 12-nov)
  enforce_bucket_lifecycle_service_role: 'c517694a5eaa460a5516815ab42e1424',
  enforce_versioning_status_transition: '4cc0836bc06678a1abf7c410df0872ff',
  protect_active_lifecycle_states: 'ce85f784575599c82dbd0e279c552124',
  wake_lifecycle_state: '1fcec20f577b1adcedc870f7d8679e74',
  reconcile_lifecycle_state: '568b64543cf9c6705d3ed7c41b63150d',
}
// las columnas de ciclo de vida que esas funciones leen (s14c: jsonb y uuid, admiten NULL; s14d: sin valor por defecto)
export const COLUMNAS_CICLO = `alter table storage.buckets add column if not exists lifecycle_configuration jsonb, add column if not exists lifecycle_configuration_generation uuid;`
// type y versioning_status, NOT NULL, como los midio la s14d (15-oct: sql/consultas/salidas/s14d-columnas-buckets-2026-10-15.csv):
// el enum storage.buckettype con sus tres valores en su orden y los dos valores por defecto. protect_bucket_control_columns lee NEW.type
export const TIPO_Y_VERSIONADO = `create type storage.buckettype as enum ('STANDARD', 'ANALYTICS', 'VECTOR');
alter table storage.buckets add column type storage.buckettype not null default 'STANDARD', add column versioning_status text not null default 'DISABLED';`
// los cinco disparadores de storage.buckets, como los enseño la s14b (pg_get_triggerdef)
export const DISPARADORES_BUCKETS = `create trigger enforce_bucket_name_length_trigger before insert or update of name on storage.buckets for each row execute function storage.enforce_bucket_name_length();
create trigger protect_bucket_control_insert before insert on storage.buckets for each row execute function storage.protect_bucket_control_columns('service_role');
create trigger protect_bucket_control_update before update of lifecycle_configuration, lifecycle_configuration_generation on storage.buckets for each row execute function storage.protect_bucket_control_columns();
create trigger protect_bucket_control_update_role after update of lifecycle_configuration, lifecycle_configuration_generation on storage.buckets for each row execute function storage.enforce_bucket_lifecycle_service_role('service_role');
create trigger protect_buckets_delete before delete on storage.buckets for each statement execute function storage.protect_delete();`
export const COMPRUEBA_MD5_BUCKETS = `select string_agg(proname || '=' || md5(prosrc), ',' order by proname) from pg_proc where pronamespace = 'storage'::regnamespace and proname in ('enforce_bucket_name_length', 'protect_bucket_control_columns', 'enforce_bucket_lifecycle_service_role', 'enforce_versioning_status_transition', 'protect_active_lifecycle_states', 'wake_lifecycle_state', 'reconcile_lifecycle_state')`
export const MD5_BUCKETS_ESPERADO = Object.entries(MD5_BUCKETS).sort(([a], [b]) => a < b ? -1 : 1).map(([k, v]) => `${k}=${v}`).join(',')

// E2R7-01: el dueño medido de las cinco funciones (s14b y s14c: supabase_storage_admin). En el montaje las crea el
// superusuario del ensayo; aqui pasan a ese rol, como en produccion (crear funciones con otro dueño no cambia prosrc)
export const DUENO_STORAGE = `do $r$ begin if not exists (select 1 from pg_roles where rolname = 'supabase_storage_admin') then create role supabase_storage_admin nologin; end if; end $r$;
alter function storage.protect_delete() owner to supabase_storage_admin;
alter function storage.update_updated_at_column() owner to supabase_storage_admin;
alter function storage.enforce_bucket_name_length() owner to supabase_storage_admin;
alter function storage.protect_bucket_control_columns() owner to supabase_storage_admin;
alter function storage.enforce_bucket_lifecycle_service_role() owner to supabase_storage_admin;`
// la ficha de cada una en el montaje, con la forma de la s14b/s14c («plpgsql · SECURITY INVOKER · dueño=… · proconfig=… · volatilidad=…»)
export const FICHAS_MONTAJE = `select string_agg(p.proname || ': ' || l.lanname || ' · SECURITY ' || case when p.prosecdef then 'DEFINER' else 'INVOKER' end || ' · dueño=' || pg_get_userbyid(p.proowner)
  || ' · proconfig=' || coalesce(array_to_string(p.proconfig, ','), '-') || ' · volatilidad=' || p.provolatile::text, E'\n' order by p.proname)
  from pg_proc p join pg_language l on l.oid = p.prolang where p.pronamespace = 'storage'::regnamespace
   and p.proname in ('protect_delete', 'update_updated_at_column', 'enforce_bucket_name_length', 'protect_bucket_control_columns', 'enforce_bucket_lifecycle_service_role',
                     'enforce_versioning_status_transition', 'protect_active_lifecycle_states', 'wake_lifecycle_state')`

// CTO 12-nov (orden 1-248): LA TABLA DEL CICLO DE VIDA, como la midio la s14e del 12-nov
// (sql/consultas/salidas/s14e-lifecycle-storage-2026-11-12.csv): columnas, valores por defecto, restricciones (con sus
// nombres), la FK a storage.buckets(id) ON DELETE CASCADE, RLS activada y no forzada, sin politicas, dueño
// supabase_storage_admin, service_role con todo y postgres con SELECT. El orden de las columnas NO se midio (la s14e las
// ordena por nombre): aqui, el de la salida. En las pruebas, el postgres de produccion es pgx (lo da PGX de cada prueba)
export const TABLA_CICLO = `do $r$ begin if not exists (select 1 from pg_roles where rolname = 'supabase_storage_admin') then create role supabase_storage_admin nologin; end if; end $r$;
create table storage.bucket_lifecycle_states (
  bucket_id text not null references storage.buckets(id) on delete cascade,
  claim_id uuid,
  claim_until timestamp with time zone,
  continuation jsonb,
  failure_count integer not null default 0,
  generation uuid,
  last_completed_at timestamp with time zone,
  last_error jsonb,
  last_result jsonb,
  last_started_at timestamp with time zone,
  last_success_at timestamp with time zone,
  next_run_at timestamp with time zone,
  updated_at timestamp with time zone not null default now(),
  constraint bucket_lifecycle_states_pkey primary key (bucket_id),
  constraint bucket_lifecycle_continuation_object_check check (((continuation IS NULL) OR (jsonb_typeof(continuation) = 'object'::text))),
  constraint bucket_lifecycle_failure_count_check check ((failure_count >= 0)),
  constraint bucket_lifecycle_last_result_object_check check (((last_result IS NULL) OR (jsonb_typeof(last_result) = 'object'::text))),
  constraint bucket_lifecycle_recovery_due_check check (((next_run_at IS NOT NULL) OR (NOT jsonb_path_exists(COALESCE(continuation, '{}'::jsonb), '$."batch"."inFlight"'::jsonpath))))
);
alter table storage.bucket_lifecycle_states enable row level security;
alter table storage.bucket_lifecycle_states owner to supabase_storage_admin;
grant all on storage.bucket_lifecycle_states to service_role;
grant select on storage.bucket_lifecycle_states to postgres;
-- NO medido: en produccion supabase_storage_admin es el dueño de Storage; aqui, lo justo para que sus funciones SECURITY
-- DEFINER (wake_lifecycle_state → reconcile_lifecycle_state, protect_active_lifecycle_states) puedan correr como el
grant usage on schema storage to supabase_storage_admin;
grant select, update on storage.buckets to supabase_storage_admin;`
// las cuatro funciones nuevas (la de reconciliar no es de ningun disparador: la llama wake_lifecycle_state)
export const FUNCIONES_CICLO = `${ENFORCE_VERSIONING_STATUS_TRANSITION}\n${PROTECT_ACTIVE_LIFECYCLE_STATES}\n${WAKE_LIFECYCLE_STATE}\n${RECONCILE_LIFECYCLE_STATE}`
// los cuatro disparadores nuevos de storage.buckets, como los enseño la s14b del 12-nov (pg_get_triggerdef)
export const DISPARADORES_CICLO = `create trigger enforce_versioning_status_transition before update of versioning_status on storage.buckets for each row execute function storage.enforce_versioning_status_transition();
create trigger protect_active_lifecycle_states before delete on storage.buckets for each row execute function storage.protect_active_lifecycle_states();
create trigger wake_lifecycle_on_policy_write after insert or update of lifecycle_configuration_generation on storage.buckets for each row execute function storage.wake_lifecycle_state();
create trigger wake_lifecycle_on_versioning_enable after update of versioning_status on storage.buckets for each row when (new.lifecycle_configuration is not null) execute function storage.wake_lifecycle_state();`
// su dueño (s14c y s14e: supabase_storage_admin) y el EXECUTE medido por la s14e en las dos que enseño (sin PUBLIC)
export const DUENO_CICLO = `alter function storage.enforce_versioning_status_transition() owner to supabase_storage_admin;
alter function storage.protect_active_lifecycle_states() owner to supabase_storage_admin;
alter function storage.wake_lifecycle_state() owner to supabase_storage_admin;
alter function storage.reconcile_lifecycle_state(text, boolean) owner to supabase_storage_admin;
revoke execute on function storage.protect_active_lifecycle_states() from public;
revoke execute on function storage.reconcile_lifecycle_state(text, boolean) from public;
grant execute on function storage.reconcile_lifecycle_state(text, boolean) to service_role;`

// CTO 13-nov (orden 1-251): LA FORMA de storage.buckets y storage.objects como la midio la s14h de produccion
// (sql/consultas/salidas/s14h-expresiones-storage-2026-11-13.csv): columnas con sus DEFAULT y la generada, los seis
// CHECK y la PK de buckets, los indices (seis con expresion o predicado), y el dueño (supabase_storage_admin) de las dos
// tablas y del enum. Va DESPUES del resto del montaje (los CHECK nombran type, versioning_status y el ciclo de vida).
// El orden de las columnas no se reproduce (la comparacion es por nombre)
export const FORMA_STORAGE = `alter table storage.buckets alter column name set not null,
  add column owner uuid, add column created_at timestamp with time zone default now(), add column updated_at timestamp with time zone default now(),
  add column avif_autodetection boolean default false, add column owner_id text;
alter table storage.buckets
  add constraint buckets_lifecycle_configuration_pair_check check (((lifecycle_configuration IS NULL) = (lifecycle_configuration_generation IS NULL))),
  add constraint buckets_lifecycle_configuration_shape_check check (((lifecycle_configuration IS NULL) OR ((jsonb_typeof(lifecycle_configuration) = 'object'::text) AND (lifecycle_configuration ? 'rules'::text) AND
CASE
    WHEN (jsonb_typeof((lifecycle_configuration -> 'rules'::text)) = 'array'::text) THEN ((jsonb_array_length((lifecycle_configuration -> 'rules'::text)) >= 1) AND (jsonb_array_length((lifecycle_configuration -> 'rules'::text)) <= 1000))
    ELSE false
END))),
  add constraint buckets_lifecycle_configuration_standard_only_check check (((type = 'STANDARD'::storage.buckettype) OR ((lifecycle_configuration IS NULL) AND (lifecycle_configuration_generation IS NULL)))),
  add constraint buckets_versioning_standard_only_check check (((type = 'STANDARD'::storage.buckettype) OR (versioning_status = 'DISABLED'::text))),
  add constraint buckets_versioning_status_check check ((versioning_status = ANY (ARRAY['DISABLED'::text, 'ENABLED'::text, 'SUSPENDED'::text])));
create unique index bname on storage.buckets using btree (name);
alter table storage.objects add column created_at timestamp with time zone default now(), add column last_accessed_at timestamp with time zone default now(),
  add column path_tokens text[] generated always as (string_to_array(name, '/'::text)) stored, add column version text, add column user_metadata jsonb,
  add column archived_at timestamp with time zone, add column is_delete_marker boolean not null default false, add column is_versioned boolean not null default false;
create index idx_objects_bucket_id_name on storage.objects using btree (bucket_id, name collate "C");
create index idx_objects_bucket_id_name_lower on storage.objects using btree (bucket_id, lower(name) collate "C");
create unique index idx_objects_current_version on storage.objects using btree (bucket_id, name collate "C") where (archived_at is null);
create index idx_objects_delete_markers on storage.objects using btree (bucket_id, name collate "C") where is_delete_marker;
create unique index idx_objects_null_version on storage.objects using btree (bucket_id, name collate "C") where (not is_versioned);
create index name_prefix_search on storage.objects using btree (name text_pattern_ops);
create index objects_archived_due_idx on storage.objects using btree (bucket_id, archived_at, name collate "C") include (id, version, is_delete_marker) where (archived_at is not null);
create unique index objects_archived_order_uq on storage.objects using btree (bucket_id, name collate "C", archived_at) where (archived_at is not null);
create unique index objects_bucket_id_name_version_key on storage.objects using btree (bucket_id, name collate "C", version) nulls not distinct;
alter table storage.buckets owner to supabase_storage_admin;
alter table storage.objects owner to supabase_storage_admin;
alter type storage.buckettype owner to supabase_storage_admin;`
