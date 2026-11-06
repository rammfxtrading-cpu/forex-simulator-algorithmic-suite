-- ============================================================================
-- sim-011 · EL SIMULADOR ANTERIOR EN SOLO LECTURA: las sesiones v0 pasan a legado, la base no las escribe ni las avanza, y el cupo no las cuenta · orden 1-233 (D-13, D-14, D-15)
-- POR QUE. Decision de Ramon (10 y 12-oct; confirmada el 6-nov 19:57, orden 1-233, que anula la P10 de la 1-193): el dia del
-- corte se retira el simulador viejo. Las sesiones v0 quedan como «Simulador anterior»: se ven (grafico, operaciones y
-- resultado, como hoy), se pueden borrar y no se pueden seguir avanzando (D-14); no cuentan en el cupo (D-15). La pantalla ya
-- no las escribe (r4n, lib/sim/legado.js); aqui la base dice lo mismo para todo lo demas: una pestaña vieja (PostgREST), la API
-- (challenge/advance, challenge/create) y las RPC que escriben en estas tablas (sim_cierre_v0, sim_avanzar_fase_v0).
-- SE APLICA DENTRO DE LA VENTANA DE MANTENIMIENTO (select public.sim_mantenimiento(true) antes: la v0 no escribe y el aviso se
-- ve), con el r4n ya en main y antes de encender la pantalla v1 (plan de corte r4, § 5).
-- QUE HACE (nada mas: ni tablas, ni columnas, ni politicas, ni permisos de tablas):
--   1 · LOCK de las cuatro tablas (SHARE ROW EXCLUSIVE: se lee, no se escribe) y el MARCADO: toda sesion motor_version = 0
--       viva (las lapidas no) sin legado → legado = true y legado_snapshot = { origen: sim-011, saldo, last_timestamp, n_trades }
--   2 · public.sim_legado_cerrada() RETURNS trigger · plpgsql, INVOKER, VOLATILE, search_path vacio, sin EXECUTE para nadie; y
--       su disparador sim_legado_cerrada BEFORE INSERT OR DELETE OR UPDATE FOR EACH ROW en sim_sessions, sim_trades,
--       session_drawings y session_chart_config: ninguna sesion v0 nueva; una sesion v0 no se cambia (ni su marca), salvo la
--       lapida exacta de las RPC de borrado y, dentro de otro disparador, lo que arrastra un borrado, en el servidor; nada se escribe en sus trades, dibujos o configuracion (el
--       alumno tampoco borra de ahi; el servidor si). Borrar la sesion, como hoy. «sim_legado_cerrada: … solo lectura …»
--   3 · el cupo: public.enforce_sim_session_limit() (sha256 16cecbd9…, s04) con la cuenta de sim_crear_sesion: raices que no
--       son legado ni lapida (CREATE OR REPLACE: misma firma, dueño, ACL, SECURITY DEFINER y search_path = public)
-- CONTEXTO COMPLETO (canonica v15): BLOQUE en la guarda y en la comprobacion final; ORIGEN antes de cada escritura;
-- CC_PARTIDA/CC_DESTINO/CC_CAMBIA con el ⟦HUECO s-contexto v15⟧ (S011-HUECO). Atomica, idempotente; errores S011-NN.
-- Comprobacion: el informe (v0 vivas sin marca de legado: 0). Vuelta atras: sql/sim-011-vuelta-atras.sql (desmarca SOLO las que
-- marco esta migracion y siguen vivas). Ensayado en PostgreSQL 17 local (pruebas/sim-011.mjs). NO APLICADA.
-- ⛔ NO se aplica por el buzon: la aplica Ramon con el OK del CTO, despues de Astra.
-- GENERADA por pruebas/genera-sim-011.mjs: NO editar a mano.
-- ============================================================================
begin;
set local search_path = pg_catalog, pg_temp;
set local lock_timeout = '5s';
DO $sim011$
DECLARE
  -- CONTEXTO COMPLETO (revisiones-suite/guardas/contexto.mjs v15, orden 1-145): la HUELLA entera del catalogo, {clave:
  -- md5}, medida con guardas/s-contexto.sql. ⟦HUECO s-contexto v15⟧: CC_PARTIDA se mide en produccion EL MISMO DIA en que
  -- se aplica; CC_DESTINO y CC_CAMBIA (las claves que cambian), con ella. Con el hueco (NULL), PARA siempre
  -- (S011-HUECO). Y ORIGEN, justo antes de cada escritura
  CC_PREFIJO constant pg_catalog.text := 'S011';
  CC_PARTIDA constant pg_catalog.jsonb := NULL;  -- ⟦HUECO s-contexto v15: CC_PARTIDA⟧
  CC_DESTINO constant pg_catalog.jsonb := NULL;  -- ⟦HUECO s-contexto v15: CC_DESTINO⟧
  CC_CAMBIA constant pg_catalog.text[] := NULL;  -- ⟦HUECO s-contexto v15: CC_CAMBIA⟧
  CC_ESPERADA pg_catalog.jsonb;
  CERRADA constant pg_catalog.text := $c$
DECLARE
  v_cliente boolean;
  v_ses uuid[];
  v_s uuid;
BEGIN
  -- sim-011 (orden 1-233, D-14): el Simulador anterior (las sesiones v0) en solo lectura. El cliente (PostgREST: authenticated o
  -- anon) no escribe nada de una sesion v0; el servidor tampoco, salvo lo que borra
  v_cliente := current_user IN ('authenticated', 'anon');
  IF TG_TABLE_NAME = 'sim_sessions' THEN
    IF TG_OP = 'DELETE' THEN
      RETURN OLD;
    END IF;
    IF TG_OP = 'INSERT' THEN
      IF NEW.motor_version IS DISTINCT FROM 1 THEN
        RAISE EXCEPTION 'sim_legado_cerrada: el Simulador anterior esta retirado: no se crean sesiones suyas (la sesion % no es del simulador nuevo); no se ha cambiado nada', NEW.id;
      END IF;
      RETURN NEW;
    END IF;
    IF NEW.legado IS DISTINCT FROM OLD.legado THEN
      RAISE EXCEPTION 'sim_legado_cerrada: la marca «Simulador anterior» de la sesion % no se cambia; no se ha cambiado nada', OLD.id;
    END IF;
    IF OLD.motor_version IS DISTINCT FROM 1 OR NEW.motor_version IS DISTINCT FROM 1 THEN
      IF NOT v_cliente THEN
        -- REV1233-R2-01/02: un UPDATE del servidor que no cambia nada pasa (sim_borrar_alumno y sim_borrar_legacy vuelven a
        -- lapidar filas que ya son lapida, con los mismos valores)
        IF pg_catalog.to_jsonb(NEW) OPERATOR(pg_catalog.=) pg_catalog.to_jsonb(OLD) THEN
          RETURN NEW;
        END IF;
        -- la lapida, EXACTAMENTE como la dejan sim_borrar_legacy y sim_borrar_alumno (sim-003): terminal → 'borrada' y, como
        -- mucho, escritor, estado, mercado, legado_snapshot y last_timestamp a NULL, balance = capital y el +1 de rev_saldo.
        -- Tambien sobre una lapida que ya lo era (REV1233-R2-02: al borrar la madre se vuelve a lapidar la hija, y su
        -- last_timestamp, que sim-005 no deja bajar, no llego a NULL la primera vez)
        IF NEW.terminal IS NOT DISTINCT FROM 'borrada'
           AND (pg_catalog.to_jsonb(NEW) OPERATOR(pg_catalog.-) ARRAY['terminal', 'escritor', 'estado', 'mercado', 'legado_snapshot', 'last_timestamp', 'balance', 'rev_saldo']::text[])
               OPERATOR(pg_catalog.=) (pg_catalog.to_jsonb(OLD) OPERATOR(pg_catalog.-) ARRAY['terminal', 'escritor', 'estado', 'mercado', 'legado_snapshot', 'last_timestamp', 'balance', 'rev_saldo']::text[])
           AND (NEW.escritor IS NULL OR NEW.escritor IS NOT DISTINCT FROM OLD.escritor)
           AND (NEW.estado IS NULL OR NEW.estado IS NOT DISTINCT FROM OLD.estado)
           AND (NEW.mercado IS NULL OR NEW.mercado IS NOT DISTINCT FROM OLD.mercado)
           AND (NEW.legado_snapshot IS NULL OR NEW.legado_snapshot IS NOT DISTINCT FROM OLD.legado_snapshot)
           AND (NEW.last_timestamp IS NULL OR NEW.last_timestamp IS NOT DISTINCT FROM OLD.last_timestamp)
           AND (NEW.balance IS NOT DISTINCT FROM OLD.balance OR NEW.balance IS NOT DISTINCT FROM NEW.capital) THEN
          RETURN NEW;
        END IF;
        -- SOLO dentro de otro disparador (pg_trigger_depth() > 1): el +1 de rev_saldo de sim_trades_rev_saldo (al borrar sus
        -- trades) y el SET NULL de la FK de la madre (al borrarla); nada mas cambia
        IF pg_catalog.pg_trigger_depth() OPERATOR(pg_catalog.>) 1
           AND (pg_catalog.to_jsonb(NEW) OPERATOR(pg_catalog.-) ARRAY['rev_saldo', 'challenge_parent_id']::text[])
             OPERATOR(pg_catalog.=) (pg_catalog.to_jsonb(OLD) OPERATOR(pg_catalog.-) ARRAY['rev_saldo', 'challenge_parent_id']::text[])
           AND (NEW.challenge_parent_id IS NOT DISTINCT FROM OLD.challenge_parent_id OR NEW.challenge_parent_id IS NULL) THEN
          RETURN NEW;
        END IF;
      END IF;
      RAISE EXCEPTION 'sim_legado_cerrada: la sesion % es del Simulador anterior: solo lectura; no se ha cambiado nada', OLD.id;
    END IF;
    RETURN NEW;
  END IF;
  -- sim_trades, session_drawings, session_chart_config: la sesion de la fila (la vieja y la nueva)
  v_ses := ARRAY[CASE WHEN TG_OP = 'INSERT' THEN NULL ELSE OLD.session_id END, CASE WHEN TG_OP = 'DELETE' THEN NULL ELSE NEW.session_id END];
  IF TG_OP = 'DELETE' THEN
    -- borrar: el servidor siempre (wipe, RPC de borrado, cascadas); el alumno, solo lo de una lapida o de una sesion que ya no esta
    IF NOT v_cliente THEN
      RETURN OLD;
    END IF;
    SELECT min(s.id::text)::uuid INTO v_s FROM public.sim_sessions s
     WHERE s.id = ANY (v_ses) AND s.motor_version IS DISTINCT FROM 1 AND s.terminal IS DISTINCT FROM 'borrada';
    IF v_s IS NOT NULL THEN
      RAISE EXCEPTION 'sim_legado_cerrada: la sesion % es del Simulador anterior: solo lectura; no se ha cambiado nada', v_s;
    END IF;
    RETURN OLD;
  END IF;
  SELECT min(s.id::text)::uuid INTO v_s FROM public.sim_sessions s WHERE s.id = ANY (v_ses) AND s.motor_version IS DISTINCT FROM 1;
  IF v_s IS NOT NULL THEN
    RAISE EXCEPTION 'sim_legado_cerrada: la sesion % es del Simulador anterior: solo lectura; no se ha cambiado nada', v_s;
  END IF;
  RETURN NEW;
END
$c$;
  CUPO_VIEJO constant pg_catalog.text := $c$
declare
  v_plan  text;
  v_limit int;
  v_count int;
begin
  -- Las fases hijas de un challenge (parent_id no nulo) no consumen cupo:
  -- son continuacion de una challenge ya contada. Dejar pasar siempre.
  if new.challenge_parent_id is not null then
    return new;
  end if;

  select plan into v_plan from public.profiles where id = new.user_id;
  if v_plan is null then
    v_plan := 'basic';
  end if;

  if v_plan = 'extra' then
    v_limit := 12;
  else
    v_limit := 6;
  end if;

  -- Cuenta solo filas raiz (cada practice y cada challenge una vez).
  select count(*) into v_count
  from public.sim_sessions
  where user_id = new.user_id
    and challenge_parent_id is null;

  if v_count >= v_limit then
    raise exception 'Limite de sesiones alcanzado para el plan % (max %).', v_plan, v_limit
      using errcode = 'P0001';
  end if;

  return new;
end;
$c$;
  CUPO_NUEVO constant pg_catalog.text := $c$
declare
  v_plan  text;
  v_limit int;
  v_count int;
begin
  -- Las fases hijas de un challenge (parent_id no nulo) no consumen cupo:
  -- son continuacion de una challenge ya contada. Dejar pasar siempre.
  if new.challenge_parent_id is not null then
    return new;
  end if;

  select plan into v_plan from public.profiles where id = new.user_id;
  if v_plan is null then
    v_plan := 'basic';
  end if;

  if v_plan = 'extra' then
    v_limit := 12;
  else
    v_limit := 6;
  end if;

  -- Cuenta solo filas raiz (cada practice y cada challenge una vez).
  select count(*) into v_count
  from public.sim_sessions
  where user_id = new.user_id
    and challenge_parent_id is null
    -- sim-011 (orden 1-233; decision de Ramon del 10-oct): el Simulador anterior (legado) y las lapidas no cuentan, como en
    -- sim_crear_sesion (sim-003)
    and not legado
    and terminal is distinct from 'borrada';

  if v_count >= v_limit then
    raise exception 'Limite de sesiones alcanzado para el plan % (max %).', v_plan, v_limit
      using errcode = 'P0001';
  end if;

  return new;
end;
$c$;
  SHA_CUPO_VIEJO constant pg_catalog.text := '16cecbd9686b423fa48e75a8a18bfa0a99bff07382c0c5438bc7ba402ae67505';
  SHA_CUPO_NUEVO constant pg_catalog.text := 'd69a71d7debc43b4f560adf9c21ba31758ccb656ff8cbc06de6b2ebb81496716';
  SHA_CERRADA constant pg_catalog.text := 'e8a9d05ec0b9813fac64c5d366635be67790ffc81bed72c29afdf9b332e7ad20';
  DISPARADORES constant pg_catalog.text[] := ARRAY['CREATE TRIGGER sim_legado_cerrada BEFORE INSERT OR DELETE OR UPDATE ON public.sim_sessions FOR EACH ROW EXECUTE FUNCTION public.sim_legado_cerrada()',
    'CREATE TRIGGER sim_legado_cerrada BEFORE INSERT OR DELETE OR UPDATE ON public.sim_trades FOR EACH ROW EXECUTE FUNCTION public.sim_legado_cerrada()',
    'CREATE TRIGGER sim_legado_cerrada BEFORE INSERT OR DELETE OR UPDATE ON public.session_drawings FOR EACH ROW EXECUTE FUNCTION public.sim_legado_cerrada()',
    'CREATE TRIGGER sim_legado_cerrada BEFORE INSERT OR DELETE OR UPDATE ON public.session_chart_config FOR EACH ROW EXECUTE FUNCTION public.sim_legado_cerrada()'];
  hay_f pg_catalog.int4;
  hay_t pg_catalog.int4;
  f_ok pg_catalog.bool;
  t_ok pg_catalog.bool;
  cupo pg_catalog.text;
  v_cupo_acl pg_catalog.text;
  v_cupo_dueno pg_catalog.oid;
  v_sin_marca pg_catalog.int8;
  v_marcadas pg_catalog.int8;
  estado pg_catalog.text;
BEGIN
  -- 00 · la guarda: el contexto de resolucion, lo primero
  IF pg_catalog.current_setting('search_path') OPERATOR(pg_catalog.<>) 'pg_catalog, pg_temp' THEN
    RAISE EXCEPTION 'S011-00: el search_path no es «pg_catalog, pg_temp»: pegala ENTERA, con su BEGIN. Nada aplicado';
  END IF;
  -- ⟦HUECO s-contexto v15⟧: sin la huella del dia, PARA antes de mirar nada
  IF CC_PARTIDA IS NULL OR CC_DESTINO IS NULL OR CC_CAMBIA IS NULL THEN
    RAISE EXCEPTION '%-HUECO: CC_PARTIDA, CC_DESTINO y CC_CAMBIA sin medir (⟦HUECO s-contexto v15⟧): se miden con guardas/s-contexto.sql EL MISMO DIA en que se aplica. Nada cambiado', CC_PREFIJO;
  END IF;
  IF pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(CUPO_VIEJO, 'UTF8')), 'hex') OPERATOR(pg_catalog.<>) SHA_CUPO_VIEJO
     OR pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(CUPO_NUEVO, 'UTF8')), 'hex') OPERATOR(pg_catalog.<>) SHA_CUPO_NUEVO
     OR pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(CERRADA, 'UTF8')), 'hex') OPERATOR(pg_catalog.<>) SHA_CERRADA THEN
    RAISE EXCEPTION 'S011-00: los cuerpos de este fichero no son los suyos (sha256). Nada aplicado';
  END IF;
  IF pg_catalog.to_regprocedure('public.enforce_sim_session_limit()') IS NULL
     OR NOT EXISTS (SELECT FROM pg_catalog.pg_attribute a WHERE a.attrelid OPERATOR(pg_catalog.=) 'public.sim_sessions'::pg_catalog.regclass
                     AND a.attname OPERATOR(pg_catalog.=) 'legado_snapshot' AND NOT a.attisdropped)
     OR NOT EXISTS (SELECT FROM pg_catalog.pg_attribute a WHERE a.attrelid OPERATOR(pg_catalog.=) 'public.sim_sessions'::pg_catalog.regclass
                     AND a.attname OPERATOR(pg_catalog.=) 'rev_saldo' AND NOT a.attisdropped) THEN
    RAISE EXCEPTION 'S011-00: faltan public.enforce_sim_session_limit() (s04), sim_sessions.legado_snapshot (sim-003) o sim_sessions.rev_saldo (sim-004a). Nada aplicado';
  END IF;
  -- 01 · en que estado esta (lo demas lo decide el contexto completo)
  hay_f := NULL; hay_t := NULL; f_ok := NULL; t_ok := NULL; cupo := NULL;
  SELECT pg_catalog.count(*)::pg_catalog.int4, pg_catalog.bool_and(p.prosrc OPERATOR(pg_catalog.=) CERRADA AND NOT p.prosecdef
           AND p.prorettype OPERATOR(pg_catalog.=) 'pg_catalog.trigger'::pg_catalog.regtype AND p.provolatile OPERATOR(pg_catalog.=) 'v'
           AND p.proconfig OPERATOR(pg_catalog.=) ARRAY['search_path=""']::pg_catalog.text[]
           AND NOT pg_catalog.has_function_privilege('anon', p.oid, 'EXECUTE') AND NOT pg_catalog.has_function_privilege('authenticated', p.oid, 'EXECUTE')
           AND NOT pg_catalog.has_function_privilege('service_role', p.oid, 'EXECUTE'))
    INTO hay_f, f_ok FROM pg_catalog.pg_proc p
   WHERE p.pronamespace OPERATOR(pg_catalog.=) 'public'::pg_catalog.regnamespace AND p.proname OPERATOR(pg_catalog.=) 'sim_legado_cerrada';
  SELECT pg_catalog.count(*)::pg_catalog.int4, pg_catalog.bool_and(pg_catalog.pg_get_triggerdef(t.oid) OPERATOR(pg_catalog.=) ANY (DISPARADORES) AND t.tgenabled OPERATOR(pg_catalog.=) 'O')
    INTO hay_t, t_ok FROM pg_catalog.pg_trigger t WHERE t.tgname OPERATOR(pg_catalog.=) 'sim_legado_cerrada';
  SELECT CASE WHEN NOT (p.prolang OPERATOR(pg_catalog.=) (SELECT l.oid FROM pg_catalog.pg_language l WHERE l.lanname OPERATOR(pg_catalog.=) 'plpgsql')
           AND p.prosecdef AND p.provolatile OPERATOR(pg_catalog.=) 'v' AND p.proconfig OPERATOR(pg_catalog.=) ARRAY['search_path=public']::pg_catalog.text[]
           AND p.prorettype OPERATOR(pg_catalog.=) 'pg_catalog.trigger'::pg_catalog.regtype) THEN 'atributos' WHEN p.prosrc OPERATOR(pg_catalog.=) CUPO_VIEJO THEN 'viejo'
              WHEN p.prosrc OPERATOR(pg_catalog.=) CUPO_NUEVO THEN 'nuevo' ELSE 'otro' END
    INTO cupo FROM pg_catalog.pg_proc p WHERE p.oid OPERATOR(pg_catalog.=) pg_catalog.to_regprocedure('public.enforce_sim_session_limit()');
  SELECT pg_catalog.count(*) INTO v_sin_marca FROM public.sim_sessions s WHERE s.motor_version OPERATOR(pg_catalog.=) 0 AND NOT s.legado AND s.terminal IS DISTINCT FROM 'borrada';
  SELECT pg_catalog.count(*) INTO v_marcadas FROM public.sim_sessions s WHERE s.legado AND (s.legado_snapshot OPERATOR(pg_catalog.->>) 'origen') OPERATOR(pg_catalog.=) 'sim-011';
  IF hay_f OPERATOR(pg_catalog.=) 0 AND hay_t OPERATOR(pg_catalog.=) 0 AND cupo OPERATOR(pg_catalog.=) 'viejo' THEN estado := 'partida';
  ELSIF hay_f OPERATOR(pg_catalog.=) 1 AND f_ok AND hay_t OPERATOR(pg_catalog.=) 4 AND t_ok AND cupo OPERATOR(pg_catalog.=) 'nuevo' THEN estado := 'destino';
  ELSE
    RAISE EXCEPTION 'S011-01: ni partida ni destino (funcion: % %, disparadores: % %, cupo: %). Nada cambiado; avisar al CTO', hay_f, f_ok, hay_t, t_ok, cupo;
  END IF;
  -- el cupo conserva dueño y ACL (se comparan al final)
  SELECT p.proowner, COALESCE(p.proacl::pg_catalog.text, '-') INTO v_cupo_dueno, v_cupo_acl FROM pg_catalog.pg_proc p
   WHERE p.oid OPERATOR(pg_catalog.=) pg_catalog.to_regprocedure('public.enforce_sim_session_limit()');
  -- 02 · el contexto completo, ANTES del «ya estaba hecho»
  CC_ESPERADA := CASE estado WHEN 'destino' THEN CC_DESTINO ELSE CC_PARTIDA END;
  -- ⟦contexto-completo v15 · revisiones-suite/guardas/contexto.mjs · NO EDITAR A MANO⟧
  DECLARE
    cc_h pg_catalog.jsonb;
    cc_v pg_catalog.text;
    cc_d pg_catalog.text;
    cc_k pg_catalog.record;
    cc_n pg_catalog.int8;
    cc_rs pg_catalog.text;
    cc_aj pg_catalog.text[];
    cc_mal pg_catalog.text := '';
  BEGIN
    IF pg_catalog.current_setting('session_replication_role') OPERATOR(pg_catalog.<>) 'origin' THEN
      cc_mal := cc_mal OPERATOR(pg_catalog.||) 'session_replication_role=' OPERATOR(pg_catalog.||) pg_catalog.current_setting('session_replication_role') OPERATOR(pg_catalog.||) '; ';
    END IF;
    -- MCQ-02: una consulta de solo lectura, con una sola instantánea para el bloque y su veredicto
    IF pg_catalog.current_setting('transaction_read_only') OPERATOR(pg_catalog.=) 'on'
       AND pg_catalog.current_setting('transaction_isolation') OPERATOR(pg_catalog.<>) ALL (ARRAY['repeatable read', 'serializable']) THEN
      cc_mal := cc_mal OPERATOR(pg_catalog.||) 'una consulta de solo lectura va en BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY (es ' OPERATOR(pg_catalog.||) pg_catalog.current_setting('transaction_isolation') OPERATOR(pg_catalog.||) '); ';
    END IF;
    -- CANON6-01: las tres huellas declaradas, objetos JSON con un md5 (32 hex) por clave; NULL o cualquier otra forma PARA
    -- antes de comparar nada (una comparación con NULL no puede dar «sin diferencias»)
    IF CC_PARTIDA IS NULL OR CC_DESTINO IS NULL OR CC_ESPERADA IS NULL
       OR pg_catalog.jsonb_typeof(CC_PARTIDA) IS DISTINCT FROM 'object' OR pg_catalog.jsonb_typeof(CC_DESTINO) IS DISTINCT FROM 'object'
       OR pg_catalog.jsonb_typeof(CC_ESPERADA) IS DISTINCT FROM 'object' THEN
      RAISE EXCEPTION '%-CC: el contexto no es el esperado: CC_PARTIDA, CC_DESTINO y CC_ESPERADA tienen que ser objetos JSON (no NULL). Nada cambiado; avisar al CTO', CC_PREFIJO;
    END IF;
    IF EXISTS (SELECT FROM pg_catalog.jsonb_each(CC_PARTIDA) e WHERE pg_catalog.jsonb_typeof(e.value) IS DISTINCT FROM 'string' OR (e.value OPERATOR(pg_catalog.#>>) '{}') OPERATOR(pg_catalog.!~) '^[0-9a-f]{32}$')
       OR EXISTS (SELECT FROM pg_catalog.jsonb_each(CC_DESTINO) e WHERE pg_catalog.jsonb_typeof(e.value) IS DISTINCT FROM 'string' OR (e.value OPERATOR(pg_catalog.#>>) '{}') OPERATOR(pg_catalog.!~) '^[0-9a-f]{32}$')
       OR NOT (CC_PARTIDA OPERATOR(pg_catalog.?) 'global') OR NOT (CC_DESTINO OPERATOR(pg_catalog.?) 'global') THEN
      RAISE EXCEPTION '%-CC: el contexto no es el esperado: CC_PARTIDA y CC_DESTINO tienen que llevar un md5 por clave (y la clave global). Nada cambiado; avisar al CTO', CC_PREFIJO;
    END IF;
    -- CANON6-05: CC_CAMBIA, un ARRAY de claves (sin NULL, sin repetidas, ordenado), igual a la diferencia entre la partida y el
    -- destino comparada como array (nunca como texto unido)
    IF CC_CAMBIA IS NULL OR pg_catalog.array_position(CC_CAMBIA, NULL) IS NOT NULL
       OR pg_catalog.cardinality(CC_CAMBIA) OPERATOR(pg_catalog.<>) (SELECT pg_catalog.count(DISTINCT z.z)::pg_catalog.int4 FROM pg_catalog.unnest(CC_CAMBIA) z(z)) THEN
      cc_mal := cc_mal OPERATOR(pg_catalog.||) 'CC_CAMBIA tiene NULL o claves repetidas; ';
    END IF;
    IF COALESCE((SELECT pg_catalog.array_agg(z.k ORDER BY z.k COLLATE pg_catalog."C") FROM pg_catalog.jsonb_object_keys(CC_PARTIDA OPERATOR(pg_catalog.||) CC_DESTINO) z(k)
                  WHERE COALESCE(CC_PARTIDA OPERATOR(pg_catalog.->>) z.k, 'ausente') OPERATOR(pg_catalog.<>) COALESCE(CC_DESTINO OPERATOR(pg_catalog.->>) z.k, 'ausente')), '{}'::pg_catalog.text[])
       IS DISTINCT FROM COALESCE((SELECT pg_catalog.array_agg(z.z ORDER BY z.z COLLATE pg_catalog."C") FROM pg_catalog.unnest(CC_CAMBIA) z(z)), '{}'::pg_catalog.text[]) THEN
      SELECT pg_catalog.string_agg(z.k, ', ' ORDER BY z.k COLLATE pg_catalog."C") INTO cc_d FROM pg_catalog.jsonb_object_keys(CC_PARTIDA OPERATOR(pg_catalog.||) CC_DESTINO) z(k)
       WHERE COALESCE(CC_PARTIDA OPERATOR(pg_catalog.->>) z.k, 'ausente') OPERATOR(pg_catalog.<>) COALESCE(CC_DESTINO OPERATOR(pg_catalog.->>) z.k, 'ausente');
      cc_mal := cc_mal OPERATOR(pg_catalog.||) 'CC_CAMBIA no es la diferencia entre CC_PARTIDA y CC_DESTINO (' OPERATOR(pg_catalog.||) COALESCE(cc_d, '-') OPERATOR(pg_catalog.||) '); ';
    END IF;
    IF CC_ESPERADA IS DISTINCT FROM CC_PARTIDA AND CC_ESPERADA IS DISTINCT FROM CC_DESTINO THEN
      cc_mal := cc_mal OPERATOR(pg_catalog.||) 'CC_ESPERADA no es ni CC_PARTIDA ni CC_DESTINO; ';
    END IF;
    -- la HUELLA ENTERA, contra lo esperado: cualquier clave distinta, de más o de menos («ausente» en un lado)
    -- CANON7-03 (v8) y CANON8-03 (v9): la huella se mide con un entorno de escritura FIJO (AJUSTES: identificadores,
    -- bytea, fechas, intervalos, zona, float, cadenas y search_path), local, y se devuelve el de antes
    cc_aj := ARRAY[pg_catalog.current_setting('quote_all_identifiers'), pg_catalog.current_setting('bytea_output'), pg_catalog.current_setting('DateStyle'), pg_catalog.current_setting('IntervalStyle'), pg_catalog.current_setting('TimeZone'), pg_catalog.current_setting('extra_float_digits'), pg_catalog.current_setting('standard_conforming_strings'), pg_catalog.current_setting('search_path'), pg_catalog.current_setting('lc_monetary'), pg_catalog.current_setting('lc_numeric'), pg_catalog.current_setting('lc_time'), pg_catalog.current_setting('xmloption'), pg_catalog.current_setting('xmlbinary')];
    PERFORM pg_catalog.set_config('quote_all_identifiers', 'off', true);
    PERFORM pg_catalog.set_config('bytea_output', 'hex', true);
    PERFORM pg_catalog.set_config('DateStyle', 'ISO, MDY', true);
    PERFORM pg_catalog.set_config('IntervalStyle', 'postgres', true);
    PERFORM pg_catalog.set_config('TimeZone', 'UTC', true);
    PERFORM pg_catalog.set_config('extra_float_digits', '1', true);
    PERFORM pg_catalog.set_config('standard_conforming_strings', 'on', true);
    PERFORM pg_catalog.set_config('search_path', 'pg_catalog, pg_temp', true);
    PERFORM pg_catalog.set_config('lc_monetary', 'C', true);
    PERFORM pg_catalog.set_config('lc_numeric', 'C', true);
    PERFORM pg_catalog.set_config('lc_time', 'C', true);
    PERFORM pg_catalog.set_config('xmloption', 'content', true);
    PERFORM pg_catalog.set_config('xmlbinary', 'base64', true);
    cc_h := (SELECT pg_catalog.jsonb_object_agg(h.k, pg_catalog.md5(COALESCE(h.v, '∅'))) FROM (
      SELECT 'rel:' OPERATOR(pg_catalog.||) c.oid::pg_catalog.regclass::pg_catalog.text k, (SELECT (SELECT pg_catalog.jsonb_build_object(
        'disp', (SELECT pg_catalog.jsonb_object_agg(t.tgname::pg_catalog.text, pg_catalog.jsonb_build_object('enabled', t.tgenabled::pg_catalog.text,
                   'def', pg_catalog.md5(pg_catalog.pg_get_triggerdef(t.oid)), 'funcion', t.tgfoid::pg_catalog.regprocedure::pg_catalog.text, 'ficha', (SELECT pg_catalog.jsonb_build_object(
        'dueño', (SELECT cc_r.rolname::pg_catalog.text FROM pg_catalog.pg_roles cc_r WHERE cc_r.oid OPERATOR(pg_catalog.=) p.proowner),
        'dueño_rol', (SELECT pg_catalog.jsonb_build_object('super', r.rolsuper, 'bypassrls', r.rolbypassrls, 'login', r.rolcanlogin, 'inherit', r.rolinherit,
          'createrole', r.rolcreaterole, 'createdb', r.rolcreatedb, 'replication', r.rolreplication,
          'config', (SELECT pg_catalog.jsonb_agg(z.z ORDER BY z.z COLLATE pg_catalog."C") FROM pg_catalog.unnest(r.rolconfig) z(z)),
          'miembro_de', (WITH RECURSIVE cc_up(oid) AS (SELECT r.oid UNION SELECT m.roleid FROM pg_catalog.pg_auth_members m JOIN cc_up ON m.member OPERATOR(pg_catalog.=) cc_up.oid)
            SELECT pg_catalog.jsonb_agg(pg_catalog.jsonb_build_array((SELECT cc_r.rolname::pg_catalog.text FROM pg_catalog.pg_roles cc_r WHERE cc_r.oid OPERATOR(pg_catalog.=) m.member), (SELECT cc_r.rolname::pg_catalog.text FROM pg_catalog.pg_roles cc_r WHERE cc_r.oid OPERATOR(pg_catalog.=) m.roleid),
                     m.admin_option, m.inherit_option, m.set_option, (SELECT u.rolsuper OR u.rolbypassrls FROM pg_catalog.pg_roles u WHERE u.oid OPERATOR(pg_catalog.=) m.roleid))
                     ORDER BY (SELECT cc_r.rolname::pg_catalog.text FROM pg_catalog.pg_roles cc_r WHERE cc_r.oid OPERATOR(pg_catalog.=) m.member) COLLATE pg_catalog."C", (SELECT cc_r.rolname::pg_catalog.text FROM pg_catalog.pg_roles cc_r WHERE cc_r.oid OPERATOR(pg_catalog.=) m.roleid) COLLATE pg_catalog."C")
              FROM pg_catalog.pg_auth_members m WHERE m.member OPERATOR(pg_catalog.=) ANY (SELECT cc_up.oid FROM cc_up)))
        FROM pg_catalog.pg_roles r WHERE r.oid OPERATOR(pg_catalog.=) p.proowner),
        'acl', pg_catalog.to_jsonb(p.proacl::pg_catalog.text[]),
        'ret', p.prorettype::pg_catalog.regtype::pg_catalog.text,
        'setof', p.proretset,
        'args', (SELECT pg_catalog.jsonb_agg(t.t::pg_catalog.regtype::pg_catalog.text ORDER BY t.o) FROM pg_catalog.unnest(p.proargtypes::pg_catalog.oid[]) WITH ORDINALITY t(t, o)),
        'todos', (SELECT pg_catalog.jsonb_agg(t.t::pg_catalog.regtype::pg_catalog.text ORDER BY t.o) FROM pg_catalog.unnest(p.proallargtypes) WITH ORDINALITY t(t, o)),
        'modos', pg_catalog.to_jsonb(p.proargmodes::pg_catalog.text[]),
        'nombres', pg_catalog.to_jsonb(p.proargnames),
        'ndefaults', p.pronargdefaults,
        'defaults', pg_catalog.md5(pg_catalog.pg_get_expr(p.proargdefaults, 0::pg_catalog.oid)),
        'variadic', p.provariadic::pg_catalog.regtype::pg_catalog.text,
        'config', (SELECT pg_catalog.jsonb_agg(c.c ORDER BY c.c COLLATE pg_catalog."C") FROM pg_catalog.unnest(p.proconfig) c(c)),
        'vol', p.provolatile::pg_catalog.text,
        'strict', p.proisstrict,
        'definer', p.prosecdef,
        'leakproof', p.proleakproof,
        'par', p.proparallel::pg_catalog.text,
        'cost', p.procost,
        'rows', p.prorows,
        'kind', p.prokind::pg_catalog.text,
        'lang', l.lanname::pg_catalog.text,
        'soporte', p.prosupport::pg_catalog.text,
        'bin', p.probin,
        'cuerpo', pg_catalog.md5(p.prosrc),
        'sqlbody', pg_catalog.md5(pg_catalog.pg_get_function_sqlbody(p.oid)),
        'trf', (SELECT pg_catalog.jsonb_agg(t.t::pg_catalog.regtype::pg_catalog.text ORDER BY t.o) FROM pg_catalog.unnest(p.protrftypes) WITH ORDINALITY t(t, o)),
        'rettipo', (SELECT pg_catalog.jsonb_agg(pg_catalog.jsonb_build_array(a.attname::pg_catalog.text, pg_catalog.format_type(a.atttypid, a.atttypmod)) ORDER BY a.attnum)
          FROM pg_catalog.pg_type y JOIN pg_catalog.pg_attribute a ON a.attrelid OPERATOR(pg_catalog.=) y.typrelid
         WHERE y.oid OPERATOR(pg_catalog.=) p.prorettype AND a.attnum OPERATOR(pg_catalog.>) 0 AND NOT a.attisdropped),
        'homonimos', (SELECT pg_catalog.jsonb_agg(o.oid::pg_catalog.regprocedure::pg_catalog.text ORDER BY o.oid::pg_catalog.regprocedure::pg_catalog.text COLLATE pg_catalog."C")
          FROM pg_catalog.pg_proc o WHERE o.proname OPERATOR(pg_catalog.=) p.proname AND o.pronamespace OPERATOR(pg_catalog.=) p.pronamespace),
        'fila', ((pg_catalog.to_jsonb(p) OPERATOR(pg_catalog.-) (SELECT pg_catalog.array_agg(a.attname::pg_catalog.text) FROM pg_catalog.pg_attribute a
         WHERE a.attrelid OPERATOR(pg_catalog.=) 'pg_catalog.pg_proc'::pg_catalog.regclass AND a.attnum OPERATOR(pg_catalog.>) 0
           AND (pg_catalog.format_type(a.atttypid, NULL) OPERATOR(pg_catalog.=) ANY (ARRAY['oid', 'oid[]', 'regproc', 'regproc[]', 'regprocedure', 'regclass', 'regtype', 'regtype[]', 'regnamespace', 'regrole', 'regcollation',
                   'regoperator', 'regconfig', 'regdictionary', 'oidvector', 'int2vector', 'pg_node_tree', 'xid', 'xid8', 'pg_lsn']::pg_catalog.text[]) OR a.atttypid OPERATOR(pg_catalog.=) 'pg_catalog.timestamptz'::pg_catalog.regtype OR a.attname OPERATOR(pg_catalog.=) ANY (ARRAY['prosrc', 'proname']::pg_catalog.name[]))))
       OPERATOR(pg_catalog.||) COALESCE((SELECT pg_catalog.jsonb_object_agg(a.attname::pg_catalog.text,
           pg_catalog.to_jsonb(pg_catalog.timezone('UTC'::pg_catalog.text, (pg_catalog.to_jsonb(p) OPERATOR(pg_catalog.->>) a.attname::pg_catalog.text)::pg_catalog.timestamptz)))
         FROM pg_catalog.pg_attribute a WHERE a.attrelid OPERATOR(pg_catalog.=) 'pg_catalog.pg_proc'::pg_catalog.regclass AND a.attnum OPERATOR(pg_catalog.>) 0
           AND a.atttypid OPERATOR(pg_catalog.=) 'pg_catalog.timestamptz'::pg_catalog.regtype AND NOT (false OR a.attname OPERATOR(pg_catalog.=) ANY (ARRAY['prosrc', 'proname']::pg_catalog.name[]))), '{}'::pg_catalog.jsonb))) FROM pg_catalog.pg_proc p JOIN pg_catalog.pg_language l ON l.oid OPERATOR(pg_catalog.=) p.prolang WHERE p.oid OPERATOR(pg_catalog.=) t.tgfoid),
                   'fila', ((pg_catalog.to_jsonb(t) OPERATOR(pg_catalog.-) (SELECT pg_catalog.array_agg(a.attname::pg_catalog.text) FROM pg_catalog.pg_attribute a
         WHERE a.attrelid OPERATOR(pg_catalog.=) 'pg_catalog.pg_trigger'::pg_catalog.regclass AND a.attnum OPERATOR(pg_catalog.>) 0
           AND (pg_catalog.format_type(a.atttypid, NULL) OPERATOR(pg_catalog.=) ANY (ARRAY['oid', 'oid[]', 'regproc', 'regproc[]', 'regprocedure', 'regclass', 'regtype', 'regtype[]', 'regnamespace', 'regrole', 'regcollation',
                   'regoperator', 'regconfig', 'regdictionary', 'oidvector', 'int2vector', 'pg_node_tree', 'xid', 'xid8', 'pg_lsn']::pg_catalog.text[]) OR a.atttypid OPERATOR(pg_catalog.=) 'pg_catalog.timestamptz'::pg_catalog.regtype OR a.attname OPERATOR(pg_catalog.=) ANY (ARRAY['tgname']::pg_catalog.name[]))))
       OPERATOR(pg_catalog.||) COALESCE((SELECT pg_catalog.jsonb_object_agg(a.attname::pg_catalog.text,
           pg_catalog.to_jsonb(pg_catalog.timezone('UTC'::pg_catalog.text, (pg_catalog.to_jsonb(t) OPERATOR(pg_catalog.->>) a.attname::pg_catalog.text)::pg_catalog.timestamptz)))
         FROM pg_catalog.pg_attribute a WHERE a.attrelid OPERATOR(pg_catalog.=) 'pg_catalog.pg_trigger'::pg_catalog.regclass AND a.attnum OPERATOR(pg_catalog.>) 0
           AND a.atttypid OPERATOR(pg_catalog.=) 'pg_catalog.timestamptz'::pg_catalog.regtype AND NOT (false OR a.attname OPERATOR(pg_catalog.=) ANY (ARRAY['tgname']::pg_catalog.name[]))), '{}'::pg_catalog.jsonb))))
          FROM pg_catalog.pg_trigger t WHERE t.tgrelid OPERATOR(pg_catalog.=) cc_t AND NOT t.tgisinternal),
        'internos', (SELECT pg_catalog.jsonb_agg(pg_catalog.jsonb_build_array(k.conname::pg_catalog.text, t.tgrelid::pg_catalog.regclass::pg_catalog.text, t.tgtype,
                   t.tgenabled::pg_catalog.text, t.tgfoid::pg_catalog.regprocedure::pg_catalog.text, t.tgdeferrable, t.tginitdeferred)
                   ORDER BY k.conname::pg_catalog.text COLLATE pg_catalog."C", t.tgrelid::pg_catalog.regclass::pg_catalog.text COLLATE pg_catalog."C", t.tgtype, t.tgfoid::pg_catalog.regprocedure::pg_catalog.text COLLATE pg_catalog."C")
          FROM pg_catalog.pg_trigger t JOIN pg_catalog.pg_constraint k ON k.oid OPERATOR(pg_catalog.=) t.tgconstraint
         WHERE t.tgisinternal AND (k.conrelid OPERATOR(pg_catalog.=) cc_t OR k.confrelid OPERATOR(pg_catalog.=) cc_t)),
        'restricciones', (SELECT pg_catalog.jsonb_object_agg(k.conname::pg_catalog.text, pg_catalog.jsonb_build_object('tipo', k.contype::pg_catalog.text, 'validada', k.convalidated,
                   'diferible', k.condeferrable, 'diferida', k.condeferred, 'local', k.conislocal, 'noinherit', k.connoinherit, 'def', pg_catalog.md5(pg_catalog.pg_get_constraintdef(k.oid)),
                   'fila', ((pg_catalog.to_jsonb(k) OPERATOR(pg_catalog.-) (SELECT pg_catalog.array_agg(a.attname::pg_catalog.text) FROM pg_catalog.pg_attribute a
         WHERE a.attrelid OPERATOR(pg_catalog.=) 'pg_catalog.pg_constraint'::pg_catalog.regclass AND a.attnum OPERATOR(pg_catalog.>) 0
           AND (pg_catalog.format_type(a.atttypid, NULL) OPERATOR(pg_catalog.=) ANY (ARRAY['oid', 'oid[]', 'regproc', 'regproc[]', 'regprocedure', 'regclass', 'regtype', 'regtype[]', 'regnamespace', 'regrole', 'regcollation',
                   'regoperator', 'regconfig', 'regdictionary', 'oidvector', 'int2vector', 'pg_node_tree', 'xid', 'xid8', 'pg_lsn']::pg_catalog.text[]) OR a.atttypid OPERATOR(pg_catalog.=) 'pg_catalog.timestamptz'::pg_catalog.regtype OR a.attname OPERATOR(pg_catalog.=) ANY (ARRAY['conname', 'conkey', 'confkey', 'confdelsetcols']::pg_catalog.name[]))))
       OPERATOR(pg_catalog.||) COALESCE((SELECT pg_catalog.jsonb_object_agg(a.attname::pg_catalog.text,
           pg_catalog.to_jsonb(pg_catalog.timezone('UTC'::pg_catalog.text, (pg_catalog.to_jsonb(k) OPERATOR(pg_catalog.->>) a.attname::pg_catalog.text)::pg_catalog.timestamptz)))
         FROM pg_catalog.pg_attribute a WHERE a.attrelid OPERATOR(pg_catalog.=) 'pg_catalog.pg_constraint'::pg_catalog.regclass AND a.attnum OPERATOR(pg_catalog.>) 0
           AND a.atttypid OPERATOR(pg_catalog.=) 'pg_catalog.timestamptz'::pg_catalog.regtype AND NOT (false OR a.attname OPERATOR(pg_catalog.=) ANY (ARRAY['conname', 'conkey', 'confkey', 'confdelsetcols']::pg_catalog.name[]))), '{}'::pg_catalog.jsonb))))
          FROM pg_catalog.pg_constraint k WHERE k.conrelid OPERATOR(pg_catalog.=) cc_t),
        'indices', (SELECT pg_catalog.jsonb_object_agg(c.relname::pg_catalog.text, pg_catalog.jsonb_build_object('def', pg_catalog.md5(pg_catalog.pg_get_indexdef(i.indexrelid)),
                   'unico', i.indisunique, 'primaria', i.indisprimary, 'exclusion', i.indisexclusion, 'inmediato', i.indimmediate, 'valido', i.indisvalid, 'listo', i.indisready, 'vivo', i.indislive,
                   'replica', i.indisreplident, 'fila', ((pg_catalog.to_jsonb(i) OPERATOR(pg_catalog.-) (SELECT pg_catalog.array_agg(a.attname::pg_catalog.text) FROM pg_catalog.pg_attribute a
         WHERE a.attrelid OPERATOR(pg_catalog.=) 'pg_catalog.pg_index'::pg_catalog.regclass AND a.attnum OPERATOR(pg_catalog.>) 0
           AND (pg_catalog.format_type(a.atttypid, NULL) OPERATOR(pg_catalog.=) ANY (ARRAY['oid', 'oid[]', 'regproc', 'regproc[]', 'regprocedure', 'regclass', 'regtype', 'regtype[]', 'regnamespace', 'regrole', 'regcollation',
                   'regoperator', 'regconfig', 'regdictionary', 'oidvector', 'int2vector', 'pg_node_tree', 'xid', 'xid8', 'pg_lsn']::pg_catalog.text[]) OR a.atttypid OPERATOR(pg_catalog.=) 'pg_catalog.timestamptz'::pg_catalog.regtype OR a.attname OPERATOR(pg_catalog.=) ANY (ARRAY['indcheckxmin', 'indisclustered']::pg_catalog.name[]))))
       OPERATOR(pg_catalog.||) COALESCE((SELECT pg_catalog.jsonb_object_agg(a.attname::pg_catalog.text,
           pg_catalog.to_jsonb(pg_catalog.timezone('UTC'::pg_catalog.text, (pg_catalog.to_jsonb(i) OPERATOR(pg_catalog.->>) a.attname::pg_catalog.text)::pg_catalog.timestamptz)))
         FROM pg_catalog.pg_attribute a WHERE a.attrelid OPERATOR(pg_catalog.=) 'pg_catalog.pg_index'::pg_catalog.regclass AND a.attnum OPERATOR(pg_catalog.>) 0
           AND a.atttypid OPERATOR(pg_catalog.=) 'pg_catalog.timestamptz'::pg_catalog.regtype AND NOT (false OR a.attname OPERATOR(pg_catalog.=) ANY (ARRAY['indcheckxmin', 'indisclustered']::pg_catalog.name[]))), '{}'::pg_catalog.jsonb)),
                   'clase', ((pg_catalog.to_jsonb(c) OPERATOR(pg_catalog.-) (SELECT pg_catalog.array_agg(a.attname::pg_catalog.text) FROM pg_catalog.pg_attribute a
         WHERE a.attrelid OPERATOR(pg_catalog.=) 'pg_catalog.pg_class'::pg_catalog.regclass AND a.attnum OPERATOR(pg_catalog.>) 0
           AND (pg_catalog.format_type(a.atttypid, NULL) OPERATOR(pg_catalog.=) ANY (ARRAY['oid', 'oid[]', 'regproc', 'regproc[]', 'regprocedure', 'regclass', 'regtype', 'regtype[]', 'regnamespace', 'regrole', 'regcollation',
                   'regoperator', 'regconfig', 'regdictionary', 'oidvector', 'int2vector', 'pg_node_tree', 'xid', 'xid8', 'pg_lsn']::pg_catalog.text[]) OR a.atttypid OPERATOR(pg_catalog.=) 'pg_catalog.timestamptz'::pg_catalog.regtype OR a.attname OPERATOR(pg_catalog.=) ANY (ARRAY['relname', 'relpages', 'reltuples', 'relallvisible', 'relhasindex', 'relhasrules', 'relhastriggers', 'relhassubclass', 'relnatts']::pg_catalog.name[]))))
       OPERATOR(pg_catalog.||) COALESCE((SELECT pg_catalog.jsonb_object_agg(a.attname::pg_catalog.text,
           pg_catalog.to_jsonb(pg_catalog.timezone('UTC'::pg_catalog.text, (pg_catalog.to_jsonb(c) OPERATOR(pg_catalog.->>) a.attname::pg_catalog.text)::pg_catalog.timestamptz)))
         FROM pg_catalog.pg_attribute a WHERE a.attrelid OPERATOR(pg_catalog.=) 'pg_catalog.pg_class'::pg_catalog.regclass AND a.attnum OPERATOR(pg_catalog.>) 0
           AND a.atttypid OPERATOR(pg_catalog.=) 'pg_catalog.timestamptz'::pg_catalog.regtype AND NOT (false OR a.attname OPERATOR(pg_catalog.=) ANY (ARRAY['relname', 'relpages', 'reltuples', 'relallvisible', 'relhasindex', 'relhasrules', 'relhastriggers', 'relhassubclass', 'relnatts']::pg_catalog.name[]))), '{}'::pg_catalog.jsonb))))
          FROM pg_catalog.pg_index i JOIN pg_catalog.pg_class c ON c.oid OPERATOR(pg_catalog.=) i.indexrelid WHERE i.indrelid OPERATOR(pg_catalog.=) cc_t),
        'columnas', (SELECT pg_catalog.jsonb_object_agg(a.attname::pg_catalog.text, pg_catalog.jsonb_build_object('tipo', pg_catalog.format_type(a.atttypid, a.atttypmod),
                   'notnull', a.attnotnull, 'default', pg_catalog.md5(pg_catalog.pg_get_expr(d.adbin, d.adrelid)), 'identidad', a.attidentity::pg_catalog.text,
                   'generada', a.attgenerated::pg_catalog.text, 'colacion', a.attcollation::pg_catalog.regcollation::pg_catalog.text, 'acl', pg_catalog.to_jsonb(a.attacl::pg_catalog.text[]),
                   'dominio', (SELECT pg_catalog.jsonb_build_object('base', pg_catalog.format_type(y.typbasetype, y.typtypmod), 'notnull', y.typnotnull, 'default', pg_catalog.md5(y.typdefault),
                       'dueño', (SELECT cc_r.rolname::pg_catalog.text FROM pg_catalog.pg_roles cc_r WHERE cc_r.oid OPERATOR(pg_catalog.=) y.typowner), 'acl', pg_catalog.to_jsonb(y.typacl::pg_catalog.text[]),
                       'checks', (SELECT pg_catalog.jsonb_object_agg(k.conname::pg_catalog.text, pg_catalog.jsonb_build_object('def', pg_catalog.md5(pg_catalog.pg_get_constraintdef(k.oid)), 'validada', k.convalidated))
                         FROM pg_catalog.pg_constraint k WHERE k.contypid OPERATOR(pg_catalog.=) y.oid))
                     FROM pg_catalog.pg_type y WHERE y.oid OPERATOR(pg_catalog.=) a.atttypid AND y.typtype OPERATOR(pg_catalog.=) 'd'),
                   'enum', (SELECT pg_catalog.jsonb_agg(e.enumlabel::pg_catalog.text ORDER BY e.enumsortorder) FROM pg_catalog.pg_enum e WHERE e.enumtypid OPERATOR(pg_catalog.=) a.atttypid),
                   'fila', ((pg_catalog.to_jsonb(a) OPERATOR(pg_catalog.-) (SELECT pg_catalog.array_agg(a.attname::pg_catalog.text) FROM pg_catalog.pg_attribute a
         WHERE a.attrelid OPERATOR(pg_catalog.=) 'pg_catalog.pg_attribute'::pg_catalog.regclass AND a.attnum OPERATOR(pg_catalog.>) 0
           AND (pg_catalog.format_type(a.atttypid, NULL) OPERATOR(pg_catalog.=) ANY (ARRAY['oid', 'oid[]', 'regproc', 'regproc[]', 'regprocedure', 'regclass', 'regtype', 'regtype[]', 'regnamespace', 'regrole', 'regcollation',
                   'regoperator', 'regconfig', 'regdictionary', 'oidvector', 'int2vector', 'pg_node_tree', 'xid', 'xid8', 'pg_lsn']::pg_catalog.text[]) OR a.atttypid OPERATOR(pg_catalog.=) 'pg_catalog.timestamptz'::pg_catalog.regtype OR a.attname OPERATOR(pg_catalog.=) ANY (ARRAY['attname', 'attnum', 'atthasmissing', 'attmissingval']::pg_catalog.name[]))))
       OPERATOR(pg_catalog.||) COALESCE((SELECT pg_catalog.jsonb_object_agg(a.attname::pg_catalog.text,
           pg_catalog.to_jsonb(pg_catalog.timezone('UTC'::pg_catalog.text, (pg_catalog.to_jsonb(a) OPERATOR(pg_catalog.->>) a.attname::pg_catalog.text)::pg_catalog.timestamptz)))
         FROM pg_catalog.pg_attribute a WHERE a.attrelid OPERATOR(pg_catalog.=) 'pg_catalog.pg_attribute'::pg_catalog.regclass AND a.attnum OPERATOR(pg_catalog.>) 0
           AND a.atttypid OPERATOR(pg_catalog.=) 'pg_catalog.timestamptz'::pg_catalog.regtype AND NOT (false OR a.attname OPERATOR(pg_catalog.=) ANY (ARRAY['attname', 'attnum', 'atthasmissing', 'attmissingval']::pg_catalog.name[]))), '{}'::pg_catalog.jsonb))))
          FROM pg_catalog.pg_attribute a LEFT JOIN pg_catalog.pg_attrdef d ON d.adrelid OPERATOR(pg_catalog.=) a.attrelid AND d.adnum OPERATOR(pg_catalog.=) a.attnum
         WHERE a.attrelid OPERATOR(pg_catalog.=) cc_t AND a.attnum OPERATOR(pg_catalog.>) 0 AND NOT a.attisdropped),
        'orden', (SELECT pg_catalog.jsonb_agg(a.attname::pg_catalog.text ORDER BY a.attnum) FROM pg_catalog.pg_attribute a
         WHERE a.attrelid OPERATOR(pg_catalog.=) cc_t AND a.attnum OPERATOR(pg_catalog.>) 0 AND NOT a.attisdropped),
        'hijas', (SELECT pg_catalog.jsonb_agg(i.inhrelid::pg_catalog.regclass::pg_catalog.text ORDER BY i.inhrelid::pg_catalog.regclass::pg_catalog.text COLLATE pg_catalog."C")
          FROM pg_catalog.pg_inherits i WHERE i.inhparent OPERATOR(pg_catalog.=) cc_t),
        'particion', (SELECT pg_catalog.md5(pg_catalog.pg_get_expr(c.relpartbound, c.oid)) FROM pg_catalog.pg_class c WHERE c.oid OPERATOR(pg_catalog.=) cc_t),
        'secuencia', (SELECT pg_catalog.jsonb_build_object('tipo', q.seqtypid::pg_catalog.regtype::pg_catalog.text, 'inicio', q.seqstart, 'incremento', q.seqincrement,
                   'max', q.seqmax, 'min', q.seqmin, 'cache', q.seqcache, 'ciclo', q.seqcycle,
                   'de', (SELECT pg_catalog.jsonb_agg(dp.refobjid::pg_catalog.regclass::pg_catalog.text OPERATOR(pg_catalog.||) '.' OPERATOR(pg_catalog.||) a.attname::pg_catalog.text
                            ORDER BY dp.refobjid::pg_catalog.regclass::pg_catalog.text COLLATE pg_catalog."C", a.attname::pg_catalog.text COLLATE pg_catalog."C")
                          FROM pg_catalog.pg_depend dp JOIN pg_catalog.pg_attribute a ON a.attrelid OPERATOR(pg_catalog.=) dp.refobjid AND a.attnum OPERATOR(pg_catalog.=) dp.refobjsubid
                         WHERE dp.classid OPERATOR(pg_catalog.=) 'pg_catalog.pg_class'::pg_catalog.regclass AND dp.objid OPERATOR(pg_catalog.=) cc_t
                           AND dp.refclassid OPERATOR(pg_catalog.=) 'pg_catalog.pg_class'::pg_catalog.regclass AND dp.deptype OPERATOR(pg_catalog.=) ANY (ARRAY['a', 'i']::pg_catalog."char"[])))
          FROM pg_catalog.pg_sequence q WHERE q.seqrelid OPERATOR(pg_catalog.=) cc_t),
        'padres', (SELECT pg_catalog.jsonb_agg(i.inhparent::pg_catalog.regclass::pg_catalog.text ORDER BY i.inhseqno) FROM pg_catalog.pg_inherits i WHERE i.inhrelid OPERATOR(pg_catalog.=) cc_t),
        'vistas', (SELECT pg_catalog.jsonb_object_agg(v.oid::pg_catalog.regclass::pg_catalog.text, pg_catalog.jsonb_build_object('tipo', v.relkind::pg_catalog.text,
                   'dueño', (SELECT cc_r.rolname::pg_catalog.text FROM pg_catalog.pg_roles cc_r WHERE cc_r.oid OPERATOR(pg_catalog.=) v.relowner), 'acl', pg_catalog.to_jsonb(v.relacl::pg_catalog.text[]),
                   'opciones', (SELECT pg_catalog.jsonb_agg(z.z ORDER BY z.z COLLATE pg_catalog."C") FROM pg_catalog.unnest(v.reloptions) z(z)),
                   'def', pg_catalog.md5(pg_catalog.pg_get_viewdef(v.oid))))
          FROM pg_catalog.pg_class v WHERE v.oid OPERATOR(pg_catalog.=) ANY (SELECT w.ev_class FROM pg_catalog.pg_depend d JOIN pg_catalog.pg_rewrite w ON w.oid OPERATOR(pg_catalog.=) d.objid
                 WHERE d.classid OPERATOR(pg_catalog.=) 'pg_catalog.pg_rewrite'::pg_catalog.regclass AND d.refclassid OPERATOR(pg_catalog.=) 'pg_catalog.pg_class'::pg_catalog.regclass
                   AND d.refobjid OPERATOR(pg_catalog.=) cc_t AND w.ev_class OPERATOR(pg_catalog.<>) cc_t)),
        'publicaciones', (SELECT pg_catalog.jsonb_object_agg(b.pubname::pg_catalog.text, pg_catalog.jsonb_build_object('todas', b.puballtables, 'insert', b.pubinsert, 'update', b.pubupdate,
                   'delete', b.pubdelete, 'truncate', b.pubtruncate, 'raiz', b.pubviaroot, 'dueño', (SELECT cc_r.rolname::pg_catalog.text FROM pg_catalog.pg_roles cc_r WHERE cc_r.oid OPERATOR(pg_catalog.=) b.pubowner),
                   'esquema', EXISTS (SELECT FROM pg_catalog.pg_publication_namespace n JOIN pg_catalog.pg_class c ON c.relnamespace OPERATOR(pg_catalog.=) n.pnnspid
                                WHERE n.pnpubid OPERATOR(pg_catalog.=) b.oid AND c.oid OPERATOR(pg_catalog.=) cc_t),
                   'tabla', (SELECT pg_catalog.jsonb_build_object(
                       'columnas', (SELECT pg_catalog.jsonb_agg(a.attname::pg_catalog.text ORDER BY x.n) FROM pg_catalog.unnest(r.prattrs::pg_catalog.int2[]) WITH ORDINALITY x(a, n)
                                    JOIN pg_catalog.pg_attribute a ON a.attrelid OPERATOR(pg_catalog.=) r.prrelid AND a.attnum OPERATOR(pg_catalog.=) x.a),
                       'filtro', pg_catalog.md5(pg_catalog.pg_get_expr(r.prqual, r.prrelid)))
                     FROM pg_catalog.pg_publication_rel r WHERE r.prpubid OPERATOR(pg_catalog.=) b.oid AND r.prrelid OPERATOR(pg_catalog.=) cc_t)))
          FROM pg_catalog.pg_publication b
         WHERE b.puballtables OR EXISTS (SELECT FROM pg_catalog.pg_publication_rel r WHERE r.prpubid OPERATOR(pg_catalog.=) b.oid AND r.prrelid OPERATOR(pg_catalog.=) cc_t)
            OR EXISTS (SELECT FROM pg_catalog.pg_publication_namespace n JOIN pg_catalog.pg_class c ON c.relnamespace OPERATOR(pg_catalog.=) n.pnnspid
                        WHERE n.pnpubid OPERATOR(pg_catalog.=) b.oid AND c.oid OPERATOR(pg_catalog.=) cc_t)),
        'fila', (SELECT ((pg_catalog.to_jsonb(c) OPERATOR(pg_catalog.-) (SELECT pg_catalog.array_agg(a.attname::pg_catalog.text) FROM pg_catalog.pg_attribute a
         WHERE a.attrelid OPERATOR(pg_catalog.=) 'pg_catalog.pg_class'::pg_catalog.regclass AND a.attnum OPERATOR(pg_catalog.>) 0
           AND (pg_catalog.format_type(a.atttypid, NULL) OPERATOR(pg_catalog.=) ANY (ARRAY['oid', 'oid[]', 'regproc', 'regproc[]', 'regprocedure', 'regclass', 'regtype', 'regtype[]', 'regnamespace', 'regrole', 'regcollation',
                   'regoperator', 'regconfig', 'regdictionary', 'oidvector', 'int2vector', 'pg_node_tree', 'xid', 'xid8', 'pg_lsn']::pg_catalog.text[]) OR a.atttypid OPERATOR(pg_catalog.=) 'pg_catalog.timestamptz'::pg_catalog.regtype OR a.attname OPERATOR(pg_catalog.=) ANY (ARRAY['relname', 'relpages', 'reltuples', 'relallvisible', 'relhasindex', 'relhasrules', 'relhastriggers', 'relhassubclass', 'relnatts']::pg_catalog.name[]))))
       OPERATOR(pg_catalog.||) COALESCE((SELECT pg_catalog.jsonb_object_agg(a.attname::pg_catalog.text,
           pg_catalog.to_jsonb(pg_catalog.timezone('UTC'::pg_catalog.text, (pg_catalog.to_jsonb(c) OPERATOR(pg_catalog.->>) a.attname::pg_catalog.text)::pg_catalog.timestamptz)))
         FROM pg_catalog.pg_attribute a WHERE a.attrelid OPERATOR(pg_catalog.=) 'pg_catalog.pg_class'::pg_catalog.regclass AND a.attnum OPERATOR(pg_catalog.>) 0
           AND a.atttypid OPERATOR(pg_catalog.=) 'pg_catalog.timestamptz'::pg_catalog.regtype AND NOT (false OR a.attname OPERATOR(pg_catalog.=) ANY (ARRAY['relname', 'relpages', 'reltuples', 'relallvisible', 'relhasindex', 'relhasrules', 'relhastriggers', 'relhassubclass', 'relnatts']::pg_catalog.name[]))), '{}'::pg_catalog.jsonb))
                   OPERATOR(pg_catalog.||) pg_catalog.jsonb_build_object('metodo', (SELECT m.amname::pg_catalog.text FROM pg_catalog.pg_am m WHERE m.oid OPERATOR(pg_catalog.=) c.relam),
                     'espacio', (SELECT x.spcname::pg_catalog.text FROM pg_catalog.pg_tablespace x WHERE x.oid OPERATOR(pg_catalog.=) c.reltablespace),
                     'tipo_de', CASE WHEN c.reloftype OPERATOR(pg_catalog.<>) 0::pg_catalog.oid THEN c.reloftype::pg_catalog.regtype::pg_catalog.text END)
          FROM pg_catalog.pg_class c WHERE c.oid OPERATOR(pg_catalog.=) cc_t),
        'externa', (SELECT pg_catalog.jsonb_build_object('servidor', s.srvname::pg_catalog.text, 'opciones', pg_catalog.md5(ft.ftoptions::pg_catalog.text))
          FROM pg_catalog.pg_foreign_table ft JOIN pg_catalog.pg_foreign_server s ON s.oid OPERATOR(pg_catalog.=) ft.ftserver WHERE ft.ftrelid OPERATOR(pg_catalog.=) cc_t),
        'herencia', (SELECT pg_catalog.jsonb_agg(pg_catalog.jsonb_build_array(i.inhparent::pg_catalog.regclass::pg_catalog.text, i.inhdetachpending) ORDER BY i.inhseqno)
          FROM pg_catalog.pg_inherits i WHERE i.inhrelid OPERATOR(pg_catalog.=) cc_t),
        'clave_particion', pg_catalog.pg_get_partkeydef(cc_t),
        'tipo_fila_acl', (SELECT pg_catalog.to_jsonb(y.typacl::pg_catalog.text[]) FROM pg_catalog.pg_class c JOIN pg_catalog.pg_type y ON y.oid OPERATOR(pg_catalog.=) c.reltype WHERE c.oid OPERATOR(pg_catalog.=) cc_t),
        'replident', (SELECT c.relreplident::pg_catalog.text FROM pg_catalog.pg_class c WHERE c.oid OPERATOR(pg_catalog.=) cc_t),
        'persistencia', (SELECT c.relpersistence::pg_catalog.text FROM pg_catalog.pg_class c WHERE c.oid OPERATOR(pg_catalog.=) cc_t),
        'opciones', (SELECT (SELECT pg_catalog.jsonb_agg(z.z ORDER BY z.z COLLATE pg_catalog."C") FROM pg_catalog.unnest(c.reloptions) z(z)) FROM pg_catalog.pg_class c WHERE c.oid OPERATOR(pg_catalog.=) cc_t),
        'dueño_rol', (SELECT (SELECT pg_catalog.jsonb_build_object('super', r.rolsuper, 'bypassrls', r.rolbypassrls, 'login', r.rolcanlogin, 'inherit', r.rolinherit,
          'createrole', r.rolcreaterole, 'createdb', r.rolcreatedb, 'replication', r.rolreplication,
          'config', (SELECT pg_catalog.jsonb_agg(z.z ORDER BY z.z COLLATE pg_catalog."C") FROM pg_catalog.unnest(r.rolconfig) z(z)),
          'miembro_de', (WITH RECURSIVE cc_up(oid) AS (SELECT r.oid UNION SELECT m.roleid FROM pg_catalog.pg_auth_members m JOIN cc_up ON m.member OPERATOR(pg_catalog.=) cc_up.oid)
            SELECT pg_catalog.jsonb_agg(pg_catalog.jsonb_build_array((SELECT cc_r.rolname::pg_catalog.text FROM pg_catalog.pg_roles cc_r WHERE cc_r.oid OPERATOR(pg_catalog.=) m.member), (SELECT cc_r.rolname::pg_catalog.text FROM pg_catalog.pg_roles cc_r WHERE cc_r.oid OPERATOR(pg_catalog.=) m.roleid),
                     m.admin_option, m.inherit_option, m.set_option, (SELECT u.rolsuper OR u.rolbypassrls FROM pg_catalog.pg_roles u WHERE u.oid OPERATOR(pg_catalog.=) m.roleid))
                     ORDER BY (SELECT cc_r.rolname::pg_catalog.text FROM pg_catalog.pg_roles cc_r WHERE cc_r.oid OPERATOR(pg_catalog.=) m.member) COLLATE pg_catalog."C", (SELECT cc_r.rolname::pg_catalog.text FROM pg_catalog.pg_roles cc_r WHERE cc_r.oid OPERATOR(pg_catalog.=) m.roleid) COLLATE pg_catalog."C")
              FROM pg_catalog.pg_auth_members m WHERE m.member OPERATOR(pg_catalog.=) ANY (SELECT cc_up.oid FROM cc_up)))
        FROM pg_catalog.pg_roles r WHERE r.oid OPERATOR(pg_catalog.=) c.relowner) FROM pg_catalog.pg_class c WHERE c.oid OPERATOR(pg_catalog.=) cc_t),
        'dueño', (SELECT (SELECT cc_r.rolname::pg_catalog.text FROM pg_catalog.pg_roles cc_r WHERE cc_r.oid OPERATOR(pg_catalog.=) c.relowner) FROM pg_catalog.pg_class c WHERE c.oid OPERATOR(pg_catalog.=) cc_t),
        'tipo', (SELECT c.relkind::pg_catalog.text FROM pg_catalog.pg_class c WHERE c.oid OPERATOR(pg_catalog.=) cc_t),
        'acl', (SELECT pg_catalog.to_jsonb(c.relacl::pg_catalog.text[]) FROM pg_catalog.pg_class c WHERE c.oid OPERATOR(pg_catalog.=) cc_t),
        'rls', (SELECT c.relrowsecurity FROM pg_catalog.pg_class c WHERE c.oid OPERATOR(pg_catalog.=) cc_t),
        'force', (SELECT c.relforcerowsecurity FROM pg_catalog.pg_class c WHERE c.oid OPERATOR(pg_catalog.=) cc_t),
        'pol', (SELECT pg_catalog.jsonb_object_agg(o.polname::pg_catalog.text, pg_catalog.jsonb_build_object('cmd', o.polcmd::pg_catalog.text, 'permisiva', o.polpermissive,
                   'roles', (SELECT pg_catalog.jsonb_agg(z.n ORDER BY z.n::pg_catalog.text COLLATE pg_catalog."C") FROM (SELECT CASE WHEN r.r OPERATOR(pg_catalog.=) 0::pg_catalog.oid THEN '{"public":true}'::pg_catalog.jsonb
                      ELSE pg_catalog.to_jsonb((SELECT cc_r.rolname::pg_catalog.text FROM pg_catalog.pg_roles cc_r WHERE cc_r.oid OPERATOR(pg_catalog.=) r.r)) END n FROM pg_catalog.unnest(o.polroles) r(r)) z),
                   'using', pg_catalog.md5(pg_catalog.pg_get_expr(o.polqual, o.polrelid)), 'check', pg_catalog.md5(pg_catalog.pg_get_expr(o.polwithcheck, o.polrelid)),
                   'fila', ((pg_catalog.to_jsonb(o) OPERATOR(pg_catalog.-) (SELECT pg_catalog.array_agg(a.attname::pg_catalog.text) FROM pg_catalog.pg_attribute a
         WHERE a.attrelid OPERATOR(pg_catalog.=) 'pg_catalog.pg_policy'::pg_catalog.regclass AND a.attnum OPERATOR(pg_catalog.>) 0
           AND (pg_catalog.format_type(a.atttypid, NULL) OPERATOR(pg_catalog.=) ANY (ARRAY['oid', 'oid[]', 'regproc', 'regproc[]', 'regprocedure', 'regclass', 'regtype', 'regtype[]', 'regnamespace', 'regrole', 'regcollation',
                   'regoperator', 'regconfig', 'regdictionary', 'oidvector', 'int2vector', 'pg_node_tree', 'xid', 'xid8', 'pg_lsn']::pg_catalog.text[]) OR a.atttypid OPERATOR(pg_catalog.=) 'pg_catalog.timestamptz'::pg_catalog.regtype OR a.attname OPERATOR(pg_catalog.=) ANY (ARRAY['polname']::pg_catalog.name[]))))
       OPERATOR(pg_catalog.||) COALESCE((SELECT pg_catalog.jsonb_object_agg(a.attname::pg_catalog.text,
           pg_catalog.to_jsonb(pg_catalog.timezone('UTC'::pg_catalog.text, (pg_catalog.to_jsonb(o) OPERATOR(pg_catalog.->>) a.attname::pg_catalog.text)::pg_catalog.timestamptz)))
         FROM pg_catalog.pg_attribute a WHERE a.attrelid OPERATOR(pg_catalog.=) 'pg_catalog.pg_policy'::pg_catalog.regclass AND a.attnum OPERATOR(pg_catalog.>) 0
           AND a.atttypid OPERATOR(pg_catalog.=) 'pg_catalog.timestamptz'::pg_catalog.regtype AND NOT (false OR a.attname OPERATOR(pg_catalog.=) ANY (ARRAY['polname']::pg_catalog.name[]))), '{}'::pg_catalog.jsonb))))
          FROM pg_catalog.pg_policy o WHERE o.polrelid OPERATOR(pg_catalog.=) cc_t),
        'def_vista', (SELECT pg_catalog.md5(pg_catalog.pg_get_viewdef(c.oid)) FROM pg_catalog.pg_class c
         WHERE c.oid OPERATOR(pg_catalog.=) cc_t AND c.relkind OPERATOR(pg_catalog.=) ANY (ARRAY['v', 'm']::pg_catalog."char"[])),
        'reglas', (SELECT pg_catalog.jsonb_object_agg(w.rulename::pg_catalog.text, pg_catalog.jsonb_build_object('enabled', w.ev_enabled::pg_catalog.text, 'def', pg_catalog.md5(pg_catalog.pg_get_ruledef(w.oid))))
          FROM pg_catalog.pg_rewrite w WHERE w.ev_class OPERATOR(pg_catalog.=) cc_t AND w.rulename OPERATOR(pg_catalog.<>) '_RETURN'),
        'dependencias', (SELECT pg_catalog.jsonb_object_agg(f.f::pg_catalog.regprocedure::pg_catalog.text, (SELECT pg_catalog.jsonb_build_object(
        'dueño', (SELECT cc_r.rolname::pg_catalog.text FROM pg_catalog.pg_roles cc_r WHERE cc_r.oid OPERATOR(pg_catalog.=) p.proowner),
        'dueño_rol', (SELECT pg_catalog.jsonb_build_object('super', r.rolsuper, 'bypassrls', r.rolbypassrls, 'login', r.rolcanlogin, 'inherit', r.rolinherit,
          'createrole', r.rolcreaterole, 'createdb', r.rolcreatedb, 'replication', r.rolreplication,
          'config', (SELECT pg_catalog.jsonb_agg(z.z ORDER BY z.z COLLATE pg_catalog."C") FROM pg_catalog.unnest(r.rolconfig) z(z)),
          'miembro_de', (WITH RECURSIVE cc_up(oid) AS (SELECT r.oid UNION SELECT m.roleid FROM pg_catalog.pg_auth_members m JOIN cc_up ON m.member OPERATOR(pg_catalog.=) cc_up.oid)
            SELECT pg_catalog.jsonb_agg(pg_catalog.jsonb_build_array((SELECT cc_r.rolname::pg_catalog.text FROM pg_catalog.pg_roles cc_r WHERE cc_r.oid OPERATOR(pg_catalog.=) m.member), (SELECT cc_r.rolname::pg_catalog.text FROM pg_catalog.pg_roles cc_r WHERE cc_r.oid OPERATOR(pg_catalog.=) m.roleid),
                     m.admin_option, m.inherit_option, m.set_option, (SELECT u.rolsuper OR u.rolbypassrls FROM pg_catalog.pg_roles u WHERE u.oid OPERATOR(pg_catalog.=) m.roleid))
                     ORDER BY (SELECT cc_r.rolname::pg_catalog.text FROM pg_catalog.pg_roles cc_r WHERE cc_r.oid OPERATOR(pg_catalog.=) m.member) COLLATE pg_catalog."C", (SELECT cc_r.rolname::pg_catalog.text FROM pg_catalog.pg_roles cc_r WHERE cc_r.oid OPERATOR(pg_catalog.=) m.roleid) COLLATE pg_catalog."C")
              FROM pg_catalog.pg_auth_members m WHERE m.member OPERATOR(pg_catalog.=) ANY (SELECT cc_up.oid FROM cc_up)))
        FROM pg_catalog.pg_roles r WHERE r.oid OPERATOR(pg_catalog.=) p.proowner),
        'acl', pg_catalog.to_jsonb(p.proacl::pg_catalog.text[]),
        'ret', p.prorettype::pg_catalog.regtype::pg_catalog.text,
        'setof', p.proretset,
        'args', (SELECT pg_catalog.jsonb_agg(t.t::pg_catalog.regtype::pg_catalog.text ORDER BY t.o) FROM pg_catalog.unnest(p.proargtypes::pg_catalog.oid[]) WITH ORDINALITY t(t, o)),
        'todos', (SELECT pg_catalog.jsonb_agg(t.t::pg_catalog.regtype::pg_catalog.text ORDER BY t.o) FROM pg_catalog.unnest(p.proallargtypes) WITH ORDINALITY t(t, o)),
        'modos', pg_catalog.to_jsonb(p.proargmodes::pg_catalog.text[]),
        'nombres', pg_catalog.to_jsonb(p.proargnames),
        'ndefaults', p.pronargdefaults,
        'defaults', pg_catalog.md5(pg_catalog.pg_get_expr(p.proargdefaults, 0::pg_catalog.oid)),
        'variadic', p.provariadic::pg_catalog.regtype::pg_catalog.text,
        'config', (SELECT pg_catalog.jsonb_agg(c.c ORDER BY c.c COLLATE pg_catalog."C") FROM pg_catalog.unnest(p.proconfig) c(c)),
        'vol', p.provolatile::pg_catalog.text,
        'strict', p.proisstrict,
        'definer', p.prosecdef,
        'leakproof', p.proleakproof,
        'par', p.proparallel::pg_catalog.text,
        'cost', p.procost,
        'rows', p.prorows,
        'kind', p.prokind::pg_catalog.text,
        'lang', l.lanname::pg_catalog.text,
        'soporte', p.prosupport::pg_catalog.text,
        'bin', p.probin,
        'cuerpo', pg_catalog.md5(p.prosrc),
        'sqlbody', pg_catalog.md5(pg_catalog.pg_get_function_sqlbody(p.oid)),
        'trf', (SELECT pg_catalog.jsonb_agg(t.t::pg_catalog.regtype::pg_catalog.text ORDER BY t.o) FROM pg_catalog.unnest(p.protrftypes) WITH ORDINALITY t(t, o)),
        'rettipo', (SELECT pg_catalog.jsonb_agg(pg_catalog.jsonb_build_array(a.attname::pg_catalog.text, pg_catalog.format_type(a.atttypid, a.atttypmod)) ORDER BY a.attnum)
          FROM pg_catalog.pg_type y JOIN pg_catalog.pg_attribute a ON a.attrelid OPERATOR(pg_catalog.=) y.typrelid
         WHERE y.oid OPERATOR(pg_catalog.=) p.prorettype AND a.attnum OPERATOR(pg_catalog.>) 0 AND NOT a.attisdropped),
        'homonimos', (SELECT pg_catalog.jsonb_agg(o.oid::pg_catalog.regprocedure::pg_catalog.text ORDER BY o.oid::pg_catalog.regprocedure::pg_catalog.text COLLATE pg_catalog."C")
          FROM pg_catalog.pg_proc o WHERE o.proname OPERATOR(pg_catalog.=) p.proname AND o.pronamespace OPERATOR(pg_catalog.=) p.pronamespace),
        'fila', ((pg_catalog.to_jsonb(p) OPERATOR(pg_catalog.-) (SELECT pg_catalog.array_agg(a.attname::pg_catalog.text) FROM pg_catalog.pg_attribute a
         WHERE a.attrelid OPERATOR(pg_catalog.=) 'pg_catalog.pg_proc'::pg_catalog.regclass AND a.attnum OPERATOR(pg_catalog.>) 0
           AND (pg_catalog.format_type(a.atttypid, NULL) OPERATOR(pg_catalog.=) ANY (ARRAY['oid', 'oid[]', 'regproc', 'regproc[]', 'regprocedure', 'regclass', 'regtype', 'regtype[]', 'regnamespace', 'regrole', 'regcollation',
                   'regoperator', 'regconfig', 'regdictionary', 'oidvector', 'int2vector', 'pg_node_tree', 'xid', 'xid8', 'pg_lsn']::pg_catalog.text[]) OR a.atttypid OPERATOR(pg_catalog.=) 'pg_catalog.timestamptz'::pg_catalog.regtype OR a.attname OPERATOR(pg_catalog.=) ANY (ARRAY['prosrc', 'proname']::pg_catalog.name[]))))
       OPERATOR(pg_catalog.||) COALESCE((SELECT pg_catalog.jsonb_object_agg(a.attname::pg_catalog.text,
           pg_catalog.to_jsonb(pg_catalog.timezone('UTC'::pg_catalog.text, (pg_catalog.to_jsonb(p) OPERATOR(pg_catalog.->>) a.attname::pg_catalog.text)::pg_catalog.timestamptz)))
         FROM pg_catalog.pg_attribute a WHERE a.attrelid OPERATOR(pg_catalog.=) 'pg_catalog.pg_proc'::pg_catalog.regclass AND a.attnum OPERATOR(pg_catalog.>) 0
           AND a.atttypid OPERATOR(pg_catalog.=) 'pg_catalog.timestamptz'::pg_catalog.regtype AND NOT (false OR a.attname OPERATOR(pg_catalog.=) ANY (ARRAY['prosrc', 'proname']::pg_catalog.name[]))), '{}'::pg_catalog.jsonb))) FROM pg_catalog.pg_proc p JOIN pg_catalog.pg_language l ON l.oid OPERATOR(pg_catalog.=) p.prolang WHERE p.oid OPERATOR(pg_catalog.=) f.f))
          FROM (SELECT DISTINCT x.f FROM (SELECT dp.refobjid FROM pg_catalog.pg_depend dp WHERE dp.refclassid OPERATOR(pg_catalog.=) 'pg_catalog.pg_proc'::pg_catalog.regclass AND ((dp.classid OPERATOR(pg_catalog.=) 'pg_catalog.pg_attrdef'::pg_catalog.regclass AND dp.objid OPERATOR(pg_catalog.=) ANY (SELECT d.oid FROM pg_catalog.pg_attrdef d WHERE d.adrelid OPERATOR(pg_catalog.=) cc_t))
             OR (dp.classid OPERATOR(pg_catalog.=) 'pg_catalog.pg_constraint'::pg_catalog.regclass AND dp.objid OPERATOR(pg_catalog.=) ANY (SELECT k.oid FROM pg_catalog.pg_constraint k WHERE k.conrelid OPERATOR(pg_catalog.=) cc_t))
             OR (dp.classid OPERATOR(pg_catalog.=) 'pg_catalog.pg_policy'::pg_catalog.regclass AND dp.objid OPERATOR(pg_catalog.=) ANY (SELECT o.oid FROM pg_catalog.pg_policy o WHERE o.polrelid OPERATOR(pg_catalog.=) cc_t))
             OR (dp.classid OPERATOR(pg_catalog.=) 'pg_catalog.pg_trigger'::pg_catalog.regclass AND dp.objid OPERATOR(pg_catalog.=) ANY (SELECT t.oid FROM pg_catalog.pg_trigger t WHERE t.tgrelid OPERATOR(pg_catalog.=) cc_t))
             OR (dp.classid OPERATOR(pg_catalog.=) 'pg_catalog.pg_class'::pg_catalog.regclass AND dp.objid OPERATOR(pg_catalog.=) ANY (SELECT i.indexrelid FROM pg_catalog.pg_index i WHERE i.indrelid OPERATOR(pg_catalog.=) cc_t))
             OR (dp.classid OPERATOR(pg_catalog.=) 'pg_catalog.pg_rewrite'::pg_catalog.regclass AND dp.objid OPERATOR(pg_catalog.=) ANY (SELECT w.oid FROM pg_catalog.pg_rewrite w WHERE w.ev_class OPERATOR(pg_catalog.=) cc_t)))
        UNION SELECT o.oprcode::pg_catalog.oid FROM pg_catalog.pg_depend dp JOIN pg_catalog.pg_operator o ON o.oid OPERATOR(pg_catalog.=) dp.refobjid
         WHERE dp.refclassid OPERATOR(pg_catalog.=) 'pg_catalog.pg_operator'::pg_catalog.regclass AND ((dp.classid OPERATOR(pg_catalog.=) 'pg_catalog.pg_attrdef'::pg_catalog.regclass AND dp.objid OPERATOR(pg_catalog.=) ANY (SELECT d.oid FROM pg_catalog.pg_attrdef d WHERE d.adrelid OPERATOR(pg_catalog.=) cc_t))
             OR (dp.classid OPERATOR(pg_catalog.=) 'pg_catalog.pg_constraint'::pg_catalog.regclass AND dp.objid OPERATOR(pg_catalog.=) ANY (SELECT k.oid FROM pg_catalog.pg_constraint k WHERE k.conrelid OPERATOR(pg_catalog.=) cc_t))
             OR (dp.classid OPERATOR(pg_catalog.=) 'pg_catalog.pg_policy'::pg_catalog.regclass AND dp.objid OPERATOR(pg_catalog.=) ANY (SELECT o.oid FROM pg_catalog.pg_policy o WHERE o.polrelid OPERATOR(pg_catalog.=) cc_t))
             OR (dp.classid OPERATOR(pg_catalog.=) 'pg_catalog.pg_trigger'::pg_catalog.regclass AND dp.objid OPERATOR(pg_catalog.=) ANY (SELECT t.oid FROM pg_catalog.pg_trigger t WHERE t.tgrelid OPERATOR(pg_catalog.=) cc_t))
             OR (dp.classid OPERATOR(pg_catalog.=) 'pg_catalog.pg_class'::pg_catalog.regclass AND dp.objid OPERATOR(pg_catalog.=) ANY (SELECT i.indexrelid FROM pg_catalog.pg_index i WHERE i.indrelid OPERATOR(pg_catalog.=) cc_t))
             OR (dp.classid OPERATOR(pg_catalog.=) 'pg_catalog.pg_rewrite'::pg_catalog.regclass AND dp.objid OPERATOR(pg_catalog.=) ANY (SELECT w.oid FROM pg_catalog.pg_rewrite w WHERE w.ev_class OPERATOR(pg_catalog.=) cc_t)))
        UNION SELECT c.castfunc FROM pg_catalog.pg_depend dp JOIN pg_catalog.pg_cast c ON c.oid OPERATOR(pg_catalog.=) dp.refobjid
         WHERE dp.refclassid OPERATOR(pg_catalog.=) 'pg_catalog.pg_cast'::pg_catalog.regclass AND c.castfunc OPERATOR(pg_catalog.<>) 0::pg_catalog.oid AND ((dp.classid OPERATOR(pg_catalog.=) 'pg_catalog.pg_attrdef'::pg_catalog.regclass AND dp.objid OPERATOR(pg_catalog.=) ANY (SELECT d.oid FROM pg_catalog.pg_attrdef d WHERE d.adrelid OPERATOR(pg_catalog.=) cc_t))
             OR (dp.classid OPERATOR(pg_catalog.=) 'pg_catalog.pg_constraint'::pg_catalog.regclass AND dp.objid OPERATOR(pg_catalog.=) ANY (SELECT k.oid FROM pg_catalog.pg_constraint k WHERE k.conrelid OPERATOR(pg_catalog.=) cc_t))
             OR (dp.classid OPERATOR(pg_catalog.=) 'pg_catalog.pg_policy'::pg_catalog.regclass AND dp.objid OPERATOR(pg_catalog.=) ANY (SELECT o.oid FROM pg_catalog.pg_policy o WHERE o.polrelid OPERATOR(pg_catalog.=) cc_t))
             OR (dp.classid OPERATOR(pg_catalog.=) 'pg_catalog.pg_trigger'::pg_catalog.regclass AND dp.objid OPERATOR(pg_catalog.=) ANY (SELECT t.oid FROM pg_catalog.pg_trigger t WHERE t.tgrelid OPERATOR(pg_catalog.=) cc_t))
             OR (dp.classid OPERATOR(pg_catalog.=) 'pg_catalog.pg_class'::pg_catalog.regclass AND dp.objid OPERATOR(pg_catalog.=) ANY (SELECT i.indexrelid FROM pg_catalog.pg_index i WHERE i.indrelid OPERATOR(pg_catalog.=) cc_t))
             OR (dp.classid OPERATOR(pg_catalog.=) 'pg_catalog.pg_rewrite'::pg_catalog.regclass AND dp.objid OPERATOR(pg_catalog.=) ANY (SELECT w.oid FROM pg_catalog.pg_rewrite w WHERE w.ev_class OPERATOR(pg_catalog.=) cc_t)))
        UNION SELECT dk.refobjid FROM pg_catalog.pg_attribute a JOIN pg_catalog.pg_constraint k ON k.contypid OPERATOR(pg_catalog.=) a.atttypid
          JOIN pg_catalog.pg_depend dk ON dk.classid OPERATOR(pg_catalog.=) 'pg_catalog.pg_constraint'::pg_catalog.regclass AND dk.objid OPERATOR(pg_catalog.=) k.oid
           AND dk.refclassid OPERATOR(pg_catalog.=) 'pg_catalog.pg_proc'::pg_catalog.regclass
         WHERE a.attrelid OPERATOR(pg_catalog.=) cc_t AND a.attnum OPERATOR(pg_catalog.>) 0 AND NOT a.attisdropped) x(f)) f)
      )::pg_catalog.text) FROM (SELECT c.oid cc_t) cc_x) v
        FROM pg_catalog.pg_class c WHERE c.relkind OPERATOR(pg_catalog.=) ANY (ARRAY['r', 'p', 'v', 'm', 'f', 'S']::pg_catalog."char"[]) AND c.relnamespace OPERATOR(pg_catalog.=) ANY (SELECT n.oid FROM pg_catalog.pg_namespace n
         WHERE n.nspname OPERATOR(pg_catalog.=) 'public' OR (n.nspowner OPERATOR(pg_catalog.=) (SELECT r.oid FROM pg_catalog.pg_roles r WHERE r.rolname OPERATOR(pg_catalog.=) 'postgres')
           AND n.nspname OPERATOR(pg_catalog.<>) ALL (ARRAY['pg_catalog', 'information_schema', 'pg_toast']::pg_catalog.name[]) AND n.nspname::pg_catalog.text OPERATOR(pg_catalog.!~) '^pg_'))
      UNION ALL
      SELECT 'fn:' OPERATOR(pg_catalog.||) p.oid::pg_catalog.regprocedure::pg_catalog.text, pg_catalog.jsonb_build_object(
        'dueño', (SELECT cc_r.rolname::pg_catalog.text FROM pg_catalog.pg_roles cc_r WHERE cc_r.oid OPERATOR(pg_catalog.=) p.proowner),
        'dueño_rol', (SELECT pg_catalog.jsonb_build_object('super', r.rolsuper, 'bypassrls', r.rolbypassrls, 'login', r.rolcanlogin, 'inherit', r.rolinherit,
          'createrole', r.rolcreaterole, 'createdb', r.rolcreatedb, 'replication', r.rolreplication,
          'config', (SELECT pg_catalog.jsonb_agg(z.z ORDER BY z.z COLLATE pg_catalog."C") FROM pg_catalog.unnest(r.rolconfig) z(z)),
          'miembro_de', (WITH RECURSIVE cc_up(oid) AS (SELECT r.oid UNION SELECT m.roleid FROM pg_catalog.pg_auth_members m JOIN cc_up ON m.member OPERATOR(pg_catalog.=) cc_up.oid)
            SELECT pg_catalog.jsonb_agg(pg_catalog.jsonb_build_array((SELECT cc_r.rolname::pg_catalog.text FROM pg_catalog.pg_roles cc_r WHERE cc_r.oid OPERATOR(pg_catalog.=) m.member), (SELECT cc_r.rolname::pg_catalog.text FROM pg_catalog.pg_roles cc_r WHERE cc_r.oid OPERATOR(pg_catalog.=) m.roleid),
                     m.admin_option, m.inherit_option, m.set_option, (SELECT u.rolsuper OR u.rolbypassrls FROM pg_catalog.pg_roles u WHERE u.oid OPERATOR(pg_catalog.=) m.roleid))
                     ORDER BY (SELECT cc_r.rolname::pg_catalog.text FROM pg_catalog.pg_roles cc_r WHERE cc_r.oid OPERATOR(pg_catalog.=) m.member) COLLATE pg_catalog."C", (SELECT cc_r.rolname::pg_catalog.text FROM pg_catalog.pg_roles cc_r WHERE cc_r.oid OPERATOR(pg_catalog.=) m.roleid) COLLATE pg_catalog."C")
              FROM pg_catalog.pg_auth_members m WHERE m.member OPERATOR(pg_catalog.=) ANY (SELECT cc_up.oid FROM cc_up)))
        FROM pg_catalog.pg_roles r WHERE r.oid OPERATOR(pg_catalog.=) p.proowner),
        'acl', pg_catalog.to_jsonb(p.proacl::pg_catalog.text[]),
        'ret', p.prorettype::pg_catalog.regtype::pg_catalog.text,
        'setof', p.proretset,
        'args', (SELECT pg_catalog.jsonb_agg(t.t::pg_catalog.regtype::pg_catalog.text ORDER BY t.o) FROM pg_catalog.unnest(p.proargtypes::pg_catalog.oid[]) WITH ORDINALITY t(t, o)),
        'todos', (SELECT pg_catalog.jsonb_agg(t.t::pg_catalog.regtype::pg_catalog.text ORDER BY t.o) FROM pg_catalog.unnest(p.proallargtypes) WITH ORDINALITY t(t, o)),
        'modos', pg_catalog.to_jsonb(p.proargmodes::pg_catalog.text[]),
        'nombres', pg_catalog.to_jsonb(p.proargnames),
        'ndefaults', p.pronargdefaults,
        'defaults', pg_catalog.md5(pg_catalog.pg_get_expr(p.proargdefaults, 0::pg_catalog.oid)),
        'variadic', p.provariadic::pg_catalog.regtype::pg_catalog.text,
        'config', (SELECT pg_catalog.jsonb_agg(c.c ORDER BY c.c COLLATE pg_catalog."C") FROM pg_catalog.unnest(p.proconfig) c(c)),
        'vol', p.provolatile::pg_catalog.text,
        'strict', p.proisstrict,
        'definer', p.prosecdef,
        'leakproof', p.proleakproof,
        'par', p.proparallel::pg_catalog.text,
        'cost', p.procost,
        'rows', p.prorows,
        'kind', p.prokind::pg_catalog.text,
        'lang', l.lanname::pg_catalog.text,
        'soporte', p.prosupport::pg_catalog.text,
        'bin', p.probin,
        'cuerpo', pg_catalog.md5(p.prosrc),
        'sqlbody', pg_catalog.md5(pg_catalog.pg_get_function_sqlbody(p.oid)),
        'trf', (SELECT pg_catalog.jsonb_agg(t.t::pg_catalog.regtype::pg_catalog.text ORDER BY t.o) FROM pg_catalog.unnest(p.protrftypes) WITH ORDINALITY t(t, o)),
        'rettipo', (SELECT pg_catalog.jsonb_agg(pg_catalog.jsonb_build_array(a.attname::pg_catalog.text, pg_catalog.format_type(a.atttypid, a.atttypmod)) ORDER BY a.attnum)
          FROM pg_catalog.pg_type y JOIN pg_catalog.pg_attribute a ON a.attrelid OPERATOR(pg_catalog.=) y.typrelid
         WHERE y.oid OPERATOR(pg_catalog.=) p.prorettype AND a.attnum OPERATOR(pg_catalog.>) 0 AND NOT a.attisdropped),
        'homonimos', (SELECT pg_catalog.jsonb_agg(o.oid::pg_catalog.regprocedure::pg_catalog.text ORDER BY o.oid::pg_catalog.regprocedure::pg_catalog.text COLLATE pg_catalog."C")
          FROM pg_catalog.pg_proc o WHERE o.proname OPERATOR(pg_catalog.=) p.proname AND o.pronamespace OPERATOR(pg_catalog.=) p.pronamespace),
        'fila', ((pg_catalog.to_jsonb(p) OPERATOR(pg_catalog.-) (SELECT pg_catalog.array_agg(a.attname::pg_catalog.text) FROM pg_catalog.pg_attribute a
         WHERE a.attrelid OPERATOR(pg_catalog.=) 'pg_catalog.pg_proc'::pg_catalog.regclass AND a.attnum OPERATOR(pg_catalog.>) 0
           AND (pg_catalog.format_type(a.atttypid, NULL) OPERATOR(pg_catalog.=) ANY (ARRAY['oid', 'oid[]', 'regproc', 'regproc[]', 'regprocedure', 'regclass', 'regtype', 'regtype[]', 'regnamespace', 'regrole', 'regcollation',
                   'regoperator', 'regconfig', 'regdictionary', 'oidvector', 'int2vector', 'pg_node_tree', 'xid', 'xid8', 'pg_lsn']::pg_catalog.text[]) OR a.atttypid OPERATOR(pg_catalog.=) 'pg_catalog.timestamptz'::pg_catalog.regtype OR a.attname OPERATOR(pg_catalog.=) ANY (ARRAY['prosrc', 'proname']::pg_catalog.name[]))))
       OPERATOR(pg_catalog.||) COALESCE((SELECT pg_catalog.jsonb_object_agg(a.attname::pg_catalog.text,
           pg_catalog.to_jsonb(pg_catalog.timezone('UTC'::pg_catalog.text, (pg_catalog.to_jsonb(p) OPERATOR(pg_catalog.->>) a.attname::pg_catalog.text)::pg_catalog.timestamptz)))
         FROM pg_catalog.pg_attribute a WHERE a.attrelid OPERATOR(pg_catalog.=) 'pg_catalog.pg_proc'::pg_catalog.regclass AND a.attnum OPERATOR(pg_catalog.>) 0
           AND a.atttypid OPERATOR(pg_catalog.=) 'pg_catalog.timestamptz'::pg_catalog.regtype AND NOT (false OR a.attname OPERATOR(pg_catalog.=) ANY (ARRAY['prosrc', 'proname']::pg_catalog.name[]))), '{}'::pg_catalog.jsonb)))::pg_catalog.text
        FROM pg_catalog.pg_proc p JOIN pg_catalog.pg_language l ON l.oid OPERATOR(pg_catalog.=) p.prolang WHERE p.pronamespace OPERATOR(pg_catalog.=) ANY (SELECT n.oid FROM pg_catalog.pg_namespace n
         WHERE n.nspname OPERATOR(pg_catalog.=) 'public' OR (n.nspowner OPERATOR(pg_catalog.=) (SELECT r.oid FROM pg_catalog.pg_roles r WHERE r.rolname OPERATOR(pg_catalog.=) 'postgres')
           AND n.nspname OPERATOR(pg_catalog.<>) ALL (ARRAY['pg_catalog', 'information_schema', 'pg_toast']::pg_catalog.name[]) AND n.nspname::pg_catalog.text OPERATOR(pg_catalog.!~) '^pg_'))
      UNION ALL
      SELECT 'tipo:' OPERATOR(pg_catalog.||) y.oid::pg_catalog.regtype::pg_catalog.text, pg_catalog.jsonb_build_object('tipo', y.typtype::pg_catalog.text,
               'dueño', (SELECT cc_r.rolname::pg_catalog.text FROM pg_catalog.pg_roles cc_r WHERE cc_r.oid OPERATOR(pg_catalog.=) y.typowner), 'acl', pg_catalog.to_jsonb(y.typacl::pg_catalog.text[]), 'base', CASE WHEN y.typbasetype OPERATOR(pg_catalog.<>) 0::pg_catalog.oid THEN pg_catalog.format_type(y.typbasetype, y.typtypmod) END,
               'notnull', y.typnotnull, 'default', pg_catalog.md5(y.typdefault), 'colacion', CASE WHEN y.typcollation OPERATOR(pg_catalog.<>) 0::pg_catalog.oid THEN y.typcollation::pg_catalog.regcollation::pg_catalog.text END,
               'checks', (SELECT pg_catalog.jsonb_object_agg(k.conname::pg_catalog.text, pg_catalog.jsonb_build_object('def', pg_catalog.md5(pg_catalog.pg_get_constraintdef(k.oid)), 'validada', k.convalidated))
                 FROM pg_catalog.pg_constraint k WHERE k.contypid OPERATOR(pg_catalog.=) y.oid),
               'enum', (SELECT pg_catalog.jsonb_agg(e.enumlabel::pg_catalog.text ORDER BY e.enumsortorder) FROM pg_catalog.pg_enum e WHERE e.enumtypid OPERATOR(pg_catalog.=) y.oid),
               'campos', (SELECT pg_catalog.jsonb_agg(pg_catalog.jsonb_build_array(a.attname::pg_catalog.text, pg_catalog.format_type(a.atttypid, a.atttypmod),
                   CASE WHEN a.attcollation OPERATOR(pg_catalog.<>) 0::pg_catalog.oid THEN a.attcollation::pg_catalog.regcollation::pg_catalog.text END) ORDER BY a.attnum)
                 FROM pg_catalog.pg_attribute a WHERE a.attrelid OPERATOR(pg_catalog.=) y.typrelid AND a.attnum OPERATOR(pg_catalog.>) 0 AND NOT a.attisdropped),
               'rango', (SELECT pg_catalog.jsonb_build_array(CASE WHEN r.rngsubtype OPERATOR(pg_catalog.=) 0::pg_catalog.oid THEN NULL ELSE r.rngsubtype::pg_catalog.regtype::pg_catalog.text END, (SELECT o.opcname::pg_catalog.text FROM pg_catalog.pg_opclass o WHERE o.oid OPERATOR(pg_catalog.=) r.rngsubopc),
                   CASE WHEN r.rngcanonical::pg_catalog.oid OPERATOR(pg_catalog.=) 0::pg_catalog.oid THEN NULL ELSE r.rngcanonical::pg_catalog.oid::pg_catalog.regprocedure::pg_catalog.text END, CASE WHEN r.rngsubdiff::pg_catalog.oid OPERATOR(pg_catalog.=) 0::pg_catalog.oid THEN NULL ELSE r.rngsubdiff::pg_catalog.oid::pg_catalog.regprocedure::pg_catalog.text END, CASE WHEN r.rngcollation OPERATOR(pg_catalog.<>) 0::pg_catalog.oid THEN r.rngcollation::pg_catalog.regcollation::pg_catalog.text END,
                   CASE WHEN r.rngmultitypid OPERATOR(pg_catalog.=) 0::pg_catalog.oid THEN NULL ELSE r.rngmultitypid::pg_catalog.regtype::pg_catalog.text END) FROM pg_catalog.pg_range r WHERE r.rngtypid OPERATOR(pg_catalog.=) y.oid),
               'es', pg_catalog.jsonb_build_array(CASE WHEN y.typinput::pg_catalog.oid OPERATOR(pg_catalog.=) 0::pg_catalog.oid THEN NULL ELSE y.typinput::pg_catalog.oid::pg_catalog.regprocedure::pg_catalog.text END, CASE WHEN y.typoutput::pg_catalog.oid OPERATOR(pg_catalog.=) 0::pg_catalog.oid THEN NULL ELSE y.typoutput::pg_catalog.oid::pg_catalog.regprocedure::pg_catalog.text END, CASE WHEN y.typreceive::pg_catalog.oid OPERATOR(pg_catalog.=) 0::pg_catalog.oid THEN NULL ELSE y.typreceive::pg_catalog.oid::pg_catalog.regprocedure::pg_catalog.text END, CASE WHEN y.typsend::pg_catalog.oid OPERATOR(pg_catalog.=) 0::pg_catalog.oid THEN NULL ELSE y.typsend::pg_catalog.oid::pg_catalog.regprocedure::pg_catalog.text END, CASE WHEN y.typmodin::pg_catalog.oid OPERATOR(pg_catalog.=) 0::pg_catalog.oid THEN NULL ELSE y.typmodin::pg_catalog.oid::pg_catalog.regprocedure::pg_catalog.text END, CASE WHEN y.typmodout::pg_catalog.oid OPERATOR(pg_catalog.=) 0::pg_catalog.oid THEN NULL ELSE y.typmodout::pg_catalog.oid::pg_catalog.regprocedure::pg_catalog.text END,
                   CASE WHEN y.typanalyze::pg_catalog.oid OPERATOR(pg_catalog.=) 0::pg_catalog.oid THEN NULL ELSE y.typanalyze::pg_catalog.oid::pg_catalog.regprocedure::pg_catalog.text END, CASE WHEN y.typsubscript::pg_catalog.oid OPERATOR(pg_catalog.=) 0::pg_catalog.oid THEN NULL ELSE y.typsubscript::pg_catalog.oid::pg_catalog.regprocedure::pg_catalog.text END),
               'elem', CASE WHEN y.typelem OPERATOR(pg_catalog.=) 0::pg_catalog.oid THEN NULL ELSE y.typelem::pg_catalog.regtype::pg_catalog.text END, 'array', CASE WHEN y.typarray OPERATOR(pg_catalog.=) 0::pg_catalog.oid THEN NULL ELSE y.typarray::pg_catalog.regtype::pg_catalog.text END, 'fila', ((pg_catalog.to_jsonb(y) OPERATOR(pg_catalog.-) (SELECT pg_catalog.array_agg(a.attname::pg_catalog.text) FROM pg_catalog.pg_attribute a
         WHERE a.attrelid OPERATOR(pg_catalog.=) 'pg_catalog.pg_type'::pg_catalog.regclass AND a.attnum OPERATOR(pg_catalog.>) 0
           AND (pg_catalog.format_type(a.atttypid, NULL) OPERATOR(pg_catalog.=) ANY (ARRAY['oid', 'oid[]', 'regproc', 'regproc[]', 'regprocedure', 'regclass', 'regtype', 'regtype[]', 'regnamespace', 'regrole', 'regcollation',
                   'regoperator', 'regconfig', 'regdictionary', 'oidvector', 'int2vector', 'pg_node_tree', 'xid', 'xid8', 'pg_lsn']::pg_catalog.text[]) OR a.atttypid OPERATOR(pg_catalog.=) 'pg_catalog.timestamptz'::pg_catalog.regtype OR a.attname OPERATOR(pg_catalog.=) ANY (ARRAY['typname']::pg_catalog.name[]))))
       OPERATOR(pg_catalog.||) COALESCE((SELECT pg_catalog.jsonb_object_agg(a.attname::pg_catalog.text,
           pg_catalog.to_jsonb(pg_catalog.timezone('UTC'::pg_catalog.text, (pg_catalog.to_jsonb(y) OPERATOR(pg_catalog.->>) a.attname::pg_catalog.text)::pg_catalog.timestamptz)))
         FROM pg_catalog.pg_attribute a WHERE a.attrelid OPERATOR(pg_catalog.=) 'pg_catalog.pg_type'::pg_catalog.regclass AND a.attnum OPERATOR(pg_catalog.>) 0
           AND a.atttypid OPERATOR(pg_catalog.=) 'pg_catalog.timestamptz'::pg_catalog.regtype AND NOT (false OR a.attname OPERATOR(pg_catalog.=) ANY (ARRAY['typname']::pg_catalog.name[]))), '{}'::pg_catalog.jsonb)))::pg_catalog.text
        FROM pg_catalog.pg_type y WHERE y.typnamespace OPERATOR(pg_catalog.=) ANY (SELECT n.oid FROM pg_catalog.pg_namespace n
         WHERE n.nspname OPERATOR(pg_catalog.=) 'public' OR (n.nspowner OPERATOR(pg_catalog.=) (SELECT r.oid FROM pg_catalog.pg_roles r WHERE r.rolname OPERATOR(pg_catalog.=) 'postgres')
           AND n.nspname OPERATOR(pg_catalog.<>) ALL (ARRAY['pg_catalog', 'information_schema', 'pg_toast']::pg_catalog.name[]) AND n.nspname::pg_catalog.text OPERATOR(pg_catalog.!~) '^pg_'))
         AND NOT (y.typtype OPERATOR(pg_catalog.=) 'c' AND (SELECT c.relkind FROM pg_catalog.pg_class c WHERE c.oid OPERATOR(pg_catalog.=) y.typrelid) OPERATOR(pg_catalog.<>) 'c')
         AND NOT (y.typelem OPERATOR(pg_catalog.<>) 0::pg_catalog.oid AND y.typsubscript OPERATOR(pg_catalog.=) 'pg_catalog.array_subscript_handler'::pg_catalog.regproc)
      UNION ALL
      SELECT 'op:' OPERATOR(pg_catalog.||) o.oid::pg_catalog.regoperator::pg_catalog.text, pg_catalog.jsonb_build_object('dueño', (SELECT cc_r.rolname::pg_catalog.text FROM pg_catalog.pg_roles cc_r WHERE cc_r.oid OPERATOR(pg_catalog.=) o.oprowner), 'tipo', o.oprkind::pg_catalog.text,
               'funcion', CASE WHEN o.oprcode::pg_catalog.oid OPERATOR(pg_catalog.=) 0::pg_catalog.oid THEN NULL ELSE o.oprcode::pg_catalog.oid::pg_catalog.regprocedure::pg_catalog.text END, 'restr', CASE WHEN o.oprrest::pg_catalog.oid OPERATOR(pg_catalog.=) 0::pg_catalog.oid THEN NULL ELSE o.oprrest::pg_catalog.oid::pg_catalog.regprocedure::pg_catalog.text END, 'union', CASE WHEN o.oprjoin::pg_catalog.oid OPERATOR(pg_catalog.=) 0::pg_catalog.oid THEN NULL ELSE o.oprjoin::pg_catalog.oid::pg_catalog.regprocedure::pg_catalog.text END, 'res', CASE WHEN o.oprresult OPERATOR(pg_catalog.=) 0::pg_catalog.oid THEN NULL ELSE o.oprresult::pg_catalog.regtype::pg_catalog.text END,
               'conm', CASE WHEN o.oprcom OPERATOR(pg_catalog.<>) 0::pg_catalog.oid THEN o.oprcom::pg_catalog.regoperator::pg_catalog.text END,
               'neg', CASE WHEN o.oprnegate OPERATOR(pg_catalog.<>) 0::pg_catalog.oid THEN o.oprnegate::pg_catalog.regoperator::pg_catalog.text END,
               'hash', o.oprcanhash, 'merge', o.oprcanmerge, 'fila', ((pg_catalog.to_jsonb(o) OPERATOR(pg_catalog.-) (SELECT pg_catalog.array_agg(a.attname::pg_catalog.text) FROM pg_catalog.pg_attribute a
         WHERE a.attrelid OPERATOR(pg_catalog.=) 'pg_catalog.pg_operator'::pg_catalog.regclass AND a.attnum OPERATOR(pg_catalog.>) 0
           AND (pg_catalog.format_type(a.atttypid, NULL) OPERATOR(pg_catalog.=) ANY (ARRAY['oid', 'oid[]', 'regproc', 'regproc[]', 'regprocedure', 'regclass', 'regtype', 'regtype[]', 'regnamespace', 'regrole', 'regcollation',
                   'regoperator', 'regconfig', 'regdictionary', 'oidvector', 'int2vector', 'pg_node_tree', 'xid', 'xid8', 'pg_lsn']::pg_catalog.text[]) OR a.atttypid OPERATOR(pg_catalog.=) 'pg_catalog.timestamptz'::pg_catalog.regtype OR a.attname OPERATOR(pg_catalog.=) ANY (ARRAY['oprname']::pg_catalog.name[]))))
       OPERATOR(pg_catalog.||) COALESCE((SELECT pg_catalog.jsonb_object_agg(a.attname::pg_catalog.text,
           pg_catalog.to_jsonb(pg_catalog.timezone('UTC'::pg_catalog.text, (pg_catalog.to_jsonb(o) OPERATOR(pg_catalog.->>) a.attname::pg_catalog.text)::pg_catalog.timestamptz)))
         FROM pg_catalog.pg_attribute a WHERE a.attrelid OPERATOR(pg_catalog.=) 'pg_catalog.pg_operator'::pg_catalog.regclass AND a.attnum OPERATOR(pg_catalog.>) 0
           AND a.atttypid OPERATOR(pg_catalog.=) 'pg_catalog.timestamptz'::pg_catalog.regtype AND NOT (false OR a.attname OPERATOR(pg_catalog.=) ANY (ARRAY['oprname']::pg_catalog.name[]))), '{}'::pg_catalog.jsonb)))::pg_catalog.text
        FROM pg_catalog.pg_operator o WHERE o.oprnamespace OPERATOR(pg_catalog.=) ANY (SELECT n.oid FROM pg_catalog.pg_namespace n
         WHERE n.nspname OPERATOR(pg_catalog.=) 'public' OR (n.nspowner OPERATOR(pg_catalog.=) (SELECT r.oid FROM pg_catalog.pg_roles r WHERE r.rolname OPERATOR(pg_catalog.=) 'postgres')
           AND n.nspname OPERATOR(pg_catalog.<>) ALL (ARRAY['pg_catalog', 'information_schema', 'pg_toast']::pg_catalog.name[]) AND n.nspname::pg_catalog.text OPERATOR(pg_catalog.!~) '^pg_'))
      UNION ALL
      SELECT 'opf:' OPERATOR(pg_catalog.||) m.amname::pg_catalog.text OPERATOR(pg_catalog.||) ':' OPERATOR(pg_catalog.||) f.opfnamespace::pg_catalog.regnamespace::pg_catalog.text OPERATOR(pg_catalog.||) '.' OPERATOR(pg_catalog.||) f.opfname::pg_catalog.text,
             pg_catalog.jsonb_build_object('dueño', (SELECT cc_r.rolname::pg_catalog.text FROM pg_catalog.pg_roles cc_r WHERE cc_r.oid OPERATOR(pg_catalog.=) f.opfowner), 'fila', ((pg_catalog.to_jsonb(f) OPERATOR(pg_catalog.-) (SELECT pg_catalog.array_agg(a.attname::pg_catalog.text) FROM pg_catalog.pg_attribute a
         WHERE a.attrelid OPERATOR(pg_catalog.=) 'pg_catalog.pg_opfamily'::pg_catalog.regclass AND a.attnum OPERATOR(pg_catalog.>) 0
           AND (pg_catalog.format_type(a.atttypid, NULL) OPERATOR(pg_catalog.=) ANY (ARRAY['oid', 'oid[]', 'regproc', 'regproc[]', 'regprocedure', 'regclass', 'regtype', 'regtype[]', 'regnamespace', 'regrole', 'regcollation',
                   'regoperator', 'regconfig', 'regdictionary', 'oidvector', 'int2vector', 'pg_node_tree', 'xid', 'xid8', 'pg_lsn']::pg_catalog.text[]) OR a.atttypid OPERATOR(pg_catalog.=) 'pg_catalog.timestamptz'::pg_catalog.regtype OR a.attname OPERATOR(pg_catalog.=) ANY (ARRAY['opfname']::pg_catalog.name[]))))
       OPERATOR(pg_catalog.||) COALESCE((SELECT pg_catalog.jsonb_object_agg(a.attname::pg_catalog.text,
           pg_catalog.to_jsonb(pg_catalog.timezone('UTC'::pg_catalog.text, (pg_catalog.to_jsonb(f) OPERATOR(pg_catalog.->>) a.attname::pg_catalog.text)::pg_catalog.timestamptz)))
         FROM pg_catalog.pg_attribute a WHERE a.attrelid OPERATOR(pg_catalog.=) 'pg_catalog.pg_opfamily'::pg_catalog.regclass AND a.attnum OPERATOR(pg_catalog.>) 0
           AND a.atttypid OPERATOR(pg_catalog.=) 'pg_catalog.timestamptz'::pg_catalog.regtype AND NOT (false OR a.attname OPERATOR(pg_catalog.=) ANY (ARRAY['opfname']::pg_catalog.name[]))), '{}'::pg_catalog.jsonb)),
               'filas_clases', (SELECT pg_catalog.jsonb_agg(((pg_catalog.to_jsonb(c) OPERATOR(pg_catalog.-) (SELECT pg_catalog.array_agg(a.attname::pg_catalog.text) FROM pg_catalog.pg_attribute a
         WHERE a.attrelid OPERATOR(pg_catalog.=) 'pg_catalog.pg_opclass'::pg_catalog.regclass AND a.attnum OPERATOR(pg_catalog.>) 0
           AND (pg_catalog.format_type(a.atttypid, NULL) OPERATOR(pg_catalog.=) ANY (ARRAY['oid', 'oid[]', 'regproc', 'regproc[]', 'regprocedure', 'regclass', 'regtype', 'regtype[]', 'regnamespace', 'regrole', 'regcollation',
                   'regoperator', 'regconfig', 'regdictionary', 'oidvector', 'int2vector', 'pg_node_tree', 'xid', 'xid8', 'pg_lsn']::pg_catalog.text[]) OR a.atttypid OPERATOR(pg_catalog.=) 'pg_catalog.timestamptz'::pg_catalog.regtype)))
       OPERATOR(pg_catalog.||) COALESCE((SELECT pg_catalog.jsonb_object_agg(a.attname::pg_catalog.text,
           pg_catalog.to_jsonb(pg_catalog.timezone('UTC'::pg_catalog.text, (pg_catalog.to_jsonb(c) OPERATOR(pg_catalog.->>) a.attname::pg_catalog.text)::pg_catalog.timestamptz)))
         FROM pg_catalog.pg_attribute a WHERE a.attrelid OPERATOR(pg_catalog.=) 'pg_catalog.pg_opclass'::pg_catalog.regclass AND a.attnum OPERATOR(pg_catalog.>) 0
           AND a.atttypid OPERATOR(pg_catalog.=) 'pg_catalog.timestamptz'::pg_catalog.regtype AND NOT (false)), '{}'::pg_catalog.jsonb)) ORDER BY c.opcname::pg_catalog.text COLLATE pg_catalog."C") FROM pg_catalog.pg_opclass c WHERE c.opcfamily OPERATOR(pg_catalog.=) f.oid),
               'filas_ops', (SELECT pg_catalog.jsonb_agg(((pg_catalog.to_jsonb(a) OPERATOR(pg_catalog.-) (SELECT pg_catalog.array_agg(a.attname::pg_catalog.text) FROM pg_catalog.pg_attribute a
         WHERE a.attrelid OPERATOR(pg_catalog.=) 'pg_catalog.pg_amop'::pg_catalog.regclass AND a.attnum OPERATOR(pg_catalog.>) 0
           AND (pg_catalog.format_type(a.atttypid, NULL) OPERATOR(pg_catalog.=) ANY (ARRAY['oid', 'oid[]', 'regproc', 'regproc[]', 'regprocedure', 'regclass', 'regtype', 'regtype[]', 'regnamespace', 'regrole', 'regcollation',
                   'regoperator', 'regconfig', 'regdictionary', 'oidvector', 'int2vector', 'pg_node_tree', 'xid', 'xid8', 'pg_lsn']::pg_catalog.text[]) OR a.atttypid OPERATOR(pg_catalog.=) 'pg_catalog.timestamptz'::pg_catalog.regtype)))
       OPERATOR(pg_catalog.||) COALESCE((SELECT pg_catalog.jsonb_object_agg(a.attname::pg_catalog.text,
           pg_catalog.to_jsonb(pg_catalog.timezone('UTC'::pg_catalog.text, (pg_catalog.to_jsonb(a) OPERATOR(pg_catalog.->>) a.attname::pg_catalog.text)::pg_catalog.timestamptz)))
         FROM pg_catalog.pg_attribute a WHERE a.attrelid OPERATOR(pg_catalog.=) 'pg_catalog.pg_amop'::pg_catalog.regclass AND a.attnum OPERATOR(pg_catalog.>) 0
           AND a.atttypid OPERATOR(pg_catalog.=) 'pg_catalog.timestamptz'::pg_catalog.regtype AND NOT (false)), '{}'::pg_catalog.jsonb)) ORDER BY a.amopstrategy, CASE WHEN a.amoplefttype OPERATOR(pg_catalog.=) 0::pg_catalog.oid THEN NULL ELSE a.amoplefttype::pg_catalog.regtype::pg_catalog.text END COLLATE pg_catalog."C", CASE WHEN a.amoprighttype OPERATOR(pg_catalog.=) 0::pg_catalog.oid THEN NULL ELSE a.amoprighttype::pg_catalog.regtype::pg_catalog.text END COLLATE pg_catalog."C") FROM pg_catalog.pg_amop a WHERE a.amopfamily OPERATOR(pg_catalog.=) f.oid),
               'filas_procs', (SELECT pg_catalog.jsonb_agg(((pg_catalog.to_jsonb(a) OPERATOR(pg_catalog.-) (SELECT pg_catalog.array_agg(a.attname::pg_catalog.text) FROM pg_catalog.pg_attribute a
         WHERE a.attrelid OPERATOR(pg_catalog.=) 'pg_catalog.pg_amproc'::pg_catalog.regclass AND a.attnum OPERATOR(pg_catalog.>) 0
           AND (pg_catalog.format_type(a.atttypid, NULL) OPERATOR(pg_catalog.=) ANY (ARRAY['oid', 'oid[]', 'regproc', 'regproc[]', 'regprocedure', 'regclass', 'regtype', 'regtype[]', 'regnamespace', 'regrole', 'regcollation',
                   'regoperator', 'regconfig', 'regdictionary', 'oidvector', 'int2vector', 'pg_node_tree', 'xid', 'xid8', 'pg_lsn']::pg_catalog.text[]) OR a.atttypid OPERATOR(pg_catalog.=) 'pg_catalog.timestamptz'::pg_catalog.regtype)))
       OPERATOR(pg_catalog.||) COALESCE((SELECT pg_catalog.jsonb_object_agg(a.attname::pg_catalog.text,
           pg_catalog.to_jsonb(pg_catalog.timezone('UTC'::pg_catalog.text, (pg_catalog.to_jsonb(a) OPERATOR(pg_catalog.->>) a.attname::pg_catalog.text)::pg_catalog.timestamptz)))
         FROM pg_catalog.pg_attribute a WHERE a.attrelid OPERATOR(pg_catalog.=) 'pg_catalog.pg_amproc'::pg_catalog.regclass AND a.attnum OPERATOR(pg_catalog.>) 0
           AND a.atttypid OPERATOR(pg_catalog.=) 'pg_catalog.timestamptz'::pg_catalog.regtype AND NOT (false)), '{}'::pg_catalog.jsonb)) ORDER BY a.amprocnum, CASE WHEN a.amproclefttype OPERATOR(pg_catalog.=) 0::pg_catalog.oid THEN NULL ELSE a.amproclefttype::pg_catalog.regtype::pg_catalog.text END COLLATE pg_catalog."C", CASE WHEN a.amprocrighttype OPERATOR(pg_catalog.=) 0::pg_catalog.oid THEN NULL ELSE a.amprocrighttype::pg_catalog.regtype::pg_catalog.text END COLLATE pg_catalog."C") FROM pg_catalog.pg_amproc a WHERE a.amprocfamily OPERATOR(pg_catalog.=) f.oid),
               'clases', (SELECT pg_catalog.jsonb_agg(pg_catalog.jsonb_build_array(c.opcname::pg_catalog.text, CASE WHEN c.opcintype OPERATOR(pg_catalog.=) 0::pg_catalog.oid THEN NULL ELSE c.opcintype::pg_catalog.regtype::pg_catalog.text END, c.opcdefault, CASE WHEN c.opckeytype OPERATOR(pg_catalog.=) 0::pg_catalog.oid THEN NULL ELSE c.opckeytype::pg_catalog.regtype::pg_catalog.text END, (SELECT cc_r.rolname::pg_catalog.text FROM pg_catalog.pg_roles cc_r WHERE cc_r.oid OPERATOR(pg_catalog.=) c.opcowner))
                   ORDER BY c.opcname::pg_catalog.text COLLATE pg_catalog."C") FROM pg_catalog.pg_opclass c WHERE c.opcfamily OPERATOR(pg_catalog.=) f.oid),
               'ops', (SELECT pg_catalog.jsonb_agg(pg_catalog.jsonb_build_array(a.amopstrategy, a.amopopr::pg_catalog.regoperator::pg_catalog.text, CASE WHEN a.amoplefttype OPERATOR(pg_catalog.=) 0::pg_catalog.oid THEN NULL ELSE a.amoplefttype::pg_catalog.regtype::pg_catalog.text END, CASE WHEN a.amoprighttype OPERATOR(pg_catalog.=) 0::pg_catalog.oid THEN NULL ELSE a.amoprighttype::pg_catalog.regtype::pg_catalog.text END,
                   a.amoppurpose::pg_catalog.text, (SELECT x.opfname::pg_catalog.text FROM pg_catalog.pg_opfamily x WHERE x.oid OPERATOR(pg_catalog.=) a.amopsortfamily))
                   ORDER BY a.amopstrategy, CASE WHEN a.amoplefttype OPERATOR(pg_catalog.=) 0::pg_catalog.oid THEN NULL ELSE a.amoplefttype::pg_catalog.regtype::pg_catalog.text END COLLATE pg_catalog."C", CASE WHEN a.amoprighttype OPERATOR(pg_catalog.=) 0::pg_catalog.oid THEN NULL ELSE a.amoprighttype::pg_catalog.regtype::pg_catalog.text END COLLATE pg_catalog."C") FROM pg_catalog.pg_amop a WHERE a.amopfamily OPERATOR(pg_catalog.=) f.oid),
               'procs', (SELECT pg_catalog.jsonb_agg(pg_catalog.jsonb_build_array(a.amprocnum, CASE WHEN a.amproc::pg_catalog.oid OPERATOR(pg_catalog.=) 0::pg_catalog.oid THEN NULL ELSE a.amproc::pg_catalog.oid::pg_catalog.regprocedure::pg_catalog.text END, CASE WHEN a.amproclefttype OPERATOR(pg_catalog.=) 0::pg_catalog.oid THEN NULL ELSE a.amproclefttype::pg_catalog.regtype::pg_catalog.text END, CASE WHEN a.amprocrighttype OPERATOR(pg_catalog.=) 0::pg_catalog.oid THEN NULL ELSE a.amprocrighttype::pg_catalog.regtype::pg_catalog.text END)
                   ORDER BY a.amprocnum, CASE WHEN a.amproclefttype OPERATOR(pg_catalog.=) 0::pg_catalog.oid THEN NULL ELSE a.amproclefttype::pg_catalog.regtype::pg_catalog.text END COLLATE pg_catalog."C", CASE WHEN a.amprocrighttype OPERATOR(pg_catalog.=) 0::pg_catalog.oid THEN NULL ELSE a.amprocrighttype::pg_catalog.regtype::pg_catalog.text END COLLATE pg_catalog."C") FROM pg_catalog.pg_amproc a WHERE a.amprocfamily OPERATOR(pg_catalog.=) f.oid))::pg_catalog.text
        FROM pg_catalog.pg_opfamily f JOIN pg_catalog.pg_am m ON m.oid OPERATOR(pg_catalog.=) f.opfmethod WHERE f.opfnamespace OPERATOR(pg_catalog.=) ANY (SELECT n.oid FROM pg_catalog.pg_namespace n
         WHERE n.nspname OPERATOR(pg_catalog.=) 'public' OR (n.nspowner OPERATOR(pg_catalog.=) (SELECT r.oid FROM pg_catalog.pg_roles r WHERE r.rolname OPERATOR(pg_catalog.=) 'postgres')
           AND n.nspname OPERATOR(pg_catalog.<>) ALL (ARRAY['pg_catalog', 'information_schema', 'pg_toast']::pg_catalog.name[]) AND n.nspname::pg_catalog.text OPERATOR(pg_catalog.!~) '^pg_'))
      UNION ALL
      SELECT 'cast:' OPERATOR(pg_catalog.||) k.castsource::pg_catalog.regtype::pg_catalog.text OPERATOR(pg_catalog.||) '->' OPERATOR(pg_catalog.||) k.casttarget::pg_catalog.regtype::pg_catalog.text,
             pg_catalog.jsonb_build_object('funcion', CASE WHEN k.castfunc::pg_catalog.oid OPERATOR(pg_catalog.=) 0::pg_catalog.oid THEN NULL ELSE k.castfunc::pg_catalog.oid::pg_catalog.regprocedure::pg_catalog.text END, 'contexto', k.castcontext::pg_catalog.text, 'metodo', k.castmethod::pg_catalog.text, 'fila', ((pg_catalog.to_jsonb(k) OPERATOR(pg_catalog.-) (SELECT pg_catalog.array_agg(a.attname::pg_catalog.text) FROM pg_catalog.pg_attribute a
         WHERE a.attrelid OPERATOR(pg_catalog.=) 'pg_catalog.pg_cast'::pg_catalog.regclass AND a.attnum OPERATOR(pg_catalog.>) 0
           AND (pg_catalog.format_type(a.atttypid, NULL) OPERATOR(pg_catalog.=) ANY (ARRAY['oid', 'oid[]', 'regproc', 'regproc[]', 'regprocedure', 'regclass', 'regtype', 'regtype[]', 'regnamespace', 'regrole', 'regcollation',
                   'regoperator', 'regconfig', 'regdictionary', 'oidvector', 'int2vector', 'pg_node_tree', 'xid', 'xid8', 'pg_lsn']::pg_catalog.text[]) OR a.atttypid OPERATOR(pg_catalog.=) 'pg_catalog.timestamptz'::pg_catalog.regtype)))
       OPERATOR(pg_catalog.||) COALESCE((SELECT pg_catalog.jsonb_object_agg(a.attname::pg_catalog.text,
           pg_catalog.to_jsonb(pg_catalog.timezone('UTC'::pg_catalog.text, (pg_catalog.to_jsonb(k) OPERATOR(pg_catalog.->>) a.attname::pg_catalog.text)::pg_catalog.timestamptz)))
         FROM pg_catalog.pg_attribute a WHERE a.attrelid OPERATOR(pg_catalog.=) 'pg_catalog.pg_cast'::pg_catalog.regclass AND a.attnum OPERATOR(pg_catalog.>) 0
           AND a.atttypid OPERATOR(pg_catalog.=) 'pg_catalog.timestamptz'::pg_catalog.regtype AND NOT (false)), '{}'::pg_catalog.jsonb)))::pg_catalog.text
        FROM pg_catalog.pg_cast k WHERE k.oid OPERATOR(pg_catalog.>=) 16384::pg_catalog.oid
      UNION ALL
      SELECT 'disp:' OPERATOR(pg_catalog.||) t.tgrelid::pg_catalog.regclass::pg_catalog.text OPERATOR(pg_catalog.||) '.' OPERATOR(pg_catalog.||) t.tgname::pg_catalog.text,
             pg_catalog.jsonb_build_object('def', pg_catalog.md5(pg_catalog.pg_get_triggerdef(t.oid)), 'enabled', t.tgenabled::pg_catalog.text, 'fila', ((pg_catalog.to_jsonb(t) OPERATOR(pg_catalog.-) (SELECT pg_catalog.array_agg(a.attname::pg_catalog.text) FROM pg_catalog.pg_attribute a
         WHERE a.attrelid OPERATOR(pg_catalog.=) 'pg_catalog.pg_trigger'::pg_catalog.regclass AND a.attnum OPERATOR(pg_catalog.>) 0
           AND (pg_catalog.format_type(a.atttypid, NULL) OPERATOR(pg_catalog.=) ANY (ARRAY['oid', 'oid[]', 'regproc', 'regproc[]', 'regprocedure', 'regclass', 'regtype', 'regtype[]', 'regnamespace', 'regrole', 'regcollation',
                   'regoperator', 'regconfig', 'regdictionary', 'oidvector', 'int2vector', 'pg_node_tree', 'xid', 'xid8', 'pg_lsn']::pg_catalog.text[]) OR a.atttypid OPERATOR(pg_catalog.=) 'pg_catalog.timestamptz'::pg_catalog.regtype OR a.attname OPERATOR(pg_catalog.=) ANY (ARRAY['tgname']::pg_catalog.name[]))))
       OPERATOR(pg_catalog.||) COALESCE((SELECT pg_catalog.jsonb_object_agg(a.attname::pg_catalog.text,
           pg_catalog.to_jsonb(pg_catalog.timezone('UTC'::pg_catalog.text, (pg_catalog.to_jsonb(t) OPERATOR(pg_catalog.->>) a.attname::pg_catalog.text)::pg_catalog.timestamptz)))
         FROM pg_catalog.pg_attribute a WHERE a.attrelid OPERATOR(pg_catalog.=) 'pg_catalog.pg_trigger'::pg_catalog.regclass AND a.attnum OPERATOR(pg_catalog.>) 0
           AND a.atttypid OPERATOR(pg_catalog.=) 'pg_catalog.timestamptz'::pg_catalog.regtype AND NOT (false OR a.attname OPERATOR(pg_catalog.=) ANY (ARRAY['tgname']::pg_catalog.name[]))), '{}'::pg_catalog.jsonb)))::pg_catalog.text
        FROM pg_catalog.pg_trigger t JOIN pg_catalog.pg_proc p ON p.oid OPERATOR(pg_catalog.=) t.tgfoid JOIN pg_catalog.pg_class c ON c.oid OPERATOR(pg_catalog.=) t.tgrelid
       WHERE NOT t.tgisinternal AND p.pronamespace OPERATOR(pg_catalog.=) ANY (SELECT n.oid FROM pg_catalog.pg_namespace n
         WHERE n.nspname OPERATOR(pg_catalog.=) 'public' OR (n.nspowner OPERATOR(pg_catalog.=) (SELECT r.oid FROM pg_catalog.pg_roles r WHERE r.rolname OPERATOR(pg_catalog.=) 'postgres')
           AND n.nspname OPERATOR(pg_catalog.<>) ALL (ARRAY['pg_catalog', 'information_schema', 'pg_toast']::pg_catalog.name[]) AND n.nspname::pg_catalog.text OPERATOR(pg_catalog.!~) '^pg_')) AND NOT c.relnamespace OPERATOR(pg_catalog.=) ANY (SELECT n.oid FROM pg_catalog.pg_namespace n
         WHERE n.nspname OPERATOR(pg_catalog.=) 'public' OR (n.nspowner OPERATOR(pg_catalog.=) (SELECT r.oid FROM pg_catalog.pg_roles r WHERE r.rolname OPERATOR(pg_catalog.=) 'postgres')
           AND n.nspname OPERATOR(pg_catalog.<>) ALL (ARRAY['pg_catalog', 'information_schema', 'pg_toast']::pg_catalog.name[]) AND n.nspname::pg_catalog.text OPERATOR(pg_catalog.!~) '^pg_'))
      UNION ALL
      SELECT 'pub:' OPERATOR(pg_catalog.||) b.pubname::pg_catalog.text, pg_catalog.jsonb_build_object('dueño', (SELECT cc_r.rolname::pg_catalog.text FROM pg_catalog.pg_roles cc_r WHERE cc_r.oid OPERATOR(pg_catalog.=) b.pubowner), 'fila', ((pg_catalog.to_jsonb(b) OPERATOR(pg_catalog.-) (SELECT pg_catalog.array_agg(a.attname::pg_catalog.text) FROM pg_catalog.pg_attribute a
         WHERE a.attrelid OPERATOR(pg_catalog.=) 'pg_catalog.pg_publication'::pg_catalog.regclass AND a.attnum OPERATOR(pg_catalog.>) 0
           AND (pg_catalog.format_type(a.atttypid, NULL) OPERATOR(pg_catalog.=) ANY (ARRAY['oid', 'oid[]', 'regproc', 'regproc[]', 'regprocedure', 'regclass', 'regtype', 'regtype[]', 'regnamespace', 'regrole', 'regcollation',
                   'regoperator', 'regconfig', 'regdictionary', 'oidvector', 'int2vector', 'pg_node_tree', 'xid', 'xid8', 'pg_lsn']::pg_catalog.text[]) OR a.atttypid OPERATOR(pg_catalog.=) 'pg_catalog.timestamptz'::pg_catalog.regtype OR a.attname OPERATOR(pg_catalog.=) ANY (ARRAY['pubname']::pg_catalog.name[]))))
       OPERATOR(pg_catalog.||) COALESCE((SELECT pg_catalog.jsonb_object_agg(a.attname::pg_catalog.text,
           pg_catalog.to_jsonb(pg_catalog.timezone('UTC'::pg_catalog.text, (pg_catalog.to_jsonb(b) OPERATOR(pg_catalog.->>) a.attname::pg_catalog.text)::pg_catalog.timestamptz)))
         FROM pg_catalog.pg_attribute a WHERE a.attrelid OPERATOR(pg_catalog.=) 'pg_catalog.pg_publication'::pg_catalog.regclass AND a.attnum OPERATOR(pg_catalog.>) 0
           AND a.atttypid OPERATOR(pg_catalog.=) 'pg_catalog.timestamptz'::pg_catalog.regtype AND NOT (false OR a.attname OPERATOR(pg_catalog.=) ANY (ARRAY['pubname']::pg_catalog.name[]))), '{}'::pg_catalog.jsonb)), 'todas', b.puballtables, 'insert', b.pubinsert,
               'update', b.pubupdate, 'delete', b.pubdelete, 'truncate', b.pubtruncate, 'raiz', b.pubviaroot,
               'tablas', (SELECT pg_catalog.jsonb_agg(pg_catalog.jsonb_build_array(r.prrelid::pg_catalog.regclass::pg_catalog.text, pg_catalog.to_jsonb(r.prattrs::pg_catalog.int2[]),
                   pg_catalog.md5(pg_catalog.pg_get_expr(r.prqual, r.prrelid))) ORDER BY r.prrelid::pg_catalog.regclass::pg_catalog.text COLLATE pg_catalog."C")
                 FROM pg_catalog.pg_publication_rel r WHERE r.prpubid OPERATOR(pg_catalog.=) b.oid),
               'esquemas', (SELECT pg_catalog.jsonb_agg(n.pnnspid::pg_catalog.regnamespace::pg_catalog.text ORDER BY n.pnnspid::pg_catalog.regnamespace::pg_catalog.text COLLATE pg_catalog."C")
                 FROM pg_catalog.pg_publication_namespace n WHERE n.pnpubid OPERATOR(pg_catalog.=) b.oid))::pg_catalog.text
        FROM pg_catalog.pg_publication b
      UNION ALL
      -- revisión adversaria de la v6: los AGREGADOS (su estado y sus funciones), las POLÍTICAS de tablas de otros esquemas
      -- (Storage: lo que un alumno lee en los buckets), la BÚSQUEDA DE TEXTO, las COLACIONES y las CONVERSIONES de la app
      SELECT 'agg:' OPERATOR(pg_catalog.||) g.aggfnoid::pg_catalog.oid::pg_catalog.regprocedure::pg_catalog.text, pg_catalog.jsonb_build_object('tipo', g.aggkind::pg_catalog.text,
               'directos', g.aggnumdirectargs, 'trans', CASE WHEN g.aggtransfn::pg_catalog.oid OPERATOR(pg_catalog.=) 0::pg_catalog.oid THEN NULL ELSE g.aggtransfn::pg_catalog.oid::pg_catalog.regprocedure::pg_catalog.text END, 'final', CASE WHEN g.aggfinalfn::pg_catalog.oid OPERATOR(pg_catalog.=) 0::pg_catalog.oid THEN NULL ELSE g.aggfinalfn::pg_catalog.oid::pg_catalog.regprocedure::pg_catalog.text END, 'combina', CASE WHEN g.aggcombinefn::pg_catalog.oid OPERATOR(pg_catalog.=) 0::pg_catalog.oid THEN NULL ELSE g.aggcombinefn::pg_catalog.oid::pg_catalog.regprocedure::pg_catalog.text END, 'serial', CASE WHEN g.aggserialfn::pg_catalog.oid OPERATOR(pg_catalog.=) 0::pg_catalog.oid THEN NULL ELSE g.aggserialfn::pg_catalog.oid::pg_catalog.regprocedure::pg_catalog.text END,
               'deserial', CASE WHEN g.aggdeserialfn::pg_catalog.oid OPERATOR(pg_catalog.=) 0::pg_catalog.oid THEN NULL ELSE g.aggdeserialfn::pg_catalog.oid::pg_catalog.regprocedure::pg_catalog.text END, 'mtrans', CASE WHEN g.aggmtransfn::pg_catalog.oid OPERATOR(pg_catalog.=) 0::pg_catalog.oid THEN NULL ELSE g.aggmtransfn::pg_catalog.oid::pg_catalog.regprocedure::pg_catalog.text END, 'minv', CASE WHEN g.aggminvtransfn::pg_catalog.oid OPERATOR(pg_catalog.=) 0::pg_catalog.oid THEN NULL ELSE g.aggminvtransfn::pg_catalog.oid::pg_catalog.regprocedure::pg_catalog.text END, 'mfinal', CASE WHEN g.aggmfinalfn::pg_catalog.oid OPERATOR(pg_catalog.=) 0::pg_catalog.oid THEN NULL ELSE g.aggmfinalfn::pg_catalog.oid::pg_catalog.regprocedure::pg_catalog.text END,
               'finalextra', g.aggfinalextra, 'mfinalextra', g.aggmfinalextra, 'finalmod', g.aggfinalmodify::pg_catalog.text, 'mfinalmod', g.aggmfinalmodify::pg_catalog.text,
               'orden', CASE WHEN g.aggsortop OPERATOR(pg_catalog.<>) 0::pg_catalog.oid THEN g.aggsortop::pg_catalog.regoperator::pg_catalog.text END,
               'estado', CASE WHEN g.aggtranstype OPERATOR(pg_catalog.=) 0::pg_catalog.oid THEN NULL ELSE g.aggtranstype::pg_catalog.regtype::pg_catalog.text END, 'mestado', CASE WHEN g.aggmtranstype OPERATOR(pg_catalog.=) 0::pg_catalog.oid THEN NULL ELSE g.aggmtranstype::pg_catalog.regtype::pg_catalog.text END, 'inicial', g.agginitval, 'minicial', g.aggminitval, 'fila', ((pg_catalog.to_jsonb(g) OPERATOR(pg_catalog.-) (SELECT pg_catalog.array_agg(a.attname::pg_catalog.text) FROM pg_catalog.pg_attribute a
         WHERE a.attrelid OPERATOR(pg_catalog.=) 'pg_catalog.pg_aggregate'::pg_catalog.regclass AND a.attnum OPERATOR(pg_catalog.>) 0
           AND (pg_catalog.format_type(a.atttypid, NULL) OPERATOR(pg_catalog.=) ANY (ARRAY['oid', 'oid[]', 'regproc', 'regproc[]', 'regprocedure', 'regclass', 'regtype', 'regtype[]', 'regnamespace', 'regrole', 'regcollation',
                   'regoperator', 'regconfig', 'regdictionary', 'oidvector', 'int2vector', 'pg_node_tree', 'xid', 'xid8', 'pg_lsn']::pg_catalog.text[]) OR a.atttypid OPERATOR(pg_catalog.=) 'pg_catalog.timestamptz'::pg_catalog.regtype)))
       OPERATOR(pg_catalog.||) COALESCE((SELECT pg_catalog.jsonb_object_agg(a.attname::pg_catalog.text,
           pg_catalog.to_jsonb(pg_catalog.timezone('UTC'::pg_catalog.text, (pg_catalog.to_jsonb(g) OPERATOR(pg_catalog.->>) a.attname::pg_catalog.text)::pg_catalog.timestamptz)))
         FROM pg_catalog.pg_attribute a WHERE a.attrelid OPERATOR(pg_catalog.=) 'pg_catalog.pg_aggregate'::pg_catalog.regclass AND a.attnum OPERATOR(pg_catalog.>) 0
           AND a.atttypid OPERATOR(pg_catalog.=) 'pg_catalog.timestamptz'::pg_catalog.regtype AND NOT (false)), '{}'::pg_catalog.jsonb)))::pg_catalog.text
        FROM pg_catalog.pg_aggregate g JOIN pg_catalog.pg_proc p ON p.oid OPERATOR(pg_catalog.=) g.aggfnoid WHERE p.pronamespace OPERATOR(pg_catalog.=) ANY (SELECT n.oid FROM pg_catalog.pg_namespace n
         WHERE n.nspname OPERATOR(pg_catalog.=) 'public' OR (n.nspowner OPERATOR(pg_catalog.=) (SELECT r.oid FROM pg_catalog.pg_roles r WHERE r.rolname OPERATOR(pg_catalog.=) 'postgres')
           AND n.nspname OPERATOR(pg_catalog.<>) ALL (ARRAY['pg_catalog', 'information_schema', 'pg_toast']::pg_catalog.name[]) AND n.nspname::pg_catalog.text OPERATOR(pg_catalog.!~) '^pg_'))
      UNION ALL
      SELECT 'pol:' OPERATOR(pg_catalog.||) o.polrelid::pg_catalog.regclass::pg_catalog.text OPERATOR(pg_catalog.||) '.' OPERATOR(pg_catalog.||) o.polname::pg_catalog.text,
             pg_catalog.jsonb_build_object('cmd', o.polcmd::pg_catalog.text, 'permisiva', o.polpermissive,
               'roles', (SELECT pg_catalog.jsonb_agg(z.n ORDER BY z.n::pg_catalog.text COLLATE pg_catalog."C") FROM (SELECT CASE WHEN r.r OPERATOR(pg_catalog.=) 0::pg_catalog.oid THEN '{"public":true}'::pg_catalog.jsonb
                  ELSE pg_catalog.to_jsonb((SELECT cc_r.rolname::pg_catalog.text FROM pg_catalog.pg_roles cc_r WHERE cc_r.oid OPERATOR(pg_catalog.=) r.r)) END n FROM pg_catalog.unnest(o.polroles) r(r)) z),
               'using', pg_catalog.md5(pg_catalog.pg_get_expr(o.polqual, o.polrelid)), 'check', pg_catalog.md5(pg_catalog.pg_get_expr(o.polwithcheck, o.polrelid)),
               'rls', c.relrowsecurity, 'force', c.relforcerowsecurity, 'acl', pg_catalog.to_jsonb(c.relacl::pg_catalog.text[]), 'fila', ((pg_catalog.to_jsonb(o) OPERATOR(pg_catalog.-) (SELECT pg_catalog.array_agg(a.attname::pg_catalog.text) FROM pg_catalog.pg_attribute a
         WHERE a.attrelid OPERATOR(pg_catalog.=) 'pg_catalog.pg_policy'::pg_catalog.regclass AND a.attnum OPERATOR(pg_catalog.>) 0
           AND (pg_catalog.format_type(a.atttypid, NULL) OPERATOR(pg_catalog.=) ANY (ARRAY['oid', 'oid[]', 'regproc', 'regproc[]', 'regprocedure', 'regclass', 'regtype', 'regtype[]', 'regnamespace', 'regrole', 'regcollation',
                   'regoperator', 'regconfig', 'regdictionary', 'oidvector', 'int2vector', 'pg_node_tree', 'xid', 'xid8', 'pg_lsn']::pg_catalog.text[]) OR a.atttypid OPERATOR(pg_catalog.=) 'pg_catalog.timestamptz'::pg_catalog.regtype OR a.attname OPERATOR(pg_catalog.=) ANY (ARRAY['polname']::pg_catalog.name[]))))
       OPERATOR(pg_catalog.||) COALESCE((SELECT pg_catalog.jsonb_object_agg(a.attname::pg_catalog.text,
           pg_catalog.to_jsonb(pg_catalog.timezone('UTC'::pg_catalog.text, (pg_catalog.to_jsonb(o) OPERATOR(pg_catalog.->>) a.attname::pg_catalog.text)::pg_catalog.timestamptz)))
         FROM pg_catalog.pg_attribute a WHERE a.attrelid OPERATOR(pg_catalog.=) 'pg_catalog.pg_policy'::pg_catalog.regclass AND a.attnum OPERATOR(pg_catalog.>) 0
           AND a.atttypid OPERATOR(pg_catalog.=) 'pg_catalog.timestamptz'::pg_catalog.regtype AND NOT (false OR a.attname OPERATOR(pg_catalog.=) ANY (ARRAY['polname']::pg_catalog.name[]))), '{}'::pg_catalog.jsonb)),
               'dueño', (SELECT cc_r.rolname::pg_catalog.text FROM pg_catalog.pg_roles cc_r WHERE cc_r.oid OPERATOR(pg_catalog.=) c.relowner), 'dueño_rol', (SELECT pg_catalog.jsonb_build_object('super', r.rolsuper, 'bypassrls', r.rolbypassrls, 'login', r.rolcanlogin, 'inherit', r.rolinherit,
          'createrole', r.rolcreaterole, 'createdb', r.rolcreatedb, 'replication', r.rolreplication,
          'config', (SELECT pg_catalog.jsonb_agg(z.z ORDER BY z.z COLLATE pg_catalog."C") FROM pg_catalog.unnest(r.rolconfig) z(z)),
          'miembro_de', (WITH RECURSIVE cc_up(oid) AS (SELECT r.oid UNION SELECT m.roleid FROM pg_catalog.pg_auth_members m JOIN cc_up ON m.member OPERATOR(pg_catalog.=) cc_up.oid)
            SELECT pg_catalog.jsonb_agg(pg_catalog.jsonb_build_array((SELECT cc_r.rolname::pg_catalog.text FROM pg_catalog.pg_roles cc_r WHERE cc_r.oid OPERATOR(pg_catalog.=) m.member), (SELECT cc_r.rolname::pg_catalog.text FROM pg_catalog.pg_roles cc_r WHERE cc_r.oid OPERATOR(pg_catalog.=) m.roleid),
                     m.admin_option, m.inherit_option, m.set_option, (SELECT u.rolsuper OR u.rolbypassrls FROM pg_catalog.pg_roles u WHERE u.oid OPERATOR(pg_catalog.=) m.roleid))
                     ORDER BY (SELECT cc_r.rolname::pg_catalog.text FROM pg_catalog.pg_roles cc_r WHERE cc_r.oid OPERATOR(pg_catalog.=) m.member) COLLATE pg_catalog."C", (SELECT cc_r.rolname::pg_catalog.text FROM pg_catalog.pg_roles cc_r WHERE cc_r.oid OPERATOR(pg_catalog.=) m.roleid) COLLATE pg_catalog."C")
              FROM pg_catalog.pg_auth_members m WHERE m.member OPERATOR(pg_catalog.=) ANY (SELECT cc_up.oid FROM cc_up)))
        FROM pg_catalog.pg_roles r WHERE r.oid OPERATOR(pg_catalog.=) c.relowner),
               -- CANON6-02: la ficha de cada función que la política usa DIRECTAMENTE (también de la plataforma: auth.uid()), y
               -- los permisos de columna de su tabla
               'funciones', (SELECT pg_catalog.jsonb_object_agg(x.f::pg_catalog.regprocedure::pg_catalog.text, (SELECT pg_catalog.jsonb_build_object(
        'dueño', (SELECT cc_r.rolname::pg_catalog.text FROM pg_catalog.pg_roles cc_r WHERE cc_r.oid OPERATOR(pg_catalog.=) p.proowner),
        'dueño_rol', (SELECT pg_catalog.jsonb_build_object('super', r.rolsuper, 'bypassrls', r.rolbypassrls, 'login', r.rolcanlogin, 'inherit', r.rolinherit,
          'createrole', r.rolcreaterole, 'createdb', r.rolcreatedb, 'replication', r.rolreplication,
          'config', (SELECT pg_catalog.jsonb_agg(z.z ORDER BY z.z COLLATE pg_catalog."C") FROM pg_catalog.unnest(r.rolconfig) z(z)),
          'miembro_de', (WITH RECURSIVE cc_up(oid) AS (SELECT r.oid UNION SELECT m.roleid FROM pg_catalog.pg_auth_members m JOIN cc_up ON m.member OPERATOR(pg_catalog.=) cc_up.oid)
            SELECT pg_catalog.jsonb_agg(pg_catalog.jsonb_build_array((SELECT cc_r.rolname::pg_catalog.text FROM pg_catalog.pg_roles cc_r WHERE cc_r.oid OPERATOR(pg_catalog.=) m.member), (SELECT cc_r.rolname::pg_catalog.text FROM pg_catalog.pg_roles cc_r WHERE cc_r.oid OPERATOR(pg_catalog.=) m.roleid),
                     m.admin_option, m.inherit_option, m.set_option, (SELECT u.rolsuper OR u.rolbypassrls FROM pg_catalog.pg_roles u WHERE u.oid OPERATOR(pg_catalog.=) m.roleid))
                     ORDER BY (SELECT cc_r.rolname::pg_catalog.text FROM pg_catalog.pg_roles cc_r WHERE cc_r.oid OPERATOR(pg_catalog.=) m.member) COLLATE pg_catalog."C", (SELECT cc_r.rolname::pg_catalog.text FROM pg_catalog.pg_roles cc_r WHERE cc_r.oid OPERATOR(pg_catalog.=) m.roleid) COLLATE pg_catalog."C")
              FROM pg_catalog.pg_auth_members m WHERE m.member OPERATOR(pg_catalog.=) ANY (SELECT cc_up.oid FROM cc_up)))
        FROM pg_catalog.pg_roles r WHERE r.oid OPERATOR(pg_catalog.=) p.proowner),
        'acl', pg_catalog.to_jsonb(p.proacl::pg_catalog.text[]),
        'ret', p.prorettype::pg_catalog.regtype::pg_catalog.text,
        'setof', p.proretset,
        'args', (SELECT pg_catalog.jsonb_agg(t.t::pg_catalog.regtype::pg_catalog.text ORDER BY t.o) FROM pg_catalog.unnest(p.proargtypes::pg_catalog.oid[]) WITH ORDINALITY t(t, o)),
        'todos', (SELECT pg_catalog.jsonb_agg(t.t::pg_catalog.regtype::pg_catalog.text ORDER BY t.o) FROM pg_catalog.unnest(p.proallargtypes) WITH ORDINALITY t(t, o)),
        'modos', pg_catalog.to_jsonb(p.proargmodes::pg_catalog.text[]),
        'nombres', pg_catalog.to_jsonb(p.proargnames),
        'ndefaults', p.pronargdefaults,
        'defaults', pg_catalog.md5(pg_catalog.pg_get_expr(p.proargdefaults, 0::pg_catalog.oid)),
        'variadic', p.provariadic::pg_catalog.regtype::pg_catalog.text,
        'config', (SELECT pg_catalog.jsonb_agg(c.c ORDER BY c.c COLLATE pg_catalog."C") FROM pg_catalog.unnest(p.proconfig) c(c)),
        'vol', p.provolatile::pg_catalog.text,
        'strict', p.proisstrict,
        'definer', p.prosecdef,
        'leakproof', p.proleakproof,
        'par', p.proparallel::pg_catalog.text,
        'cost', p.procost,
        'rows', p.prorows,
        'kind', p.prokind::pg_catalog.text,
        'lang', l.lanname::pg_catalog.text,
        'soporte', p.prosupport::pg_catalog.text,
        'bin', p.probin,
        'cuerpo', pg_catalog.md5(p.prosrc),
        'sqlbody', pg_catalog.md5(pg_catalog.pg_get_function_sqlbody(p.oid)),
        'trf', (SELECT pg_catalog.jsonb_agg(t.t::pg_catalog.regtype::pg_catalog.text ORDER BY t.o) FROM pg_catalog.unnest(p.protrftypes) WITH ORDINALITY t(t, o)),
        'rettipo', (SELECT pg_catalog.jsonb_agg(pg_catalog.jsonb_build_array(a.attname::pg_catalog.text, pg_catalog.format_type(a.atttypid, a.atttypmod)) ORDER BY a.attnum)
          FROM pg_catalog.pg_type y JOIN pg_catalog.pg_attribute a ON a.attrelid OPERATOR(pg_catalog.=) y.typrelid
         WHERE y.oid OPERATOR(pg_catalog.=) p.prorettype AND a.attnum OPERATOR(pg_catalog.>) 0 AND NOT a.attisdropped),
        'homonimos', (SELECT pg_catalog.jsonb_agg(o.oid::pg_catalog.regprocedure::pg_catalog.text ORDER BY o.oid::pg_catalog.regprocedure::pg_catalog.text COLLATE pg_catalog."C")
          FROM pg_catalog.pg_proc o WHERE o.proname OPERATOR(pg_catalog.=) p.proname AND o.pronamespace OPERATOR(pg_catalog.=) p.pronamespace),
        'fila', ((pg_catalog.to_jsonb(p) OPERATOR(pg_catalog.-) (SELECT pg_catalog.array_agg(a.attname::pg_catalog.text) FROM pg_catalog.pg_attribute a
         WHERE a.attrelid OPERATOR(pg_catalog.=) 'pg_catalog.pg_proc'::pg_catalog.regclass AND a.attnum OPERATOR(pg_catalog.>) 0
           AND (pg_catalog.format_type(a.atttypid, NULL) OPERATOR(pg_catalog.=) ANY (ARRAY['oid', 'oid[]', 'regproc', 'regproc[]', 'regprocedure', 'regclass', 'regtype', 'regtype[]', 'regnamespace', 'regrole', 'regcollation',
                   'regoperator', 'regconfig', 'regdictionary', 'oidvector', 'int2vector', 'pg_node_tree', 'xid', 'xid8', 'pg_lsn']::pg_catalog.text[]) OR a.atttypid OPERATOR(pg_catalog.=) 'pg_catalog.timestamptz'::pg_catalog.regtype OR a.attname OPERATOR(pg_catalog.=) ANY (ARRAY['prosrc', 'proname']::pg_catalog.name[]))))
       OPERATOR(pg_catalog.||) COALESCE((SELECT pg_catalog.jsonb_object_agg(a.attname::pg_catalog.text,
           pg_catalog.to_jsonb(pg_catalog.timezone('UTC'::pg_catalog.text, (pg_catalog.to_jsonb(p) OPERATOR(pg_catalog.->>) a.attname::pg_catalog.text)::pg_catalog.timestamptz)))
         FROM pg_catalog.pg_attribute a WHERE a.attrelid OPERATOR(pg_catalog.=) 'pg_catalog.pg_proc'::pg_catalog.regclass AND a.attnum OPERATOR(pg_catalog.>) 0
           AND a.atttypid OPERATOR(pg_catalog.=) 'pg_catalog.timestamptz'::pg_catalog.regtype AND NOT (false OR a.attname OPERATOR(pg_catalog.=) ANY (ARRAY['prosrc', 'proname']::pg_catalog.name[]))), '{}'::pg_catalog.jsonb))) FROM pg_catalog.pg_proc p JOIN pg_catalog.pg_language l ON l.oid OPERATOR(pg_catalog.=) p.prolang WHERE p.oid OPERATOR(pg_catalog.=) x.f)) FROM (
                   SELECT d.refobjid f FROM pg_catalog.pg_depend d WHERE d.classid OPERATOR(pg_catalog.=) 'pg_catalog.pg_policy'::pg_catalog.regclass AND d.objid OPERATOR(pg_catalog.=) o.oid
                      AND d.refclassid OPERATOR(pg_catalog.=) 'pg_catalog.pg_proc'::pg_catalog.regclass
                   UNION SELECT q.oprcode::pg_catalog.oid FROM pg_catalog.pg_depend d JOIN pg_catalog.pg_operator q ON q.oid OPERATOR(pg_catalog.=) d.refobjid
                    WHERE d.classid OPERATOR(pg_catalog.=) 'pg_catalog.pg_policy'::pg_catalog.regclass AND d.objid OPERATOR(pg_catalog.=) o.oid AND d.refclassid OPERATOR(pg_catalog.=) 'pg_catalog.pg_operator'::pg_catalog.regclass
                   UNION SELECT k.castfunc FROM pg_catalog.pg_depend d JOIN pg_catalog.pg_cast k ON k.oid OPERATOR(pg_catalog.=) d.refobjid
                    WHERE d.classid OPERATOR(pg_catalog.=) 'pg_catalog.pg_policy'::pg_catalog.regclass AND d.objid OPERATOR(pg_catalog.=) o.oid AND d.refclassid OPERATOR(pg_catalog.=) 'pg_catalog.pg_cast'::pg_catalog.regclass
                      AND k.castfunc OPERATOR(pg_catalog.<>) 0::pg_catalog.oid) x),
               'acl_columnas', (SELECT pg_catalog.jsonb_object_agg(a.attname::pg_catalog.text, pg_catalog.to_jsonb(a.attacl::pg_catalog.text[])) FROM pg_catalog.pg_attribute a
                   WHERE a.attrelid OPERATOR(pg_catalog.=) c.oid AND a.attnum OPERATOR(pg_catalog.>) 0 AND NOT a.attisdropped AND a.attacl IS NOT NULL))::pg_catalog.text
        FROM pg_catalog.pg_policy o JOIN pg_catalog.pg_class c ON c.oid OPERATOR(pg_catalog.=) o.polrelid JOIN pg_catalog.pg_namespace n ON n.oid OPERATOR(pg_catalog.=) c.relnamespace
       WHERE NOT c.relnamespace OPERATOR(pg_catalog.=) ANY (SELECT n.oid FROM pg_catalog.pg_namespace n
         WHERE n.nspname OPERATOR(pg_catalog.=) 'public' OR (n.nspowner OPERATOR(pg_catalog.=) (SELECT r.oid FROM pg_catalog.pg_roles r WHERE r.rolname OPERATOR(pg_catalog.=) 'postgres')
           AND n.nspname OPERATOR(pg_catalog.<>) ALL (ARRAY['pg_catalog', 'information_schema', 'pg_toast']::pg_catalog.name[]) AND n.nspname::pg_catalog.text OPERATOR(pg_catalog.!~) '^pg_')) AND n.nspname OPERATOR(pg_catalog.<>) ALL (ARRAY['pg_catalog', 'information_schema']::pg_catalog.name[])
         -- CANON8-02 (v9): la política de una partición de plataforma va, por contenido, en el perfil de su raíz
         AND NOT (c.relispartition AND NOT (SELECT rr.relnamespace FROM pg_catalog.pg_class rr WHERE rr.oid OPERATOR(pg_catalog.=) pg_catalog.pg_partition_root(c.oid)::pg_catalog.oid) OPERATOR(pg_catalog.=) ANY (SELECT n.oid FROM pg_catalog.pg_namespace n
         WHERE n.nspname OPERATOR(pg_catalog.=) 'public' OR (n.nspowner OPERATOR(pg_catalog.=) (SELECT r.oid FROM pg_catalog.pg_roles r WHERE r.rolname OPERATOR(pg_catalog.=) 'postgres')
           AND n.nspname OPERATOR(pg_catalog.<>) ALL (ARRAY['pg_catalog', 'information_schema', 'pg_toast']::pg_catalog.name[]) AND n.nspname::pg_catalog.text OPERATOR(pg_catalog.!~) '^pg_')))
      UNION ALL
      SELECT 'tsd:' OPERATOR(pg_catalog.||) d.dictnamespace::pg_catalog.regnamespace::pg_catalog.text OPERATOR(pg_catalog.||) '.' OPERATOR(pg_catalog.||) d.dictname::pg_catalog.text,
             pg_catalog.jsonb_build_object('dueño', (SELECT cc_r.rolname::pg_catalog.text FROM pg_catalog.pg_roles cc_r WHERE cc_r.oid OPERATOR(pg_catalog.=) d.dictowner), 'plantilla', (SELECT x.tmplnamespace::pg_catalog.regnamespace::pg_catalog.text OPERATOR(pg_catalog.||) '.' OPERATOR(pg_catalog.||) x.tmplname::pg_catalog.text
                 FROM pg_catalog.pg_ts_template x WHERE x.oid OPERATOR(pg_catalog.=) d.dicttemplate), 'opciones', pg_catalog.md5(d.dictinitoption), 'fila', ((pg_catalog.to_jsonb(d) OPERATOR(pg_catalog.-) (SELECT pg_catalog.array_agg(a.attname::pg_catalog.text) FROM pg_catalog.pg_attribute a
         WHERE a.attrelid OPERATOR(pg_catalog.=) 'pg_catalog.pg_ts_dict'::pg_catalog.regclass AND a.attnum OPERATOR(pg_catalog.>) 0
           AND (pg_catalog.format_type(a.atttypid, NULL) OPERATOR(pg_catalog.=) ANY (ARRAY['oid', 'oid[]', 'regproc', 'regproc[]', 'regprocedure', 'regclass', 'regtype', 'regtype[]', 'regnamespace', 'regrole', 'regcollation',
                   'regoperator', 'regconfig', 'regdictionary', 'oidvector', 'int2vector', 'pg_node_tree', 'xid', 'xid8', 'pg_lsn']::pg_catalog.text[]) OR a.atttypid OPERATOR(pg_catalog.=) 'pg_catalog.timestamptz'::pg_catalog.regtype OR a.attname OPERATOR(pg_catalog.=) ANY (ARRAY['dictname']::pg_catalog.name[]))))
       OPERATOR(pg_catalog.||) COALESCE((SELECT pg_catalog.jsonb_object_agg(a.attname::pg_catalog.text,
           pg_catalog.to_jsonb(pg_catalog.timezone('UTC'::pg_catalog.text, (pg_catalog.to_jsonb(d) OPERATOR(pg_catalog.->>) a.attname::pg_catalog.text)::pg_catalog.timestamptz)))
         FROM pg_catalog.pg_attribute a WHERE a.attrelid OPERATOR(pg_catalog.=) 'pg_catalog.pg_ts_dict'::pg_catalog.regclass AND a.attnum OPERATOR(pg_catalog.>) 0
           AND a.atttypid OPERATOR(pg_catalog.=) 'pg_catalog.timestamptz'::pg_catalog.regtype AND NOT (false OR a.attname OPERATOR(pg_catalog.=) ANY (ARRAY['dictname']::pg_catalog.name[]))), '{}'::pg_catalog.jsonb)))::pg_catalog.text
        FROM pg_catalog.pg_ts_dict d WHERE d.dictnamespace OPERATOR(pg_catalog.=) ANY (SELECT n.oid FROM pg_catalog.pg_namespace n
         WHERE n.nspname OPERATOR(pg_catalog.=) 'public' OR (n.nspowner OPERATOR(pg_catalog.=) (SELECT r.oid FROM pg_catalog.pg_roles r WHERE r.rolname OPERATOR(pg_catalog.=) 'postgres')
           AND n.nspname OPERATOR(pg_catalog.<>) ALL (ARRAY['pg_catalog', 'information_schema', 'pg_toast']::pg_catalog.name[]) AND n.nspname::pg_catalog.text OPERATOR(pg_catalog.!~) '^pg_'))
      UNION ALL
      SELECT 'tsc:' OPERATOR(pg_catalog.||) f.cfgnamespace::pg_catalog.regnamespace::pg_catalog.text OPERATOR(pg_catalog.||) '.' OPERATOR(pg_catalog.||) f.cfgname::pg_catalog.text,
             pg_catalog.jsonb_build_object('dueño', (SELECT cc_r.rolname::pg_catalog.text FROM pg_catalog.pg_roles cc_r WHERE cc_r.oid OPERATOR(pg_catalog.=) f.cfgowner), 'parser', (SELECT x.prsnamespace::pg_catalog.regnamespace::pg_catalog.text OPERATOR(pg_catalog.||) '.' OPERATOR(pg_catalog.||) x.prsname::pg_catalog.text
                 FROM pg_catalog.pg_ts_parser x WHERE x.oid OPERATOR(pg_catalog.=) f.cfgparser),
               'mapa', (SELECT pg_catalog.jsonb_agg(pg_catalog.jsonb_build_array(m.maptokentype, m.mapseqno,
                   (SELECT y.dictnamespace::pg_catalog.regnamespace::pg_catalog.text OPERATOR(pg_catalog.||) '.' OPERATOR(pg_catalog.||) y.dictname::pg_catalog.text FROM pg_catalog.pg_ts_dict y WHERE y.oid OPERATOR(pg_catalog.=) m.mapdict))
                   ORDER BY m.maptokentype, m.mapseqno) FROM pg_catalog.pg_ts_config_map m WHERE m.mapcfg OPERATOR(pg_catalog.=) f.oid), 'fila', ((pg_catalog.to_jsonb(f) OPERATOR(pg_catalog.-) (SELECT pg_catalog.array_agg(a.attname::pg_catalog.text) FROM pg_catalog.pg_attribute a
         WHERE a.attrelid OPERATOR(pg_catalog.=) 'pg_catalog.pg_ts_config'::pg_catalog.regclass AND a.attnum OPERATOR(pg_catalog.>) 0
           AND (pg_catalog.format_type(a.atttypid, NULL) OPERATOR(pg_catalog.=) ANY (ARRAY['oid', 'oid[]', 'regproc', 'regproc[]', 'regprocedure', 'regclass', 'regtype', 'regtype[]', 'regnamespace', 'regrole', 'regcollation',
                   'regoperator', 'regconfig', 'regdictionary', 'oidvector', 'int2vector', 'pg_node_tree', 'xid', 'xid8', 'pg_lsn']::pg_catalog.text[]) OR a.atttypid OPERATOR(pg_catalog.=) 'pg_catalog.timestamptz'::pg_catalog.regtype OR a.attname OPERATOR(pg_catalog.=) ANY (ARRAY['cfgname']::pg_catalog.name[]))))
       OPERATOR(pg_catalog.||) COALESCE((SELECT pg_catalog.jsonb_object_agg(a.attname::pg_catalog.text,
           pg_catalog.to_jsonb(pg_catalog.timezone('UTC'::pg_catalog.text, (pg_catalog.to_jsonb(f) OPERATOR(pg_catalog.->>) a.attname::pg_catalog.text)::pg_catalog.timestamptz)))
         FROM pg_catalog.pg_attribute a WHERE a.attrelid OPERATOR(pg_catalog.=) 'pg_catalog.pg_ts_config'::pg_catalog.regclass AND a.attnum OPERATOR(pg_catalog.>) 0
           AND a.atttypid OPERATOR(pg_catalog.=) 'pg_catalog.timestamptz'::pg_catalog.regtype AND NOT (false OR a.attname OPERATOR(pg_catalog.=) ANY (ARRAY['cfgname']::pg_catalog.name[]))), '{}'::pg_catalog.jsonb)))::pg_catalog.text
        FROM pg_catalog.pg_ts_config f WHERE f.cfgnamespace OPERATOR(pg_catalog.=) ANY (SELECT n.oid FROM pg_catalog.pg_namespace n
         WHERE n.nspname OPERATOR(pg_catalog.=) 'public' OR (n.nspowner OPERATOR(pg_catalog.=) (SELECT r.oid FROM pg_catalog.pg_roles r WHERE r.rolname OPERATOR(pg_catalog.=) 'postgres')
           AND n.nspname OPERATOR(pg_catalog.<>) ALL (ARRAY['pg_catalog', 'information_schema', 'pg_toast']::pg_catalog.name[]) AND n.nspname::pg_catalog.text OPERATOR(pg_catalog.!~) '^pg_'))
      UNION ALL
      SELECT 'tsp:' OPERATOR(pg_catalog.||) x.prsnamespace::pg_catalog.regnamespace::pg_catalog.text OPERATOR(pg_catalog.||) '.' OPERATOR(pg_catalog.||) x.prsname::pg_catalog.text,
             pg_catalog.jsonb_build_array(CASE WHEN x.prsstart::pg_catalog.oid OPERATOR(pg_catalog.=) 0::pg_catalog.oid THEN NULL ELSE x.prsstart::pg_catalog.oid::pg_catalog.regprocedure::pg_catalog.text END, CASE WHEN x.prstoken::pg_catalog.oid OPERATOR(pg_catalog.=) 0::pg_catalog.oid THEN NULL ELSE x.prstoken::pg_catalog.oid::pg_catalog.regprocedure::pg_catalog.text END, CASE WHEN x.prsend::pg_catalog.oid OPERATOR(pg_catalog.=) 0::pg_catalog.oid THEN NULL ELSE x.prsend::pg_catalog.oid::pg_catalog.regprocedure::pg_catalog.text END, CASE WHEN x.prsheadline::pg_catalog.oid OPERATOR(pg_catalog.=) 0::pg_catalog.oid THEN NULL ELSE x.prsheadline::pg_catalog.oid::pg_catalog.regprocedure::pg_catalog.text END, CASE WHEN x.prslextype::pg_catalog.oid OPERATOR(pg_catalog.=) 0::pg_catalog.oid THEN NULL ELSE x.prslextype::pg_catalog.oid::pg_catalog.regprocedure::pg_catalog.text END)::pg_catalog.text
        FROM pg_catalog.pg_ts_parser x WHERE x.prsnamespace OPERATOR(pg_catalog.=) ANY (SELECT n.oid FROM pg_catalog.pg_namespace n
         WHERE n.nspname OPERATOR(pg_catalog.=) 'public' OR (n.nspowner OPERATOR(pg_catalog.=) (SELECT r.oid FROM pg_catalog.pg_roles r WHERE r.rolname OPERATOR(pg_catalog.=) 'postgres')
           AND n.nspname OPERATOR(pg_catalog.<>) ALL (ARRAY['pg_catalog', 'information_schema', 'pg_toast']::pg_catalog.name[]) AND n.nspname::pg_catalog.text OPERATOR(pg_catalog.!~) '^pg_'))
      UNION ALL
      SELECT 'tst:' OPERATOR(pg_catalog.||) x.tmplnamespace::pg_catalog.regnamespace::pg_catalog.text OPERATOR(pg_catalog.||) '.' OPERATOR(pg_catalog.||) x.tmplname::pg_catalog.text,
             pg_catalog.jsonb_build_array(CASE WHEN x.tmplinit::pg_catalog.oid OPERATOR(pg_catalog.=) 0::pg_catalog.oid THEN NULL ELSE x.tmplinit::pg_catalog.oid::pg_catalog.regprocedure::pg_catalog.text END, CASE WHEN x.tmpllexize::pg_catalog.oid OPERATOR(pg_catalog.=) 0::pg_catalog.oid THEN NULL ELSE x.tmpllexize::pg_catalog.oid::pg_catalog.regprocedure::pg_catalog.text END)::pg_catalog.text
        FROM pg_catalog.pg_ts_template x WHERE x.tmplnamespace OPERATOR(pg_catalog.=) ANY (SELECT n.oid FROM pg_catalog.pg_namespace n
         WHERE n.nspname OPERATOR(pg_catalog.=) 'public' OR (n.nspowner OPERATOR(pg_catalog.=) (SELECT r.oid FROM pg_catalog.pg_roles r WHERE r.rolname OPERATOR(pg_catalog.=) 'postgres')
           AND n.nspname OPERATOR(pg_catalog.<>) ALL (ARRAY['pg_catalog', 'information_schema', 'pg_toast']::pg_catalog.name[]) AND n.nspname::pg_catalog.text OPERATOR(pg_catalog.!~) '^pg_'))
      UNION ALL
      SELECT 'col:' OPERATOR(pg_catalog.||) x.oid::pg_catalog.regcollation::pg_catalog.text, pg_catalog.jsonb_build_object('dueño', (SELECT cc_r.rolname::pg_catalog.text FROM pg_catalog.pg_roles cc_r WHERE cc_r.oid OPERATOR(pg_catalog.=) x.collowner), 'proveedor', x.collprovider::pg_catalog.text,
               'determinista', x.collisdeterministic, 'collate', x.collcollate, 'ctype', x.collctype, 'locale', x.colllocale, 'reglas', x.collicurules,
               'codificacion', x.collencoding, 'fila', ((pg_catalog.to_jsonb(x) OPERATOR(pg_catalog.-) (SELECT pg_catalog.array_agg(a.attname::pg_catalog.text) FROM pg_catalog.pg_attribute a
         WHERE a.attrelid OPERATOR(pg_catalog.=) 'pg_catalog.pg_collation'::pg_catalog.regclass AND a.attnum OPERATOR(pg_catalog.>) 0
           AND (pg_catalog.format_type(a.atttypid, NULL) OPERATOR(pg_catalog.=) ANY (ARRAY['oid', 'oid[]', 'regproc', 'regproc[]', 'regprocedure', 'regclass', 'regtype', 'regtype[]', 'regnamespace', 'regrole', 'regcollation',
                   'regoperator', 'regconfig', 'regdictionary', 'oidvector', 'int2vector', 'pg_node_tree', 'xid', 'xid8', 'pg_lsn']::pg_catalog.text[]) OR a.atttypid OPERATOR(pg_catalog.=) 'pg_catalog.timestamptz'::pg_catalog.regtype OR a.attname OPERATOR(pg_catalog.=) ANY (ARRAY['collname']::pg_catalog.name[]))))
       OPERATOR(pg_catalog.||) COALESCE((SELECT pg_catalog.jsonb_object_agg(a.attname::pg_catalog.text,
           pg_catalog.to_jsonb(pg_catalog.timezone('UTC'::pg_catalog.text, (pg_catalog.to_jsonb(x) OPERATOR(pg_catalog.->>) a.attname::pg_catalog.text)::pg_catalog.timestamptz)))
         FROM pg_catalog.pg_attribute a WHERE a.attrelid OPERATOR(pg_catalog.=) 'pg_catalog.pg_collation'::pg_catalog.regclass AND a.attnum OPERATOR(pg_catalog.>) 0
           AND a.atttypid OPERATOR(pg_catalog.=) 'pg_catalog.timestamptz'::pg_catalog.regtype AND NOT (false OR a.attname OPERATOR(pg_catalog.=) ANY (ARRAY['collname']::pg_catalog.name[]))), '{}'::pg_catalog.jsonb)))::pg_catalog.text
        FROM pg_catalog.pg_collation x WHERE x.collnamespace OPERATOR(pg_catalog.=) ANY (SELECT n.oid FROM pg_catalog.pg_namespace n
         WHERE n.nspname OPERATOR(pg_catalog.=) 'public' OR (n.nspowner OPERATOR(pg_catalog.=) (SELECT r.oid FROM pg_catalog.pg_roles r WHERE r.rolname OPERATOR(pg_catalog.=) 'postgres')
           AND n.nspname OPERATOR(pg_catalog.<>) ALL (ARRAY['pg_catalog', 'information_schema', 'pg_toast']::pg_catalog.name[]) AND n.nspname::pg_catalog.text OPERATOR(pg_catalog.!~) '^pg_'))
      UNION ALL
      SELECT 'conv:' OPERATOR(pg_catalog.||) x.connamespace::pg_catalog.regnamespace::pg_catalog.text OPERATOR(pg_catalog.||) '.' OPERATOR(pg_catalog.||) x.conname::pg_catalog.text,
             pg_catalog.jsonb_build_object('dueño', (SELECT cc_r.rolname::pg_catalog.text FROM pg_catalog.pg_roles cc_r WHERE cc_r.oid OPERATOR(pg_catalog.=) x.conowner), 'de', pg_catalog.pg_encoding_to_char(x.conforencoding), 'a', pg_catalog.pg_encoding_to_char(x.contoencoding),
               'funcion', CASE WHEN x.conproc::pg_catalog.oid OPERATOR(pg_catalog.=) 0::pg_catalog.oid THEN NULL ELSE x.conproc::pg_catalog.oid::pg_catalog.regprocedure::pg_catalog.text END, 'defecto', x.condefault, 'fila', ((pg_catalog.to_jsonb(x) OPERATOR(pg_catalog.-) (SELECT pg_catalog.array_agg(a.attname::pg_catalog.text) FROM pg_catalog.pg_attribute a
         WHERE a.attrelid OPERATOR(pg_catalog.=) 'pg_catalog.pg_conversion'::pg_catalog.regclass AND a.attnum OPERATOR(pg_catalog.>) 0
           AND (pg_catalog.format_type(a.atttypid, NULL) OPERATOR(pg_catalog.=) ANY (ARRAY['oid', 'oid[]', 'regproc', 'regproc[]', 'regprocedure', 'regclass', 'regtype', 'regtype[]', 'regnamespace', 'regrole', 'regcollation',
                   'regoperator', 'regconfig', 'regdictionary', 'oidvector', 'int2vector', 'pg_node_tree', 'xid', 'xid8', 'pg_lsn']::pg_catalog.text[]) OR a.atttypid OPERATOR(pg_catalog.=) 'pg_catalog.timestamptz'::pg_catalog.regtype OR a.attname OPERATOR(pg_catalog.=) ANY (ARRAY['conname']::pg_catalog.name[]))))
       OPERATOR(pg_catalog.||) COALESCE((SELECT pg_catalog.jsonb_object_agg(a.attname::pg_catalog.text,
           pg_catalog.to_jsonb(pg_catalog.timezone('UTC'::pg_catalog.text, (pg_catalog.to_jsonb(x) OPERATOR(pg_catalog.->>) a.attname::pg_catalog.text)::pg_catalog.timestamptz)))
         FROM pg_catalog.pg_attribute a WHERE a.attrelid OPERATOR(pg_catalog.=) 'pg_catalog.pg_conversion'::pg_catalog.regclass AND a.attnum OPERATOR(pg_catalog.>) 0
           AND a.atttypid OPERATOR(pg_catalog.=) 'pg_catalog.timestamptz'::pg_catalog.regtype AND NOT (false OR a.attname OPERATOR(pg_catalog.=) ANY (ARRAY['conname']::pg_catalog.name[]))), '{}'::pg_catalog.jsonb)))::pg_catalog.text
        FROM pg_catalog.pg_conversion x WHERE x.connamespace OPERATOR(pg_catalog.=) ANY (SELECT n.oid FROM pg_catalog.pg_namespace n
         WHERE n.nspname OPERATOR(pg_catalog.=) 'public' OR (n.nspowner OPERATOR(pg_catalog.=) (SELECT r.oid FROM pg_catalog.pg_roles r WHERE r.rolname OPERATOR(pg_catalog.=) 'postgres')
           AND n.nspname OPERATOR(pg_catalog.<>) ALL (ARRAY['pg_catalog', 'information_schema', 'pg_toast']::pg_catalog.name[]) AND n.nspname::pg_catalog.text OPERATOR(pg_catalog.!~) '^pg_'))
      UNION ALL
      -- CANON7-01 (v8): TODAS las relaciones de PLATAFORMA (no de la app ni del sistema ni temporales), tengan o no RLS o
      -- permisos del modelo: su dueño, RLS, FORCE y ACL de tabla y de columna. Con las pertenencias enteras en 'global',
      -- cualquier cambio del acceso efectivo (por un rol intermedio, heredado o con SET ROLE; GRANT, REVOKE o dueño) la mueve
      SELECT 'plat:' OPERATOR(pg_catalog.||) c.oid::pg_catalog.regclass::pg_catalog.text, pg_catalog.jsonb_build_object('dueño', (SELECT cc_r.rolname::pg_catalog.text FROM pg_catalog.pg_roles cc_r WHERE cc_r.oid OPERATOR(pg_catalog.=) c.relowner), 'dueño_rol', (SELECT pg_catalog.jsonb_build_object('super', r.rolsuper, 'bypassrls', r.rolbypassrls, 'login', r.rolcanlogin, 'inherit', r.rolinherit,
          'createrole', r.rolcreaterole, 'createdb', r.rolcreatedb, 'replication', r.rolreplication,
          'config', (SELECT pg_catalog.jsonb_agg(z.z ORDER BY z.z COLLATE pg_catalog."C") FROM pg_catalog.unnest(r.rolconfig) z(z)),
          'miembro_de', (WITH RECURSIVE cc_up(oid) AS (SELECT r.oid UNION SELECT m.roleid FROM pg_catalog.pg_auth_members m JOIN cc_up ON m.member OPERATOR(pg_catalog.=) cc_up.oid)
            SELECT pg_catalog.jsonb_agg(pg_catalog.jsonb_build_array((SELECT cc_r.rolname::pg_catalog.text FROM pg_catalog.pg_roles cc_r WHERE cc_r.oid OPERATOR(pg_catalog.=) m.member), (SELECT cc_r.rolname::pg_catalog.text FROM pg_catalog.pg_roles cc_r WHERE cc_r.oid OPERATOR(pg_catalog.=) m.roleid),
                     m.admin_option, m.inherit_option, m.set_option, (SELECT u.rolsuper OR u.rolbypassrls FROM pg_catalog.pg_roles u WHERE u.oid OPERATOR(pg_catalog.=) m.roleid))
                     ORDER BY (SELECT cc_r.rolname::pg_catalog.text FROM pg_catalog.pg_roles cc_r WHERE cc_r.oid OPERATOR(pg_catalog.=) m.member) COLLATE pg_catalog."C", (SELECT cc_r.rolname::pg_catalog.text FROM pg_catalog.pg_roles cc_r WHERE cc_r.oid OPERATOR(pg_catalog.=) m.roleid) COLLATE pg_catalog."C")
              FROM pg_catalog.pg_auth_members m WHERE m.member OPERATOR(pg_catalog.=) ANY (SELECT cc_up.oid FROM cc_up)))
        FROM pg_catalog.pg_roles r WHERE r.oid OPERATOR(pg_catalog.=) c.relowner),
               'rls', c.relrowsecurity, 'force', c.relforcerowsecurity, 'acl', pg_catalog.to_jsonb(c.relacl::pg_catalog.text[]),
               'acl_columnas', (SELECT pg_catalog.jsonb_object_agg(a.attname::pg_catalog.text, pg_catalog.to_jsonb(a.attacl::pg_catalog.text[])) FROM pg_catalog.pg_attribute a
                   WHERE a.attrelid OPERATOR(pg_catalog.=) c.oid AND a.attnum OPERATOR(pg_catalog.>) 0 AND NOT a.attisdropped AND a.attacl IS NOT NULL),
               'fila', ((pg_catalog.to_jsonb(c) OPERATOR(pg_catalog.-) (SELECT pg_catalog.array_agg(a.attname::pg_catalog.text) FROM pg_catalog.pg_attribute a
         WHERE a.attrelid OPERATOR(pg_catalog.=) 'pg_catalog.pg_class'::pg_catalog.regclass AND a.attnum OPERATOR(pg_catalog.>) 0
           AND (pg_catalog.format_type(a.atttypid, NULL) OPERATOR(pg_catalog.=) ANY (ARRAY['oid', 'oid[]', 'regproc', 'regproc[]', 'regprocedure', 'regclass', 'regtype', 'regtype[]', 'regnamespace', 'regrole', 'regcollation',
                   'regoperator', 'regconfig', 'regdictionary', 'oidvector', 'int2vector', 'pg_node_tree', 'xid', 'xid8', 'pg_lsn']::pg_catalog.text[]) OR a.atttypid OPERATOR(pg_catalog.=) 'pg_catalog.timestamptz'::pg_catalog.regtype OR a.attname OPERATOR(pg_catalog.=) ANY (ARRAY['relname', 'relpages', 'reltuples', 'relallvisible', 'relhasindex', 'relhasrules', 'relhastriggers', 'relhassubclass', 'relnatts']::pg_catalog.name[]))))
       OPERATOR(pg_catalog.||) COALESCE((SELECT pg_catalog.jsonb_object_agg(a.attname::pg_catalog.text,
           pg_catalog.to_jsonb(pg_catalog.timezone('UTC'::pg_catalog.text, (pg_catalog.to_jsonb(c) OPERATOR(pg_catalog.->>) a.attname::pg_catalog.text)::pg_catalog.timestamptz)))
         FROM pg_catalog.pg_attribute a WHERE a.attrelid OPERATOR(pg_catalog.=) 'pg_catalog.pg_class'::pg_catalog.regclass AND a.attnum OPERATOR(pg_catalog.>) 0
           AND a.atttypid OPERATOR(pg_catalog.=) 'pg_catalog.timestamptz'::pg_catalog.regtype AND NOT (false OR a.attname OPERATOR(pg_catalog.=) ANY (ARRAY['relname', 'relpages', 'reltuples', 'relallvisible', 'relhasindex', 'relhasrules', 'relhastriggers', 'relhassubclass', 'relnatts']::pg_catalog.name[]))), '{}'::pg_catalog.jsonb)),
               -- CANON9-01 (v10): las particiones (a cualquier profundidad) no tienen clave propia: la raíz lleva su FORMA de hija
               -- por nivel (una; si hay más, el bloque PARA) y, una sola vez, la ficha de las funciones de sus políticas
               'formas_hijas', (SELECT pg_catalog.jsonb_object_agg(z.nv::pg_catalog.text, z.ps) FROM (SELECT y.nv, pg_catalog.jsonb_agg(y.p ORDER BY y.p::pg_catalog.text COLLATE pg_catalog."C") ps
          FROM (SELECT DISTINCT pt.level nv, pg_catalog.jsonb_build_object('tipo', hh.relkind::pg_catalog.text, 'orden', (SELECT pg_catalog.jsonb_agg(a.attname::pg_catalog.text ORDER BY a.attnum) FROM pg_catalog.pg_attribute a
                WHERE a.attrelid OPERATOR(pg_catalog.=) hh.oid AND a.attnum OPERATOR(pg_catalog.>) 0 AND NOT a.attisdropped), 'dueño', (SELECT cc_r.rolname::pg_catalog.text FROM pg_catalog.pg_roles cc_r WHERE cc_r.oid OPERATOR(pg_catalog.=) hh.relowner),
                   'rls', hh.relrowsecurity, 'force', hh.relforcerowsecurity,
                   'acl', (SELECT pg_catalog.jsonb_agg(z.z ORDER BY z.z::pg_catalog.text COLLATE pg_catalog."C") FROM (SELECT DISTINCT pg_catalog.jsonb_build_array(CASE WHEN e.grantor OPERATOR(pg_catalog.=) 0::pg_catalog.oid THEN '{"public":true}'::pg_catalog.jsonb ELSE pg_catalog.to_jsonb((SELECT cc_r.rolname::pg_catalog.text FROM pg_catalog.pg_roles cc_r WHERE cc_r.oid OPERATOR(pg_catalog.=) e.grantor)) END, CASE WHEN e.grantee OPERATOR(pg_catalog.=) 0::pg_catalog.oid THEN '{"public":true}'::pg_catalog.jsonb ELSE pg_catalog.to_jsonb((SELECT cc_r.rolname::pg_catalog.text FROM pg_catalog.pg_roles cc_r WHERE cc_r.oid OPERATOR(pg_catalog.=) e.grantee)) END, e.privilege_type, e.is_grantable)
                 FROM pg_catalog.aclexplode(COALESCE(hh.relacl, pg_catalog.acldefault('r'::pg_catalog."char", hh.relowner))) e) z(z)),
                   'acl_columnas', (SELECT pg_catalog.jsonb_agg(z.z ORDER BY z.z::pg_catalog.text COLLATE pg_catalog."C") FROM (SELECT DISTINCT pg_catalog.jsonb_build_array(a.attname::pg_catalog.text, CASE WHEN e.grantor OPERATOR(pg_catalog.=) 0::pg_catalog.oid THEN '{"public":true}'::pg_catalog.jsonb ELSE pg_catalog.to_jsonb((SELECT cc_r.rolname::pg_catalog.text FROM pg_catalog.pg_roles cc_r WHERE cc_r.oid OPERATOR(pg_catalog.=) e.grantor)) END, CASE WHEN e.grantee OPERATOR(pg_catalog.=) 0::pg_catalog.oid THEN '{"public":true}'::pg_catalog.jsonb ELSE pg_catalog.to_jsonb((SELECT cc_r.rolname::pg_catalog.text FROM pg_catalog.pg_roles cc_r WHERE cc_r.oid OPERATOR(pg_catalog.=) e.grantee)) END, e.privilege_type, e.is_grantable)
                 FROM pg_catalog.pg_attribute a, pg_catalog.aclexplode(a.attacl) e
                WHERE a.attrelid OPERATOR(pg_catalog.=) hh.oid AND a.attnum OPERATOR(pg_catalog.>) 0 AND NOT a.attisdropped) z(z)),
                   'politicas', (SELECT pg_catalog.jsonb_agg(z.z ORDER BY z.z::pg_catalog.text COLLATE pg_catalog."C") FROM (SELECT pg_catalog.jsonb_build_array(o.polname::pg_catalog.text, o.polcmd::pg_catalog.text, o.polpermissive,
                   (SELECT pg_catalog.jsonb_agg(CASE WHEN x.x OPERATOR(pg_catalog.=) 0::pg_catalog.oid THEN '{"public":true}'::pg_catalog.jsonb ELSE pg_catalog.to_jsonb((SELECT cc_r.rolname::pg_catalog.text FROM pg_catalog.pg_roles cc_r WHERE cc_r.oid OPERATOR(pg_catalog.=) x.x)) END ORDER BY (CASE WHEN x.x OPERATOR(pg_catalog.=) 0::pg_catalog.oid THEN '{"public":true}'::pg_catalog.jsonb ELSE pg_catalog.to_jsonb((SELECT cc_r.rolname::pg_catalog.text FROM pg_catalog.pg_roles cc_r WHERE cc_r.oid OPERATOR(pg_catalog.=) x.x)) END)::pg_catalog.text COLLATE pg_catalog."C") FROM pg_catalog.unnest(o.polroles) x(x)),
                   pg_catalog.md5(pg_catalog.pg_get_expr(o.polqual, o.polrelid)), pg_catalog.md5(pg_catalog.pg_get_expr(o.polwithcheck, o.polrelid)),
                   (SELECT pg_catalog.jsonb_agg(f.f::pg_catalog.regprocedure::pg_catalog.text ORDER BY f.f::pg_catalog.regprocedure::pg_catalog.text COLLATE pg_catalog."C") FROM (SELECT d.refobjid FROM pg_catalog.pg_depend d WHERE d.classid OPERATOR(pg_catalog.=) 'pg_catalog.pg_policy'::pg_catalog.regclass AND d.objid OPERATOR(pg_catalog.=) o.oid
           AND d.refclassid OPERATOR(pg_catalog.=) 'pg_catalog.pg_proc'::pg_catalog.regclass
        UNION SELECT q.oprcode::pg_catalog.oid FROM pg_catalog.pg_depend d JOIN pg_catalog.pg_operator q ON q.oid OPERATOR(pg_catalog.=) d.refobjid
         WHERE d.classid OPERATOR(pg_catalog.=) 'pg_catalog.pg_policy'::pg_catalog.regclass AND d.objid OPERATOR(pg_catalog.=) o.oid AND d.refclassid OPERATOR(pg_catalog.=) 'pg_catalog.pg_operator'::pg_catalog.regclass
        UNION SELECT k.castfunc FROM pg_catalog.pg_depend d JOIN pg_catalog.pg_cast k ON k.oid OPERATOR(pg_catalog.=) d.refobjid
         WHERE d.classid OPERATOR(pg_catalog.=) 'pg_catalog.pg_policy'::pg_catalog.regclass AND d.objid OPERATOR(pg_catalog.=) o.oid AND d.refclassid OPERATOR(pg_catalog.=) 'pg_catalog.pg_cast'::pg_catalog.regclass
           AND k.castfunc OPERATOR(pg_catalog.<>) 0::pg_catalog.oid) f(f)))
                 FROM pg_catalog.pg_policy o WHERE o.polrelid OPERATOR(pg_catalog.=) hh.oid) z(z)),
                   'indices', (SELECT pg_catalog.jsonb_agg(z.z ORDER BY z.z::pg_catalog.text COLLATE pg_catalog."C") FROM (SELECT pg_catalog.jsonb_build_array(i.indisunique, i.indisprimary, i.indisexclusion, i.indnullsnotdistinct, i.indimmediate, i.indisvalid, i.indisreplident, i.indnkeyatts,
                   (SELECT m.amname::pg_catalog.text FROM pg_catalog.pg_class ic JOIN pg_catalog.pg_am m ON m.oid OPERATOR(pg_catalog.=) ic.relam WHERE ic.oid OPERATOR(pg_catalog.=) i.indexrelid),
                   (SELECT pg_catalog.jsonb_agg(pg_catalog.jsonb_build_array(pg_catalog.pg_get_indexdef(i.indexrelid, k.k, true),
                     (SELECT cl.oid::pg_catalog.regcollation::pg_catalog.text FROM pg_catalog.pg_collation cl WHERE cl.oid OPERATOR(pg_catalog.=) (i.indcollation::pg_catalog.oid[])[k.k OPERATOR(pg_catalog.-) 1]),
                     (SELECT oc.opcnamespace::pg_catalog.regnamespace::pg_catalog.text OPERATOR(pg_catalog.||) '.' OPERATOR(pg_catalog.||) oc.opcname::pg_catalog.text FROM pg_catalog.pg_opclass oc WHERE oc.oid OPERATOR(pg_catalog.=) (i.indclass::pg_catalog.oid[])[k.k OPERATOR(pg_catalog.-) 1]),
                     (i.indoption::pg_catalog.int2[])[k.k OPERATOR(pg_catalog.-) 1],
                     (SELECT pg_catalog.to_jsonb(ia.attoptions) FROM pg_catalog.pg_attribute ia WHERE ia.attrelid OPERATOR(pg_catalog.=) i.indexrelid AND ia.attnum OPERATOR(pg_catalog.=) k.k))
                   ORDER BY k.k) FROM pg_catalog.generate_series(1, i.indnatts::pg_catalog.int4) k(k)), pg_catalog.md5(pg_catalog.pg_get_expr(i.indpred, i.indrelid)),
                   EXISTS (SELECT FROM pg_catalog.pg_inherits x WHERE x.inhrelid OPERATOR(pg_catalog.=) i.indexrelid))
                 FROM pg_catalog.pg_index i WHERE i.indrelid OPERATOR(pg_catalog.=) hh.oid) z(z)), 'replica', hh.relreplident::pg_catalog.text,
                   'restricciones', (SELECT pg_catalog.jsonb_agg(z.z ORDER BY z.z::pg_catalog.text COLLATE pg_catalog."C") FROM (SELECT pg_catalog.jsonb_build_array(CASE WHEN k.contype OPERATOR(pg_catalog.=) 'c' OR (k.conislocal AND k.contype OPERATOR(pg_catalog.=) ANY (ARRAY['u', 'p', 'x']::pg_catalog."char"[])) THEN k.conname::pg_catalog.text END, k.contype::pg_catalog.text, k.conislocal, k.connoinherit, k.convalidated, k.condeferrable, k.condeferred,
                   pg_catalog.md5(pg_catalog.pg_get_constraintdef(k.oid)))
                 FROM pg_catalog.pg_constraint k WHERE k.conrelid OPERATOR(pg_catalog.=) hh.oid) z(z)),
                   'columnas', (SELECT pg_catalog.jsonb_agg(z.z ORDER BY z.z::pg_catalog.text COLLATE pg_catalog."C") FROM (SELECT pg_catalog.jsonb_build_array(a.attname::pg_catalog.text, pg_catalog.format_type(a.atttypid, a.atttypmod), a.attnotnull,
                   pg_catalog.md5(pg_catalog.pg_get_expr(d.adbin, d.adrelid)), a.attgenerated::pg_catalog.text, a.attidentity::pg_catalog.text,
                   CASE WHEN a.attcollation OPERATOR(pg_catalog.<>) 0::pg_catalog.oid THEN a.attcollation::pg_catalog.regcollation::pg_catalog.text END)
                 FROM pg_catalog.pg_attribute a LEFT JOIN pg_catalog.pg_attrdef d ON d.adrelid OPERATOR(pg_catalog.=) a.attrelid AND d.adnum OPERATOR(pg_catalog.=) a.attnum
                WHERE a.attrelid OPERATOR(pg_catalog.=) hh.oid AND a.attnum OPERATOR(pg_catalog.>) 0 AND NOT a.attisdropped) z(z)),
                   'clave', pg_catalog.pg_get_partkeydef(hh.oid),
                   'estrategia_padre', (SELECT x.partstrat::pg_catalog.text FROM pg_catalog.pg_partitioned_table x WHERE x.partrelid OPERATOR(pg_catalog.=) pt.parentrelid)) p FROM pg_catalog.pg_partition_tree(c.oid) pt JOIN pg_catalog.pg_class hh ON hh.oid OPERATOR(pg_catalog.=) pt.relid WHERE pt.level OPERATOR(pg_catalog.>) 0) y GROUP BY y.nv) z), 'limites_hijas', (SELECT pg_catalog.jsonb_agg(pg_catalog.jsonb_build_array(pt.level, pt.parentrelid::pg_catalog.regclass::pg_catalog.text, hh.oid::pg_catalog.regclass::pg_catalog.text,
                   pg_catalog.pg_get_expr(hh.relpartbound, hh.oid), pg_catalog.jsonb_build_object('relkind', hh.relkind::pg_catalog.text, 'relowner', (SELECT cc_r.rolname::pg_catalog.text FROM pg_catalog.pg_roles cc_r WHERE cc_r.oid OPERATOR(pg_catalog.=) hh.relowner),
                     'relacl', pg_catalog.to_jsonb(hh.relacl::pg_catalog.text[]), 'relrowsecurity', hh.relrowsecurity, 'relforcerowsecurity', hh.relforcerowsecurity,
                     'relpersistence', hh.relpersistence::pg_catalog.text, 'reloptions', pg_catalog.to_jsonb(hh.reloptions::pg_catalog.text[]),
                     'relreplident', hh.relreplident::pg_catalog.text, 'relispartition', hh.relispartition,
                     'relam', (SELECT m.amname::pg_catalog.text FROM pg_catalog.pg_am m WHERE m.oid OPERATOR(pg_catalog.=) hh.relam),
                     'reltablespace', CASE WHEN hh.reltablespace OPERATOR(pg_catalog.=) 0::pg_catalog.oid THEN '{"defecto":true}'::pg_catalog.jsonb
                       ELSE pg_catalog.to_jsonb((SELECT ts.spcname::pg_catalog.text FROM pg_catalog.pg_tablespace ts WHERE ts.oid OPERATOR(pg_catalog.=) hh.reltablespace)) END),
                   (SELECT pg_catalog.jsonb_agg(pg_catalog.jsonb_build_array(k.contype::pg_catalog.text, k.conname::pg_catalog.text, k.conislocal)
                   ORDER BY k.contype::pg_catalog.text COLLATE pg_catalog."C", k.conname::pg_catalog.text COLLATE pg_catalog."C")
                 FROM pg_catalog.pg_constraint k WHERE k.conrelid OPERATOR(pg_catalog.=) hh.oid AND k.contype OPERATOR(pg_catalog.=) ANY (ARRAY['u', 'p', 'x', 'f']::pg_catalog."char"[]))) ORDER BY pt.level, hh.oid::pg_catalog.regclass::pg_catalog.text COLLATE pg_catalog."C")
          FROM pg_catalog.pg_partition_tree(c.oid) pt JOIN pg_catalog.pg_class hh ON hh.oid OPERATOR(pg_catalog.=) pt.relid WHERE pt.level OPERATOR(pg_catalog.>) 0), 'orden', (SELECT pg_catalog.jsonb_agg(a.attname::pg_catalog.text ORDER BY a.attnum) FROM pg_catalog.pg_attribute a
                WHERE a.attrelid OPERATOR(pg_catalog.=) c.oid AND a.attnum OPERATOR(pg_catalog.>) 0 AND NOT a.attisdropped), 'funciones_hijas', (SELECT pg_catalog.jsonb_object_agg(f.f::pg_catalog.regprocedure::pg_catalog.text, (SELECT pg_catalog.jsonb_build_object(
        'dueño', (SELECT cc_r.rolname::pg_catalog.text FROM pg_catalog.pg_roles cc_r WHERE cc_r.oid OPERATOR(pg_catalog.=) p.proowner),
        'dueño_rol', (SELECT pg_catalog.jsonb_build_object('super', r.rolsuper, 'bypassrls', r.rolbypassrls, 'login', r.rolcanlogin, 'inherit', r.rolinherit,
          'createrole', r.rolcreaterole, 'createdb', r.rolcreatedb, 'replication', r.rolreplication,
          'config', (SELECT pg_catalog.jsonb_agg(z.z ORDER BY z.z COLLATE pg_catalog."C") FROM pg_catalog.unnest(r.rolconfig) z(z)),
          'miembro_de', (WITH RECURSIVE cc_up(oid) AS (SELECT r.oid UNION SELECT m.roleid FROM pg_catalog.pg_auth_members m JOIN cc_up ON m.member OPERATOR(pg_catalog.=) cc_up.oid)
            SELECT pg_catalog.jsonb_agg(pg_catalog.jsonb_build_array((SELECT cc_r.rolname::pg_catalog.text FROM pg_catalog.pg_roles cc_r WHERE cc_r.oid OPERATOR(pg_catalog.=) m.member), (SELECT cc_r.rolname::pg_catalog.text FROM pg_catalog.pg_roles cc_r WHERE cc_r.oid OPERATOR(pg_catalog.=) m.roleid),
                     m.admin_option, m.inherit_option, m.set_option, (SELECT u.rolsuper OR u.rolbypassrls FROM pg_catalog.pg_roles u WHERE u.oid OPERATOR(pg_catalog.=) m.roleid))
                     ORDER BY (SELECT cc_r.rolname::pg_catalog.text FROM pg_catalog.pg_roles cc_r WHERE cc_r.oid OPERATOR(pg_catalog.=) m.member) COLLATE pg_catalog."C", (SELECT cc_r.rolname::pg_catalog.text FROM pg_catalog.pg_roles cc_r WHERE cc_r.oid OPERATOR(pg_catalog.=) m.roleid) COLLATE pg_catalog."C")
              FROM pg_catalog.pg_auth_members m WHERE m.member OPERATOR(pg_catalog.=) ANY (SELECT cc_up.oid FROM cc_up)))
        FROM pg_catalog.pg_roles r WHERE r.oid OPERATOR(pg_catalog.=) p.proowner),
        'acl', pg_catalog.to_jsonb(p.proacl::pg_catalog.text[]),
        'ret', p.prorettype::pg_catalog.regtype::pg_catalog.text,
        'setof', p.proretset,
        'args', (SELECT pg_catalog.jsonb_agg(t.t::pg_catalog.regtype::pg_catalog.text ORDER BY t.o) FROM pg_catalog.unnest(p.proargtypes::pg_catalog.oid[]) WITH ORDINALITY t(t, o)),
        'todos', (SELECT pg_catalog.jsonb_agg(t.t::pg_catalog.regtype::pg_catalog.text ORDER BY t.o) FROM pg_catalog.unnest(p.proallargtypes) WITH ORDINALITY t(t, o)),
        'modos', pg_catalog.to_jsonb(p.proargmodes::pg_catalog.text[]),
        'nombres', pg_catalog.to_jsonb(p.proargnames),
        'ndefaults', p.pronargdefaults,
        'defaults', pg_catalog.md5(pg_catalog.pg_get_expr(p.proargdefaults, 0::pg_catalog.oid)),
        'variadic', p.provariadic::pg_catalog.regtype::pg_catalog.text,
        'config', (SELECT pg_catalog.jsonb_agg(c.c ORDER BY c.c COLLATE pg_catalog."C") FROM pg_catalog.unnest(p.proconfig) c(c)),
        'vol', p.provolatile::pg_catalog.text,
        'strict', p.proisstrict,
        'definer', p.prosecdef,
        'leakproof', p.proleakproof,
        'par', p.proparallel::pg_catalog.text,
        'cost', p.procost,
        'rows', p.prorows,
        'kind', p.prokind::pg_catalog.text,
        'lang', l.lanname::pg_catalog.text,
        'soporte', p.prosupport::pg_catalog.text,
        'bin', p.probin,
        'cuerpo', pg_catalog.md5(p.prosrc),
        'sqlbody', pg_catalog.md5(pg_catalog.pg_get_function_sqlbody(p.oid)),
        'trf', (SELECT pg_catalog.jsonb_agg(t.t::pg_catalog.regtype::pg_catalog.text ORDER BY t.o) FROM pg_catalog.unnest(p.protrftypes) WITH ORDINALITY t(t, o)),
        'rettipo', (SELECT pg_catalog.jsonb_agg(pg_catalog.jsonb_build_array(a.attname::pg_catalog.text, pg_catalog.format_type(a.atttypid, a.atttypmod)) ORDER BY a.attnum)
          FROM pg_catalog.pg_type y JOIN pg_catalog.pg_attribute a ON a.attrelid OPERATOR(pg_catalog.=) y.typrelid
         WHERE y.oid OPERATOR(pg_catalog.=) p.prorettype AND a.attnum OPERATOR(pg_catalog.>) 0 AND NOT a.attisdropped),
        'homonimos', (SELECT pg_catalog.jsonb_agg(o.oid::pg_catalog.regprocedure::pg_catalog.text ORDER BY o.oid::pg_catalog.regprocedure::pg_catalog.text COLLATE pg_catalog."C")
          FROM pg_catalog.pg_proc o WHERE o.proname OPERATOR(pg_catalog.=) p.proname AND o.pronamespace OPERATOR(pg_catalog.=) p.pronamespace),
        'fila', ((pg_catalog.to_jsonb(p) OPERATOR(pg_catalog.-) (SELECT pg_catalog.array_agg(a.attname::pg_catalog.text) FROM pg_catalog.pg_attribute a
         WHERE a.attrelid OPERATOR(pg_catalog.=) 'pg_catalog.pg_proc'::pg_catalog.regclass AND a.attnum OPERATOR(pg_catalog.>) 0
           AND (pg_catalog.format_type(a.atttypid, NULL) OPERATOR(pg_catalog.=) ANY (ARRAY['oid', 'oid[]', 'regproc', 'regproc[]', 'regprocedure', 'regclass', 'regtype', 'regtype[]', 'regnamespace', 'regrole', 'regcollation',
                   'regoperator', 'regconfig', 'regdictionary', 'oidvector', 'int2vector', 'pg_node_tree', 'xid', 'xid8', 'pg_lsn']::pg_catalog.text[]) OR a.atttypid OPERATOR(pg_catalog.=) 'pg_catalog.timestamptz'::pg_catalog.regtype OR a.attname OPERATOR(pg_catalog.=) ANY (ARRAY['prosrc', 'proname']::pg_catalog.name[]))))
       OPERATOR(pg_catalog.||) COALESCE((SELECT pg_catalog.jsonb_object_agg(a.attname::pg_catalog.text,
           pg_catalog.to_jsonb(pg_catalog.timezone('UTC'::pg_catalog.text, (pg_catalog.to_jsonb(p) OPERATOR(pg_catalog.->>) a.attname::pg_catalog.text)::pg_catalog.timestamptz)))
         FROM pg_catalog.pg_attribute a WHERE a.attrelid OPERATOR(pg_catalog.=) 'pg_catalog.pg_proc'::pg_catalog.regclass AND a.attnum OPERATOR(pg_catalog.>) 0
           AND a.atttypid OPERATOR(pg_catalog.=) 'pg_catalog.timestamptz'::pg_catalog.regtype AND NOT (false OR a.attname OPERATOR(pg_catalog.=) ANY (ARRAY['prosrc', 'proname']::pg_catalog.name[]))), '{}'::pg_catalog.jsonb))) FROM pg_catalog.pg_proc p JOIN pg_catalog.pg_language l ON l.oid OPERATOR(pg_catalog.=) p.prolang WHERE p.oid OPERATOR(pg_catalog.=) f.f)) FROM (SELECT DISTINCT x.f
          FROM pg_catalog.pg_partition_tree(c.oid) pt JOIN pg_catalog.pg_class hh ON hh.oid OPERATOR(pg_catalog.=) pt.relid JOIN pg_catalog.pg_policy o ON o.polrelid OPERATOR(pg_catalog.=) hh.oid, LATERAL (SELECT d.refobjid FROM pg_catalog.pg_depend d WHERE d.classid OPERATOR(pg_catalog.=) 'pg_catalog.pg_policy'::pg_catalog.regclass AND d.objid OPERATOR(pg_catalog.=) o.oid
           AND d.refclassid OPERATOR(pg_catalog.=) 'pg_catalog.pg_proc'::pg_catalog.regclass
        UNION SELECT q.oprcode::pg_catalog.oid FROM pg_catalog.pg_depend d JOIN pg_catalog.pg_operator q ON q.oid OPERATOR(pg_catalog.=) d.refobjid
         WHERE d.classid OPERATOR(pg_catalog.=) 'pg_catalog.pg_policy'::pg_catalog.regclass AND d.objid OPERATOR(pg_catalog.=) o.oid AND d.refclassid OPERATOR(pg_catalog.=) 'pg_catalog.pg_operator'::pg_catalog.regclass
        UNION SELECT k.castfunc FROM pg_catalog.pg_depend d JOIN pg_catalog.pg_cast k ON k.oid OPERATOR(pg_catalog.=) d.refobjid
         WHERE d.classid OPERATOR(pg_catalog.=) 'pg_catalog.pg_policy'::pg_catalog.regclass AND d.objid OPERATOR(pg_catalog.=) o.oid AND d.refclassid OPERATOR(pg_catalog.=) 'pg_catalog.pg_cast'::pg_catalog.regclass
           AND k.castfunc OPERATOR(pg_catalog.<>) 0::pg_catalog.oid) x(f)
         WHERE pt.level OPERATOR(pg_catalog.>) 0) f))::pg_catalog.text
        FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid OPERATOR(pg_catalog.=) c.relnamespace
       WHERE c.relkind OPERATOR(pg_catalog.=) ANY (ARRAY['r', 'p', 'v', 'm', 'f', 'S']::pg_catalog."char"[]) AND NOT c.relnamespace OPERATOR(pg_catalog.=) ANY (SELECT n.oid FROM pg_catalog.pg_namespace n
         WHERE n.nspname OPERATOR(pg_catalog.=) 'public' OR (n.nspowner OPERATOR(pg_catalog.=) (SELECT r.oid FROM pg_catalog.pg_roles r WHERE r.rolname OPERATOR(pg_catalog.=) 'postgres')
           AND n.nspname OPERATOR(pg_catalog.<>) ALL (ARRAY['pg_catalog', 'information_schema', 'pg_toast']::pg_catalog.name[]) AND n.nspname::pg_catalog.text OPERATOR(pg_catalog.!~) '^pg_'))
         AND n.nspname OPERATOR(pg_catalog.<>) ALL (ARRAY['pg_catalog', 'information_schema', 'pg_toast']::pg_catalog.name[])
         AND n.nspname::pg_catalog.text OPERATOR(pg_catalog.!~) '^pg_(temp|toast_temp)_'
         -- orden 1-113: una partición cuya raíz no es de la app va en 'hijas' de su raíz, sin clave propia (crear, borrar,
         -- renombrar o mover los límites de una partición diaria no mueve la huella)
         AND NOT (c.relispartition AND NOT (SELECT rr.relnamespace FROM pg_catalog.pg_class rr WHERE rr.oid OPERATOR(pg_catalog.=) pg_catalog.pg_partition_root(c.oid)::pg_catalog.oid) OPERATOR(pg_catalog.=) ANY (SELECT n.oid FROM pg_catalog.pg_namespace n
         WHERE n.nspname OPERATOR(pg_catalog.=) 'public' OR (n.nspowner OPERATOR(pg_catalog.=) (SELECT r.oid FROM pg_catalog.pg_roles r WHERE r.rolname OPERATOR(pg_catalog.=) 'postgres')
           AND n.nspname OPERATOR(pg_catalog.<>) ALL (ARRAY['pg_catalog', 'information_schema', 'pg_toast']::pg_catalog.name[]) AND n.nspname::pg_catalog.text OPERATOR(pg_catalog.!~) '^pg_')))
      UNION ALL
      -- CANON9-03 (v10): la COBERTURA de las particiones de plataforma, en una clave aparte por raíz: un contrato (estrategia,
      -- DEFAULT, rangos contiguos, hash completo) por nivel, sin rangos ni nombres: el ciclo diario no la mueve
      SELECT 'cob:' OPERATOR(pg_catalog.||) c.oid::pg_catalog.regclass::pg_catalog.text, (SELECT pg_catalog.jsonb_object_agg(z.nv::pg_catalog.text, z.cs) FROM (SELECT y.nv, pg_catalog.jsonb_agg(y.k ORDER BY y.k::pg_catalog.text COLLATE pg_catalog."C") cs
          FROM (SELECT DISTINCT pt.level nv, (WITH cb(b) AS (SELECT pg_catalog.pg_get_expr(ch.relpartbound, ch.oid) FROM pg_catalog.pg_inherits ih JOIN pg_catalog.pg_class ch ON ch.oid OPERATOR(pg_catalog.=) ih.inhrelid
                                WHERE ih.inhparent OPERATOR(pg_catalog.=) hh.oid),
            -- CANON10-04 (v11): cada valor es un literal entrecomillado (con '' dentro) o un token sin comillas ni paréntesis;
            -- «) TO (» solo se reconoce FUERA de un literal. Un límite que no se lee así PARA (ilegible)
            cr(f, t) AS (SELECT m.m[1], m.m[2] FROM cb, pg_catalog.regexp_match(cb.b, '^FOR VALUES FROM \(((?:''(?:[^'']|'''')*''|[^''()])*)\) TO \(((?:''(?:[^'']|'''')*''|[^''()])*)\)$') m(m) WHERE m.m IS NOT NULL)
       SELECT pg_catalog.jsonb_build_object('estrategia', (SELECT x.partstrat::pg_catalog.text FROM pg_catalog.pg_partitioned_table x WHERE x.partrelid OPERATOR(pg_catalog.=) hh.oid),
         'con_default', EXISTS (SELECT FROM cb WHERE cb.b OPERATOR(pg_catalog.=) 'DEFAULT'),
         'ilegible', EXISTS (SELECT FROM cb WHERE cb.b OPERATOR(pg_catalog.<>) 'DEFAULT' AND cb.b OPERATOR(pg_catalog.!~) '^FOR VALUES FROM \(((?:''(?:[^'']|'''')*''|[^''()])*)\) TO \(((?:''(?:[^'']|'''')*''|[^''()])*)\)$'
                       AND cb.b OPERATOR(pg_catalog.!~) '^FOR VALUES WITH \(modulus \d+, remainder \d+\)$' AND cb.b OPERATOR(pg_catalog.!~) '^FOR VALUES IN \(((?:''(?:[^'']|'''')*''|[^''()])*)\)$'),
         'contigua', (SELECT pg_catalog.count(*) FROM cr WHERE cr.t OPERATOR(pg_catalog.<>) ALL (SELECT cr2.f FROM cr cr2)) OPERATOR(pg_catalog.<=) 1
                 AND (SELECT pg_catalog.count(*) FROM cr WHERE cr.f OPERATOR(pg_catalog.<>) ALL (SELECT cr2.t FROM cr cr2)) OPERATOR(pg_catalog.<=) 1,
         'hash_completa', pg_catalog.round((SELECT COALESCE(pg_catalog.sum(1::pg_catalog.numeric OPERATOR(pg_catalog./) m.m[1]::pg_catalog.numeric), 0::pg_catalog.numeric)
                 FROM cb, pg_catalog.regexp_match(cb.b, '^FOR VALUES WITH \(modulus (\d+), remainder \d+\)$') m(m) WHERE m.m IS NOT NULL), 10) OPERATOR(pg_catalog.=) 1::pg_catalog.numeric)) k FROM pg_catalog.pg_partition_tree(c.oid) pt JOIN pg_catalog.pg_class hh ON hh.oid OPERATOR(pg_catalog.=) pt.relid WHERE hh.relkind OPERATOR(pg_catalog.=) 'p') y GROUP BY y.nv) z)::pg_catalog.text
        FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid OPERATOR(pg_catalog.=) c.relnamespace WHERE c.relkind OPERATOR(pg_catalog.=) ANY (ARRAY['r', 'p', 'v', 'm', 'f', 'S']::pg_catalog."char"[]) AND NOT c.relnamespace OPERATOR(pg_catalog.=) ANY (SELECT n.oid FROM pg_catalog.pg_namespace n
         WHERE n.nspname OPERATOR(pg_catalog.=) 'public' OR (n.nspowner OPERATOR(pg_catalog.=) (SELECT r.oid FROM pg_catalog.pg_roles r WHERE r.rolname OPERATOR(pg_catalog.=) 'postgres')
           AND n.nspname OPERATOR(pg_catalog.<>) ALL (ARRAY['pg_catalog', 'information_schema', 'pg_toast']::pg_catalog.name[]) AND n.nspname::pg_catalog.text OPERATOR(pg_catalog.!~) '^pg_'))
         AND n.nspname OPERATOR(pg_catalog.<>) ALL (ARRAY['pg_catalog', 'information_schema', 'pg_toast']::pg_catalog.name[])
         AND n.nspname::pg_catalog.text OPERATOR(pg_catalog.!~) '^pg_(temp|toast_temp)_' AND c.relkind OPERATOR(pg_catalog.=) 'p' AND NOT (c.relispartition AND NOT (SELECT rr.relnamespace FROM pg_catalog.pg_class rr WHERE rr.oid OPERATOR(pg_catalog.=) pg_catalog.pg_partition_root(c.oid)::pg_catalog.oid) OPERATOR(pg_catalog.=) ANY (SELECT n.oid FROM pg_catalog.pg_namespace n
         WHERE n.nspname OPERATOR(pg_catalog.=) 'public' OR (n.nspowner OPERATOR(pg_catalog.=) (SELECT r.oid FROM pg_catalog.pg_roles r WHERE r.rolname OPERATOR(pg_catalog.=) 'postgres')
           AND n.nspname OPERATOR(pg_catalog.<>) ALL (ARRAY['pg_catalog', 'information_schema', 'pg_toast']::pg_catalog.name[]) AND n.nspname::pg_catalog.text OPERATOR(pg_catalog.!~) '^pg_')))      UNION ALL
      -- las clases de operadores de la app en una familia de fuera de la app (la familia no tiene clave propia)
      SELECT 'opc:' OPERATOR(pg_catalog.||) c.opcnamespace::pg_catalog.regnamespace::pg_catalog.text OPERATOR(pg_catalog.||) '.' OPERATOR(pg_catalog.||) c.opcname::pg_catalog.text,
             pg_catalog.jsonb_build_object('familia', (SELECT f.opfnamespace::pg_catalog.regnamespace::pg_catalog.text OPERATOR(pg_catalog.||) '.' OPERATOR(pg_catalog.||) f.opfname::pg_catalog.text
                 FROM pg_catalog.pg_opfamily f WHERE f.oid OPERATOR(pg_catalog.=) c.opcfamily), 'metodo', (SELECT m.amname::pg_catalog.text FROM pg_catalog.pg_am m WHERE m.oid OPERATOR(pg_catalog.=) c.opcmethod),
               'tipo', CASE WHEN c.opcintype OPERATOR(pg_catalog.=) 0::pg_catalog.oid THEN NULL ELSE c.opcintype::pg_catalog.regtype::pg_catalog.text END, 'clave', CASE WHEN c.opckeytype OPERATOR(pg_catalog.=) 0::pg_catalog.oid THEN NULL ELSE c.opckeytype::pg_catalog.regtype::pg_catalog.text END, 'fila', ((pg_catalog.to_jsonb(c) OPERATOR(pg_catalog.-) (SELECT pg_catalog.array_agg(a.attname::pg_catalog.text) FROM pg_catalog.pg_attribute a
         WHERE a.attrelid OPERATOR(pg_catalog.=) 'pg_catalog.pg_opclass'::pg_catalog.regclass AND a.attnum OPERATOR(pg_catalog.>) 0
           AND (pg_catalog.format_type(a.atttypid, NULL) OPERATOR(pg_catalog.=) ANY (ARRAY['oid', 'oid[]', 'regproc', 'regproc[]', 'regprocedure', 'regclass', 'regtype', 'regtype[]', 'regnamespace', 'regrole', 'regcollation',
                   'regoperator', 'regconfig', 'regdictionary', 'oidvector', 'int2vector', 'pg_node_tree', 'xid', 'xid8', 'pg_lsn']::pg_catalog.text[]) OR a.atttypid OPERATOR(pg_catalog.=) 'pg_catalog.timestamptz'::pg_catalog.regtype OR a.attname OPERATOR(pg_catalog.=) ANY (ARRAY['opcname']::pg_catalog.name[]))))
       OPERATOR(pg_catalog.||) COALESCE((SELECT pg_catalog.jsonb_object_agg(a.attname::pg_catalog.text,
           pg_catalog.to_jsonb(pg_catalog.timezone('UTC'::pg_catalog.text, (pg_catalog.to_jsonb(c) OPERATOR(pg_catalog.->>) a.attname::pg_catalog.text)::pg_catalog.timestamptz)))
         FROM pg_catalog.pg_attribute a WHERE a.attrelid OPERATOR(pg_catalog.=) 'pg_catalog.pg_opclass'::pg_catalog.regclass AND a.attnum OPERATOR(pg_catalog.>) 0
           AND a.atttypid OPERATOR(pg_catalog.=) 'pg_catalog.timestamptz'::pg_catalog.regtype AND NOT (false OR a.attname OPERATOR(pg_catalog.=) ANY (ARRAY['opcname']::pg_catalog.name[]))), '{}'::pg_catalog.jsonb)))::pg_catalog.text
        FROM pg_catalog.pg_opclass c WHERE c.opcnamespace OPERATOR(pg_catalog.=) ANY (SELECT n.oid FROM pg_catalog.pg_namespace n
         WHERE n.nspname OPERATOR(pg_catalog.=) 'public' OR (n.nspowner OPERATOR(pg_catalog.=) (SELECT r.oid FROM pg_catalog.pg_roles r WHERE r.rolname OPERATOR(pg_catalog.=) 'postgres')
           AND n.nspname OPERATOR(pg_catalog.<>) ALL (ARRAY['pg_catalog', 'information_schema', 'pg_toast']::pg_catalog.name[]) AND n.nspname::pg_catalog.text OPERATOR(pg_catalog.!~) '^pg_'))
         AND NOT EXISTS (SELECT FROM pg_catalog.pg_opfamily f WHERE f.oid OPERATOR(pg_catalog.=) c.opcfamily AND f.opfnamespace OPERATOR(pg_catalog.=) ANY (SELECT n.oid FROM pg_catalog.pg_namespace n
         WHERE n.nspname OPERATOR(pg_catalog.=) 'public' OR (n.nspowner OPERATOR(pg_catalog.=) (SELECT r.oid FROM pg_catalog.pg_roles r WHERE r.rolname OPERATOR(pg_catalog.=) 'postgres')
           AND n.nspname OPERATOR(pg_catalog.<>) ALL (ARRAY['pg_catalog', 'information_schema', 'pg_toast']::pg_catalog.name[]) AND n.nspname::pg_catalog.text OPERATOR(pg_catalog.!~) '^pg_')))
      UNION ALL
      -- los comentarios y las etiquetas de seguridad de los objetos de la app (pg_graphql lee directivas de los comentarios)
      SELECT 'comentarios', (SELECT pg_catalog.jsonb_agg(pg_catalog.jsonb_build_array(z.o, z.m) ORDER BY z.o COLLATE pg_catalog."C", z.m)
          FROM (SELECT pg_catalog.pg_describe_object(d.classoid, d.objoid, d.objsubid) o, pg_catalog.md5(d.description) m
                  FROM pg_catalog.pg_description d, pg_catalog.pg_identify_object(d.classoid, d.objoid, d.objsubid) i
                 WHERE i.schema OPERATOR(pg_catalog.=) ANY (SELECT n.nspname::pg_catalog.text FROM pg_catalog.pg_namespace n WHERE n.oid OPERATOR(pg_catalog.=) ANY (SELECT n.oid FROM pg_catalog.pg_namespace n
         WHERE n.nspname OPERATOR(pg_catalog.=) 'public' OR (n.nspowner OPERATOR(pg_catalog.=) (SELECT r.oid FROM pg_catalog.pg_roles r WHERE r.rolname OPERATOR(pg_catalog.=) 'postgres')
           AND n.nspname OPERATOR(pg_catalog.<>) ALL (ARRAY['pg_catalog', 'information_schema', 'pg_toast']::pg_catalog.name[]) AND n.nspname::pg_catalog.text OPERATOR(pg_catalog.!~) '^pg_'))) OR (d.classoid OPERATOR(pg_catalog.=) 'pg_catalog.pg_namespace'::pg_catalog.regclass AND d.objoid OPERATOR(pg_catalog.=) ANY (SELECT n.oid FROM pg_catalog.pg_namespace n
         WHERE n.nspname OPERATOR(pg_catalog.=) 'public' OR (n.nspowner OPERATOR(pg_catalog.=) (SELECT r.oid FROM pg_catalog.pg_roles r WHERE r.rolname OPERATOR(pg_catalog.=) 'postgres')
           AND n.nspname OPERATOR(pg_catalog.<>) ALL (ARRAY['pg_catalog', 'information_schema', 'pg_toast']::pg_catalog.name[]) AND n.nspname::pg_catalog.text OPERATOR(pg_catalog.!~) '^pg_')))) z)::pg_catalog.text
      UNION ALL
      SELECT 'etiquetas', (SELECT pg_catalog.jsonb_agg(pg_catalog.jsonb_build_array(z.o, z.p, z.m) ORDER BY z.o COLLATE pg_catalog."C", z.p COLLATE pg_catalog."C")
          FROM (SELECT pg_catalog.pg_describe_object(l.classoid, l.objoid, l.objsubid) o, l.provider::pg_catalog.text p, pg_catalog.md5(l.label) m
                  FROM pg_catalog.pg_seclabel l, pg_catalog.pg_identify_object(l.classoid, l.objoid, l.objsubid) i
                 WHERE i.schema OPERATOR(pg_catalog.=) ANY (SELECT n.nspname::pg_catalog.text FROM pg_catalog.pg_namespace n WHERE n.oid OPERATOR(pg_catalog.=) ANY (SELECT n.oid FROM pg_catalog.pg_namespace n
         WHERE n.nspname OPERATOR(pg_catalog.=) 'public' OR (n.nspowner OPERATOR(pg_catalog.=) (SELECT r.oid FROM pg_catalog.pg_roles r WHERE r.rolname OPERATOR(pg_catalog.=) 'postgres')
           AND n.nspname OPERATOR(pg_catalog.<>) ALL (ARRAY['pg_catalog', 'information_schema', 'pg_toast']::pg_catalog.name[]) AND n.nspname::pg_catalog.text OPERATOR(pg_catalog.!~) '^pg_')))) z)::pg_catalog.text
      UNION ALL
      SELECT 'dependencias', (SELECT pg_catalog.jsonb_agg(pg_catalog.jsonb_build_array(z.a, z.b, z.t) ORDER BY z.a COLLATE pg_catalog."C", z.b COLLATE pg_catalog."C", z.t)
          FROM (SELECT DISTINCT pg_catalog.pg_describe_object(d.classid, d.objid, d.objsubid) a, pg_catalog.pg_describe_object(d.refclassid, d.refobjid, d.refobjsubid) b, d.deptype::pg_catalog.text t
                  FROM pg_catalog.pg_depend d, pg_catalog.pg_identify_object(d.classid, d.objid, d.objsubid) ia, pg_catalog.pg_identify_object(d.refclassid, d.refobjid, d.refobjsubid) ib
                 WHERE (ia.schema OPERATOR(pg_catalog.=) ANY (SELECT n.nspname::pg_catalog.text FROM pg_catalog.pg_namespace n WHERE n.oid OPERATOR(pg_catalog.=) ANY (SELECT n.oid FROM pg_catalog.pg_namespace n
         WHERE n.nspname OPERATOR(pg_catalog.=) 'public' OR (n.nspowner OPERATOR(pg_catalog.=) (SELECT r.oid FROM pg_catalog.pg_roles r WHERE r.rolname OPERATOR(pg_catalog.=) 'postgres')
           AND n.nspname OPERATOR(pg_catalog.<>) ALL (ARRAY['pg_catalog', 'information_schema', 'pg_toast']::pg_catalog.name[]) AND n.nspname::pg_catalog.text OPERATOR(pg_catalog.!~) '^pg_'))) OR ib.schema OPERATOR(pg_catalog.=) ANY (SELECT n.nspname::pg_catalog.text FROM pg_catalog.pg_namespace n WHERE n.oid OPERATOR(pg_catalog.=) ANY (SELECT n.oid FROM pg_catalog.pg_namespace n
         WHERE n.nspname OPERATOR(pg_catalog.=) 'public' OR (n.nspowner OPERATOR(pg_catalog.=) (SELECT r.oid FROM pg_catalog.pg_roles r WHERE r.rolname OPERATOR(pg_catalog.=) 'postgres')
           AND n.nspname OPERATOR(pg_catalog.<>) ALL (ARRAY['pg_catalog', 'information_schema', 'pg_toast']::pg_catalog.name[]) AND n.nspname::pg_catalog.text OPERATOR(pg_catalog.!~) '^pg_'))))
                   -- la tabla TOAST se llama por el oid de su tabla (pg_toast_NNNN): cambia de una base a otra y no es de la app
                   AND ia.schema IS DISTINCT FROM 'pg_toast' AND ib.schema IS DISTINCT FROM 'pg_toast'
                   -- CANON9-04 (v10): los objetos de una HIJA de plataforma (la hija, sus índices, columnas, defaults, restricciones,
                   -- disparadores y políticas) no se describen por hija: lo que importa va, una vez, en su forma y sus funciones
                   AND NOT EXISTS (SELECT FROM pg_catalog.pg_class hc WHERE (hc.relispartition AND NOT (SELECT rr.relnamespace FROM pg_catalog.pg_class rr WHERE rr.oid OPERATOR(pg_catalog.=) pg_catalog.pg_partition_root(hc.oid)::pg_catalog.oid) OPERATOR(pg_catalog.=) ANY (SELECT n.oid FROM pg_catalog.pg_namespace n
         WHERE n.nspname OPERATOR(pg_catalog.=) 'public' OR (n.nspowner OPERATOR(pg_catalog.=) (SELECT r.oid FROM pg_catalog.pg_roles r WHERE r.rolname OPERATOR(pg_catalog.=) 'postgres')
           AND n.nspname OPERATOR(pg_catalog.<>) ALL (ARRAY['pg_catalog', 'information_schema', 'pg_toast']::pg_catalog.name[]) AND n.nspname::pg_catalog.text OPERATOR(pg_catalog.!~) '^pg_'))) AND hc.oid OPERATOR(pg_catalog.=) CASE
                         WHEN d.classid OPERATOR(pg_catalog.=) 'pg_catalog.pg_class'::pg_catalog.regclass THEN COALESCE((SELECT i.indrelid FROM pg_catalog.pg_index i WHERE i.indexrelid OPERATOR(pg_catalog.=) d.objid), d.objid)
                         WHEN d.classid OPERATOR(pg_catalog.=) 'pg_catalog.pg_policy'::pg_catalog.regclass THEN (SELECT o.polrelid FROM pg_catalog.pg_policy o WHERE o.oid OPERATOR(pg_catalog.=) d.objid)
                         WHEN d.classid OPERATOR(pg_catalog.=) 'pg_catalog.pg_attrdef'::pg_catalog.regclass THEN (SELECT x.adrelid FROM pg_catalog.pg_attrdef x WHERE x.oid OPERATOR(pg_catalog.=) d.objid)
                         WHEN d.classid OPERATOR(pg_catalog.=) 'pg_catalog.pg_constraint'::pg_catalog.regclass THEN (SELECT x.conrelid FROM pg_catalog.pg_constraint x WHERE x.oid OPERATOR(pg_catalog.=) d.objid)
                         WHEN d.classid OPERATOR(pg_catalog.=) 'pg_catalog.pg_trigger'::pg_catalog.regclass THEN (SELECT x.tgrelid FROM pg_catalog.pg_trigger x WHERE x.oid OPERATOR(pg_catalog.=) d.objid)
                         WHEN d.classid OPERATOR(pg_catalog.=) 'pg_catalog.pg_type'::pg_catalog.regclass THEN (SELECT x.typrelid FROM pg_catalog.pg_type x WHERE x.oid OPERATOR(pg_catalog.=) d.objid)
                       END)) z)::pg_catalog.text
      UNION ALL
      SELECT 'global', (WITH cc_db(oid) AS (SELECT d.oid FROM pg_catalog.pg_database d WHERE d.datname OPERATOR(pg_catalog.=) pg_catalog.current_database())
      SELECT pg_catalog.jsonb_build_object(
        'roles', (SELECT pg_catalog.jsonb_object_agg(a.rolname::pg_catalog.text, pg_catalog.jsonb_build_object(
                 'super', a.rolsuper, 'bypassrls', a.rolbypassrls, 'login', a.rolcanlogin, 'inherit', a.rolinherit, 'createrole', a.rolcreaterole,
                 'createdb', a.rolcreatedb, 'replication', a.rolreplication, 'connlimit', a.rolconnlimit, 'validuntil', pg_catalog.date_part('epoch', a.rolvaliduntil),
                 'config', (SELECT pg_catalog.jsonb_agg(z.z ORDER BY z.z COLLATE pg_catalog."C") FROM pg_catalog.unnest(a.rolconfig) z(z)), 'fila', ((pg_catalog.to_jsonb(a) OPERATOR(pg_catalog.-) (SELECT pg_catalog.array_agg(a.attname::pg_catalog.text) FROM pg_catalog.pg_attribute a
         WHERE a.attrelid OPERATOR(pg_catalog.=) 'pg_catalog.pg_roles'::pg_catalog.regclass AND a.attnum OPERATOR(pg_catalog.>) 0
           AND (pg_catalog.format_type(a.atttypid, NULL) OPERATOR(pg_catalog.=) ANY (ARRAY['oid', 'oid[]', 'regproc', 'regproc[]', 'regprocedure', 'regclass', 'regtype', 'regtype[]', 'regnamespace', 'regrole', 'regcollation',
                   'regoperator', 'regconfig', 'regdictionary', 'oidvector', 'int2vector', 'pg_node_tree', 'xid', 'xid8', 'pg_lsn']::pg_catalog.text[]) OR a.atttypid OPERATOR(pg_catalog.=) 'pg_catalog.timestamptz'::pg_catalog.regtype OR a.attname OPERATOR(pg_catalog.=) ANY (ARRAY['rolname']::pg_catalog.name[]))))
       OPERATOR(pg_catalog.||) COALESCE((SELECT pg_catalog.jsonb_object_agg(a.attname::pg_catalog.text,
           pg_catalog.to_jsonb(pg_catalog.timezone('UTC'::pg_catalog.text, (pg_catalog.to_jsonb(a) OPERATOR(pg_catalog.->>) a.attname::pg_catalog.text)::pg_catalog.timestamptz)))
         FROM pg_catalog.pg_attribute a WHERE a.attrelid OPERATOR(pg_catalog.=) 'pg_catalog.pg_roles'::pg_catalog.regclass AND a.attnum OPERATOR(pg_catalog.>) 0
           AND a.atttypid OPERATOR(pg_catalog.=) 'pg_catalog.timestamptz'::pg_catalog.regtype AND NOT (false OR a.attname OPERATOR(pg_catalog.=) ANY (ARRAY['rolname']::pg_catalog.name[]))), '{}'::pg_catalog.jsonb)))) FROM pg_catalog.pg_roles a),
        'miembros', (SELECT pg_catalog.jsonb_agg(pg_catalog.jsonb_build_array((SELECT cc_r.rolname::pg_catalog.text FROM pg_catalog.pg_roles cc_r WHERE cc_r.oid OPERATOR(pg_catalog.=) m.member), (SELECT cc_r.rolname::pg_catalog.text FROM pg_catalog.pg_roles cc_r WHERE cc_r.oid OPERATOR(pg_catalog.=) m.roleid), m.admin_option, m.inherit_option, m.set_option, (SELECT cc_r.rolname::pg_catalog.text FROM pg_catalog.pg_roles cc_r WHERE cc_r.oid OPERATOR(pg_catalog.=) m.grantor))
                 ORDER BY (SELECT cc_r.rolname::pg_catalog.text FROM pg_catalog.pg_roles cc_r WHERE cc_r.oid OPERATOR(pg_catalog.=) m.member) COLLATE pg_catalog."C", (SELECT cc_r.rolname::pg_catalog.text FROM pg_catalog.pg_roles cc_r WHERE cc_r.oid OPERATOR(pg_catalog.=) m.roleid) COLLATE pg_catalog."C", (SELECT cc_r.rolname::pg_catalog.text FROM pg_catalog.pg_roles cc_r WHERE cc_r.oid OPERATOR(pg_catalog.=) m.grantor) COLLATE pg_catalog."C") FROM pg_catalog.pg_auth_members m),
        'ajustes', (SELECT pg_catalog.jsonb_agg(pg_catalog.jsonb_build_array(CASE WHEN r.setrole OPERATOR(pg_catalog.=) 0::pg_catalog.oid THEN '{"todos":true}'::pg_catalog.jsonb ELSE pg_catalog.to_jsonb((SELECT cc_r.rolname::pg_catalog.text FROM pg_catalog.pg_roles cc_r WHERE cc_r.oid OPERATOR(pg_catalog.=) r.setrole)) END,
                 CASE WHEN r.setdatabase OPERATOR(pg_catalog.=) 0::pg_catalog.oid THEN '*' ELSE 'esta' END, (SELECT pg_catalog.jsonb_agg(z.z ORDER BY z.z COLLATE pg_catalog."C") FROM pg_catalog.unnest(r.setconfig) z(z)))
                 ORDER BY (CASE WHEN r.setrole OPERATOR(pg_catalog.=) 0::pg_catalog.oid THEN '{"todos":true}'::pg_catalog.jsonb ELSE pg_catalog.to_jsonb((SELECT cc_r.rolname::pg_catalog.text FROM pg_catalog.pg_roles cc_r WHERE cc_r.oid OPERATOR(pg_catalog.=) r.setrole)) END)::pg_catalog.text COLLATE pg_catalog."C", r.setdatabase)
          FROM pg_catalog.pg_db_role_setting r WHERE r.setdatabase OPERATOR(pg_catalog.=) 0::pg_catalog.oid OR r.setdatabase OPERATOR(pg_catalog.=) (SELECT cc_db.oid FROM cc_db)),
        'acl_por_defecto', (SELECT pg_catalog.jsonb_agg(pg_catalog.jsonb_build_array((SELECT cc_r.rolname::pg_catalog.text FROM pg_catalog.pg_roles cc_r WHERE cc_r.oid OPERATOR(pg_catalog.=) d.defaclrole),
                 COALESCE((SELECT pg_catalog.to_jsonb(n.nspname::pg_catalog.text) FROM pg_catalog.pg_namespace n WHERE n.oid OPERATOR(pg_catalog.=) d.defaclnamespace), '{"todos":true}'::pg_catalog.jsonb), d.defaclobjtype::pg_catalog.text,
                 pg_catalog.to_jsonb(d.defaclacl::pg_catalog.text[]))
                 ORDER BY (SELECT cc_r.rolname::pg_catalog.text FROM pg_catalog.pg_roles cc_r WHERE cc_r.oid OPERATOR(pg_catalog.=) d.defaclrole) COLLATE pg_catalog."C", (COALESCE((SELECT pg_catalog.to_jsonb(n.nspname::pg_catalog.text) FROM pg_catalog.pg_namespace n WHERE n.oid OPERATOR(pg_catalog.=) d.defaclnamespace), '{"todos":true}'::pg_catalog.jsonb))::pg_catalog.text COLLATE pg_catalog."C", d.defaclobjtype)
          FROM pg_catalog.pg_default_acl d),
        'parametros', (SELECT pg_catalog.jsonb_object_agg(x.parname, pg_catalog.to_jsonb(x.paracl::pg_catalog.text[])) FROM pg_catalog.pg_parameter_acl x),
        'eventos', (SELECT pg_catalog.jsonb_object_agg(e.evtname::pg_catalog.text, pg_catalog.jsonb_build_object('evento', e.evtevent::pg_catalog.text,
                 'enabled', e.evtenabled::pg_catalog.text, 'dueño', (SELECT cc_r.rolname::pg_catalog.text FROM pg_catalog.pg_roles cc_r WHERE cc_r.oid OPERATOR(pg_catalog.=) e.evtowner), 'tags', (SELECT pg_catalog.jsonb_agg(z.z ORDER BY z.z COLLATE pg_catalog."C") FROM pg_catalog.unnest(e.evttags) z(z)),
                 'funcion', e.evtfoid::pg_catalog.regprocedure::pg_catalog.text, 'fila', ((pg_catalog.to_jsonb(e) OPERATOR(pg_catalog.-) (SELECT pg_catalog.array_agg(a.attname::pg_catalog.text) FROM pg_catalog.pg_attribute a
         WHERE a.attrelid OPERATOR(pg_catalog.=) 'pg_catalog.pg_event_trigger'::pg_catalog.regclass AND a.attnum OPERATOR(pg_catalog.>) 0
           AND (pg_catalog.format_type(a.atttypid, NULL) OPERATOR(pg_catalog.=) ANY (ARRAY['oid', 'oid[]', 'regproc', 'regproc[]', 'regprocedure', 'regclass', 'regtype', 'regtype[]', 'regnamespace', 'regrole', 'regcollation',
                   'regoperator', 'regconfig', 'regdictionary', 'oidvector', 'int2vector', 'pg_node_tree', 'xid', 'xid8', 'pg_lsn']::pg_catalog.text[]) OR a.atttypid OPERATOR(pg_catalog.=) 'pg_catalog.timestamptz'::pg_catalog.regtype OR a.attname OPERATOR(pg_catalog.=) ANY (ARRAY['evtname']::pg_catalog.name[]))))
       OPERATOR(pg_catalog.||) COALESCE((SELECT pg_catalog.jsonb_object_agg(a.attname::pg_catalog.text,
           pg_catalog.to_jsonb(pg_catalog.timezone('UTC'::pg_catalog.text, (pg_catalog.to_jsonb(e) OPERATOR(pg_catalog.->>) a.attname::pg_catalog.text)::pg_catalog.timestamptz)))
         FROM pg_catalog.pg_attribute a WHERE a.attrelid OPERATOR(pg_catalog.=) 'pg_catalog.pg_event_trigger'::pg_catalog.regclass AND a.attnum OPERATOR(pg_catalog.>) 0
           AND a.atttypid OPERATOR(pg_catalog.=) 'pg_catalog.timestamptz'::pg_catalog.regtype AND NOT (false OR a.attname OPERATOR(pg_catalog.=) ANY (ARRAY['evtname']::pg_catalog.name[]))), '{}'::pg_catalog.jsonb)))) FROM pg_catalog.pg_event_trigger e),
        'base_datos', (SELECT pg_catalog.jsonb_build_object('dueño', (SELECT cc_r.rolname::pg_catalog.text FROM pg_catalog.pg_roles cc_r WHERE cc_r.oid OPERATOR(pg_catalog.=) d.datdba), 'acl', pg_catalog.to_jsonb(d.datacl::pg_catalog.text[]),
                 'espacio', (SELECT x.spcname::pg_catalog.text FROM pg_catalog.pg_tablespace x WHERE x.oid OPERATOR(pg_catalog.=) d.dattablespace),
                 -- CANON6-04: collation, ctype, proveedor de locale, codificación… (todo salvo el nombre de la base)
                 'fila', ((pg_catalog.to_jsonb(d) OPERATOR(pg_catalog.-) (SELECT pg_catalog.array_agg(a.attname::pg_catalog.text) FROM pg_catalog.pg_attribute a
         WHERE a.attrelid OPERATOR(pg_catalog.=) 'pg_catalog.pg_database'::pg_catalog.regclass AND a.attnum OPERATOR(pg_catalog.>) 0
           AND (pg_catalog.format_type(a.atttypid, NULL) OPERATOR(pg_catalog.=) ANY (ARRAY['oid', 'oid[]', 'regproc', 'regproc[]', 'regprocedure', 'regclass', 'regtype', 'regtype[]', 'regnamespace', 'regrole', 'regcollation',
                   'regoperator', 'regconfig', 'regdictionary', 'oidvector', 'int2vector', 'pg_node_tree', 'xid', 'xid8', 'pg_lsn']::pg_catalog.text[]) OR a.atttypid OPERATOR(pg_catalog.=) 'pg_catalog.timestamptz'::pg_catalog.regtype OR a.attname OPERATOR(pg_catalog.=) ANY (ARRAY['datname']::pg_catalog.name[]))))
       OPERATOR(pg_catalog.||) COALESCE((SELECT pg_catalog.jsonb_object_agg(a.attname::pg_catalog.text,
           pg_catalog.to_jsonb(pg_catalog.timezone('UTC'::pg_catalog.text, (pg_catalog.to_jsonb(d) OPERATOR(pg_catalog.->>) a.attname::pg_catalog.text)::pg_catalog.timestamptz)))
         FROM pg_catalog.pg_attribute a WHERE a.attrelid OPERATOR(pg_catalog.=) 'pg_catalog.pg_database'::pg_catalog.regclass AND a.attnum OPERATOR(pg_catalog.>) 0
           AND a.atttypid OPERATOR(pg_catalog.=) 'pg_catalog.timestamptz'::pg_catalog.regtype AND NOT (false OR a.attname OPERATOR(pg_catalog.=) ANY (ARRAY['datname']::pg_catalog.name[]))), '{}'::pg_catalog.jsonb)))
          FROM pg_catalog.pg_database d WHERE d.oid OPERATOR(pg_catalog.=) (SELECT cc_db.oid FROM cc_db)),
        'esquemas', (SELECT pg_catalog.jsonb_object_agg(n.nspname::pg_catalog.text, pg_catalog.jsonb_build_object('dueño', (SELECT cc_r.rolname::pg_catalog.text FROM pg_catalog.pg_roles cc_r WHERE cc_r.oid OPERATOR(pg_catalog.=) n.nspowner),
                 'acl', pg_catalog.to_jsonb(n.nspacl::pg_catalog.text[]), 'app', n.oid OPERATOR(pg_catalog.=) ANY (SELECT n.oid FROM pg_catalog.pg_namespace n
         WHERE n.nspname OPERATOR(pg_catalog.=) 'public' OR (n.nspowner OPERATOR(pg_catalog.=) (SELECT r.oid FROM pg_catalog.pg_roles r WHERE r.rolname OPERATOR(pg_catalog.=) 'postgres')
           AND n.nspname OPERATOR(pg_catalog.<>) ALL (ARRAY['pg_catalog', 'information_schema', 'pg_toast']::pg_catalog.name[]) AND n.nspname::pg_catalog.text OPERATOR(pg_catalog.!~) '^pg_')), 'fila', ((pg_catalog.to_jsonb(n) OPERATOR(pg_catalog.-) (SELECT pg_catalog.array_agg(a.attname::pg_catalog.text) FROM pg_catalog.pg_attribute a
         WHERE a.attrelid OPERATOR(pg_catalog.=) 'pg_catalog.pg_namespace'::pg_catalog.regclass AND a.attnum OPERATOR(pg_catalog.>) 0
           AND (pg_catalog.format_type(a.atttypid, NULL) OPERATOR(pg_catalog.=) ANY (ARRAY['oid', 'oid[]', 'regproc', 'regproc[]', 'regprocedure', 'regclass', 'regtype', 'regtype[]', 'regnamespace', 'regrole', 'regcollation',
                   'regoperator', 'regconfig', 'regdictionary', 'oidvector', 'int2vector', 'pg_node_tree', 'xid', 'xid8', 'pg_lsn']::pg_catalog.text[]) OR a.atttypid OPERATOR(pg_catalog.=) 'pg_catalog.timestamptz'::pg_catalog.regtype OR a.attname OPERATOR(pg_catalog.=) ANY (ARRAY['nspname']::pg_catalog.name[]))))
       OPERATOR(pg_catalog.||) COALESCE((SELECT pg_catalog.jsonb_object_agg(a.attname::pg_catalog.text,
           pg_catalog.to_jsonb(pg_catalog.timezone('UTC'::pg_catalog.text, (pg_catalog.to_jsonb(n) OPERATOR(pg_catalog.->>) a.attname::pg_catalog.text)::pg_catalog.timestamptz)))
         FROM pg_catalog.pg_attribute a WHERE a.attrelid OPERATOR(pg_catalog.=) 'pg_catalog.pg_namespace'::pg_catalog.regclass AND a.attnum OPERATOR(pg_catalog.>) 0
           AND a.atttypid OPERATOR(pg_catalog.=) 'pg_catalog.timestamptz'::pg_catalog.regtype AND NOT (false OR a.attname OPERATOR(pg_catalog.=) ANY (ARRAY['nspname']::pg_catalog.name[]))), '{}'::pg_catalog.jsonb))))
          FROM pg_catalog.pg_namespace n WHERE n.nspname::pg_catalog.text OPERATOR(pg_catalog.!~) '^pg_(temp|toast_temp)_'),
        'lenguajes', (SELECT pg_catalog.jsonb_object_agg(g.lanname::pg_catalog.text, pg_catalog.jsonb_build_object('dueño', (SELECT cc_r.rolname::pg_catalog.text FROM pg_catalog.pg_roles cc_r WHERE cc_r.oid OPERATOR(pg_catalog.=) g.lanowner),
                 'acl', pg_catalog.to_jsonb(g.lanacl::pg_catalog.text[]), 'confiable', g.lanpltrusted, 'manejador', g.lanplcallfoid::pg_catalog.regprocedure::pg_catalog.text,
                 'inline', CASE WHEN g.laninline::pg_catalog.oid OPERATOR(pg_catalog.=) 0::pg_catalog.oid THEN NULL ELSE g.laninline::pg_catalog.oid::pg_catalog.regprocedure::pg_catalog.text END, 'validador', CASE WHEN g.lanvalidator::pg_catalog.oid OPERATOR(pg_catalog.=) 0::pg_catalog.oid THEN NULL ELSE g.lanvalidator::pg_catalog.oid::pg_catalog.regprocedure::pg_catalog.text END, 'fila', ((pg_catalog.to_jsonb(g) OPERATOR(pg_catalog.-) (SELECT pg_catalog.array_agg(a.attname::pg_catalog.text) FROM pg_catalog.pg_attribute a
         WHERE a.attrelid OPERATOR(pg_catalog.=) 'pg_catalog.pg_language'::pg_catalog.regclass AND a.attnum OPERATOR(pg_catalog.>) 0
           AND (pg_catalog.format_type(a.atttypid, NULL) OPERATOR(pg_catalog.=) ANY (ARRAY['oid', 'oid[]', 'regproc', 'regproc[]', 'regprocedure', 'regclass', 'regtype', 'regtype[]', 'regnamespace', 'regrole', 'regcollation',
                   'regoperator', 'regconfig', 'regdictionary', 'oidvector', 'int2vector', 'pg_node_tree', 'xid', 'xid8', 'pg_lsn']::pg_catalog.text[]) OR a.atttypid OPERATOR(pg_catalog.=) 'pg_catalog.timestamptz'::pg_catalog.regtype OR a.attname OPERATOR(pg_catalog.=) ANY (ARRAY['lanname']::pg_catalog.name[]))))
       OPERATOR(pg_catalog.||) COALESCE((SELECT pg_catalog.jsonb_object_agg(a.attname::pg_catalog.text,
           pg_catalog.to_jsonb(pg_catalog.timezone('UTC'::pg_catalog.text, (pg_catalog.to_jsonb(g) OPERATOR(pg_catalog.->>) a.attname::pg_catalog.text)::pg_catalog.timestamptz)))
         FROM pg_catalog.pg_attribute a WHERE a.attrelid OPERATOR(pg_catalog.=) 'pg_catalog.pg_language'::pg_catalog.regclass AND a.attnum OPERATOR(pg_catalog.>) 0
           AND a.atttypid OPERATOR(pg_catalog.=) 'pg_catalog.timestamptz'::pg_catalog.regtype AND NOT (false OR a.attname OPERATOR(pg_catalog.=) ANY (ARRAY['lanname']::pg_catalog.name[]))), '{}'::pg_catalog.jsonb))))
          FROM pg_catalog.pg_language g),
        'extensiones', (SELECT pg_catalog.jsonb_object_agg(x.extname::pg_catalog.text, pg_catalog.jsonb_build_object('version', x.extversion,
                 'esquema', x.extnamespace::pg_catalog.regnamespace::pg_catalog.text, 'dueño', (SELECT cc_r.rolname::pg_catalog.text FROM pg_catalog.pg_roles cc_r WHERE cc_r.oid OPERATOR(pg_catalog.=) x.extowner), 'fila', ((pg_catalog.to_jsonb(x) OPERATOR(pg_catalog.-) (SELECT pg_catalog.array_agg(a.attname::pg_catalog.text) FROM pg_catalog.pg_attribute a
         WHERE a.attrelid OPERATOR(pg_catalog.=) 'pg_catalog.pg_extension'::pg_catalog.regclass AND a.attnum OPERATOR(pg_catalog.>) 0
           AND (pg_catalog.format_type(a.atttypid, NULL) OPERATOR(pg_catalog.=) ANY (ARRAY['oid', 'oid[]', 'regproc', 'regproc[]', 'regprocedure', 'regclass', 'regtype', 'regtype[]', 'regnamespace', 'regrole', 'regcollation',
                   'regoperator', 'regconfig', 'regdictionary', 'oidvector', 'int2vector', 'pg_node_tree', 'xid', 'xid8', 'pg_lsn']::pg_catalog.text[]) OR a.atttypid OPERATOR(pg_catalog.=) 'pg_catalog.timestamptz'::pg_catalog.regtype OR a.attname OPERATOR(pg_catalog.=) ANY (ARRAY['extname']::pg_catalog.name[]))))
       OPERATOR(pg_catalog.||) COALESCE((SELECT pg_catalog.jsonb_object_agg(a.attname::pg_catalog.text,
           pg_catalog.to_jsonb(pg_catalog.timezone('UTC'::pg_catalog.text, (pg_catalog.to_jsonb(x) OPERATOR(pg_catalog.->>) a.attname::pg_catalog.text)::pg_catalog.timestamptz)))
         FROM pg_catalog.pg_attribute a WHERE a.attrelid OPERATOR(pg_catalog.=) 'pg_catalog.pg_extension'::pg_catalog.regclass AND a.attnum OPERATOR(pg_catalog.>) 0
           AND a.atttypid OPERATOR(pg_catalog.=) 'pg_catalog.timestamptz'::pg_catalog.regtype AND NOT (false OR a.attname OPERATOR(pg_catalog.=) ANY (ARRAY['extname']::pg_catalog.name[]))), '{}'::pg_catalog.jsonb))))
          FROM pg_catalog.pg_extension x),
        'servidores', (SELECT pg_catalog.jsonb_object_agg(s.srvname::pg_catalog.text, pg_catalog.jsonb_build_object('dueño', (SELECT cc_r.rolname::pg_catalog.text FROM pg_catalog.pg_roles cc_r WHERE cc_r.oid OPERATOR(pg_catalog.=) s.srvowner),
                 'acl', pg_catalog.to_jsonb(s.srvacl::pg_catalog.text[]), 'envoltorio', (SELECT w.fdwname::pg_catalog.text FROM pg_catalog.pg_foreign_data_wrapper w WHERE w.oid OPERATOR(pg_catalog.=) s.srvfdw),
                 'fila', ((pg_catalog.to_jsonb(s) OPERATOR(pg_catalog.-) (SELECT pg_catalog.array_agg(a.attname::pg_catalog.text) FROM pg_catalog.pg_attribute a
         WHERE a.attrelid OPERATOR(pg_catalog.=) 'pg_catalog.pg_foreign_server'::pg_catalog.regclass AND a.attnum OPERATOR(pg_catalog.>) 0
           AND (pg_catalog.format_type(a.atttypid, NULL) OPERATOR(pg_catalog.=) ANY (ARRAY['oid', 'oid[]', 'regproc', 'regproc[]', 'regprocedure', 'regclass', 'regtype', 'regtype[]', 'regnamespace', 'regrole', 'regcollation',
                   'regoperator', 'regconfig', 'regdictionary', 'oidvector', 'int2vector', 'pg_node_tree', 'xid', 'xid8', 'pg_lsn']::pg_catalog.text[]) OR a.atttypid OPERATOR(pg_catalog.=) 'pg_catalog.timestamptz'::pg_catalog.regtype OR a.attname OPERATOR(pg_catalog.=) ANY (ARRAY['srvname', 'srvoptions']::pg_catalog.name[]))))
       OPERATOR(pg_catalog.||) COALESCE((SELECT pg_catalog.jsonb_object_agg(a.attname::pg_catalog.text,
           pg_catalog.to_jsonb(pg_catalog.timezone('UTC'::pg_catalog.text, (pg_catalog.to_jsonb(s) OPERATOR(pg_catalog.->>) a.attname::pg_catalog.text)::pg_catalog.timestamptz)))
         FROM pg_catalog.pg_attribute a WHERE a.attrelid OPERATOR(pg_catalog.=) 'pg_catalog.pg_foreign_server'::pg_catalog.regclass AND a.attnum OPERATOR(pg_catalog.>) 0
           AND a.atttypid OPERATOR(pg_catalog.=) 'pg_catalog.timestamptz'::pg_catalog.regtype AND NOT (false OR a.attname OPERATOR(pg_catalog.=) ANY (ARRAY['srvname', 'srvoptions']::pg_catalog.name[]))), '{}'::pg_catalog.jsonb)),
                 -- pg_user_mapping es solo de superusuario: la vista pública, sin las opciones (límite declarado)
                 'usuarios', (SELECT pg_catalog.jsonb_agg(u.usename::pg_catalog.text ORDER BY u.usename::pg_catalog.text COLLATE pg_catalog."C")
                                FROM pg_catalog.pg_user_mappings u WHERE u.srvid OPERATOR(pg_catalog.=) s.oid)))
          FROM pg_catalog.pg_foreign_server s),
        -- ADV6-D (ALTER SYSTEM, ALTER DATABASE/ROLE … SET): el valor con que EMPIEZA una sesión (reset_val, no el de esta, que
        -- la migración cambia con SET LOCAL) de los parámetros que cambian el comportamiento; no los que pone el cliente
        -- revisión adversaria de la v7: TODOS los parámetros (también los propios, como app.modo), salvo, por nombre, los
        -- que pone el cliente al conectar o son de la sesión (application_name, client_encoding, la identidad y la
        -- transacción) y la marca de este bloque (cc.*: set_config la crea en la sesión que valida)
        'servidor', (SELECT pg_catalog.jsonb_object_agg(g.name, g.reset_val) FROM pg_catalog.pg_settings g
                 WHERE g.name OPERATOR(pg_catalog.<>) ALL (ARRAY['application_name', 'client_encoding', 'is_superuser', 'session_authorization', 'role',
                   'transaction_isolation', 'transaction_read_only', 'transaction_deferrable', 'in_hot_standby']::pg_catalog.text[])
                   AND g.name OPERATOR(pg_catalog.!~~) 'cc.%'
                   -- los de una biblioteca (plpgsql.*…) solo existen en pg_settings si la sesión la ha cargado (medir la carga
                   -- antes: CARGA). CANON7-04 (v8): entran si su valor de ARRANQUE (reset_val) no es el de compilación
                   -- (boot_val): puestos en el fichero, con ALTER SYSTEM o ALTER DATABASE/ROLE … SET. Nunca según la
                   -- procedencia ACTUAL (source), que un SET de sesión cambia aunque el valor de arranque sea el mismo
                   AND NOT (g.name OPERATOR(pg_catalog.~~) '%.%' AND g.reset_val IS NOT DISTINCT FROM g.boot_val)),
        'objetos_grandes', (SELECT pg_catalog.jsonb_agg(pg_catalog.jsonb_build_array(o.oid::pg_catalog.text, (SELECT cc_r.rolname::pg_catalog.text FROM pg_catalog.pg_roles cc_r WHERE cc_r.oid OPERATOR(pg_catalog.=) o.lomowner), pg_catalog.to_jsonb(o.lomacl::pg_catalog.text[]))
                 ORDER BY o.oid) FROM pg_catalog.pg_largeobject_metadata o),
        'base_atributos', (SELECT pg_catalog.jsonb_build_object('conexiones', d.datallowconn, 'limite', d.datconnlimit, 'plantilla', d.datistemplate)
          FROM pg_catalog.pg_database d WHERE d.oid OPERATOR(pg_catalog.=) (SELECT cc_db.oid FROM cc_db)),
        'envoltorios', (SELECT pg_catalog.jsonb_object_agg(w.fdwname::pg_catalog.text, pg_catalog.jsonb_build_object('dueño', (SELECT cc_r.rolname::pg_catalog.text FROM pg_catalog.pg_roles cc_r WHERE cc_r.oid OPERATOR(pg_catalog.=) w.fdwowner),
                 'acl', pg_catalog.to_jsonb(w.fdwacl::pg_catalog.text[]), 'manejador', CASE WHEN w.fdwhandler::pg_catalog.oid OPERATOR(pg_catalog.=) 0::pg_catalog.oid THEN NULL ELSE w.fdwhandler::pg_catalog.oid::pg_catalog.regprocedure::pg_catalog.text END, 'validador', CASE WHEN w.fdwvalidator::pg_catalog.oid OPERATOR(pg_catalog.=) 0::pg_catalog.oid THEN NULL ELSE w.fdwvalidator::pg_catalog.oid::pg_catalog.regprocedure::pg_catalog.text END, 'fila', ((pg_catalog.to_jsonb(w) OPERATOR(pg_catalog.-) (SELECT pg_catalog.array_agg(a.attname::pg_catalog.text) FROM pg_catalog.pg_attribute a
         WHERE a.attrelid OPERATOR(pg_catalog.=) 'pg_catalog.pg_foreign_data_wrapper'::pg_catalog.regclass AND a.attnum OPERATOR(pg_catalog.>) 0
           AND (pg_catalog.format_type(a.atttypid, NULL) OPERATOR(pg_catalog.=) ANY (ARRAY['oid', 'oid[]', 'regproc', 'regproc[]', 'regprocedure', 'regclass', 'regtype', 'regtype[]', 'regnamespace', 'regrole', 'regcollation',
                   'regoperator', 'regconfig', 'regdictionary', 'oidvector', 'int2vector', 'pg_node_tree', 'xid', 'xid8', 'pg_lsn']::pg_catalog.text[]) OR a.atttypid OPERATOR(pg_catalog.=) 'pg_catalog.timestamptz'::pg_catalog.regtype OR a.attname OPERATOR(pg_catalog.=) ANY (ARRAY['fdwname']::pg_catalog.name[]))))
       OPERATOR(pg_catalog.||) COALESCE((SELECT pg_catalog.jsonb_object_agg(a.attname::pg_catalog.text,
           pg_catalog.to_jsonb(pg_catalog.timezone('UTC'::pg_catalog.text, (pg_catalog.to_jsonb(w) OPERATOR(pg_catalog.->>) a.attname::pg_catalog.text)::pg_catalog.timestamptz)))
         FROM pg_catalog.pg_attribute a WHERE a.attrelid OPERATOR(pg_catalog.=) 'pg_catalog.pg_foreign_data_wrapper'::pg_catalog.regclass AND a.attnum OPERATOR(pg_catalog.>) 0
           AND a.atttypid OPERATOR(pg_catalog.=) 'pg_catalog.timestamptz'::pg_catalog.regtype AND NOT (false OR a.attname OPERATOR(pg_catalog.=) ANY (ARRAY['fdwname']::pg_catalog.name[]))), '{}'::pg_catalog.jsonb))))
          FROM pg_catalog.pg_foreign_data_wrapper w),
        -- pg_subscription: subconninfo es solo de superusuario (límite); to_jsonb de la fila entera daría «permiso denegado»
        'suscripciones', (SELECT pg_catalog.jsonb_object_agg(x.subname::pg_catalog.text, pg_catalog.jsonb_build_object('dueño', (SELECT cc_r.rolname::pg_catalog.text FROM pg_catalog.pg_roles cc_r WHERE cc_r.oid OPERATOR(pg_catalog.=) x.subowner),
                 'activa', x.subenabled, 'publicaciones', pg_catalog.to_jsonb(x.subpublications::pg_catalog.text[]), 'base', (SELECT d.datname::pg_catalog.text FROM pg_catalog.pg_database d WHERE d.oid OPERATOR(pg_catalog.=) x.subdbid),
                 'binario', x.subbinary, 'flujo', x.substream, 'dos_fases', x.subtwophasestate, 'error_desactiva', x.subdisableonerr, 'clave_requerida', x.subpasswordrequired,
                 'como_dueño', x.subrunasowner, 'conmuta', x.subfailover, 'ranura', x.subslotname, 'sincrono', x.subsynccommit, 'origen', x.suborigin))
          FROM pg_catalog.pg_subscription x),
        'metodos_acceso', (SELECT pg_catalog.jsonb_object_agg(m.amname::pg_catalog.text, pg_catalog.jsonb_build_array(m.amtype::pg_catalog.text, CASE WHEN m.amhandler::pg_catalog.oid OPERATOR(pg_catalog.=) 0::pg_catalog.oid THEN NULL ELSE m.amhandler::pg_catalog.oid::pg_catalog.regprocedure::pg_catalog.text END)) FROM pg_catalog.pg_am m),
        'espacios', (SELECT pg_catalog.jsonb_object_agg(x.spcname::pg_catalog.text, pg_catalog.jsonb_build_object('dueño', (SELECT cc_r.rolname::pg_catalog.text FROM pg_catalog.pg_roles cc_r WHERE cc_r.oid OPERATOR(pg_catalog.=) x.spcowner), 'acl', pg_catalog.to_jsonb(x.spcacl::pg_catalog.text[]),
                 'opciones', pg_catalog.to_jsonb(x.spcoptions))) FROM pg_catalog.pg_tablespace x),
        'transformaciones', (SELECT pg_catalog.jsonb_agg(pg_catalog.jsonb_build_array(CASE WHEN t.trftype OPERATOR(pg_catalog.=) 0::pg_catalog.oid THEN NULL ELSE t.trftype::pg_catalog.regtype::pg_catalog.text END, (SELECT g.lanname::pg_catalog.text FROM pg_catalog.pg_language g WHERE g.oid OPERATOR(pg_catalog.=) t.trflang),
                 CASE WHEN t.trffromsql::pg_catalog.oid OPERATOR(pg_catalog.=) 0::pg_catalog.oid THEN NULL ELSE t.trffromsql::pg_catalog.oid::pg_catalog.regprocedure::pg_catalog.text END, CASE WHEN t.trftosql::pg_catalog.oid OPERATOR(pg_catalog.=) 0::pg_catalog.oid THEN NULL ELSE t.trftosql::pg_catalog.oid::pg_catalog.regprocedure::pg_catalog.text END) ORDER BY CASE WHEN t.trftype OPERATOR(pg_catalog.=) 0::pg_catalog.oid THEN NULL ELSE t.trftype::pg_catalog.regtype::pg_catalog.text END COLLATE pg_catalog."C") FROM pg_catalog.pg_transform t),
        'parametros_del_modelo', (WITH RECURSIVE cc_r(oid) AS (
        SELECT a.oid FROM pg_catalog.pg_roles a WHERE a.rolname OPERATOR(pg_catalog.=) ANY (ARRAY['anon', 'authenticated', 'service_role', 'authenticator']::pg_catalog.name[])
        UNION SELECT m.roleid FROM pg_catalog.pg_auth_members m JOIN cc_r ON m.member OPERATOR(pg_catalog.=) cc_r.oid) SELECT pg_catalog.jsonb_agg(pg_catalog.jsonb_build_array(a.rolname::pg_catalog.text, s.name, q.q)
                 ORDER BY a.rolname::pg_catalog.text COLLATE pg_catalog."C", s.name COLLATE pg_catalog."C", q.q)
          FROM pg_catalog.pg_roles a JOIN cc_r ON a.oid OPERATOR(pg_catalog.=) cc_r.oid, pg_catalog.pg_settings s, (VALUES ('SET'), ('ALTER SYSTEM')) q(q)
         WHERE (s.context OPERATOR(pg_catalog.=) 'superuser' OR q.q OPERATOR(pg_catalog.=) 'ALTER SYSTEM') AND pg_catalog.has_parameter_privilege(a.oid, s.name, q.q))
      )::pg_catalog.text)
    ) h);
    -- CANON9-01 (v10): una sola FORMA de hija por raíz y nivel; más de una PARA aunque la huella esperada la recoja
    SELECT pg_catalog.string_agg(y.r OPERATOR(pg_catalog.||) ' nivel ' OPERATOR(pg_catalog.||) y.nv::pg_catalog.text OPERATOR(pg_catalog.||) ' (' OPERATOR(pg_catalog.||) y.k::pg_catalog.text OPERATOR(pg_catalog.||) ' formas)', ', '
             ORDER BY y.r COLLATE pg_catalog."C", y.nv)
      FROM (SELECT c.oid::pg_catalog.regclass::pg_catalog.text r, x.nv, pg_catalog.count(*) k
              FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid OPERATOR(pg_catalog.=) c.relnamespace,
                   LATERAL (SELECT DISTINCT pt.level nv, pg_catalog.jsonb_build_object('tipo', hh.relkind::pg_catalog.text, 'orden', (SELECT pg_catalog.jsonb_agg(a.attname::pg_catalog.text ORDER BY a.attnum) FROM pg_catalog.pg_attribute a
                WHERE a.attrelid OPERATOR(pg_catalog.=) hh.oid AND a.attnum OPERATOR(pg_catalog.>) 0 AND NOT a.attisdropped), 'dueño', (SELECT cc_r.rolname::pg_catalog.text FROM pg_catalog.pg_roles cc_r WHERE cc_r.oid OPERATOR(pg_catalog.=) hh.relowner),
                   'rls', hh.relrowsecurity, 'force', hh.relforcerowsecurity,
                   'acl', (SELECT pg_catalog.jsonb_agg(z.z ORDER BY z.z::pg_catalog.text COLLATE pg_catalog."C") FROM (SELECT DISTINCT pg_catalog.jsonb_build_array(CASE WHEN e.grantor OPERATOR(pg_catalog.=) 0::pg_catalog.oid THEN '{"public":true}'::pg_catalog.jsonb ELSE pg_catalog.to_jsonb((SELECT cc_r.rolname::pg_catalog.text FROM pg_catalog.pg_roles cc_r WHERE cc_r.oid OPERATOR(pg_catalog.=) e.grantor)) END, CASE WHEN e.grantee OPERATOR(pg_catalog.=) 0::pg_catalog.oid THEN '{"public":true}'::pg_catalog.jsonb ELSE pg_catalog.to_jsonb((SELECT cc_r.rolname::pg_catalog.text FROM pg_catalog.pg_roles cc_r WHERE cc_r.oid OPERATOR(pg_catalog.=) e.grantee)) END, e.privilege_type, e.is_grantable)
                 FROM pg_catalog.aclexplode(COALESCE(hh.relacl, pg_catalog.acldefault('r'::pg_catalog."char", hh.relowner))) e) z(z)),
                   'acl_columnas', (SELECT pg_catalog.jsonb_agg(z.z ORDER BY z.z::pg_catalog.text COLLATE pg_catalog."C") FROM (SELECT DISTINCT pg_catalog.jsonb_build_array(a.attname::pg_catalog.text, CASE WHEN e.grantor OPERATOR(pg_catalog.=) 0::pg_catalog.oid THEN '{"public":true}'::pg_catalog.jsonb ELSE pg_catalog.to_jsonb((SELECT cc_r.rolname::pg_catalog.text FROM pg_catalog.pg_roles cc_r WHERE cc_r.oid OPERATOR(pg_catalog.=) e.grantor)) END, CASE WHEN e.grantee OPERATOR(pg_catalog.=) 0::pg_catalog.oid THEN '{"public":true}'::pg_catalog.jsonb ELSE pg_catalog.to_jsonb((SELECT cc_r.rolname::pg_catalog.text FROM pg_catalog.pg_roles cc_r WHERE cc_r.oid OPERATOR(pg_catalog.=) e.grantee)) END, e.privilege_type, e.is_grantable)
                 FROM pg_catalog.pg_attribute a, pg_catalog.aclexplode(a.attacl) e
                WHERE a.attrelid OPERATOR(pg_catalog.=) hh.oid AND a.attnum OPERATOR(pg_catalog.>) 0 AND NOT a.attisdropped) z(z)),
                   'politicas', (SELECT pg_catalog.jsonb_agg(z.z ORDER BY z.z::pg_catalog.text COLLATE pg_catalog."C") FROM (SELECT pg_catalog.jsonb_build_array(o.polname::pg_catalog.text, o.polcmd::pg_catalog.text, o.polpermissive,
                   (SELECT pg_catalog.jsonb_agg(CASE WHEN x.x OPERATOR(pg_catalog.=) 0::pg_catalog.oid THEN '{"public":true}'::pg_catalog.jsonb ELSE pg_catalog.to_jsonb((SELECT cc_r.rolname::pg_catalog.text FROM pg_catalog.pg_roles cc_r WHERE cc_r.oid OPERATOR(pg_catalog.=) x.x)) END ORDER BY (CASE WHEN x.x OPERATOR(pg_catalog.=) 0::pg_catalog.oid THEN '{"public":true}'::pg_catalog.jsonb ELSE pg_catalog.to_jsonb((SELECT cc_r.rolname::pg_catalog.text FROM pg_catalog.pg_roles cc_r WHERE cc_r.oid OPERATOR(pg_catalog.=) x.x)) END)::pg_catalog.text COLLATE pg_catalog."C") FROM pg_catalog.unnest(o.polroles) x(x)),
                   pg_catalog.md5(pg_catalog.pg_get_expr(o.polqual, o.polrelid)), pg_catalog.md5(pg_catalog.pg_get_expr(o.polwithcheck, o.polrelid)),
                   (SELECT pg_catalog.jsonb_agg(f.f::pg_catalog.regprocedure::pg_catalog.text ORDER BY f.f::pg_catalog.regprocedure::pg_catalog.text COLLATE pg_catalog."C") FROM (SELECT d.refobjid FROM pg_catalog.pg_depend d WHERE d.classid OPERATOR(pg_catalog.=) 'pg_catalog.pg_policy'::pg_catalog.regclass AND d.objid OPERATOR(pg_catalog.=) o.oid
           AND d.refclassid OPERATOR(pg_catalog.=) 'pg_catalog.pg_proc'::pg_catalog.regclass
        UNION SELECT q.oprcode::pg_catalog.oid FROM pg_catalog.pg_depend d JOIN pg_catalog.pg_operator q ON q.oid OPERATOR(pg_catalog.=) d.refobjid
         WHERE d.classid OPERATOR(pg_catalog.=) 'pg_catalog.pg_policy'::pg_catalog.regclass AND d.objid OPERATOR(pg_catalog.=) o.oid AND d.refclassid OPERATOR(pg_catalog.=) 'pg_catalog.pg_operator'::pg_catalog.regclass
        UNION SELECT k.castfunc FROM pg_catalog.pg_depend d JOIN pg_catalog.pg_cast k ON k.oid OPERATOR(pg_catalog.=) d.refobjid
         WHERE d.classid OPERATOR(pg_catalog.=) 'pg_catalog.pg_policy'::pg_catalog.regclass AND d.objid OPERATOR(pg_catalog.=) o.oid AND d.refclassid OPERATOR(pg_catalog.=) 'pg_catalog.pg_cast'::pg_catalog.regclass
           AND k.castfunc OPERATOR(pg_catalog.<>) 0::pg_catalog.oid) f(f)))
                 FROM pg_catalog.pg_policy o WHERE o.polrelid OPERATOR(pg_catalog.=) hh.oid) z(z)),
                   'indices', (SELECT pg_catalog.jsonb_agg(z.z ORDER BY z.z::pg_catalog.text COLLATE pg_catalog."C") FROM (SELECT pg_catalog.jsonb_build_array(i.indisunique, i.indisprimary, i.indisexclusion, i.indnullsnotdistinct, i.indimmediate, i.indisvalid, i.indisreplident, i.indnkeyatts,
                   (SELECT m.amname::pg_catalog.text FROM pg_catalog.pg_class ic JOIN pg_catalog.pg_am m ON m.oid OPERATOR(pg_catalog.=) ic.relam WHERE ic.oid OPERATOR(pg_catalog.=) i.indexrelid),
                   (SELECT pg_catalog.jsonb_agg(pg_catalog.jsonb_build_array(pg_catalog.pg_get_indexdef(i.indexrelid, k.k, true),
                     (SELECT cl.oid::pg_catalog.regcollation::pg_catalog.text FROM pg_catalog.pg_collation cl WHERE cl.oid OPERATOR(pg_catalog.=) (i.indcollation::pg_catalog.oid[])[k.k OPERATOR(pg_catalog.-) 1]),
                     (SELECT oc.opcnamespace::pg_catalog.regnamespace::pg_catalog.text OPERATOR(pg_catalog.||) '.' OPERATOR(pg_catalog.||) oc.opcname::pg_catalog.text FROM pg_catalog.pg_opclass oc WHERE oc.oid OPERATOR(pg_catalog.=) (i.indclass::pg_catalog.oid[])[k.k OPERATOR(pg_catalog.-) 1]),
                     (i.indoption::pg_catalog.int2[])[k.k OPERATOR(pg_catalog.-) 1],
                     (SELECT pg_catalog.to_jsonb(ia.attoptions) FROM pg_catalog.pg_attribute ia WHERE ia.attrelid OPERATOR(pg_catalog.=) i.indexrelid AND ia.attnum OPERATOR(pg_catalog.=) k.k))
                   ORDER BY k.k) FROM pg_catalog.generate_series(1, i.indnatts::pg_catalog.int4) k(k)), pg_catalog.md5(pg_catalog.pg_get_expr(i.indpred, i.indrelid)),
                   EXISTS (SELECT FROM pg_catalog.pg_inherits x WHERE x.inhrelid OPERATOR(pg_catalog.=) i.indexrelid))
                 FROM pg_catalog.pg_index i WHERE i.indrelid OPERATOR(pg_catalog.=) hh.oid) z(z)), 'replica', hh.relreplident::pg_catalog.text,
                   'restricciones', (SELECT pg_catalog.jsonb_agg(z.z ORDER BY z.z::pg_catalog.text COLLATE pg_catalog."C") FROM (SELECT pg_catalog.jsonb_build_array(CASE WHEN k.contype OPERATOR(pg_catalog.=) 'c' OR (k.conislocal AND k.contype OPERATOR(pg_catalog.=) ANY (ARRAY['u', 'p', 'x']::pg_catalog."char"[])) THEN k.conname::pg_catalog.text END, k.contype::pg_catalog.text, k.conislocal, k.connoinherit, k.convalidated, k.condeferrable, k.condeferred,
                   pg_catalog.md5(pg_catalog.pg_get_constraintdef(k.oid)))
                 FROM pg_catalog.pg_constraint k WHERE k.conrelid OPERATOR(pg_catalog.=) hh.oid) z(z)),
                   'columnas', (SELECT pg_catalog.jsonb_agg(z.z ORDER BY z.z::pg_catalog.text COLLATE pg_catalog."C") FROM (SELECT pg_catalog.jsonb_build_array(a.attname::pg_catalog.text, pg_catalog.format_type(a.atttypid, a.atttypmod), a.attnotnull,
                   pg_catalog.md5(pg_catalog.pg_get_expr(d.adbin, d.adrelid)), a.attgenerated::pg_catalog.text, a.attidentity::pg_catalog.text,
                   CASE WHEN a.attcollation OPERATOR(pg_catalog.<>) 0::pg_catalog.oid THEN a.attcollation::pg_catalog.regcollation::pg_catalog.text END)
                 FROM pg_catalog.pg_attribute a LEFT JOIN pg_catalog.pg_attrdef d ON d.adrelid OPERATOR(pg_catalog.=) a.attrelid AND d.adnum OPERATOR(pg_catalog.=) a.attnum
                WHERE a.attrelid OPERATOR(pg_catalog.=) hh.oid AND a.attnum OPERATOR(pg_catalog.>) 0 AND NOT a.attisdropped) z(z)),
                   'clave', pg_catalog.pg_get_partkeydef(hh.oid),
                   'estrategia_padre', (SELECT x.partstrat::pg_catalog.text FROM pg_catalog.pg_partitioned_table x WHERE x.partrelid OPERATOR(pg_catalog.=) pt.parentrelid)) p FROM pg_catalog.pg_partition_tree(c.oid) pt JOIN pg_catalog.pg_class hh ON hh.oid OPERATOR(pg_catalog.=) pt.relid WHERE pt.level OPERATOR(pg_catalog.>) 0) x
             WHERE c.relkind OPERATOR(pg_catalog.=) ANY (ARRAY['r', 'p', 'v', 'm', 'f', 'S']::pg_catalog."char"[]) AND NOT c.relnamespace OPERATOR(pg_catalog.=) ANY (SELECT n.oid FROM pg_catalog.pg_namespace n
         WHERE n.nspname OPERATOR(pg_catalog.=) 'public' OR (n.nspowner OPERATOR(pg_catalog.=) (SELECT r.oid FROM pg_catalog.pg_roles r WHERE r.rolname OPERATOR(pg_catalog.=) 'postgres')
           AND n.nspname OPERATOR(pg_catalog.<>) ALL (ARRAY['pg_catalog', 'information_schema', 'pg_toast']::pg_catalog.name[]) AND n.nspname::pg_catalog.text OPERATOR(pg_catalog.!~) '^pg_'))
         AND n.nspname OPERATOR(pg_catalog.<>) ALL (ARRAY['pg_catalog', 'information_schema', 'pg_toast']::pg_catalog.name[])
         AND n.nspname::pg_catalog.text OPERATOR(pg_catalog.!~) '^pg_(temp|toast_temp)_' AND c.relkind OPERATOR(pg_catalog.=) 'p' AND NOT (c.relispartition AND NOT (SELECT rr.relnamespace FROM pg_catalog.pg_class rr WHERE rr.oid OPERATOR(pg_catalog.=) pg_catalog.pg_partition_root(c.oid)::pg_catalog.oid) OPERATOR(pg_catalog.=) ANY (SELECT n.oid FROM pg_catalog.pg_namespace n
         WHERE n.nspname OPERATOR(pg_catalog.=) 'public' OR (n.nspowner OPERATOR(pg_catalog.=) (SELECT r.oid FROM pg_catalog.pg_roles r WHERE r.rolname OPERATOR(pg_catalog.=) 'postgres')
           AND n.nspname OPERATOR(pg_catalog.<>) ALL (ARRAY['pg_catalog', 'information_schema', 'pg_toast']::pg_catalog.name[]) AND n.nspname::pg_catalog.text OPERATOR(pg_catalog.!~) '^pg_'))) GROUP BY 1, 2 HAVING pg_catalog.count(*) OPERATOR(pg_catalog.>) 1) y INTO cc_d;
    IF cc_d IS NOT NULL THEN
      cc_mal := cc_mal OPERATOR(pg_catalog.||) 'particiones de plataforma con más de una forma de hija: ' OPERATOR(pg_catalog.||) cc_d OPERATOR(pg_catalog.||) '; ';
    END IF;
    -- CANON10-03 (v11): una sola cobertura por raíz y nivel, y ningún límite ilegible
    SELECT pg_catalog.string_agg(y.r OPERATOR(pg_catalog.||) ' nivel ' OPERATOR(pg_catalog.||) y.nv::pg_catalog.text OPERATOR(pg_catalog.||) ' (' OPERATOR(pg_catalog.||) y.q OPERATOR(pg_catalog.||) ')', ', '
             ORDER BY y.r COLLATE pg_catalog."C", y.nv)
      FROM (SELECT c.oid::pg_catalog.regclass::pg_catalog.text r, x.nv,
                   CASE WHEN pg_catalog.count(*) OPERATOR(pg_catalog.>) 1 THEN pg_catalog.count(*)::pg_catalog.text OPERATOR(pg_catalog.||) ' coberturas' ELSE 'límite ilegible' END q
              FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid OPERATOR(pg_catalog.=) c.relnamespace,
                   LATERAL (SELECT DISTINCT pt.level nv, (WITH cb(b) AS (SELECT pg_catalog.pg_get_expr(ch.relpartbound, ch.oid) FROM pg_catalog.pg_inherits ih JOIN pg_catalog.pg_class ch ON ch.oid OPERATOR(pg_catalog.=) ih.inhrelid
                                WHERE ih.inhparent OPERATOR(pg_catalog.=) hh.oid),
            -- CANON10-04 (v11): cada valor es un literal entrecomillado (con '' dentro) o un token sin comillas ni paréntesis;
            -- «) TO (» solo se reconoce FUERA de un literal. Un límite que no se lee así PARA (ilegible)
            cr(f, t) AS (SELECT m.m[1], m.m[2] FROM cb, pg_catalog.regexp_match(cb.b, '^FOR VALUES FROM \(((?:''(?:[^'']|'''')*''|[^''()])*)\) TO \(((?:''(?:[^'']|'''')*''|[^''()])*)\)$') m(m) WHERE m.m IS NOT NULL)
       SELECT pg_catalog.jsonb_build_object('estrategia', (SELECT x.partstrat::pg_catalog.text FROM pg_catalog.pg_partitioned_table x WHERE x.partrelid OPERATOR(pg_catalog.=) hh.oid),
         'con_default', EXISTS (SELECT FROM cb WHERE cb.b OPERATOR(pg_catalog.=) 'DEFAULT'),
         'ilegible', EXISTS (SELECT FROM cb WHERE cb.b OPERATOR(pg_catalog.<>) 'DEFAULT' AND cb.b OPERATOR(pg_catalog.!~) '^FOR VALUES FROM \(((?:''(?:[^'']|'''')*''|[^''()])*)\) TO \(((?:''(?:[^'']|'''')*''|[^''()])*)\)$'
                       AND cb.b OPERATOR(pg_catalog.!~) '^FOR VALUES WITH \(modulus \d+, remainder \d+\)$' AND cb.b OPERATOR(pg_catalog.!~) '^FOR VALUES IN \(((?:''(?:[^'']|'''')*''|[^''()])*)\)$'),
         'contigua', (SELECT pg_catalog.count(*) FROM cr WHERE cr.t OPERATOR(pg_catalog.<>) ALL (SELECT cr2.f FROM cr cr2)) OPERATOR(pg_catalog.<=) 1
                 AND (SELECT pg_catalog.count(*) FROM cr WHERE cr.f OPERATOR(pg_catalog.<>) ALL (SELECT cr2.t FROM cr cr2)) OPERATOR(pg_catalog.<=) 1,
         'hash_completa', pg_catalog.round((SELECT COALESCE(pg_catalog.sum(1::pg_catalog.numeric OPERATOR(pg_catalog./) m.m[1]::pg_catalog.numeric), 0::pg_catalog.numeric)
                 FROM cb, pg_catalog.regexp_match(cb.b, '^FOR VALUES WITH \(modulus (\d+), remainder \d+\)$') m(m) WHERE m.m IS NOT NULL), 10) OPERATOR(pg_catalog.=) 1::pg_catalog.numeric)) k FROM pg_catalog.pg_partition_tree(c.oid) pt JOIN pg_catalog.pg_class hh ON hh.oid OPERATOR(pg_catalog.=) pt.relid WHERE hh.relkind OPERATOR(pg_catalog.=) 'p') x
             WHERE c.relkind OPERATOR(pg_catalog.=) ANY (ARRAY['r', 'p', 'v', 'm', 'f', 'S']::pg_catalog."char"[]) AND NOT c.relnamespace OPERATOR(pg_catalog.=) ANY (SELECT n.oid FROM pg_catalog.pg_namespace n
         WHERE n.nspname OPERATOR(pg_catalog.=) 'public' OR (n.nspowner OPERATOR(pg_catalog.=) (SELECT r.oid FROM pg_catalog.pg_roles r WHERE r.rolname OPERATOR(pg_catalog.=) 'postgres')
           AND n.nspname OPERATOR(pg_catalog.<>) ALL (ARRAY['pg_catalog', 'information_schema', 'pg_toast']::pg_catalog.name[]) AND n.nspname::pg_catalog.text OPERATOR(pg_catalog.!~) '^pg_'))
         AND n.nspname OPERATOR(pg_catalog.<>) ALL (ARRAY['pg_catalog', 'information_schema', 'pg_toast']::pg_catalog.name[])
         AND n.nspname::pg_catalog.text OPERATOR(pg_catalog.!~) '^pg_(temp|toast_temp)_' AND c.relkind OPERATOR(pg_catalog.=) 'p' AND NOT (c.relispartition AND NOT (SELECT rr.relnamespace FROM pg_catalog.pg_class rr WHERE rr.oid OPERATOR(pg_catalog.=) pg_catalog.pg_partition_root(c.oid)::pg_catalog.oid) OPERATOR(pg_catalog.=) ANY (SELECT n.oid FROM pg_catalog.pg_namespace n
         WHERE n.nspname OPERATOR(pg_catalog.=) 'public' OR (n.nspowner OPERATOR(pg_catalog.=) (SELECT r.oid FROM pg_catalog.pg_roles r WHERE r.rolname OPERATOR(pg_catalog.=) 'postgres')
           AND n.nspname OPERATOR(pg_catalog.<>) ALL (ARRAY['pg_catalog', 'information_schema', 'pg_toast']::pg_catalog.name[]) AND n.nspname::pg_catalog.text OPERATOR(pg_catalog.!~) '^pg_'))) GROUP BY 1, 2
            HAVING pg_catalog.count(*) OPERATOR(pg_catalog.>) 1 OR pg_catalog.bool_or((x.k OPERATOR(pg_catalog.->>) 'ilegible')::pg_catalog.bool)) y INTO cc_d;
    IF cc_d IS NOT NULL THEN
      cc_mal := cc_mal OPERATOR(pg_catalog.||) 'particiones de plataforma con más de una cobertura o un límite ilegible: ' OPERATOR(pg_catalog.||) cc_d OPERATOR(pg_catalog.||) '; ';
    END IF;
    PERFORM pg_catalog.set_config('quote_all_identifiers', cc_aj[1], true);
    PERFORM pg_catalog.set_config('bytea_output', cc_aj[2], true);
    PERFORM pg_catalog.set_config('DateStyle', cc_aj[3], true);
    PERFORM pg_catalog.set_config('IntervalStyle', cc_aj[4], true);
    PERFORM pg_catalog.set_config('TimeZone', cc_aj[5], true);
    PERFORM pg_catalog.set_config('extra_float_digits', cc_aj[6], true);
    PERFORM pg_catalog.set_config('standard_conforming_strings', cc_aj[7], true);
    PERFORM pg_catalog.set_config('search_path', cc_aj[8], true);
    PERFORM pg_catalog.set_config('lc_monetary', cc_aj[9], true);
    PERFORM pg_catalog.set_config('lc_numeric', cc_aj[10], true);
    PERFORM pg_catalog.set_config('lc_time', cc_aj[11], true);
    PERFORM pg_catalog.set_config('xmloption', cc_aj[12], true);
    PERFORM pg_catalog.set_config('xmlbinary', cc_aj[13], true);
    IF cc_h IS NULL OR NOT (cc_h OPERATOR(pg_catalog.?) 'global') THEN
      RAISE EXCEPTION '%-CC: el contexto no es el esperado: la huella del catálogo no se pudo medir. Nada cambiado; avisar al CTO', CC_PREFIJO;
    END IF;
    SELECT pg_catalog.string_agg(z.k, ', ' ORDER BY z.k COLLATE pg_catalog."C") INTO cc_v
      FROM pg_catalog.jsonb_object_keys(cc_h OPERATOR(pg_catalog.||) CC_ESPERADA) z(k)
     WHERE COALESCE(cc_h OPERATOR(pg_catalog.->>) z.k, 'ausente') OPERATOR(pg_catalog.<>) COALESCE(CC_ESPERADA OPERATOR(pg_catalog.->>) z.k, 'ausente');
    IF cc_v IS NOT NULL THEN
      cc_mal := cc_mal OPERATOR(pg_catalog.||) 'la huella del catálogo es OTRA en: ' OPERATOR(pg_catalog.||) pg_catalog.left(cc_v, 3000) OPERATOR(pg_catalog.||) '; ';
    END IF;
    -- CANON5-04 y CANON6-03: ningún rol del modelo alcanza al dueño de una función o relación de la aplicación, ni a un
    -- superusuario: por las aristas (también ADMIN, sin herencia ni SET) y por la semántica de PostgreSQL (pg_has_role:
    -- también pg_database_owner, del que es miembro implícito el dueño de la base)
    WITH RECURSIVE cc_r(oid) AS (
        SELECT a.oid FROM pg_catalog.pg_roles a WHERE a.rolname OPERATOR(pg_catalog.=) ANY (ARRAY['anon', 'authenticated', 'service_role', 'authenticator']::pg_catalog.name[])
        UNION SELECT m.roleid FROM pg_catalog.pg_auth_members m JOIN cc_r ON m.member OPERATOR(pg_catalog.=) cc_r.oid)
    SELECT pg_catalog.string_agg(DISTINCT a.rolname::pg_catalog.text, ',') INTO cc_v
      FROM pg_catalog.pg_roles a
     WHERE (a.rolsuper OR a.oid OPERATOR(pg_catalog.=) ANY (SELECT p.proowner FROM pg_catalog.pg_proc p WHERE p.pronamespace OPERATOR(pg_catalog.=) ANY (SELECT n.oid FROM pg_catalog.pg_namespace n
         WHERE n.nspname OPERATOR(pg_catalog.=) 'public' OR (n.nspowner OPERATOR(pg_catalog.=) (SELECT r.oid FROM pg_catalog.pg_roles r WHERE r.rolname OPERATOR(pg_catalog.=) 'postgres')
           AND n.nspname OPERATOR(pg_catalog.<>) ALL (ARRAY['pg_catalog', 'information_schema', 'pg_toast']::pg_catalog.name[]) AND n.nspname::pg_catalog.text OPERATOR(pg_catalog.!~) '^pg_')))
            OR a.oid OPERATOR(pg_catalog.=) ANY (SELECT c.relowner FROM pg_catalog.pg_class c WHERE c.relnamespace OPERATOR(pg_catalog.=) ANY (SELECT n.oid FROM pg_catalog.pg_namespace n
         WHERE n.nspname OPERATOR(pg_catalog.=) 'public' OR (n.nspowner OPERATOR(pg_catalog.=) (SELECT r.oid FROM pg_catalog.pg_roles r WHERE r.rolname OPERATOR(pg_catalog.=) 'postgres')
           AND n.nspname OPERATOR(pg_catalog.<>) ALL (ARRAY['pg_catalog', 'information_schema', 'pg_toast']::pg_catalog.name[]) AND n.nspname::pg_catalog.text OPERATOR(pg_catalog.!~) '^pg_')))
            -- y el dueño de una tabla de plataforma con RLS o con políticas (el dueño se salta la RLS)
            OR a.oid OPERATOR(pg_catalog.=) ANY (SELECT c.relowner FROM pg_catalog.pg_class c WHERE c.relrowsecurity OR EXISTS (SELECT FROM pg_catalog.pg_policy o WHERE o.polrelid OPERATOR(pg_catalog.=) c.oid))
            -- CANON7-01 (v8): y el de CUALQUIER relación de plataforma (las que inventaría 'plat:')
            OR a.oid OPERATOR(pg_catalog.=) ANY (SELECT c.relowner FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid OPERATOR(pg_catalog.=) c.relnamespace
                                                  WHERE c.relkind OPERATOR(pg_catalog.=) ANY (ARRAY['r', 'p', 'v', 'm', 'f', 'S']::pg_catalog."char"[]) AND NOT c.relnamespace OPERATOR(pg_catalog.=) ANY (SELECT n.oid FROM pg_catalog.pg_namespace n
         WHERE n.nspname OPERATOR(pg_catalog.=) 'public' OR (n.nspowner OPERATOR(pg_catalog.=) (SELECT r.oid FROM pg_catalog.pg_roles r WHERE r.rolname OPERATOR(pg_catalog.=) 'postgres')
           AND n.nspname OPERATOR(pg_catalog.<>) ALL (ARRAY['pg_catalog', 'information_schema', 'pg_toast']::pg_catalog.name[]) AND n.nspname::pg_catalog.text OPERATOR(pg_catalog.!~) '^pg_'))
         AND n.nspname OPERATOR(pg_catalog.<>) ALL (ARRAY['pg_catalog', 'information_schema', 'pg_toast']::pg_catalog.name[])
         AND n.nspname::pg_catalog.text OPERATOR(pg_catalog.!~) '^pg_(temp|toast_temp)_')
            -- CANON7-02 (v8): y el de cada función que usa DIRECTAMENTE una política de cualquier tabla (con las de sus operadores
            -- y casts) o un objeto de CUALQUIER tabla (defaults, restricciones, disparadores, índices, reglas, CHECK de
            -- dominios: también los de Storage) y la de cada disparador de evento: quien la puede reemplazar cambia el
            -- predicado o lo que se ejecuta
            OR a.oid OPERATOR(pg_catalog.=) ANY (SELECT p.proowner FROM pg_catalog.pg_proc p WHERE p.oid OPERATOR(pg_catalog.=) ANY (SELECT x.f FROM (SELECT d.refobjid FROM pg_catalog.pg_depend d WHERE d.classid OPERATOR(pg_catalog.=) 'pg_catalog.pg_policy'::pg_catalog.regclass
           AND d.refclassid OPERATOR(pg_catalog.=) 'pg_catalog.pg_proc'::pg_catalog.regclass
        UNION SELECT q.oprcode::pg_catalog.oid FROM pg_catalog.pg_depend d JOIN pg_catalog.pg_operator q ON q.oid OPERATOR(pg_catalog.=) d.refobjid
         WHERE d.classid OPERATOR(pg_catalog.=) 'pg_catalog.pg_policy'::pg_catalog.regclass AND d.refclassid OPERATOR(pg_catalog.=) 'pg_catalog.pg_operator'::pg_catalog.regclass
        UNION SELECT k.castfunc FROM pg_catalog.pg_depend d JOIN pg_catalog.pg_cast k ON k.oid OPERATOR(pg_catalog.=) d.refobjid
         WHERE d.classid OPERATOR(pg_catalog.=) 'pg_catalog.pg_policy'::pg_catalog.regclass AND d.refclassid OPERATOR(pg_catalog.=) 'pg_catalog.pg_cast'::pg_catalog.regclass
           AND k.castfunc OPERATOR(pg_catalog.<>) 0::pg_catalog.oid
                                                  UNION SELECT dp.refobjid FROM pg_catalog.pg_depend dp WHERE dp.refclassid OPERATOR(pg_catalog.=) 'pg_catalog.pg_proc'::pg_catalog.regclass AND ((dp.classid OPERATOR(pg_catalog.=) 'pg_catalog.pg_attrdef'::pg_catalog.regclass AND dp.objid OPERATOR(pg_catalog.=) ANY (SELECT d.oid FROM pg_catalog.pg_attrdef d WHERE d.adrelid IS NOT NULL))
             OR (dp.classid OPERATOR(pg_catalog.=) 'pg_catalog.pg_constraint'::pg_catalog.regclass AND dp.objid OPERATOR(pg_catalog.=) ANY (SELECT k.oid FROM pg_catalog.pg_constraint k WHERE k.conrelid IS NOT NULL))
             OR (dp.classid OPERATOR(pg_catalog.=) 'pg_catalog.pg_policy'::pg_catalog.regclass AND dp.objid OPERATOR(pg_catalog.=) ANY (SELECT o.oid FROM pg_catalog.pg_policy o WHERE o.polrelid IS NOT NULL))
             OR (dp.classid OPERATOR(pg_catalog.=) 'pg_catalog.pg_trigger'::pg_catalog.regclass AND dp.objid OPERATOR(pg_catalog.=) ANY (SELECT t.oid FROM pg_catalog.pg_trigger t WHERE t.tgrelid IS NOT NULL))
             OR (dp.classid OPERATOR(pg_catalog.=) 'pg_catalog.pg_class'::pg_catalog.regclass AND dp.objid OPERATOR(pg_catalog.=) ANY (SELECT i.indexrelid FROM pg_catalog.pg_index i WHERE i.indrelid IS NOT NULL))
             OR (dp.classid OPERATOR(pg_catalog.=) 'pg_catalog.pg_rewrite'::pg_catalog.regclass AND dp.objid OPERATOR(pg_catalog.=) ANY (SELECT w.oid FROM pg_catalog.pg_rewrite w WHERE w.ev_class IS NOT NULL)))
        UNION SELECT o.oprcode::pg_catalog.oid FROM pg_catalog.pg_depend dp JOIN pg_catalog.pg_operator o ON o.oid OPERATOR(pg_catalog.=) dp.refobjid
         WHERE dp.refclassid OPERATOR(pg_catalog.=) 'pg_catalog.pg_operator'::pg_catalog.regclass AND ((dp.classid OPERATOR(pg_catalog.=) 'pg_catalog.pg_attrdef'::pg_catalog.regclass AND dp.objid OPERATOR(pg_catalog.=) ANY (SELECT d.oid FROM pg_catalog.pg_attrdef d WHERE d.adrelid IS NOT NULL))
             OR (dp.classid OPERATOR(pg_catalog.=) 'pg_catalog.pg_constraint'::pg_catalog.regclass AND dp.objid OPERATOR(pg_catalog.=) ANY (SELECT k.oid FROM pg_catalog.pg_constraint k WHERE k.conrelid IS NOT NULL))
             OR (dp.classid OPERATOR(pg_catalog.=) 'pg_catalog.pg_policy'::pg_catalog.regclass AND dp.objid OPERATOR(pg_catalog.=) ANY (SELECT o.oid FROM pg_catalog.pg_policy o WHERE o.polrelid IS NOT NULL))
             OR (dp.classid OPERATOR(pg_catalog.=) 'pg_catalog.pg_trigger'::pg_catalog.regclass AND dp.objid OPERATOR(pg_catalog.=) ANY (SELECT t.oid FROM pg_catalog.pg_trigger t WHERE t.tgrelid IS NOT NULL))
             OR (dp.classid OPERATOR(pg_catalog.=) 'pg_catalog.pg_class'::pg_catalog.regclass AND dp.objid OPERATOR(pg_catalog.=) ANY (SELECT i.indexrelid FROM pg_catalog.pg_index i WHERE i.indrelid IS NOT NULL))
             OR (dp.classid OPERATOR(pg_catalog.=) 'pg_catalog.pg_rewrite'::pg_catalog.regclass AND dp.objid OPERATOR(pg_catalog.=) ANY (SELECT w.oid FROM pg_catalog.pg_rewrite w WHERE w.ev_class IS NOT NULL)))
        UNION SELECT c.castfunc FROM pg_catalog.pg_depend dp JOIN pg_catalog.pg_cast c ON c.oid OPERATOR(pg_catalog.=) dp.refobjid
         WHERE dp.refclassid OPERATOR(pg_catalog.=) 'pg_catalog.pg_cast'::pg_catalog.regclass AND c.castfunc OPERATOR(pg_catalog.<>) 0::pg_catalog.oid AND ((dp.classid OPERATOR(pg_catalog.=) 'pg_catalog.pg_attrdef'::pg_catalog.regclass AND dp.objid OPERATOR(pg_catalog.=) ANY (SELECT d.oid FROM pg_catalog.pg_attrdef d WHERE d.adrelid IS NOT NULL))
             OR (dp.classid OPERATOR(pg_catalog.=) 'pg_catalog.pg_constraint'::pg_catalog.regclass AND dp.objid OPERATOR(pg_catalog.=) ANY (SELECT k.oid FROM pg_catalog.pg_constraint k WHERE k.conrelid IS NOT NULL))
             OR (dp.classid OPERATOR(pg_catalog.=) 'pg_catalog.pg_policy'::pg_catalog.regclass AND dp.objid OPERATOR(pg_catalog.=) ANY (SELECT o.oid FROM pg_catalog.pg_policy o WHERE o.polrelid IS NOT NULL))
             OR (dp.classid OPERATOR(pg_catalog.=) 'pg_catalog.pg_trigger'::pg_catalog.regclass AND dp.objid OPERATOR(pg_catalog.=) ANY (SELECT t.oid FROM pg_catalog.pg_trigger t WHERE t.tgrelid IS NOT NULL))
             OR (dp.classid OPERATOR(pg_catalog.=) 'pg_catalog.pg_class'::pg_catalog.regclass AND dp.objid OPERATOR(pg_catalog.=) ANY (SELECT i.indexrelid FROM pg_catalog.pg_index i WHERE i.indrelid IS NOT NULL))
             OR (dp.classid OPERATOR(pg_catalog.=) 'pg_catalog.pg_rewrite'::pg_catalog.regclass AND dp.objid OPERATOR(pg_catalog.=) ANY (SELECT w.oid FROM pg_catalog.pg_rewrite w WHERE w.ev_class IS NOT NULL)))
        UNION SELECT dk.refobjid FROM pg_catalog.pg_attribute a JOIN pg_catalog.pg_constraint k ON k.contypid OPERATOR(pg_catalog.=) a.atttypid
          JOIN pg_catalog.pg_depend dk ON dk.classid OPERATOR(pg_catalog.=) 'pg_catalog.pg_constraint'::pg_catalog.regclass AND dk.objid OPERATOR(pg_catalog.=) k.oid
           AND dk.refclassid OPERATOR(pg_catalog.=) 'pg_catalog.pg_proc'::pg_catalog.regclass
         WHERE a.attrelid IS NOT NULL AND a.attnum OPERATOR(pg_catalog.>) 0 AND NOT a.attisdropped
                                                  UNION SELECT e.evtfoid FROM pg_catalog.pg_event_trigger e) x(f))))
       AND (a.oid OPERATOR(pg_catalog.=) ANY (SELECT cc_r.oid FROM cc_r)
            OR EXISTS (SELECT FROM pg_catalog.pg_roles m WHERE m.rolname OPERATOR(pg_catalog.=) ANY (ARRAY['anon', 'authenticated', 'service_role', 'authenticator']::pg_catalog.name[])
                        AND (pg_catalog.pg_has_role(m.oid, a.oid, 'MEMBER') OR pg_catalog.pg_has_role(m.oid, a.oid, 'USAGE'))));
    IF cc_v IS NOT NULL THEN
      cc_mal := cc_mal OPERATOR(pg_catalog.||) 'roles del modelo que alcanzan al dueño o a un superusuario: ' OPERATOR(pg_catalog.||) cc_v OPERATOR(pg_catalog.||) '; ';
    END IF;
    WITH RECURSIVE cc_r(oid) AS (
        SELECT a.oid FROM pg_catalog.pg_roles a WHERE a.rolname OPERATOR(pg_catalog.=) ANY (ARRAY['anon', 'authenticated', 'service_role', 'authenticator']::pg_catalog.name[])
        UNION SELECT m.roleid FROM pg_catalog.pg_auth_members m JOIN cc_r ON m.member OPERATOR(pg_catalog.=) cc_r.oid)
    SELECT pg_catalog.string_agg(a.rolname::pg_catalog.text OPERATOR(pg_catalog.||) ':' OPERATOR(pg_catalog.||) s.name OPERATOR(pg_catalog.||) ':' OPERATOR(pg_catalog.||) q.q, ','
             ORDER BY a.rolname::pg_catalog.text COLLATE pg_catalog."C", s.name COLLATE pg_catalog."C", q.q) INTO cc_v
      FROM pg_catalog.pg_roles a JOIN cc_r ON a.oid OPERATOR(pg_catalog.=) cc_r.oid, pg_catalog.pg_settings s, (VALUES ('SET'), ('ALTER SYSTEM')) q(q)
     WHERE (s.context OPERATOR(pg_catalog.=) 'superuser' OR q.q OPERATOR(pg_catalog.=) 'ALTER SYSTEM') AND pg_catalog.has_parameter_privilege(a.oid, s.name, q.q);
    IF cc_v IS NOT NULL THEN
      cc_mal := cc_mal OPERATOR(pg_catalog.||) 'roles del modelo que pueden cambiar parámetros de superusuario: ' OPERATOR(pg_catalog.||) cc_v OPERATOR(pg_catalog.||) '; ';
    END IF;
    -- CANON1-02/CC3-07: 0 huérfanos en cada FK de la aplicación (solo una cuenta; MATCH FULL o SIMPLE; row_security = off)
    cc_rs := pg_catalog.current_setting('row_security');
    PERFORM pg_catalog.set_config('row_security', 'off', true);
    FOR cc_k IN SELECT k.oid, k.conname, k.conrelid, k.confrelid, k.confmatchtype,
          (SELECT pg_catalog.string_agg(pg_catalog.format('c.%I IS NOT NULL', a.attname), ' AND ' ORDER BY x.n)
             FROM pg_catalog.unnest(k.conkey) WITH ORDINALITY x(a, n) JOIN pg_catalog.pg_attribute a ON a.attrelid OPERATOR(pg_catalog.=) k.conrelid AND a.attnum OPERATOR(pg_catalog.=) x.a) nn,
          (SELECT pg_catalog.string_agg(pg_catalog.format('c.%I IS NULL', a.attname), ' AND ' ORDER BY x.n)
             FROM pg_catalog.unnest(k.conkey) WITH ORDINALITY x(a, n) JOIN pg_catalog.pg_attribute a ON a.attrelid OPERATOR(pg_catalog.=) k.conrelid AND a.attnum OPERATOR(pg_catalog.=) x.a) tn,
          (SELECT pg_catalog.string_agg(pg_catalog.format('c.%I IS NULL', a.attname), ' OR ' ORDER BY x.n)
             FROM pg_catalog.unnest(k.conkey) WITH ORDINALITY x(a, n) JOIN pg_catalog.pg_attribute a ON a.attrelid OPERATOR(pg_catalog.=) k.conrelid AND a.attnum OPERATOR(pg_catalog.=) x.a) an,
          (SELECT pg_catalog.string_agg(pg_catalog.format('p.%I OPERATOR(pg_catalog.=) c.%I', pa.attname, ca.attname), ' AND ' ORDER BY x.n)
             FROM ROWS FROM (pg_catalog.unnest(k.conkey), pg_catalog.unnest(k.confkey)) WITH ORDINALITY x(a, b, n)
             JOIN pg_catalog.pg_attribute ca ON ca.attrelid OPERATOR(pg_catalog.=) k.conrelid AND ca.attnum OPERATOR(pg_catalog.=) x.a
             JOIN pg_catalog.pg_attribute pa ON pa.attrelid OPERATOR(pg_catalog.=) k.confrelid AND pa.attnum OPERATOR(pg_catalog.=) x.b) eq
        FROM pg_catalog.pg_constraint k JOIN pg_catalog.pg_class c ON c.oid OPERATOR(pg_catalog.=) k.conrelid
       WHERE k.contype OPERATOR(pg_catalog.=) 'f' AND c.relnamespace OPERATOR(pg_catalog.=) ANY (SELECT n.oid FROM pg_catalog.pg_namespace n
         WHERE n.nspname OPERATOR(pg_catalog.=) 'public' OR (n.nspowner OPERATOR(pg_catalog.=) (SELECT r.oid FROM pg_catalog.pg_roles r WHERE r.rolname OPERATOR(pg_catalog.=) 'postgres')
           AND n.nspname OPERATOR(pg_catalog.<>) ALL (ARRAY['pg_catalog', 'information_schema', 'pg_toast']::pg_catalog.name[]) AND n.nspname::pg_catalog.text OPERATOR(pg_catalog.!~) '^pg_'))
       ORDER BY k.conname COLLATE pg_catalog."C" LOOP
      IF cc_k.confmatchtype OPERATOR(pg_catalog.=) 'f' THEN
        EXECUTE pg_catalog.format('SELECT pg_catalog.count(*) FROM %s c WHERE NOT (%s) AND ((%s) OR NOT EXISTS (SELECT 1 FROM %s p WHERE %s))',
                cc_k.conrelid::pg_catalog.regclass, cc_k.tn, cc_k.an, cc_k.confrelid::pg_catalog.regclass, cc_k.eq) INTO cc_n;
      ELSE
        EXECUTE pg_catalog.format('SELECT pg_catalog.count(*) FROM %s c WHERE %s AND NOT EXISTS (SELECT 1 FROM %s p WHERE %s)',
                cc_k.conrelid::pg_catalog.regclass, cc_k.nn, cc_k.confrelid::pg_catalog.regclass, cc_k.eq) INTO cc_n;
      END IF;
      IF cc_n OPERATOR(pg_catalog.<>) 0 THEN
        cc_mal := cc_mal OPERATOR(pg_catalog.||) cc_k.conname OPERATOR(pg_catalog.||) ' tiene ' OPERATOR(pg_catalog.||) cc_n::pg_catalog.text OPERATOR(pg_catalog.||) ' filas huérfanas; ';
      END IF;
    END LOOP;
    PERFORM pg_catalog.set_config('row_security', cc_rs, true);
    IF cc_mal OPERATOR(pg_catalog.<>) '' THEN
      RAISE EXCEPTION '%-CC: el contexto no es el esperado: %. Nada cambiado; avisar al CTO', CC_PREFIJO, cc_mal;
    END IF;
    -- MCQ-02: la marca (local a esta transacción) que exige VEREDICTO()
    PERFORM pg_catalog.set_config('cc.contexto', CC_PREFIJO OPERATOR(pg_catalog.||) ':' OPERATOR(pg_catalog.||) pg_catalog.pg_backend_pid()::pg_catalog.text OPERATOR(pg_catalog.||) ':' OPERATOR(pg_catalog.||) EXTRACT(epoch FROM pg_catalog.now())::pg_catalog.text, true);
  END;
  -- ⟦/contexto-completo⟧

  IF estado OPERATOR(pg_catalog.=) 'destino' THEN
    RAISE NOTICE 'S011: ya aplicada; no se cambia nada';
  ELSE
    -- 03 · el bloqueo, el marcado, la funcion, los cuatro disparadores y el cupo
  IF pg_catalog.current_setting('session_replication_role') OPERATOR(pg_catalog.<>) 'origin' THEN RAISE EXCEPTION '%-CC: session_replication_role=% justo antes de escribir. Nada cambiado; avisar al CTO', CC_PREFIJO, pg_catalog.current_setting('session_replication_role'); END IF;  -- ⟦origen v15⟧
    LOCK TABLE public.sim_sessions, public.sim_trades, public.session_drawings, public.session_chart_config IN SHARE ROW EXCLUSIVE MODE;
  IF pg_catalog.current_setting('session_replication_role') OPERATOR(pg_catalog.<>) 'origin' THEN RAISE EXCEPTION '%-CC: session_replication_role=% justo antes de escribir. Nada cambiado; avisar al CTO', CC_PREFIJO, pg_catalog.current_setting('session_replication_role'); END IF;  -- ⟦origen v15⟧
    UPDATE public.sim_sessions s
       SET legado = true,
           legado_snapshot = pg_catalog.jsonb_build_object('origen', 'sim-011', 'saldo', s.balance::pg_catalog.text, 'last_timestamp', s.last_timestamp,
             'n_trades', (SELECT pg_catalog.count(*) FROM public.sim_trades t WHERE t.session_id OPERATOR(pg_catalog.=) s.id))
     WHERE s.motor_version OPERATOR(pg_catalog.=) 0 AND NOT s.legado AND s.terminal IS DISTINCT FROM 'borrada';
  IF pg_catalog.current_setting('session_replication_role') OPERATOR(pg_catalog.<>) 'origin' THEN RAISE EXCEPTION '%-CC: session_replication_role=% justo antes de escribir. Nada cambiado; avisar al CTO', CC_PREFIJO, pg_catalog.current_setting('session_replication_role'); END IF;  -- ⟦origen v15⟧
    EXECUTE pg_catalog.format('CREATE FUNCTION public.sim_legado_cerrada() RETURNS trigger LANGUAGE plpgsql VOLATILE SECURITY INVOKER SET search_path = '''' AS %L', CERRADA);
  IF pg_catalog.current_setting('session_replication_role') OPERATOR(pg_catalog.<>) 'origin' THEN RAISE EXCEPTION '%-CC: session_replication_role=% justo antes de escribir. Nada cambiado; avisar al CTO', CC_PREFIJO, pg_catalog.current_setting('session_replication_role'); END IF;  -- ⟦origen v15⟧
    REVOKE ALL ON FUNCTION public.sim_legado_cerrada() FROM PUBLIC, anon, authenticated, service_role;
  IF pg_catalog.current_setting('session_replication_role') OPERATOR(pg_catalog.<>) 'origin' THEN RAISE EXCEPTION '%-CC: session_replication_role=% justo antes de escribir. Nada cambiado; avisar al CTO', CC_PREFIJO, pg_catalog.current_setting('session_replication_role'); END IF;  -- ⟦origen v15⟧
    EXECUTE 'CREATE TRIGGER sim_legado_cerrada BEFORE INSERT OR DELETE OR UPDATE ON public.sim_sessions FOR EACH ROW EXECUTE FUNCTION public.sim_legado_cerrada()';
  IF pg_catalog.current_setting('session_replication_role') OPERATOR(pg_catalog.<>) 'origin' THEN RAISE EXCEPTION '%-CC: session_replication_role=% justo antes de escribir. Nada cambiado; avisar al CTO', CC_PREFIJO, pg_catalog.current_setting('session_replication_role'); END IF;  -- ⟦origen v15⟧
    EXECUTE 'CREATE TRIGGER sim_legado_cerrada BEFORE INSERT OR DELETE OR UPDATE ON public.sim_trades FOR EACH ROW EXECUTE FUNCTION public.sim_legado_cerrada()';
  IF pg_catalog.current_setting('session_replication_role') OPERATOR(pg_catalog.<>) 'origin' THEN RAISE EXCEPTION '%-CC: session_replication_role=% justo antes de escribir. Nada cambiado; avisar al CTO', CC_PREFIJO, pg_catalog.current_setting('session_replication_role'); END IF;  -- ⟦origen v15⟧
    EXECUTE 'CREATE TRIGGER sim_legado_cerrada BEFORE INSERT OR DELETE OR UPDATE ON public.session_drawings FOR EACH ROW EXECUTE FUNCTION public.sim_legado_cerrada()';
  IF pg_catalog.current_setting('session_replication_role') OPERATOR(pg_catalog.<>) 'origin' THEN RAISE EXCEPTION '%-CC: session_replication_role=% justo antes de escribir. Nada cambiado; avisar al CTO', CC_PREFIJO, pg_catalog.current_setting('session_replication_role'); END IF;  -- ⟦origen v15⟧
    EXECUTE 'CREATE TRIGGER sim_legado_cerrada BEFORE INSERT OR DELETE OR UPDATE ON public.session_chart_config FOR EACH ROW EXECUTE FUNCTION public.sim_legado_cerrada()';
  IF pg_catalog.current_setting('session_replication_role') OPERATOR(pg_catalog.<>) 'origin' THEN RAISE EXCEPTION '%-CC: session_replication_role=% justo antes de escribir. Nada cambiado; avisar al CTO', CC_PREFIJO, pg_catalog.current_setting('session_replication_role'); END IF;  -- ⟦origen v15⟧
    EXECUTE pg_catalog.format('CREATE OR REPLACE FUNCTION public.enforce_sim_session_limit() RETURNS trigger LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS %L', CUPO_NUEVO);
  END IF;
  -- 04 · la comprobacion final, y el contexto completo del destino
  hay_f := NULL; hay_t := NULL; f_ok := NULL; t_ok := NULL; cupo := NULL;
  SELECT pg_catalog.count(*)::pg_catalog.int4, pg_catalog.bool_and(p.prosrc OPERATOR(pg_catalog.=) CERRADA AND NOT p.prosecdef
           AND p.prorettype OPERATOR(pg_catalog.=) 'pg_catalog.trigger'::pg_catalog.regtype AND p.provolatile OPERATOR(pg_catalog.=) 'v'
           AND p.proconfig OPERATOR(pg_catalog.=) ARRAY['search_path=""']::pg_catalog.text[]
           AND NOT pg_catalog.has_function_privilege('anon', p.oid, 'EXECUTE') AND NOT pg_catalog.has_function_privilege('authenticated', p.oid, 'EXECUTE')
           AND NOT pg_catalog.has_function_privilege('service_role', p.oid, 'EXECUTE'))
    INTO hay_f, f_ok FROM pg_catalog.pg_proc p
   WHERE p.pronamespace OPERATOR(pg_catalog.=) 'public'::pg_catalog.regnamespace AND p.proname OPERATOR(pg_catalog.=) 'sim_legado_cerrada';
  SELECT pg_catalog.count(*)::pg_catalog.int4, pg_catalog.bool_and(pg_catalog.pg_get_triggerdef(t.oid) OPERATOR(pg_catalog.=) ANY (DISPARADORES) AND t.tgenabled OPERATOR(pg_catalog.=) 'O')
    INTO hay_t, t_ok FROM pg_catalog.pg_trigger t WHERE t.tgname OPERATOR(pg_catalog.=) 'sim_legado_cerrada';
  SELECT CASE WHEN NOT (p.prolang OPERATOR(pg_catalog.=) (SELECT l.oid FROM pg_catalog.pg_language l WHERE l.lanname OPERATOR(pg_catalog.=) 'plpgsql')
           AND p.prosecdef AND p.provolatile OPERATOR(pg_catalog.=) 'v' AND p.proconfig OPERATOR(pg_catalog.=) ARRAY['search_path=public']::pg_catalog.text[]
           AND p.prorettype OPERATOR(pg_catalog.=) 'pg_catalog.trigger'::pg_catalog.regtype) THEN 'atributos' WHEN p.prosrc OPERATOR(pg_catalog.=) CUPO_VIEJO THEN 'viejo'
              WHEN p.prosrc OPERATOR(pg_catalog.=) CUPO_NUEVO THEN 'nuevo' ELSE 'otro' END
    INTO cupo FROM pg_catalog.pg_proc p WHERE p.oid OPERATOR(pg_catalog.=) pg_catalog.to_regprocedure('public.enforce_sim_session_limit()');
  SELECT pg_catalog.count(*) INTO v_sin_marca FROM public.sim_sessions s WHERE s.motor_version OPERATOR(pg_catalog.=) 0 AND NOT s.legado AND s.terminal IS DISTINCT FROM 'borrada';
  SELECT pg_catalog.count(*) INTO v_marcadas FROM public.sim_sessions s WHERE s.legado AND (s.legado_snapshot OPERATOR(pg_catalog.->>) 'origen') OPERATOR(pg_catalog.=) 'sim-011';
  IF NOT (hay_f OPERATOR(pg_catalog.=) 1 AND f_ok AND hay_t OPERATOR(pg_catalog.=) 4 AND t_ok AND cupo OPERATOR(pg_catalog.=) 'nuevo') THEN
    RAISE EXCEPTION 'S011-04: no quedo con la definicion de destino. Nada aplicado';
  END IF;
  IF v_sin_marca OPERATOR(pg_catalog.<>) 0 THEN
    RAISE EXCEPTION 'S011-04: quedan % sesiones v0 vivas sin la marca de legado. Nada aplicado', v_sin_marca;
  END IF;
  IF NOT EXISTS (SELECT FROM pg_catalog.pg_proc p WHERE p.oid OPERATOR(pg_catalog.=) pg_catalog.to_regprocedure('public.enforce_sim_session_limit()')
                   AND p.proowner OPERATOR(pg_catalog.=) v_cupo_dueno AND COALESCE(p.proacl::pg_catalog.text, '-') OPERATOR(pg_catalog.=) v_cupo_acl) THEN
    RAISE EXCEPTION 'S011-04: public.enforce_sim_session_limit() no conservo su dueño o su ACL. Nada aplicado';
  END IF;
  CC_ESPERADA := CC_DESTINO;
  -- ⟦contexto-completo v15 · revisiones-suite/guardas/contexto.mjs · NO EDITAR A MANO⟧
  DECLARE
    cc_h pg_catalog.jsonb;
    cc_v pg_catalog.text;
    cc_d pg_catalog.text;
    cc_k pg_catalog.record;
    cc_n pg_catalog.int8;
    cc_rs pg_catalog.text;
    cc_aj pg_catalog.text[];
    cc_mal pg_catalog.text := '';
  BEGIN
    IF pg_catalog.current_setting('session_replication_role') OPERATOR(pg_catalog.<>) 'origin' THEN
      cc_mal := cc_mal OPERATOR(pg_catalog.||) 'session_replication_role=' OPERATOR(pg_catalog.||) pg_catalog.current_setting('session_replication_role') OPERATOR(pg_catalog.||) '; ';
    END IF;
    -- MCQ-02: una consulta de solo lectura, con una sola instantánea para el bloque y su veredicto
    IF pg_catalog.current_setting('transaction_read_only') OPERATOR(pg_catalog.=) 'on'
       AND pg_catalog.current_setting('transaction_isolation') OPERATOR(pg_catalog.<>) ALL (ARRAY['repeatable read', 'serializable']) THEN
      cc_mal := cc_mal OPERATOR(pg_catalog.||) 'una consulta de solo lectura va en BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY (es ' OPERATOR(pg_catalog.||) pg_catalog.current_setting('transaction_isolation') OPERATOR(pg_catalog.||) '); ';
    END IF;
    -- CANON6-01: las tres huellas declaradas, objetos JSON con un md5 (32 hex) por clave; NULL o cualquier otra forma PARA
    -- antes de comparar nada (una comparación con NULL no puede dar «sin diferencias»)
    IF CC_PARTIDA IS NULL OR CC_DESTINO IS NULL OR CC_ESPERADA IS NULL
       OR pg_catalog.jsonb_typeof(CC_PARTIDA) IS DISTINCT FROM 'object' OR pg_catalog.jsonb_typeof(CC_DESTINO) IS DISTINCT FROM 'object'
       OR pg_catalog.jsonb_typeof(CC_ESPERADA) IS DISTINCT FROM 'object' THEN
      RAISE EXCEPTION '%-CC: el contexto no es el esperado: CC_PARTIDA, CC_DESTINO y CC_ESPERADA tienen que ser objetos JSON (no NULL). Nada cambiado; avisar al CTO', CC_PREFIJO;
    END IF;
    IF EXISTS (SELECT FROM pg_catalog.jsonb_each(CC_PARTIDA) e WHERE pg_catalog.jsonb_typeof(e.value) IS DISTINCT FROM 'string' OR (e.value OPERATOR(pg_catalog.#>>) '{}') OPERATOR(pg_catalog.!~) '^[0-9a-f]{32}$')
       OR EXISTS (SELECT FROM pg_catalog.jsonb_each(CC_DESTINO) e WHERE pg_catalog.jsonb_typeof(e.value) IS DISTINCT FROM 'string' OR (e.value OPERATOR(pg_catalog.#>>) '{}') OPERATOR(pg_catalog.!~) '^[0-9a-f]{32}$')
       OR NOT (CC_PARTIDA OPERATOR(pg_catalog.?) 'global') OR NOT (CC_DESTINO OPERATOR(pg_catalog.?) 'global') THEN
      RAISE EXCEPTION '%-CC: el contexto no es el esperado: CC_PARTIDA y CC_DESTINO tienen que llevar un md5 por clave (y la clave global). Nada cambiado; avisar al CTO', CC_PREFIJO;
    END IF;
    -- CANON6-05: CC_CAMBIA, un ARRAY de claves (sin NULL, sin repetidas, ordenado), igual a la diferencia entre la partida y el
    -- destino comparada como array (nunca como texto unido)
    IF CC_CAMBIA IS NULL OR pg_catalog.array_position(CC_CAMBIA, NULL) IS NOT NULL
       OR pg_catalog.cardinality(CC_CAMBIA) OPERATOR(pg_catalog.<>) (SELECT pg_catalog.count(DISTINCT z.z)::pg_catalog.int4 FROM pg_catalog.unnest(CC_CAMBIA) z(z)) THEN
      cc_mal := cc_mal OPERATOR(pg_catalog.||) 'CC_CAMBIA tiene NULL o claves repetidas; ';
    END IF;
    IF COALESCE((SELECT pg_catalog.array_agg(z.k ORDER BY z.k COLLATE pg_catalog."C") FROM pg_catalog.jsonb_object_keys(CC_PARTIDA OPERATOR(pg_catalog.||) CC_DESTINO) z(k)
                  WHERE COALESCE(CC_PARTIDA OPERATOR(pg_catalog.->>) z.k, 'ausente') OPERATOR(pg_catalog.<>) COALESCE(CC_DESTINO OPERATOR(pg_catalog.->>) z.k, 'ausente')), '{}'::pg_catalog.text[])
       IS DISTINCT FROM COALESCE((SELECT pg_catalog.array_agg(z.z ORDER BY z.z COLLATE pg_catalog."C") FROM pg_catalog.unnest(CC_CAMBIA) z(z)), '{}'::pg_catalog.text[]) THEN
      SELECT pg_catalog.string_agg(z.k, ', ' ORDER BY z.k COLLATE pg_catalog."C") INTO cc_d FROM pg_catalog.jsonb_object_keys(CC_PARTIDA OPERATOR(pg_catalog.||) CC_DESTINO) z(k)
       WHERE COALESCE(CC_PARTIDA OPERATOR(pg_catalog.->>) z.k, 'ausente') OPERATOR(pg_catalog.<>) COALESCE(CC_DESTINO OPERATOR(pg_catalog.->>) z.k, 'ausente');
      cc_mal := cc_mal OPERATOR(pg_catalog.||) 'CC_CAMBIA no es la diferencia entre CC_PARTIDA y CC_DESTINO (' OPERATOR(pg_catalog.||) COALESCE(cc_d, '-') OPERATOR(pg_catalog.||) '); ';
    END IF;
    IF CC_ESPERADA IS DISTINCT FROM CC_PARTIDA AND CC_ESPERADA IS DISTINCT FROM CC_DESTINO THEN
      cc_mal := cc_mal OPERATOR(pg_catalog.||) 'CC_ESPERADA no es ni CC_PARTIDA ni CC_DESTINO; ';
    END IF;
    -- la HUELLA ENTERA, contra lo esperado: cualquier clave distinta, de más o de menos («ausente» en un lado)
    -- CANON7-03 (v8) y CANON8-03 (v9): la huella se mide con un entorno de escritura FIJO (AJUSTES: identificadores,
    -- bytea, fechas, intervalos, zona, float, cadenas y search_path), local, y se devuelve el de antes
    cc_aj := ARRAY[pg_catalog.current_setting('quote_all_identifiers'), pg_catalog.current_setting('bytea_output'), pg_catalog.current_setting('DateStyle'), pg_catalog.current_setting('IntervalStyle'), pg_catalog.current_setting('TimeZone'), pg_catalog.current_setting('extra_float_digits'), pg_catalog.current_setting('standard_conforming_strings'), pg_catalog.current_setting('search_path'), pg_catalog.current_setting('lc_monetary'), pg_catalog.current_setting('lc_numeric'), pg_catalog.current_setting('lc_time'), pg_catalog.current_setting('xmloption'), pg_catalog.current_setting('xmlbinary')];
    PERFORM pg_catalog.set_config('quote_all_identifiers', 'off', true);
    PERFORM pg_catalog.set_config('bytea_output', 'hex', true);
    PERFORM pg_catalog.set_config('DateStyle', 'ISO, MDY', true);
    PERFORM pg_catalog.set_config('IntervalStyle', 'postgres', true);
    PERFORM pg_catalog.set_config('TimeZone', 'UTC', true);
    PERFORM pg_catalog.set_config('extra_float_digits', '1', true);
    PERFORM pg_catalog.set_config('standard_conforming_strings', 'on', true);
    PERFORM pg_catalog.set_config('search_path', 'pg_catalog, pg_temp', true);
    PERFORM pg_catalog.set_config('lc_monetary', 'C', true);
    PERFORM pg_catalog.set_config('lc_numeric', 'C', true);
    PERFORM pg_catalog.set_config('lc_time', 'C', true);
    PERFORM pg_catalog.set_config('xmloption', 'content', true);
    PERFORM pg_catalog.set_config('xmlbinary', 'base64', true);
    cc_h := (SELECT pg_catalog.jsonb_object_agg(h.k, pg_catalog.md5(COALESCE(h.v, '∅'))) FROM (
      SELECT 'rel:' OPERATOR(pg_catalog.||) c.oid::pg_catalog.regclass::pg_catalog.text k, (SELECT (SELECT pg_catalog.jsonb_build_object(
        'disp', (SELECT pg_catalog.jsonb_object_agg(t.tgname::pg_catalog.text, pg_catalog.jsonb_build_object('enabled', t.tgenabled::pg_catalog.text,
                   'def', pg_catalog.md5(pg_catalog.pg_get_triggerdef(t.oid)), 'funcion', t.tgfoid::pg_catalog.regprocedure::pg_catalog.text, 'ficha', (SELECT pg_catalog.jsonb_build_object(
        'dueño', (SELECT cc_r.rolname::pg_catalog.text FROM pg_catalog.pg_roles cc_r WHERE cc_r.oid OPERATOR(pg_catalog.=) p.proowner),
        'dueño_rol', (SELECT pg_catalog.jsonb_build_object('super', r.rolsuper, 'bypassrls', r.rolbypassrls, 'login', r.rolcanlogin, 'inherit', r.rolinherit,
          'createrole', r.rolcreaterole, 'createdb', r.rolcreatedb, 'replication', r.rolreplication,
          'config', (SELECT pg_catalog.jsonb_agg(z.z ORDER BY z.z COLLATE pg_catalog."C") FROM pg_catalog.unnest(r.rolconfig) z(z)),
          'miembro_de', (WITH RECURSIVE cc_up(oid) AS (SELECT r.oid UNION SELECT m.roleid FROM pg_catalog.pg_auth_members m JOIN cc_up ON m.member OPERATOR(pg_catalog.=) cc_up.oid)
            SELECT pg_catalog.jsonb_agg(pg_catalog.jsonb_build_array((SELECT cc_r.rolname::pg_catalog.text FROM pg_catalog.pg_roles cc_r WHERE cc_r.oid OPERATOR(pg_catalog.=) m.member), (SELECT cc_r.rolname::pg_catalog.text FROM pg_catalog.pg_roles cc_r WHERE cc_r.oid OPERATOR(pg_catalog.=) m.roleid),
                     m.admin_option, m.inherit_option, m.set_option, (SELECT u.rolsuper OR u.rolbypassrls FROM pg_catalog.pg_roles u WHERE u.oid OPERATOR(pg_catalog.=) m.roleid))
                     ORDER BY (SELECT cc_r.rolname::pg_catalog.text FROM pg_catalog.pg_roles cc_r WHERE cc_r.oid OPERATOR(pg_catalog.=) m.member) COLLATE pg_catalog."C", (SELECT cc_r.rolname::pg_catalog.text FROM pg_catalog.pg_roles cc_r WHERE cc_r.oid OPERATOR(pg_catalog.=) m.roleid) COLLATE pg_catalog."C")
              FROM pg_catalog.pg_auth_members m WHERE m.member OPERATOR(pg_catalog.=) ANY (SELECT cc_up.oid FROM cc_up)))
        FROM pg_catalog.pg_roles r WHERE r.oid OPERATOR(pg_catalog.=) p.proowner),
        'acl', pg_catalog.to_jsonb(p.proacl::pg_catalog.text[]),
        'ret', p.prorettype::pg_catalog.regtype::pg_catalog.text,
        'setof', p.proretset,
        'args', (SELECT pg_catalog.jsonb_agg(t.t::pg_catalog.regtype::pg_catalog.text ORDER BY t.o) FROM pg_catalog.unnest(p.proargtypes::pg_catalog.oid[]) WITH ORDINALITY t(t, o)),
        'todos', (SELECT pg_catalog.jsonb_agg(t.t::pg_catalog.regtype::pg_catalog.text ORDER BY t.o) FROM pg_catalog.unnest(p.proallargtypes) WITH ORDINALITY t(t, o)),
        'modos', pg_catalog.to_jsonb(p.proargmodes::pg_catalog.text[]),
        'nombres', pg_catalog.to_jsonb(p.proargnames),
        'ndefaults', p.pronargdefaults,
        'defaults', pg_catalog.md5(pg_catalog.pg_get_expr(p.proargdefaults, 0::pg_catalog.oid)),
        'variadic', p.provariadic::pg_catalog.regtype::pg_catalog.text,
        'config', (SELECT pg_catalog.jsonb_agg(c.c ORDER BY c.c COLLATE pg_catalog."C") FROM pg_catalog.unnest(p.proconfig) c(c)),
        'vol', p.provolatile::pg_catalog.text,
        'strict', p.proisstrict,
        'definer', p.prosecdef,
        'leakproof', p.proleakproof,
        'par', p.proparallel::pg_catalog.text,
        'cost', p.procost,
        'rows', p.prorows,
        'kind', p.prokind::pg_catalog.text,
        'lang', l.lanname::pg_catalog.text,
        'soporte', p.prosupport::pg_catalog.text,
        'bin', p.probin,
        'cuerpo', pg_catalog.md5(p.prosrc),
        'sqlbody', pg_catalog.md5(pg_catalog.pg_get_function_sqlbody(p.oid)),
        'trf', (SELECT pg_catalog.jsonb_agg(t.t::pg_catalog.regtype::pg_catalog.text ORDER BY t.o) FROM pg_catalog.unnest(p.protrftypes) WITH ORDINALITY t(t, o)),
        'rettipo', (SELECT pg_catalog.jsonb_agg(pg_catalog.jsonb_build_array(a.attname::pg_catalog.text, pg_catalog.format_type(a.atttypid, a.atttypmod)) ORDER BY a.attnum)
          FROM pg_catalog.pg_type y JOIN pg_catalog.pg_attribute a ON a.attrelid OPERATOR(pg_catalog.=) y.typrelid
         WHERE y.oid OPERATOR(pg_catalog.=) p.prorettype AND a.attnum OPERATOR(pg_catalog.>) 0 AND NOT a.attisdropped),
        'homonimos', (SELECT pg_catalog.jsonb_agg(o.oid::pg_catalog.regprocedure::pg_catalog.text ORDER BY o.oid::pg_catalog.regprocedure::pg_catalog.text COLLATE pg_catalog."C")
          FROM pg_catalog.pg_proc o WHERE o.proname OPERATOR(pg_catalog.=) p.proname AND o.pronamespace OPERATOR(pg_catalog.=) p.pronamespace),
        'fila', ((pg_catalog.to_jsonb(p) OPERATOR(pg_catalog.-) (SELECT pg_catalog.array_agg(a.attname::pg_catalog.text) FROM pg_catalog.pg_attribute a
         WHERE a.attrelid OPERATOR(pg_catalog.=) 'pg_catalog.pg_proc'::pg_catalog.regclass AND a.attnum OPERATOR(pg_catalog.>) 0
           AND (pg_catalog.format_type(a.atttypid, NULL) OPERATOR(pg_catalog.=) ANY (ARRAY['oid', 'oid[]', 'regproc', 'regproc[]', 'regprocedure', 'regclass', 'regtype', 'regtype[]', 'regnamespace', 'regrole', 'regcollation',
                   'regoperator', 'regconfig', 'regdictionary', 'oidvector', 'int2vector', 'pg_node_tree', 'xid', 'xid8', 'pg_lsn']::pg_catalog.text[]) OR a.atttypid OPERATOR(pg_catalog.=) 'pg_catalog.timestamptz'::pg_catalog.regtype OR a.attname OPERATOR(pg_catalog.=) ANY (ARRAY['prosrc', 'proname']::pg_catalog.name[]))))
       OPERATOR(pg_catalog.||) COALESCE((SELECT pg_catalog.jsonb_object_agg(a.attname::pg_catalog.text,
           pg_catalog.to_jsonb(pg_catalog.timezone('UTC'::pg_catalog.text, (pg_catalog.to_jsonb(p) OPERATOR(pg_catalog.->>) a.attname::pg_catalog.text)::pg_catalog.timestamptz)))
         FROM pg_catalog.pg_attribute a WHERE a.attrelid OPERATOR(pg_catalog.=) 'pg_catalog.pg_proc'::pg_catalog.regclass AND a.attnum OPERATOR(pg_catalog.>) 0
           AND a.atttypid OPERATOR(pg_catalog.=) 'pg_catalog.timestamptz'::pg_catalog.regtype AND NOT (false OR a.attname OPERATOR(pg_catalog.=) ANY (ARRAY['prosrc', 'proname']::pg_catalog.name[]))), '{}'::pg_catalog.jsonb))) FROM pg_catalog.pg_proc p JOIN pg_catalog.pg_language l ON l.oid OPERATOR(pg_catalog.=) p.prolang WHERE p.oid OPERATOR(pg_catalog.=) t.tgfoid),
                   'fila', ((pg_catalog.to_jsonb(t) OPERATOR(pg_catalog.-) (SELECT pg_catalog.array_agg(a.attname::pg_catalog.text) FROM pg_catalog.pg_attribute a
         WHERE a.attrelid OPERATOR(pg_catalog.=) 'pg_catalog.pg_trigger'::pg_catalog.regclass AND a.attnum OPERATOR(pg_catalog.>) 0
           AND (pg_catalog.format_type(a.atttypid, NULL) OPERATOR(pg_catalog.=) ANY (ARRAY['oid', 'oid[]', 'regproc', 'regproc[]', 'regprocedure', 'regclass', 'regtype', 'regtype[]', 'regnamespace', 'regrole', 'regcollation',
                   'regoperator', 'regconfig', 'regdictionary', 'oidvector', 'int2vector', 'pg_node_tree', 'xid', 'xid8', 'pg_lsn']::pg_catalog.text[]) OR a.atttypid OPERATOR(pg_catalog.=) 'pg_catalog.timestamptz'::pg_catalog.regtype OR a.attname OPERATOR(pg_catalog.=) ANY (ARRAY['tgname']::pg_catalog.name[]))))
       OPERATOR(pg_catalog.||) COALESCE((SELECT pg_catalog.jsonb_object_agg(a.attname::pg_catalog.text,
           pg_catalog.to_jsonb(pg_catalog.timezone('UTC'::pg_catalog.text, (pg_catalog.to_jsonb(t) OPERATOR(pg_catalog.->>) a.attname::pg_catalog.text)::pg_catalog.timestamptz)))
         FROM pg_catalog.pg_attribute a WHERE a.attrelid OPERATOR(pg_catalog.=) 'pg_catalog.pg_trigger'::pg_catalog.regclass AND a.attnum OPERATOR(pg_catalog.>) 0
           AND a.atttypid OPERATOR(pg_catalog.=) 'pg_catalog.timestamptz'::pg_catalog.regtype AND NOT (false OR a.attname OPERATOR(pg_catalog.=) ANY (ARRAY['tgname']::pg_catalog.name[]))), '{}'::pg_catalog.jsonb))))
          FROM pg_catalog.pg_trigger t WHERE t.tgrelid OPERATOR(pg_catalog.=) cc_t AND NOT t.tgisinternal),
        'internos', (SELECT pg_catalog.jsonb_agg(pg_catalog.jsonb_build_array(k.conname::pg_catalog.text, t.tgrelid::pg_catalog.regclass::pg_catalog.text, t.tgtype,
                   t.tgenabled::pg_catalog.text, t.tgfoid::pg_catalog.regprocedure::pg_catalog.text, t.tgdeferrable, t.tginitdeferred)
                   ORDER BY k.conname::pg_catalog.text COLLATE pg_catalog."C", t.tgrelid::pg_catalog.regclass::pg_catalog.text COLLATE pg_catalog."C", t.tgtype, t.tgfoid::pg_catalog.regprocedure::pg_catalog.text COLLATE pg_catalog."C")
          FROM pg_catalog.pg_trigger t JOIN pg_catalog.pg_constraint k ON k.oid OPERATOR(pg_catalog.=) t.tgconstraint
         WHERE t.tgisinternal AND (k.conrelid OPERATOR(pg_catalog.=) cc_t OR k.confrelid OPERATOR(pg_catalog.=) cc_t)),
        'restricciones', (SELECT pg_catalog.jsonb_object_agg(k.conname::pg_catalog.text, pg_catalog.jsonb_build_object('tipo', k.contype::pg_catalog.text, 'validada', k.convalidated,
                   'diferible', k.condeferrable, 'diferida', k.condeferred, 'local', k.conislocal, 'noinherit', k.connoinherit, 'def', pg_catalog.md5(pg_catalog.pg_get_constraintdef(k.oid)),
                   'fila', ((pg_catalog.to_jsonb(k) OPERATOR(pg_catalog.-) (SELECT pg_catalog.array_agg(a.attname::pg_catalog.text) FROM pg_catalog.pg_attribute a
         WHERE a.attrelid OPERATOR(pg_catalog.=) 'pg_catalog.pg_constraint'::pg_catalog.regclass AND a.attnum OPERATOR(pg_catalog.>) 0
           AND (pg_catalog.format_type(a.atttypid, NULL) OPERATOR(pg_catalog.=) ANY (ARRAY['oid', 'oid[]', 'regproc', 'regproc[]', 'regprocedure', 'regclass', 'regtype', 'regtype[]', 'regnamespace', 'regrole', 'regcollation',
                   'regoperator', 'regconfig', 'regdictionary', 'oidvector', 'int2vector', 'pg_node_tree', 'xid', 'xid8', 'pg_lsn']::pg_catalog.text[]) OR a.atttypid OPERATOR(pg_catalog.=) 'pg_catalog.timestamptz'::pg_catalog.regtype OR a.attname OPERATOR(pg_catalog.=) ANY (ARRAY['conname', 'conkey', 'confkey', 'confdelsetcols']::pg_catalog.name[]))))
       OPERATOR(pg_catalog.||) COALESCE((SELECT pg_catalog.jsonb_object_agg(a.attname::pg_catalog.text,
           pg_catalog.to_jsonb(pg_catalog.timezone('UTC'::pg_catalog.text, (pg_catalog.to_jsonb(k) OPERATOR(pg_catalog.->>) a.attname::pg_catalog.text)::pg_catalog.timestamptz)))
         FROM pg_catalog.pg_attribute a WHERE a.attrelid OPERATOR(pg_catalog.=) 'pg_catalog.pg_constraint'::pg_catalog.regclass AND a.attnum OPERATOR(pg_catalog.>) 0
           AND a.atttypid OPERATOR(pg_catalog.=) 'pg_catalog.timestamptz'::pg_catalog.regtype AND NOT (false OR a.attname OPERATOR(pg_catalog.=) ANY (ARRAY['conname', 'conkey', 'confkey', 'confdelsetcols']::pg_catalog.name[]))), '{}'::pg_catalog.jsonb))))
          FROM pg_catalog.pg_constraint k WHERE k.conrelid OPERATOR(pg_catalog.=) cc_t),
        'indices', (SELECT pg_catalog.jsonb_object_agg(c.relname::pg_catalog.text, pg_catalog.jsonb_build_object('def', pg_catalog.md5(pg_catalog.pg_get_indexdef(i.indexrelid)),
                   'unico', i.indisunique, 'primaria', i.indisprimary, 'exclusion', i.indisexclusion, 'inmediato', i.indimmediate, 'valido', i.indisvalid, 'listo', i.indisready, 'vivo', i.indislive,
                   'replica', i.indisreplident, 'fila', ((pg_catalog.to_jsonb(i) OPERATOR(pg_catalog.-) (SELECT pg_catalog.array_agg(a.attname::pg_catalog.text) FROM pg_catalog.pg_attribute a
         WHERE a.attrelid OPERATOR(pg_catalog.=) 'pg_catalog.pg_index'::pg_catalog.regclass AND a.attnum OPERATOR(pg_catalog.>) 0
           AND (pg_catalog.format_type(a.atttypid, NULL) OPERATOR(pg_catalog.=) ANY (ARRAY['oid', 'oid[]', 'regproc', 'regproc[]', 'regprocedure', 'regclass', 'regtype', 'regtype[]', 'regnamespace', 'regrole', 'regcollation',
                   'regoperator', 'regconfig', 'regdictionary', 'oidvector', 'int2vector', 'pg_node_tree', 'xid', 'xid8', 'pg_lsn']::pg_catalog.text[]) OR a.atttypid OPERATOR(pg_catalog.=) 'pg_catalog.timestamptz'::pg_catalog.regtype OR a.attname OPERATOR(pg_catalog.=) ANY (ARRAY['indcheckxmin', 'indisclustered']::pg_catalog.name[]))))
       OPERATOR(pg_catalog.||) COALESCE((SELECT pg_catalog.jsonb_object_agg(a.attname::pg_catalog.text,
           pg_catalog.to_jsonb(pg_catalog.timezone('UTC'::pg_catalog.text, (pg_catalog.to_jsonb(i) OPERATOR(pg_catalog.->>) a.attname::pg_catalog.text)::pg_catalog.timestamptz)))
         FROM pg_catalog.pg_attribute a WHERE a.attrelid OPERATOR(pg_catalog.=) 'pg_catalog.pg_index'::pg_catalog.regclass AND a.attnum OPERATOR(pg_catalog.>) 0
           AND a.atttypid OPERATOR(pg_catalog.=) 'pg_catalog.timestamptz'::pg_catalog.regtype AND NOT (false OR a.attname OPERATOR(pg_catalog.=) ANY (ARRAY['indcheckxmin', 'indisclustered']::pg_catalog.name[]))), '{}'::pg_catalog.jsonb)),
                   'clase', ((pg_catalog.to_jsonb(c) OPERATOR(pg_catalog.-) (SELECT pg_catalog.array_agg(a.attname::pg_catalog.text) FROM pg_catalog.pg_attribute a
         WHERE a.attrelid OPERATOR(pg_catalog.=) 'pg_catalog.pg_class'::pg_catalog.regclass AND a.attnum OPERATOR(pg_catalog.>) 0
           AND (pg_catalog.format_type(a.atttypid, NULL) OPERATOR(pg_catalog.=) ANY (ARRAY['oid', 'oid[]', 'regproc', 'regproc[]', 'regprocedure', 'regclass', 'regtype', 'regtype[]', 'regnamespace', 'regrole', 'regcollation',
                   'regoperator', 'regconfig', 'regdictionary', 'oidvector', 'int2vector', 'pg_node_tree', 'xid', 'xid8', 'pg_lsn']::pg_catalog.text[]) OR a.atttypid OPERATOR(pg_catalog.=) 'pg_catalog.timestamptz'::pg_catalog.regtype OR a.attname OPERATOR(pg_catalog.=) ANY (ARRAY['relname', 'relpages', 'reltuples', 'relallvisible', 'relhasindex', 'relhasrules', 'relhastriggers', 'relhassubclass', 'relnatts']::pg_catalog.name[]))))
       OPERATOR(pg_catalog.||) COALESCE((SELECT pg_catalog.jsonb_object_agg(a.attname::pg_catalog.text,
           pg_catalog.to_jsonb(pg_catalog.timezone('UTC'::pg_catalog.text, (pg_catalog.to_jsonb(c) OPERATOR(pg_catalog.->>) a.attname::pg_catalog.text)::pg_catalog.timestamptz)))
         FROM pg_catalog.pg_attribute a WHERE a.attrelid OPERATOR(pg_catalog.=) 'pg_catalog.pg_class'::pg_catalog.regclass AND a.attnum OPERATOR(pg_catalog.>) 0
           AND a.atttypid OPERATOR(pg_catalog.=) 'pg_catalog.timestamptz'::pg_catalog.regtype AND NOT (false OR a.attname OPERATOR(pg_catalog.=) ANY (ARRAY['relname', 'relpages', 'reltuples', 'relallvisible', 'relhasindex', 'relhasrules', 'relhastriggers', 'relhassubclass', 'relnatts']::pg_catalog.name[]))), '{}'::pg_catalog.jsonb))))
          FROM pg_catalog.pg_index i JOIN pg_catalog.pg_class c ON c.oid OPERATOR(pg_catalog.=) i.indexrelid WHERE i.indrelid OPERATOR(pg_catalog.=) cc_t),
        'columnas', (SELECT pg_catalog.jsonb_object_agg(a.attname::pg_catalog.text, pg_catalog.jsonb_build_object('tipo', pg_catalog.format_type(a.atttypid, a.atttypmod),
                   'notnull', a.attnotnull, 'default', pg_catalog.md5(pg_catalog.pg_get_expr(d.adbin, d.adrelid)), 'identidad', a.attidentity::pg_catalog.text,
                   'generada', a.attgenerated::pg_catalog.text, 'colacion', a.attcollation::pg_catalog.regcollation::pg_catalog.text, 'acl', pg_catalog.to_jsonb(a.attacl::pg_catalog.text[]),
                   'dominio', (SELECT pg_catalog.jsonb_build_object('base', pg_catalog.format_type(y.typbasetype, y.typtypmod), 'notnull', y.typnotnull, 'default', pg_catalog.md5(y.typdefault),
                       'dueño', (SELECT cc_r.rolname::pg_catalog.text FROM pg_catalog.pg_roles cc_r WHERE cc_r.oid OPERATOR(pg_catalog.=) y.typowner), 'acl', pg_catalog.to_jsonb(y.typacl::pg_catalog.text[]),
                       'checks', (SELECT pg_catalog.jsonb_object_agg(k.conname::pg_catalog.text, pg_catalog.jsonb_build_object('def', pg_catalog.md5(pg_catalog.pg_get_constraintdef(k.oid)), 'validada', k.convalidated))
                         FROM pg_catalog.pg_constraint k WHERE k.contypid OPERATOR(pg_catalog.=) y.oid))
                     FROM pg_catalog.pg_type y WHERE y.oid OPERATOR(pg_catalog.=) a.atttypid AND y.typtype OPERATOR(pg_catalog.=) 'd'),
                   'enum', (SELECT pg_catalog.jsonb_agg(e.enumlabel::pg_catalog.text ORDER BY e.enumsortorder) FROM pg_catalog.pg_enum e WHERE e.enumtypid OPERATOR(pg_catalog.=) a.atttypid),
                   'fila', ((pg_catalog.to_jsonb(a) OPERATOR(pg_catalog.-) (SELECT pg_catalog.array_agg(a.attname::pg_catalog.text) FROM pg_catalog.pg_attribute a
         WHERE a.attrelid OPERATOR(pg_catalog.=) 'pg_catalog.pg_attribute'::pg_catalog.regclass AND a.attnum OPERATOR(pg_catalog.>) 0
           AND (pg_catalog.format_type(a.atttypid, NULL) OPERATOR(pg_catalog.=) ANY (ARRAY['oid', 'oid[]', 'regproc', 'regproc[]', 'regprocedure', 'regclass', 'regtype', 'regtype[]', 'regnamespace', 'regrole', 'regcollation',
                   'regoperator', 'regconfig', 'regdictionary', 'oidvector', 'int2vector', 'pg_node_tree', 'xid', 'xid8', 'pg_lsn']::pg_catalog.text[]) OR a.atttypid OPERATOR(pg_catalog.=) 'pg_catalog.timestamptz'::pg_catalog.regtype OR a.attname OPERATOR(pg_catalog.=) ANY (ARRAY['attname', 'attnum', 'atthasmissing', 'attmissingval']::pg_catalog.name[]))))
       OPERATOR(pg_catalog.||) COALESCE((SELECT pg_catalog.jsonb_object_agg(a.attname::pg_catalog.text,
           pg_catalog.to_jsonb(pg_catalog.timezone('UTC'::pg_catalog.text, (pg_catalog.to_jsonb(a) OPERATOR(pg_catalog.->>) a.attname::pg_catalog.text)::pg_catalog.timestamptz)))
         FROM pg_catalog.pg_attribute a WHERE a.attrelid OPERATOR(pg_catalog.=) 'pg_catalog.pg_attribute'::pg_catalog.regclass AND a.attnum OPERATOR(pg_catalog.>) 0
           AND a.atttypid OPERATOR(pg_catalog.=) 'pg_catalog.timestamptz'::pg_catalog.regtype AND NOT (false OR a.attname OPERATOR(pg_catalog.=) ANY (ARRAY['attname', 'attnum', 'atthasmissing', 'attmissingval']::pg_catalog.name[]))), '{}'::pg_catalog.jsonb))))
          FROM pg_catalog.pg_attribute a LEFT JOIN pg_catalog.pg_attrdef d ON d.adrelid OPERATOR(pg_catalog.=) a.attrelid AND d.adnum OPERATOR(pg_catalog.=) a.attnum
         WHERE a.attrelid OPERATOR(pg_catalog.=) cc_t AND a.attnum OPERATOR(pg_catalog.>) 0 AND NOT a.attisdropped),
        'orden', (SELECT pg_catalog.jsonb_agg(a.attname::pg_catalog.text ORDER BY a.attnum) FROM pg_catalog.pg_attribute a
         WHERE a.attrelid OPERATOR(pg_catalog.=) cc_t AND a.attnum OPERATOR(pg_catalog.>) 0 AND NOT a.attisdropped),
        'hijas', (SELECT pg_catalog.jsonb_agg(i.inhrelid::pg_catalog.regclass::pg_catalog.text ORDER BY i.inhrelid::pg_catalog.regclass::pg_catalog.text COLLATE pg_catalog."C")
          FROM pg_catalog.pg_inherits i WHERE i.inhparent OPERATOR(pg_catalog.=) cc_t),
        'particion', (SELECT pg_catalog.md5(pg_catalog.pg_get_expr(c.relpartbound, c.oid)) FROM pg_catalog.pg_class c WHERE c.oid OPERATOR(pg_catalog.=) cc_t),
        'secuencia', (SELECT pg_catalog.jsonb_build_object('tipo', q.seqtypid::pg_catalog.regtype::pg_catalog.text, 'inicio', q.seqstart, 'incremento', q.seqincrement,
                   'max', q.seqmax, 'min', q.seqmin, 'cache', q.seqcache, 'ciclo', q.seqcycle,
                   'de', (SELECT pg_catalog.jsonb_agg(dp.refobjid::pg_catalog.regclass::pg_catalog.text OPERATOR(pg_catalog.||) '.' OPERATOR(pg_catalog.||) a.attname::pg_catalog.text
                            ORDER BY dp.refobjid::pg_catalog.regclass::pg_catalog.text COLLATE pg_catalog."C", a.attname::pg_catalog.text COLLATE pg_catalog."C")
                          FROM pg_catalog.pg_depend dp JOIN pg_catalog.pg_attribute a ON a.attrelid OPERATOR(pg_catalog.=) dp.refobjid AND a.attnum OPERATOR(pg_catalog.=) dp.refobjsubid
                         WHERE dp.classid OPERATOR(pg_catalog.=) 'pg_catalog.pg_class'::pg_catalog.regclass AND dp.objid OPERATOR(pg_catalog.=) cc_t
                           AND dp.refclassid OPERATOR(pg_catalog.=) 'pg_catalog.pg_class'::pg_catalog.regclass AND dp.deptype OPERATOR(pg_catalog.=) ANY (ARRAY['a', 'i']::pg_catalog."char"[])))
          FROM pg_catalog.pg_sequence q WHERE q.seqrelid OPERATOR(pg_catalog.=) cc_t),
        'padres', (SELECT pg_catalog.jsonb_agg(i.inhparent::pg_catalog.regclass::pg_catalog.text ORDER BY i.inhseqno) FROM pg_catalog.pg_inherits i WHERE i.inhrelid OPERATOR(pg_catalog.=) cc_t),
        'vistas', (SELECT pg_catalog.jsonb_object_agg(v.oid::pg_catalog.regclass::pg_catalog.text, pg_catalog.jsonb_build_object('tipo', v.relkind::pg_catalog.text,
                   'dueño', (SELECT cc_r.rolname::pg_catalog.text FROM pg_catalog.pg_roles cc_r WHERE cc_r.oid OPERATOR(pg_catalog.=) v.relowner), 'acl', pg_catalog.to_jsonb(v.relacl::pg_catalog.text[]),
                   'opciones', (SELECT pg_catalog.jsonb_agg(z.z ORDER BY z.z COLLATE pg_catalog."C") FROM pg_catalog.unnest(v.reloptions) z(z)),
                   'def', pg_catalog.md5(pg_catalog.pg_get_viewdef(v.oid))))
          FROM pg_catalog.pg_class v WHERE v.oid OPERATOR(pg_catalog.=) ANY (SELECT w.ev_class FROM pg_catalog.pg_depend d JOIN pg_catalog.pg_rewrite w ON w.oid OPERATOR(pg_catalog.=) d.objid
                 WHERE d.classid OPERATOR(pg_catalog.=) 'pg_catalog.pg_rewrite'::pg_catalog.regclass AND d.refclassid OPERATOR(pg_catalog.=) 'pg_catalog.pg_class'::pg_catalog.regclass
                   AND d.refobjid OPERATOR(pg_catalog.=) cc_t AND w.ev_class OPERATOR(pg_catalog.<>) cc_t)),
        'publicaciones', (SELECT pg_catalog.jsonb_object_agg(b.pubname::pg_catalog.text, pg_catalog.jsonb_build_object('todas', b.puballtables, 'insert', b.pubinsert, 'update', b.pubupdate,
                   'delete', b.pubdelete, 'truncate', b.pubtruncate, 'raiz', b.pubviaroot, 'dueño', (SELECT cc_r.rolname::pg_catalog.text FROM pg_catalog.pg_roles cc_r WHERE cc_r.oid OPERATOR(pg_catalog.=) b.pubowner),
                   'esquema', EXISTS (SELECT FROM pg_catalog.pg_publication_namespace n JOIN pg_catalog.pg_class c ON c.relnamespace OPERATOR(pg_catalog.=) n.pnnspid
                                WHERE n.pnpubid OPERATOR(pg_catalog.=) b.oid AND c.oid OPERATOR(pg_catalog.=) cc_t),
                   'tabla', (SELECT pg_catalog.jsonb_build_object(
                       'columnas', (SELECT pg_catalog.jsonb_agg(a.attname::pg_catalog.text ORDER BY x.n) FROM pg_catalog.unnest(r.prattrs::pg_catalog.int2[]) WITH ORDINALITY x(a, n)
                                    JOIN pg_catalog.pg_attribute a ON a.attrelid OPERATOR(pg_catalog.=) r.prrelid AND a.attnum OPERATOR(pg_catalog.=) x.a),
                       'filtro', pg_catalog.md5(pg_catalog.pg_get_expr(r.prqual, r.prrelid)))
                     FROM pg_catalog.pg_publication_rel r WHERE r.prpubid OPERATOR(pg_catalog.=) b.oid AND r.prrelid OPERATOR(pg_catalog.=) cc_t)))
          FROM pg_catalog.pg_publication b
         WHERE b.puballtables OR EXISTS (SELECT FROM pg_catalog.pg_publication_rel r WHERE r.prpubid OPERATOR(pg_catalog.=) b.oid AND r.prrelid OPERATOR(pg_catalog.=) cc_t)
            OR EXISTS (SELECT FROM pg_catalog.pg_publication_namespace n JOIN pg_catalog.pg_class c ON c.relnamespace OPERATOR(pg_catalog.=) n.pnnspid
                        WHERE n.pnpubid OPERATOR(pg_catalog.=) b.oid AND c.oid OPERATOR(pg_catalog.=) cc_t)),
        'fila', (SELECT ((pg_catalog.to_jsonb(c) OPERATOR(pg_catalog.-) (SELECT pg_catalog.array_agg(a.attname::pg_catalog.text) FROM pg_catalog.pg_attribute a
         WHERE a.attrelid OPERATOR(pg_catalog.=) 'pg_catalog.pg_class'::pg_catalog.regclass AND a.attnum OPERATOR(pg_catalog.>) 0
           AND (pg_catalog.format_type(a.atttypid, NULL) OPERATOR(pg_catalog.=) ANY (ARRAY['oid', 'oid[]', 'regproc', 'regproc[]', 'regprocedure', 'regclass', 'regtype', 'regtype[]', 'regnamespace', 'regrole', 'regcollation',
                   'regoperator', 'regconfig', 'regdictionary', 'oidvector', 'int2vector', 'pg_node_tree', 'xid', 'xid8', 'pg_lsn']::pg_catalog.text[]) OR a.atttypid OPERATOR(pg_catalog.=) 'pg_catalog.timestamptz'::pg_catalog.regtype OR a.attname OPERATOR(pg_catalog.=) ANY (ARRAY['relname', 'relpages', 'reltuples', 'relallvisible', 'relhasindex', 'relhasrules', 'relhastriggers', 'relhassubclass', 'relnatts']::pg_catalog.name[]))))
       OPERATOR(pg_catalog.||) COALESCE((SELECT pg_catalog.jsonb_object_agg(a.attname::pg_catalog.text,
           pg_catalog.to_jsonb(pg_catalog.timezone('UTC'::pg_catalog.text, (pg_catalog.to_jsonb(c) OPERATOR(pg_catalog.->>) a.attname::pg_catalog.text)::pg_catalog.timestamptz)))
         FROM pg_catalog.pg_attribute a WHERE a.attrelid OPERATOR(pg_catalog.=) 'pg_catalog.pg_class'::pg_catalog.regclass AND a.attnum OPERATOR(pg_catalog.>) 0
           AND a.atttypid OPERATOR(pg_catalog.=) 'pg_catalog.timestamptz'::pg_catalog.regtype AND NOT (false OR a.attname OPERATOR(pg_catalog.=) ANY (ARRAY['relname', 'relpages', 'reltuples', 'relallvisible', 'relhasindex', 'relhasrules', 'relhastriggers', 'relhassubclass', 'relnatts']::pg_catalog.name[]))), '{}'::pg_catalog.jsonb))
                   OPERATOR(pg_catalog.||) pg_catalog.jsonb_build_object('metodo', (SELECT m.amname::pg_catalog.text FROM pg_catalog.pg_am m WHERE m.oid OPERATOR(pg_catalog.=) c.relam),
                     'espacio', (SELECT x.spcname::pg_catalog.text FROM pg_catalog.pg_tablespace x WHERE x.oid OPERATOR(pg_catalog.=) c.reltablespace),
                     'tipo_de', CASE WHEN c.reloftype OPERATOR(pg_catalog.<>) 0::pg_catalog.oid THEN c.reloftype::pg_catalog.regtype::pg_catalog.text END)
          FROM pg_catalog.pg_class c WHERE c.oid OPERATOR(pg_catalog.=) cc_t),
        'externa', (SELECT pg_catalog.jsonb_build_object('servidor', s.srvname::pg_catalog.text, 'opciones', pg_catalog.md5(ft.ftoptions::pg_catalog.text))
          FROM pg_catalog.pg_foreign_table ft JOIN pg_catalog.pg_foreign_server s ON s.oid OPERATOR(pg_catalog.=) ft.ftserver WHERE ft.ftrelid OPERATOR(pg_catalog.=) cc_t),
        'herencia', (SELECT pg_catalog.jsonb_agg(pg_catalog.jsonb_build_array(i.inhparent::pg_catalog.regclass::pg_catalog.text, i.inhdetachpending) ORDER BY i.inhseqno)
          FROM pg_catalog.pg_inherits i WHERE i.inhrelid OPERATOR(pg_catalog.=) cc_t),
        'clave_particion', pg_catalog.pg_get_partkeydef(cc_t),
        'tipo_fila_acl', (SELECT pg_catalog.to_jsonb(y.typacl::pg_catalog.text[]) FROM pg_catalog.pg_class c JOIN pg_catalog.pg_type y ON y.oid OPERATOR(pg_catalog.=) c.reltype WHERE c.oid OPERATOR(pg_catalog.=) cc_t),
        'replident', (SELECT c.relreplident::pg_catalog.text FROM pg_catalog.pg_class c WHERE c.oid OPERATOR(pg_catalog.=) cc_t),
        'persistencia', (SELECT c.relpersistence::pg_catalog.text FROM pg_catalog.pg_class c WHERE c.oid OPERATOR(pg_catalog.=) cc_t),
        'opciones', (SELECT (SELECT pg_catalog.jsonb_agg(z.z ORDER BY z.z COLLATE pg_catalog."C") FROM pg_catalog.unnest(c.reloptions) z(z)) FROM pg_catalog.pg_class c WHERE c.oid OPERATOR(pg_catalog.=) cc_t),
        'dueño_rol', (SELECT (SELECT pg_catalog.jsonb_build_object('super', r.rolsuper, 'bypassrls', r.rolbypassrls, 'login', r.rolcanlogin, 'inherit', r.rolinherit,
          'createrole', r.rolcreaterole, 'createdb', r.rolcreatedb, 'replication', r.rolreplication,
          'config', (SELECT pg_catalog.jsonb_agg(z.z ORDER BY z.z COLLATE pg_catalog."C") FROM pg_catalog.unnest(r.rolconfig) z(z)),
          'miembro_de', (WITH RECURSIVE cc_up(oid) AS (SELECT r.oid UNION SELECT m.roleid FROM pg_catalog.pg_auth_members m JOIN cc_up ON m.member OPERATOR(pg_catalog.=) cc_up.oid)
            SELECT pg_catalog.jsonb_agg(pg_catalog.jsonb_build_array((SELECT cc_r.rolname::pg_catalog.text FROM pg_catalog.pg_roles cc_r WHERE cc_r.oid OPERATOR(pg_catalog.=) m.member), (SELECT cc_r.rolname::pg_catalog.text FROM pg_catalog.pg_roles cc_r WHERE cc_r.oid OPERATOR(pg_catalog.=) m.roleid),
                     m.admin_option, m.inherit_option, m.set_option, (SELECT u.rolsuper OR u.rolbypassrls FROM pg_catalog.pg_roles u WHERE u.oid OPERATOR(pg_catalog.=) m.roleid))
                     ORDER BY (SELECT cc_r.rolname::pg_catalog.text FROM pg_catalog.pg_roles cc_r WHERE cc_r.oid OPERATOR(pg_catalog.=) m.member) COLLATE pg_catalog."C", (SELECT cc_r.rolname::pg_catalog.text FROM pg_catalog.pg_roles cc_r WHERE cc_r.oid OPERATOR(pg_catalog.=) m.roleid) COLLATE pg_catalog."C")
              FROM pg_catalog.pg_auth_members m WHERE m.member OPERATOR(pg_catalog.=) ANY (SELECT cc_up.oid FROM cc_up)))
        FROM pg_catalog.pg_roles r WHERE r.oid OPERATOR(pg_catalog.=) c.relowner) FROM pg_catalog.pg_class c WHERE c.oid OPERATOR(pg_catalog.=) cc_t),
        'dueño', (SELECT (SELECT cc_r.rolname::pg_catalog.text FROM pg_catalog.pg_roles cc_r WHERE cc_r.oid OPERATOR(pg_catalog.=) c.relowner) FROM pg_catalog.pg_class c WHERE c.oid OPERATOR(pg_catalog.=) cc_t),
        'tipo', (SELECT c.relkind::pg_catalog.text FROM pg_catalog.pg_class c WHERE c.oid OPERATOR(pg_catalog.=) cc_t),
        'acl', (SELECT pg_catalog.to_jsonb(c.relacl::pg_catalog.text[]) FROM pg_catalog.pg_class c WHERE c.oid OPERATOR(pg_catalog.=) cc_t),
        'rls', (SELECT c.relrowsecurity FROM pg_catalog.pg_class c WHERE c.oid OPERATOR(pg_catalog.=) cc_t),
        'force', (SELECT c.relforcerowsecurity FROM pg_catalog.pg_class c WHERE c.oid OPERATOR(pg_catalog.=) cc_t),
        'pol', (SELECT pg_catalog.jsonb_object_agg(o.polname::pg_catalog.text, pg_catalog.jsonb_build_object('cmd', o.polcmd::pg_catalog.text, 'permisiva', o.polpermissive,
                   'roles', (SELECT pg_catalog.jsonb_agg(z.n ORDER BY z.n::pg_catalog.text COLLATE pg_catalog."C") FROM (SELECT CASE WHEN r.r OPERATOR(pg_catalog.=) 0::pg_catalog.oid THEN '{"public":true}'::pg_catalog.jsonb
                      ELSE pg_catalog.to_jsonb((SELECT cc_r.rolname::pg_catalog.text FROM pg_catalog.pg_roles cc_r WHERE cc_r.oid OPERATOR(pg_catalog.=) r.r)) END n FROM pg_catalog.unnest(o.polroles) r(r)) z),
                   'using', pg_catalog.md5(pg_catalog.pg_get_expr(o.polqual, o.polrelid)), 'check', pg_catalog.md5(pg_catalog.pg_get_expr(o.polwithcheck, o.polrelid)),
                   'fila', ((pg_catalog.to_jsonb(o) OPERATOR(pg_catalog.-) (SELECT pg_catalog.array_agg(a.attname::pg_catalog.text) FROM pg_catalog.pg_attribute a
         WHERE a.attrelid OPERATOR(pg_catalog.=) 'pg_catalog.pg_policy'::pg_catalog.regclass AND a.attnum OPERATOR(pg_catalog.>) 0
           AND (pg_catalog.format_type(a.atttypid, NULL) OPERATOR(pg_catalog.=) ANY (ARRAY['oid', 'oid[]', 'regproc', 'regproc[]', 'regprocedure', 'regclass', 'regtype', 'regtype[]', 'regnamespace', 'regrole', 'regcollation',
                   'regoperator', 'regconfig', 'regdictionary', 'oidvector', 'int2vector', 'pg_node_tree', 'xid', 'xid8', 'pg_lsn']::pg_catalog.text[]) OR a.atttypid OPERATOR(pg_catalog.=) 'pg_catalog.timestamptz'::pg_catalog.regtype OR a.attname OPERATOR(pg_catalog.=) ANY (ARRAY['polname']::pg_catalog.name[]))))
       OPERATOR(pg_catalog.||) COALESCE((SELECT pg_catalog.jsonb_object_agg(a.attname::pg_catalog.text,
           pg_catalog.to_jsonb(pg_catalog.timezone('UTC'::pg_catalog.text, (pg_catalog.to_jsonb(o) OPERATOR(pg_catalog.->>) a.attname::pg_catalog.text)::pg_catalog.timestamptz)))
         FROM pg_catalog.pg_attribute a WHERE a.attrelid OPERATOR(pg_catalog.=) 'pg_catalog.pg_policy'::pg_catalog.regclass AND a.attnum OPERATOR(pg_catalog.>) 0
           AND a.atttypid OPERATOR(pg_catalog.=) 'pg_catalog.timestamptz'::pg_catalog.regtype AND NOT (false OR a.attname OPERATOR(pg_catalog.=) ANY (ARRAY['polname']::pg_catalog.name[]))), '{}'::pg_catalog.jsonb))))
          FROM pg_catalog.pg_policy o WHERE o.polrelid OPERATOR(pg_catalog.=) cc_t),
        'def_vista', (SELECT pg_catalog.md5(pg_catalog.pg_get_viewdef(c.oid)) FROM pg_catalog.pg_class c
         WHERE c.oid OPERATOR(pg_catalog.=) cc_t AND c.relkind OPERATOR(pg_catalog.=) ANY (ARRAY['v', 'm']::pg_catalog."char"[])),
        'reglas', (SELECT pg_catalog.jsonb_object_agg(w.rulename::pg_catalog.text, pg_catalog.jsonb_build_object('enabled', w.ev_enabled::pg_catalog.text, 'def', pg_catalog.md5(pg_catalog.pg_get_ruledef(w.oid))))
          FROM pg_catalog.pg_rewrite w WHERE w.ev_class OPERATOR(pg_catalog.=) cc_t AND w.rulename OPERATOR(pg_catalog.<>) '_RETURN'),
        'dependencias', (SELECT pg_catalog.jsonb_object_agg(f.f::pg_catalog.regprocedure::pg_catalog.text, (SELECT pg_catalog.jsonb_build_object(
        'dueño', (SELECT cc_r.rolname::pg_catalog.text FROM pg_catalog.pg_roles cc_r WHERE cc_r.oid OPERATOR(pg_catalog.=) p.proowner),
        'dueño_rol', (SELECT pg_catalog.jsonb_build_object('super', r.rolsuper, 'bypassrls', r.rolbypassrls, 'login', r.rolcanlogin, 'inherit', r.rolinherit,
          'createrole', r.rolcreaterole, 'createdb', r.rolcreatedb, 'replication', r.rolreplication,
          'config', (SELECT pg_catalog.jsonb_agg(z.z ORDER BY z.z COLLATE pg_catalog."C") FROM pg_catalog.unnest(r.rolconfig) z(z)),
          'miembro_de', (WITH RECURSIVE cc_up(oid) AS (SELECT r.oid UNION SELECT m.roleid FROM pg_catalog.pg_auth_members m JOIN cc_up ON m.member OPERATOR(pg_catalog.=) cc_up.oid)
            SELECT pg_catalog.jsonb_agg(pg_catalog.jsonb_build_array((SELECT cc_r.rolname::pg_catalog.text FROM pg_catalog.pg_roles cc_r WHERE cc_r.oid OPERATOR(pg_catalog.=) m.member), (SELECT cc_r.rolname::pg_catalog.text FROM pg_catalog.pg_roles cc_r WHERE cc_r.oid OPERATOR(pg_catalog.=) m.roleid),
                     m.admin_option, m.inherit_option, m.set_option, (SELECT u.rolsuper OR u.rolbypassrls FROM pg_catalog.pg_roles u WHERE u.oid OPERATOR(pg_catalog.=) m.roleid))
                     ORDER BY (SELECT cc_r.rolname::pg_catalog.text FROM pg_catalog.pg_roles cc_r WHERE cc_r.oid OPERATOR(pg_catalog.=) m.member) COLLATE pg_catalog."C", (SELECT cc_r.rolname::pg_catalog.text FROM pg_catalog.pg_roles cc_r WHERE cc_r.oid OPERATOR(pg_catalog.=) m.roleid) COLLATE pg_catalog."C")
              FROM pg_catalog.pg_auth_members m WHERE m.member OPERATOR(pg_catalog.=) ANY (SELECT cc_up.oid FROM cc_up)))
        FROM pg_catalog.pg_roles r WHERE r.oid OPERATOR(pg_catalog.=) p.proowner),
        'acl', pg_catalog.to_jsonb(p.proacl::pg_catalog.text[]),
        'ret', p.prorettype::pg_catalog.regtype::pg_catalog.text,
        'setof', p.proretset,
        'args', (SELECT pg_catalog.jsonb_agg(t.t::pg_catalog.regtype::pg_catalog.text ORDER BY t.o) FROM pg_catalog.unnest(p.proargtypes::pg_catalog.oid[]) WITH ORDINALITY t(t, o)),
        'todos', (SELECT pg_catalog.jsonb_agg(t.t::pg_catalog.regtype::pg_catalog.text ORDER BY t.o) FROM pg_catalog.unnest(p.proallargtypes) WITH ORDINALITY t(t, o)),
        'modos', pg_catalog.to_jsonb(p.proargmodes::pg_catalog.text[]),
        'nombres', pg_catalog.to_jsonb(p.proargnames),
        'ndefaults', p.pronargdefaults,
        'defaults', pg_catalog.md5(pg_catalog.pg_get_expr(p.proargdefaults, 0::pg_catalog.oid)),
        'variadic', p.provariadic::pg_catalog.regtype::pg_catalog.text,
        'config', (SELECT pg_catalog.jsonb_agg(c.c ORDER BY c.c COLLATE pg_catalog."C") FROM pg_catalog.unnest(p.proconfig) c(c)),
        'vol', p.provolatile::pg_catalog.text,
        'strict', p.proisstrict,
        'definer', p.prosecdef,
        'leakproof', p.proleakproof,
        'par', p.proparallel::pg_catalog.text,
        'cost', p.procost,
        'rows', p.prorows,
        'kind', p.prokind::pg_catalog.text,
        'lang', l.lanname::pg_catalog.text,
        'soporte', p.prosupport::pg_catalog.text,
        'bin', p.probin,
        'cuerpo', pg_catalog.md5(p.prosrc),
        'sqlbody', pg_catalog.md5(pg_catalog.pg_get_function_sqlbody(p.oid)),
        'trf', (SELECT pg_catalog.jsonb_agg(t.t::pg_catalog.regtype::pg_catalog.text ORDER BY t.o) FROM pg_catalog.unnest(p.protrftypes) WITH ORDINALITY t(t, o)),
        'rettipo', (SELECT pg_catalog.jsonb_agg(pg_catalog.jsonb_build_array(a.attname::pg_catalog.text, pg_catalog.format_type(a.atttypid, a.atttypmod)) ORDER BY a.attnum)
          FROM pg_catalog.pg_type y JOIN pg_catalog.pg_attribute a ON a.attrelid OPERATOR(pg_catalog.=) y.typrelid
         WHERE y.oid OPERATOR(pg_catalog.=) p.prorettype AND a.attnum OPERATOR(pg_catalog.>) 0 AND NOT a.attisdropped),
        'homonimos', (SELECT pg_catalog.jsonb_agg(o.oid::pg_catalog.regprocedure::pg_catalog.text ORDER BY o.oid::pg_catalog.regprocedure::pg_catalog.text COLLATE pg_catalog."C")
          FROM pg_catalog.pg_proc o WHERE o.proname OPERATOR(pg_catalog.=) p.proname AND o.pronamespace OPERATOR(pg_catalog.=) p.pronamespace),
        'fila', ((pg_catalog.to_jsonb(p) OPERATOR(pg_catalog.-) (SELECT pg_catalog.array_agg(a.attname::pg_catalog.text) FROM pg_catalog.pg_attribute a
         WHERE a.attrelid OPERATOR(pg_catalog.=) 'pg_catalog.pg_proc'::pg_catalog.regclass AND a.attnum OPERATOR(pg_catalog.>) 0
           AND (pg_catalog.format_type(a.atttypid, NULL) OPERATOR(pg_catalog.=) ANY (ARRAY['oid', 'oid[]', 'regproc', 'regproc[]', 'regprocedure', 'regclass', 'regtype', 'regtype[]', 'regnamespace', 'regrole', 'regcollation',
                   'regoperator', 'regconfig', 'regdictionary', 'oidvector', 'int2vector', 'pg_node_tree', 'xid', 'xid8', 'pg_lsn']::pg_catalog.text[]) OR a.atttypid OPERATOR(pg_catalog.=) 'pg_catalog.timestamptz'::pg_catalog.regtype OR a.attname OPERATOR(pg_catalog.=) ANY (ARRAY['prosrc', 'proname']::pg_catalog.name[]))))
       OPERATOR(pg_catalog.||) COALESCE((SELECT pg_catalog.jsonb_object_agg(a.attname::pg_catalog.text,
           pg_catalog.to_jsonb(pg_catalog.timezone('UTC'::pg_catalog.text, (pg_catalog.to_jsonb(p) OPERATOR(pg_catalog.->>) a.attname::pg_catalog.text)::pg_catalog.timestamptz)))
         FROM pg_catalog.pg_attribute a WHERE a.attrelid OPERATOR(pg_catalog.=) 'pg_catalog.pg_proc'::pg_catalog.regclass AND a.attnum OPERATOR(pg_catalog.>) 0
           AND a.atttypid OPERATOR(pg_catalog.=) 'pg_catalog.timestamptz'::pg_catalog.regtype AND NOT (false OR a.attname OPERATOR(pg_catalog.=) ANY (ARRAY['prosrc', 'proname']::pg_catalog.name[]))), '{}'::pg_catalog.jsonb))) FROM pg_catalog.pg_proc p JOIN pg_catalog.pg_language l ON l.oid OPERATOR(pg_catalog.=) p.prolang WHERE p.oid OPERATOR(pg_catalog.=) f.f))
          FROM (SELECT DISTINCT x.f FROM (SELECT dp.refobjid FROM pg_catalog.pg_depend dp WHERE dp.refclassid OPERATOR(pg_catalog.=) 'pg_catalog.pg_proc'::pg_catalog.regclass AND ((dp.classid OPERATOR(pg_catalog.=) 'pg_catalog.pg_attrdef'::pg_catalog.regclass AND dp.objid OPERATOR(pg_catalog.=) ANY (SELECT d.oid FROM pg_catalog.pg_attrdef d WHERE d.adrelid OPERATOR(pg_catalog.=) cc_t))
             OR (dp.classid OPERATOR(pg_catalog.=) 'pg_catalog.pg_constraint'::pg_catalog.regclass AND dp.objid OPERATOR(pg_catalog.=) ANY (SELECT k.oid FROM pg_catalog.pg_constraint k WHERE k.conrelid OPERATOR(pg_catalog.=) cc_t))
             OR (dp.classid OPERATOR(pg_catalog.=) 'pg_catalog.pg_policy'::pg_catalog.regclass AND dp.objid OPERATOR(pg_catalog.=) ANY (SELECT o.oid FROM pg_catalog.pg_policy o WHERE o.polrelid OPERATOR(pg_catalog.=) cc_t))
             OR (dp.classid OPERATOR(pg_catalog.=) 'pg_catalog.pg_trigger'::pg_catalog.regclass AND dp.objid OPERATOR(pg_catalog.=) ANY (SELECT t.oid FROM pg_catalog.pg_trigger t WHERE t.tgrelid OPERATOR(pg_catalog.=) cc_t))
             OR (dp.classid OPERATOR(pg_catalog.=) 'pg_catalog.pg_class'::pg_catalog.regclass AND dp.objid OPERATOR(pg_catalog.=) ANY (SELECT i.indexrelid FROM pg_catalog.pg_index i WHERE i.indrelid OPERATOR(pg_catalog.=) cc_t))
             OR (dp.classid OPERATOR(pg_catalog.=) 'pg_catalog.pg_rewrite'::pg_catalog.regclass AND dp.objid OPERATOR(pg_catalog.=) ANY (SELECT w.oid FROM pg_catalog.pg_rewrite w WHERE w.ev_class OPERATOR(pg_catalog.=) cc_t)))
        UNION SELECT o.oprcode::pg_catalog.oid FROM pg_catalog.pg_depend dp JOIN pg_catalog.pg_operator o ON o.oid OPERATOR(pg_catalog.=) dp.refobjid
         WHERE dp.refclassid OPERATOR(pg_catalog.=) 'pg_catalog.pg_operator'::pg_catalog.regclass AND ((dp.classid OPERATOR(pg_catalog.=) 'pg_catalog.pg_attrdef'::pg_catalog.regclass AND dp.objid OPERATOR(pg_catalog.=) ANY (SELECT d.oid FROM pg_catalog.pg_attrdef d WHERE d.adrelid OPERATOR(pg_catalog.=) cc_t))
             OR (dp.classid OPERATOR(pg_catalog.=) 'pg_catalog.pg_constraint'::pg_catalog.regclass AND dp.objid OPERATOR(pg_catalog.=) ANY (SELECT k.oid FROM pg_catalog.pg_constraint k WHERE k.conrelid OPERATOR(pg_catalog.=) cc_t))
             OR (dp.classid OPERATOR(pg_catalog.=) 'pg_catalog.pg_policy'::pg_catalog.regclass AND dp.objid OPERATOR(pg_catalog.=) ANY (SELECT o.oid FROM pg_catalog.pg_policy o WHERE o.polrelid OPERATOR(pg_catalog.=) cc_t))
             OR (dp.classid OPERATOR(pg_catalog.=) 'pg_catalog.pg_trigger'::pg_catalog.regclass AND dp.objid OPERATOR(pg_catalog.=) ANY (SELECT t.oid FROM pg_catalog.pg_trigger t WHERE t.tgrelid OPERATOR(pg_catalog.=) cc_t))
             OR (dp.classid OPERATOR(pg_catalog.=) 'pg_catalog.pg_class'::pg_catalog.regclass AND dp.objid OPERATOR(pg_catalog.=) ANY (SELECT i.indexrelid FROM pg_catalog.pg_index i WHERE i.indrelid OPERATOR(pg_catalog.=) cc_t))
             OR (dp.classid OPERATOR(pg_catalog.=) 'pg_catalog.pg_rewrite'::pg_catalog.regclass AND dp.objid OPERATOR(pg_catalog.=) ANY (SELECT w.oid FROM pg_catalog.pg_rewrite w WHERE w.ev_class OPERATOR(pg_catalog.=) cc_t)))
        UNION SELECT c.castfunc FROM pg_catalog.pg_depend dp JOIN pg_catalog.pg_cast c ON c.oid OPERATOR(pg_catalog.=) dp.refobjid
         WHERE dp.refclassid OPERATOR(pg_catalog.=) 'pg_catalog.pg_cast'::pg_catalog.regclass AND c.castfunc OPERATOR(pg_catalog.<>) 0::pg_catalog.oid AND ((dp.classid OPERATOR(pg_catalog.=) 'pg_catalog.pg_attrdef'::pg_catalog.regclass AND dp.objid OPERATOR(pg_catalog.=) ANY (SELECT d.oid FROM pg_catalog.pg_attrdef d WHERE d.adrelid OPERATOR(pg_catalog.=) cc_t))
             OR (dp.classid OPERATOR(pg_catalog.=) 'pg_catalog.pg_constraint'::pg_catalog.regclass AND dp.objid OPERATOR(pg_catalog.=) ANY (SELECT k.oid FROM pg_catalog.pg_constraint k WHERE k.conrelid OPERATOR(pg_catalog.=) cc_t))
             OR (dp.classid OPERATOR(pg_catalog.=) 'pg_catalog.pg_policy'::pg_catalog.regclass AND dp.objid OPERATOR(pg_catalog.=) ANY (SELECT o.oid FROM pg_catalog.pg_policy o WHERE o.polrelid OPERATOR(pg_catalog.=) cc_t))
             OR (dp.classid OPERATOR(pg_catalog.=) 'pg_catalog.pg_trigger'::pg_catalog.regclass AND dp.objid OPERATOR(pg_catalog.=) ANY (SELECT t.oid FROM pg_catalog.pg_trigger t WHERE t.tgrelid OPERATOR(pg_catalog.=) cc_t))
             OR (dp.classid OPERATOR(pg_catalog.=) 'pg_catalog.pg_class'::pg_catalog.regclass AND dp.objid OPERATOR(pg_catalog.=) ANY (SELECT i.indexrelid FROM pg_catalog.pg_index i WHERE i.indrelid OPERATOR(pg_catalog.=) cc_t))
             OR (dp.classid OPERATOR(pg_catalog.=) 'pg_catalog.pg_rewrite'::pg_catalog.regclass AND dp.objid OPERATOR(pg_catalog.=) ANY (SELECT w.oid FROM pg_catalog.pg_rewrite w WHERE w.ev_class OPERATOR(pg_catalog.=) cc_t)))
        UNION SELECT dk.refobjid FROM pg_catalog.pg_attribute a JOIN pg_catalog.pg_constraint k ON k.contypid OPERATOR(pg_catalog.=) a.atttypid
          JOIN pg_catalog.pg_depend dk ON dk.classid OPERATOR(pg_catalog.=) 'pg_catalog.pg_constraint'::pg_catalog.regclass AND dk.objid OPERATOR(pg_catalog.=) k.oid
           AND dk.refclassid OPERATOR(pg_catalog.=) 'pg_catalog.pg_proc'::pg_catalog.regclass
         WHERE a.attrelid OPERATOR(pg_catalog.=) cc_t AND a.attnum OPERATOR(pg_catalog.>) 0 AND NOT a.attisdropped) x(f)) f)
      )::pg_catalog.text) FROM (SELECT c.oid cc_t) cc_x) v
        FROM pg_catalog.pg_class c WHERE c.relkind OPERATOR(pg_catalog.=) ANY (ARRAY['r', 'p', 'v', 'm', 'f', 'S']::pg_catalog."char"[]) AND c.relnamespace OPERATOR(pg_catalog.=) ANY (SELECT n.oid FROM pg_catalog.pg_namespace n
         WHERE n.nspname OPERATOR(pg_catalog.=) 'public' OR (n.nspowner OPERATOR(pg_catalog.=) (SELECT r.oid FROM pg_catalog.pg_roles r WHERE r.rolname OPERATOR(pg_catalog.=) 'postgres')
           AND n.nspname OPERATOR(pg_catalog.<>) ALL (ARRAY['pg_catalog', 'information_schema', 'pg_toast']::pg_catalog.name[]) AND n.nspname::pg_catalog.text OPERATOR(pg_catalog.!~) '^pg_'))
      UNION ALL
      SELECT 'fn:' OPERATOR(pg_catalog.||) p.oid::pg_catalog.regprocedure::pg_catalog.text, pg_catalog.jsonb_build_object(
        'dueño', (SELECT cc_r.rolname::pg_catalog.text FROM pg_catalog.pg_roles cc_r WHERE cc_r.oid OPERATOR(pg_catalog.=) p.proowner),
        'dueño_rol', (SELECT pg_catalog.jsonb_build_object('super', r.rolsuper, 'bypassrls', r.rolbypassrls, 'login', r.rolcanlogin, 'inherit', r.rolinherit,
          'createrole', r.rolcreaterole, 'createdb', r.rolcreatedb, 'replication', r.rolreplication,
          'config', (SELECT pg_catalog.jsonb_agg(z.z ORDER BY z.z COLLATE pg_catalog."C") FROM pg_catalog.unnest(r.rolconfig) z(z)),
          'miembro_de', (WITH RECURSIVE cc_up(oid) AS (SELECT r.oid UNION SELECT m.roleid FROM pg_catalog.pg_auth_members m JOIN cc_up ON m.member OPERATOR(pg_catalog.=) cc_up.oid)
            SELECT pg_catalog.jsonb_agg(pg_catalog.jsonb_build_array((SELECT cc_r.rolname::pg_catalog.text FROM pg_catalog.pg_roles cc_r WHERE cc_r.oid OPERATOR(pg_catalog.=) m.member), (SELECT cc_r.rolname::pg_catalog.text FROM pg_catalog.pg_roles cc_r WHERE cc_r.oid OPERATOR(pg_catalog.=) m.roleid),
                     m.admin_option, m.inherit_option, m.set_option, (SELECT u.rolsuper OR u.rolbypassrls FROM pg_catalog.pg_roles u WHERE u.oid OPERATOR(pg_catalog.=) m.roleid))
                     ORDER BY (SELECT cc_r.rolname::pg_catalog.text FROM pg_catalog.pg_roles cc_r WHERE cc_r.oid OPERATOR(pg_catalog.=) m.member) COLLATE pg_catalog."C", (SELECT cc_r.rolname::pg_catalog.text FROM pg_catalog.pg_roles cc_r WHERE cc_r.oid OPERATOR(pg_catalog.=) m.roleid) COLLATE pg_catalog."C")
              FROM pg_catalog.pg_auth_members m WHERE m.member OPERATOR(pg_catalog.=) ANY (SELECT cc_up.oid FROM cc_up)))
        FROM pg_catalog.pg_roles r WHERE r.oid OPERATOR(pg_catalog.=) p.proowner),
        'acl', pg_catalog.to_jsonb(p.proacl::pg_catalog.text[]),
        'ret', p.prorettype::pg_catalog.regtype::pg_catalog.text,
        'setof', p.proretset,
        'args', (SELECT pg_catalog.jsonb_agg(t.t::pg_catalog.regtype::pg_catalog.text ORDER BY t.o) FROM pg_catalog.unnest(p.proargtypes::pg_catalog.oid[]) WITH ORDINALITY t(t, o)),
        'todos', (SELECT pg_catalog.jsonb_agg(t.t::pg_catalog.regtype::pg_catalog.text ORDER BY t.o) FROM pg_catalog.unnest(p.proallargtypes) WITH ORDINALITY t(t, o)),
        'modos', pg_catalog.to_jsonb(p.proargmodes::pg_catalog.text[]),
        'nombres', pg_catalog.to_jsonb(p.proargnames),
        'ndefaults', p.pronargdefaults,
        'defaults', pg_catalog.md5(pg_catalog.pg_get_expr(p.proargdefaults, 0::pg_catalog.oid)),
        'variadic', p.provariadic::pg_catalog.regtype::pg_catalog.text,
        'config', (SELECT pg_catalog.jsonb_agg(c.c ORDER BY c.c COLLATE pg_catalog."C") FROM pg_catalog.unnest(p.proconfig) c(c)),
        'vol', p.provolatile::pg_catalog.text,
        'strict', p.proisstrict,
        'definer', p.prosecdef,
        'leakproof', p.proleakproof,
        'par', p.proparallel::pg_catalog.text,
        'cost', p.procost,
        'rows', p.prorows,
        'kind', p.prokind::pg_catalog.text,
        'lang', l.lanname::pg_catalog.text,
        'soporte', p.prosupport::pg_catalog.text,
        'bin', p.probin,
        'cuerpo', pg_catalog.md5(p.prosrc),
        'sqlbody', pg_catalog.md5(pg_catalog.pg_get_function_sqlbody(p.oid)),
        'trf', (SELECT pg_catalog.jsonb_agg(t.t::pg_catalog.regtype::pg_catalog.text ORDER BY t.o) FROM pg_catalog.unnest(p.protrftypes) WITH ORDINALITY t(t, o)),
        'rettipo', (SELECT pg_catalog.jsonb_agg(pg_catalog.jsonb_build_array(a.attname::pg_catalog.text, pg_catalog.format_type(a.atttypid, a.atttypmod)) ORDER BY a.attnum)
          FROM pg_catalog.pg_type y JOIN pg_catalog.pg_attribute a ON a.attrelid OPERATOR(pg_catalog.=) y.typrelid
         WHERE y.oid OPERATOR(pg_catalog.=) p.prorettype AND a.attnum OPERATOR(pg_catalog.>) 0 AND NOT a.attisdropped),
        'homonimos', (SELECT pg_catalog.jsonb_agg(o.oid::pg_catalog.regprocedure::pg_catalog.text ORDER BY o.oid::pg_catalog.regprocedure::pg_catalog.text COLLATE pg_catalog."C")
          FROM pg_catalog.pg_proc o WHERE o.proname OPERATOR(pg_catalog.=) p.proname AND o.pronamespace OPERATOR(pg_catalog.=) p.pronamespace),
        'fila', ((pg_catalog.to_jsonb(p) OPERATOR(pg_catalog.-) (SELECT pg_catalog.array_agg(a.attname::pg_catalog.text) FROM pg_catalog.pg_attribute a
         WHERE a.attrelid OPERATOR(pg_catalog.=) 'pg_catalog.pg_proc'::pg_catalog.regclass AND a.attnum OPERATOR(pg_catalog.>) 0
           AND (pg_catalog.format_type(a.atttypid, NULL) OPERATOR(pg_catalog.=) ANY (ARRAY['oid', 'oid[]', 'regproc', 'regproc[]', 'regprocedure', 'regclass', 'regtype', 'regtype[]', 'regnamespace', 'regrole', 'regcollation',
                   'regoperator', 'regconfig', 'regdictionary', 'oidvector', 'int2vector', 'pg_node_tree', 'xid', 'xid8', 'pg_lsn']::pg_catalog.text[]) OR a.atttypid OPERATOR(pg_catalog.=) 'pg_catalog.timestamptz'::pg_catalog.regtype OR a.attname OPERATOR(pg_catalog.=) ANY (ARRAY['prosrc', 'proname']::pg_catalog.name[]))))
       OPERATOR(pg_catalog.||) COALESCE((SELECT pg_catalog.jsonb_object_agg(a.attname::pg_catalog.text,
           pg_catalog.to_jsonb(pg_catalog.timezone('UTC'::pg_catalog.text, (pg_catalog.to_jsonb(p) OPERATOR(pg_catalog.->>) a.attname::pg_catalog.text)::pg_catalog.timestamptz)))
         FROM pg_catalog.pg_attribute a WHERE a.attrelid OPERATOR(pg_catalog.=) 'pg_catalog.pg_proc'::pg_catalog.regclass AND a.attnum OPERATOR(pg_catalog.>) 0
           AND a.atttypid OPERATOR(pg_catalog.=) 'pg_catalog.timestamptz'::pg_catalog.regtype AND NOT (false OR a.attname OPERATOR(pg_catalog.=) ANY (ARRAY['prosrc', 'proname']::pg_catalog.name[]))), '{}'::pg_catalog.jsonb)))::pg_catalog.text
        FROM pg_catalog.pg_proc p JOIN pg_catalog.pg_language l ON l.oid OPERATOR(pg_catalog.=) p.prolang WHERE p.pronamespace OPERATOR(pg_catalog.=) ANY (SELECT n.oid FROM pg_catalog.pg_namespace n
         WHERE n.nspname OPERATOR(pg_catalog.=) 'public' OR (n.nspowner OPERATOR(pg_catalog.=) (SELECT r.oid FROM pg_catalog.pg_roles r WHERE r.rolname OPERATOR(pg_catalog.=) 'postgres')
           AND n.nspname OPERATOR(pg_catalog.<>) ALL (ARRAY['pg_catalog', 'information_schema', 'pg_toast']::pg_catalog.name[]) AND n.nspname::pg_catalog.text OPERATOR(pg_catalog.!~) '^pg_'))
      UNION ALL
      SELECT 'tipo:' OPERATOR(pg_catalog.||) y.oid::pg_catalog.regtype::pg_catalog.text, pg_catalog.jsonb_build_object('tipo', y.typtype::pg_catalog.text,
               'dueño', (SELECT cc_r.rolname::pg_catalog.text FROM pg_catalog.pg_roles cc_r WHERE cc_r.oid OPERATOR(pg_catalog.=) y.typowner), 'acl', pg_catalog.to_jsonb(y.typacl::pg_catalog.text[]), 'base', CASE WHEN y.typbasetype OPERATOR(pg_catalog.<>) 0::pg_catalog.oid THEN pg_catalog.format_type(y.typbasetype, y.typtypmod) END,
               'notnull', y.typnotnull, 'default', pg_catalog.md5(y.typdefault), 'colacion', CASE WHEN y.typcollation OPERATOR(pg_catalog.<>) 0::pg_catalog.oid THEN y.typcollation::pg_catalog.regcollation::pg_catalog.text END,
               'checks', (SELECT pg_catalog.jsonb_object_agg(k.conname::pg_catalog.text, pg_catalog.jsonb_build_object('def', pg_catalog.md5(pg_catalog.pg_get_constraintdef(k.oid)), 'validada', k.convalidated))
                 FROM pg_catalog.pg_constraint k WHERE k.contypid OPERATOR(pg_catalog.=) y.oid),
               'enum', (SELECT pg_catalog.jsonb_agg(e.enumlabel::pg_catalog.text ORDER BY e.enumsortorder) FROM pg_catalog.pg_enum e WHERE e.enumtypid OPERATOR(pg_catalog.=) y.oid),
               'campos', (SELECT pg_catalog.jsonb_agg(pg_catalog.jsonb_build_array(a.attname::pg_catalog.text, pg_catalog.format_type(a.atttypid, a.atttypmod),
                   CASE WHEN a.attcollation OPERATOR(pg_catalog.<>) 0::pg_catalog.oid THEN a.attcollation::pg_catalog.regcollation::pg_catalog.text END) ORDER BY a.attnum)
                 FROM pg_catalog.pg_attribute a WHERE a.attrelid OPERATOR(pg_catalog.=) y.typrelid AND a.attnum OPERATOR(pg_catalog.>) 0 AND NOT a.attisdropped),
               'rango', (SELECT pg_catalog.jsonb_build_array(CASE WHEN r.rngsubtype OPERATOR(pg_catalog.=) 0::pg_catalog.oid THEN NULL ELSE r.rngsubtype::pg_catalog.regtype::pg_catalog.text END, (SELECT o.opcname::pg_catalog.text FROM pg_catalog.pg_opclass o WHERE o.oid OPERATOR(pg_catalog.=) r.rngsubopc),
                   CASE WHEN r.rngcanonical::pg_catalog.oid OPERATOR(pg_catalog.=) 0::pg_catalog.oid THEN NULL ELSE r.rngcanonical::pg_catalog.oid::pg_catalog.regprocedure::pg_catalog.text END, CASE WHEN r.rngsubdiff::pg_catalog.oid OPERATOR(pg_catalog.=) 0::pg_catalog.oid THEN NULL ELSE r.rngsubdiff::pg_catalog.oid::pg_catalog.regprocedure::pg_catalog.text END, CASE WHEN r.rngcollation OPERATOR(pg_catalog.<>) 0::pg_catalog.oid THEN r.rngcollation::pg_catalog.regcollation::pg_catalog.text END,
                   CASE WHEN r.rngmultitypid OPERATOR(pg_catalog.=) 0::pg_catalog.oid THEN NULL ELSE r.rngmultitypid::pg_catalog.regtype::pg_catalog.text END) FROM pg_catalog.pg_range r WHERE r.rngtypid OPERATOR(pg_catalog.=) y.oid),
               'es', pg_catalog.jsonb_build_array(CASE WHEN y.typinput::pg_catalog.oid OPERATOR(pg_catalog.=) 0::pg_catalog.oid THEN NULL ELSE y.typinput::pg_catalog.oid::pg_catalog.regprocedure::pg_catalog.text END, CASE WHEN y.typoutput::pg_catalog.oid OPERATOR(pg_catalog.=) 0::pg_catalog.oid THEN NULL ELSE y.typoutput::pg_catalog.oid::pg_catalog.regprocedure::pg_catalog.text END, CASE WHEN y.typreceive::pg_catalog.oid OPERATOR(pg_catalog.=) 0::pg_catalog.oid THEN NULL ELSE y.typreceive::pg_catalog.oid::pg_catalog.regprocedure::pg_catalog.text END, CASE WHEN y.typsend::pg_catalog.oid OPERATOR(pg_catalog.=) 0::pg_catalog.oid THEN NULL ELSE y.typsend::pg_catalog.oid::pg_catalog.regprocedure::pg_catalog.text END, CASE WHEN y.typmodin::pg_catalog.oid OPERATOR(pg_catalog.=) 0::pg_catalog.oid THEN NULL ELSE y.typmodin::pg_catalog.oid::pg_catalog.regprocedure::pg_catalog.text END, CASE WHEN y.typmodout::pg_catalog.oid OPERATOR(pg_catalog.=) 0::pg_catalog.oid THEN NULL ELSE y.typmodout::pg_catalog.oid::pg_catalog.regprocedure::pg_catalog.text END,
                   CASE WHEN y.typanalyze::pg_catalog.oid OPERATOR(pg_catalog.=) 0::pg_catalog.oid THEN NULL ELSE y.typanalyze::pg_catalog.oid::pg_catalog.regprocedure::pg_catalog.text END, CASE WHEN y.typsubscript::pg_catalog.oid OPERATOR(pg_catalog.=) 0::pg_catalog.oid THEN NULL ELSE y.typsubscript::pg_catalog.oid::pg_catalog.regprocedure::pg_catalog.text END),
               'elem', CASE WHEN y.typelem OPERATOR(pg_catalog.=) 0::pg_catalog.oid THEN NULL ELSE y.typelem::pg_catalog.regtype::pg_catalog.text END, 'array', CASE WHEN y.typarray OPERATOR(pg_catalog.=) 0::pg_catalog.oid THEN NULL ELSE y.typarray::pg_catalog.regtype::pg_catalog.text END, 'fila', ((pg_catalog.to_jsonb(y) OPERATOR(pg_catalog.-) (SELECT pg_catalog.array_agg(a.attname::pg_catalog.text) FROM pg_catalog.pg_attribute a
         WHERE a.attrelid OPERATOR(pg_catalog.=) 'pg_catalog.pg_type'::pg_catalog.regclass AND a.attnum OPERATOR(pg_catalog.>) 0
           AND (pg_catalog.format_type(a.atttypid, NULL) OPERATOR(pg_catalog.=) ANY (ARRAY['oid', 'oid[]', 'regproc', 'regproc[]', 'regprocedure', 'regclass', 'regtype', 'regtype[]', 'regnamespace', 'regrole', 'regcollation',
                   'regoperator', 'regconfig', 'regdictionary', 'oidvector', 'int2vector', 'pg_node_tree', 'xid', 'xid8', 'pg_lsn']::pg_catalog.text[]) OR a.atttypid OPERATOR(pg_catalog.=) 'pg_catalog.timestamptz'::pg_catalog.regtype OR a.attname OPERATOR(pg_catalog.=) ANY (ARRAY['typname']::pg_catalog.name[]))))
       OPERATOR(pg_catalog.||) COALESCE((SELECT pg_catalog.jsonb_object_agg(a.attname::pg_catalog.text,
           pg_catalog.to_jsonb(pg_catalog.timezone('UTC'::pg_catalog.text, (pg_catalog.to_jsonb(y) OPERATOR(pg_catalog.->>) a.attname::pg_catalog.text)::pg_catalog.timestamptz)))
         FROM pg_catalog.pg_attribute a WHERE a.attrelid OPERATOR(pg_catalog.=) 'pg_catalog.pg_type'::pg_catalog.regclass AND a.attnum OPERATOR(pg_catalog.>) 0
           AND a.atttypid OPERATOR(pg_catalog.=) 'pg_catalog.timestamptz'::pg_catalog.regtype AND NOT (false OR a.attname OPERATOR(pg_catalog.=) ANY (ARRAY['typname']::pg_catalog.name[]))), '{}'::pg_catalog.jsonb)))::pg_catalog.text
        FROM pg_catalog.pg_type y WHERE y.typnamespace OPERATOR(pg_catalog.=) ANY (SELECT n.oid FROM pg_catalog.pg_namespace n
         WHERE n.nspname OPERATOR(pg_catalog.=) 'public' OR (n.nspowner OPERATOR(pg_catalog.=) (SELECT r.oid FROM pg_catalog.pg_roles r WHERE r.rolname OPERATOR(pg_catalog.=) 'postgres')
           AND n.nspname OPERATOR(pg_catalog.<>) ALL (ARRAY['pg_catalog', 'information_schema', 'pg_toast']::pg_catalog.name[]) AND n.nspname::pg_catalog.text OPERATOR(pg_catalog.!~) '^pg_'))
         AND NOT (y.typtype OPERATOR(pg_catalog.=) 'c' AND (SELECT c.relkind FROM pg_catalog.pg_class c WHERE c.oid OPERATOR(pg_catalog.=) y.typrelid) OPERATOR(pg_catalog.<>) 'c')
         AND NOT (y.typelem OPERATOR(pg_catalog.<>) 0::pg_catalog.oid AND y.typsubscript OPERATOR(pg_catalog.=) 'pg_catalog.array_subscript_handler'::pg_catalog.regproc)
      UNION ALL
      SELECT 'op:' OPERATOR(pg_catalog.||) o.oid::pg_catalog.regoperator::pg_catalog.text, pg_catalog.jsonb_build_object('dueño', (SELECT cc_r.rolname::pg_catalog.text FROM pg_catalog.pg_roles cc_r WHERE cc_r.oid OPERATOR(pg_catalog.=) o.oprowner), 'tipo', o.oprkind::pg_catalog.text,
               'funcion', CASE WHEN o.oprcode::pg_catalog.oid OPERATOR(pg_catalog.=) 0::pg_catalog.oid THEN NULL ELSE o.oprcode::pg_catalog.oid::pg_catalog.regprocedure::pg_catalog.text END, 'restr', CASE WHEN o.oprrest::pg_catalog.oid OPERATOR(pg_catalog.=) 0::pg_catalog.oid THEN NULL ELSE o.oprrest::pg_catalog.oid::pg_catalog.regprocedure::pg_catalog.text END, 'union', CASE WHEN o.oprjoin::pg_catalog.oid OPERATOR(pg_catalog.=) 0::pg_catalog.oid THEN NULL ELSE o.oprjoin::pg_catalog.oid::pg_catalog.regprocedure::pg_catalog.text END, 'res', CASE WHEN o.oprresult OPERATOR(pg_catalog.=) 0::pg_catalog.oid THEN NULL ELSE o.oprresult::pg_catalog.regtype::pg_catalog.text END,
               'conm', CASE WHEN o.oprcom OPERATOR(pg_catalog.<>) 0::pg_catalog.oid THEN o.oprcom::pg_catalog.regoperator::pg_catalog.text END,
               'neg', CASE WHEN o.oprnegate OPERATOR(pg_catalog.<>) 0::pg_catalog.oid THEN o.oprnegate::pg_catalog.regoperator::pg_catalog.text END,
               'hash', o.oprcanhash, 'merge', o.oprcanmerge, 'fila', ((pg_catalog.to_jsonb(o) OPERATOR(pg_catalog.-) (SELECT pg_catalog.array_agg(a.attname::pg_catalog.text) FROM pg_catalog.pg_attribute a
         WHERE a.attrelid OPERATOR(pg_catalog.=) 'pg_catalog.pg_operator'::pg_catalog.regclass AND a.attnum OPERATOR(pg_catalog.>) 0
           AND (pg_catalog.format_type(a.atttypid, NULL) OPERATOR(pg_catalog.=) ANY (ARRAY['oid', 'oid[]', 'regproc', 'regproc[]', 'regprocedure', 'regclass', 'regtype', 'regtype[]', 'regnamespace', 'regrole', 'regcollation',
                   'regoperator', 'regconfig', 'regdictionary', 'oidvector', 'int2vector', 'pg_node_tree', 'xid', 'xid8', 'pg_lsn']::pg_catalog.text[]) OR a.atttypid OPERATOR(pg_catalog.=) 'pg_catalog.timestamptz'::pg_catalog.regtype OR a.attname OPERATOR(pg_catalog.=) ANY (ARRAY['oprname']::pg_catalog.name[]))))
       OPERATOR(pg_catalog.||) COALESCE((SELECT pg_catalog.jsonb_object_agg(a.attname::pg_catalog.text,
           pg_catalog.to_jsonb(pg_catalog.timezone('UTC'::pg_catalog.text, (pg_catalog.to_jsonb(o) OPERATOR(pg_catalog.->>) a.attname::pg_catalog.text)::pg_catalog.timestamptz)))
         FROM pg_catalog.pg_attribute a WHERE a.attrelid OPERATOR(pg_catalog.=) 'pg_catalog.pg_operator'::pg_catalog.regclass AND a.attnum OPERATOR(pg_catalog.>) 0
           AND a.atttypid OPERATOR(pg_catalog.=) 'pg_catalog.timestamptz'::pg_catalog.regtype AND NOT (false OR a.attname OPERATOR(pg_catalog.=) ANY (ARRAY['oprname']::pg_catalog.name[]))), '{}'::pg_catalog.jsonb)))::pg_catalog.text
        FROM pg_catalog.pg_operator o WHERE o.oprnamespace OPERATOR(pg_catalog.=) ANY (SELECT n.oid FROM pg_catalog.pg_namespace n
         WHERE n.nspname OPERATOR(pg_catalog.=) 'public' OR (n.nspowner OPERATOR(pg_catalog.=) (SELECT r.oid FROM pg_catalog.pg_roles r WHERE r.rolname OPERATOR(pg_catalog.=) 'postgres')
           AND n.nspname OPERATOR(pg_catalog.<>) ALL (ARRAY['pg_catalog', 'information_schema', 'pg_toast']::pg_catalog.name[]) AND n.nspname::pg_catalog.text OPERATOR(pg_catalog.!~) '^pg_'))
      UNION ALL
      SELECT 'opf:' OPERATOR(pg_catalog.||) m.amname::pg_catalog.text OPERATOR(pg_catalog.||) ':' OPERATOR(pg_catalog.||) f.opfnamespace::pg_catalog.regnamespace::pg_catalog.text OPERATOR(pg_catalog.||) '.' OPERATOR(pg_catalog.||) f.opfname::pg_catalog.text,
             pg_catalog.jsonb_build_object('dueño', (SELECT cc_r.rolname::pg_catalog.text FROM pg_catalog.pg_roles cc_r WHERE cc_r.oid OPERATOR(pg_catalog.=) f.opfowner), 'fila', ((pg_catalog.to_jsonb(f) OPERATOR(pg_catalog.-) (SELECT pg_catalog.array_agg(a.attname::pg_catalog.text) FROM pg_catalog.pg_attribute a
         WHERE a.attrelid OPERATOR(pg_catalog.=) 'pg_catalog.pg_opfamily'::pg_catalog.regclass AND a.attnum OPERATOR(pg_catalog.>) 0
           AND (pg_catalog.format_type(a.atttypid, NULL) OPERATOR(pg_catalog.=) ANY (ARRAY['oid', 'oid[]', 'regproc', 'regproc[]', 'regprocedure', 'regclass', 'regtype', 'regtype[]', 'regnamespace', 'regrole', 'regcollation',
                   'regoperator', 'regconfig', 'regdictionary', 'oidvector', 'int2vector', 'pg_node_tree', 'xid', 'xid8', 'pg_lsn']::pg_catalog.text[]) OR a.atttypid OPERATOR(pg_catalog.=) 'pg_catalog.timestamptz'::pg_catalog.regtype OR a.attname OPERATOR(pg_catalog.=) ANY (ARRAY['opfname']::pg_catalog.name[]))))
       OPERATOR(pg_catalog.||) COALESCE((SELECT pg_catalog.jsonb_object_agg(a.attname::pg_catalog.text,
           pg_catalog.to_jsonb(pg_catalog.timezone('UTC'::pg_catalog.text, (pg_catalog.to_jsonb(f) OPERATOR(pg_catalog.->>) a.attname::pg_catalog.text)::pg_catalog.timestamptz)))
         FROM pg_catalog.pg_attribute a WHERE a.attrelid OPERATOR(pg_catalog.=) 'pg_catalog.pg_opfamily'::pg_catalog.regclass AND a.attnum OPERATOR(pg_catalog.>) 0
           AND a.atttypid OPERATOR(pg_catalog.=) 'pg_catalog.timestamptz'::pg_catalog.regtype AND NOT (false OR a.attname OPERATOR(pg_catalog.=) ANY (ARRAY['opfname']::pg_catalog.name[]))), '{}'::pg_catalog.jsonb)),
               'filas_clases', (SELECT pg_catalog.jsonb_agg(((pg_catalog.to_jsonb(c) OPERATOR(pg_catalog.-) (SELECT pg_catalog.array_agg(a.attname::pg_catalog.text) FROM pg_catalog.pg_attribute a
         WHERE a.attrelid OPERATOR(pg_catalog.=) 'pg_catalog.pg_opclass'::pg_catalog.regclass AND a.attnum OPERATOR(pg_catalog.>) 0
           AND (pg_catalog.format_type(a.atttypid, NULL) OPERATOR(pg_catalog.=) ANY (ARRAY['oid', 'oid[]', 'regproc', 'regproc[]', 'regprocedure', 'regclass', 'regtype', 'regtype[]', 'regnamespace', 'regrole', 'regcollation',
                   'regoperator', 'regconfig', 'regdictionary', 'oidvector', 'int2vector', 'pg_node_tree', 'xid', 'xid8', 'pg_lsn']::pg_catalog.text[]) OR a.atttypid OPERATOR(pg_catalog.=) 'pg_catalog.timestamptz'::pg_catalog.regtype)))
       OPERATOR(pg_catalog.||) COALESCE((SELECT pg_catalog.jsonb_object_agg(a.attname::pg_catalog.text,
           pg_catalog.to_jsonb(pg_catalog.timezone('UTC'::pg_catalog.text, (pg_catalog.to_jsonb(c) OPERATOR(pg_catalog.->>) a.attname::pg_catalog.text)::pg_catalog.timestamptz)))
         FROM pg_catalog.pg_attribute a WHERE a.attrelid OPERATOR(pg_catalog.=) 'pg_catalog.pg_opclass'::pg_catalog.regclass AND a.attnum OPERATOR(pg_catalog.>) 0
           AND a.atttypid OPERATOR(pg_catalog.=) 'pg_catalog.timestamptz'::pg_catalog.regtype AND NOT (false)), '{}'::pg_catalog.jsonb)) ORDER BY c.opcname::pg_catalog.text COLLATE pg_catalog."C") FROM pg_catalog.pg_opclass c WHERE c.opcfamily OPERATOR(pg_catalog.=) f.oid),
               'filas_ops', (SELECT pg_catalog.jsonb_agg(((pg_catalog.to_jsonb(a) OPERATOR(pg_catalog.-) (SELECT pg_catalog.array_agg(a.attname::pg_catalog.text) FROM pg_catalog.pg_attribute a
         WHERE a.attrelid OPERATOR(pg_catalog.=) 'pg_catalog.pg_amop'::pg_catalog.regclass AND a.attnum OPERATOR(pg_catalog.>) 0
           AND (pg_catalog.format_type(a.atttypid, NULL) OPERATOR(pg_catalog.=) ANY (ARRAY['oid', 'oid[]', 'regproc', 'regproc[]', 'regprocedure', 'regclass', 'regtype', 'regtype[]', 'regnamespace', 'regrole', 'regcollation',
                   'regoperator', 'regconfig', 'regdictionary', 'oidvector', 'int2vector', 'pg_node_tree', 'xid', 'xid8', 'pg_lsn']::pg_catalog.text[]) OR a.atttypid OPERATOR(pg_catalog.=) 'pg_catalog.timestamptz'::pg_catalog.regtype)))
       OPERATOR(pg_catalog.||) COALESCE((SELECT pg_catalog.jsonb_object_agg(a.attname::pg_catalog.text,
           pg_catalog.to_jsonb(pg_catalog.timezone('UTC'::pg_catalog.text, (pg_catalog.to_jsonb(a) OPERATOR(pg_catalog.->>) a.attname::pg_catalog.text)::pg_catalog.timestamptz)))
         FROM pg_catalog.pg_attribute a WHERE a.attrelid OPERATOR(pg_catalog.=) 'pg_catalog.pg_amop'::pg_catalog.regclass AND a.attnum OPERATOR(pg_catalog.>) 0
           AND a.atttypid OPERATOR(pg_catalog.=) 'pg_catalog.timestamptz'::pg_catalog.regtype AND NOT (false)), '{}'::pg_catalog.jsonb)) ORDER BY a.amopstrategy, CASE WHEN a.amoplefttype OPERATOR(pg_catalog.=) 0::pg_catalog.oid THEN NULL ELSE a.amoplefttype::pg_catalog.regtype::pg_catalog.text END COLLATE pg_catalog."C", CASE WHEN a.amoprighttype OPERATOR(pg_catalog.=) 0::pg_catalog.oid THEN NULL ELSE a.amoprighttype::pg_catalog.regtype::pg_catalog.text END COLLATE pg_catalog."C") FROM pg_catalog.pg_amop a WHERE a.amopfamily OPERATOR(pg_catalog.=) f.oid),
               'filas_procs', (SELECT pg_catalog.jsonb_agg(((pg_catalog.to_jsonb(a) OPERATOR(pg_catalog.-) (SELECT pg_catalog.array_agg(a.attname::pg_catalog.text) FROM pg_catalog.pg_attribute a
         WHERE a.attrelid OPERATOR(pg_catalog.=) 'pg_catalog.pg_amproc'::pg_catalog.regclass AND a.attnum OPERATOR(pg_catalog.>) 0
           AND (pg_catalog.format_type(a.atttypid, NULL) OPERATOR(pg_catalog.=) ANY (ARRAY['oid', 'oid[]', 'regproc', 'regproc[]', 'regprocedure', 'regclass', 'regtype', 'regtype[]', 'regnamespace', 'regrole', 'regcollation',
                   'regoperator', 'regconfig', 'regdictionary', 'oidvector', 'int2vector', 'pg_node_tree', 'xid', 'xid8', 'pg_lsn']::pg_catalog.text[]) OR a.atttypid OPERATOR(pg_catalog.=) 'pg_catalog.timestamptz'::pg_catalog.regtype)))
       OPERATOR(pg_catalog.||) COALESCE((SELECT pg_catalog.jsonb_object_agg(a.attname::pg_catalog.text,
           pg_catalog.to_jsonb(pg_catalog.timezone('UTC'::pg_catalog.text, (pg_catalog.to_jsonb(a) OPERATOR(pg_catalog.->>) a.attname::pg_catalog.text)::pg_catalog.timestamptz)))
         FROM pg_catalog.pg_attribute a WHERE a.attrelid OPERATOR(pg_catalog.=) 'pg_catalog.pg_amproc'::pg_catalog.regclass AND a.attnum OPERATOR(pg_catalog.>) 0
           AND a.atttypid OPERATOR(pg_catalog.=) 'pg_catalog.timestamptz'::pg_catalog.regtype AND NOT (false)), '{}'::pg_catalog.jsonb)) ORDER BY a.amprocnum, CASE WHEN a.amproclefttype OPERATOR(pg_catalog.=) 0::pg_catalog.oid THEN NULL ELSE a.amproclefttype::pg_catalog.regtype::pg_catalog.text END COLLATE pg_catalog."C", CASE WHEN a.amprocrighttype OPERATOR(pg_catalog.=) 0::pg_catalog.oid THEN NULL ELSE a.amprocrighttype::pg_catalog.regtype::pg_catalog.text END COLLATE pg_catalog."C") FROM pg_catalog.pg_amproc a WHERE a.amprocfamily OPERATOR(pg_catalog.=) f.oid),
               'clases', (SELECT pg_catalog.jsonb_agg(pg_catalog.jsonb_build_array(c.opcname::pg_catalog.text, CASE WHEN c.opcintype OPERATOR(pg_catalog.=) 0::pg_catalog.oid THEN NULL ELSE c.opcintype::pg_catalog.regtype::pg_catalog.text END, c.opcdefault, CASE WHEN c.opckeytype OPERATOR(pg_catalog.=) 0::pg_catalog.oid THEN NULL ELSE c.opckeytype::pg_catalog.regtype::pg_catalog.text END, (SELECT cc_r.rolname::pg_catalog.text FROM pg_catalog.pg_roles cc_r WHERE cc_r.oid OPERATOR(pg_catalog.=) c.opcowner))
                   ORDER BY c.opcname::pg_catalog.text COLLATE pg_catalog."C") FROM pg_catalog.pg_opclass c WHERE c.opcfamily OPERATOR(pg_catalog.=) f.oid),
               'ops', (SELECT pg_catalog.jsonb_agg(pg_catalog.jsonb_build_array(a.amopstrategy, a.amopopr::pg_catalog.regoperator::pg_catalog.text, CASE WHEN a.amoplefttype OPERATOR(pg_catalog.=) 0::pg_catalog.oid THEN NULL ELSE a.amoplefttype::pg_catalog.regtype::pg_catalog.text END, CASE WHEN a.amoprighttype OPERATOR(pg_catalog.=) 0::pg_catalog.oid THEN NULL ELSE a.amoprighttype::pg_catalog.regtype::pg_catalog.text END,
                   a.amoppurpose::pg_catalog.text, (SELECT x.opfname::pg_catalog.text FROM pg_catalog.pg_opfamily x WHERE x.oid OPERATOR(pg_catalog.=) a.amopsortfamily))
                   ORDER BY a.amopstrategy, CASE WHEN a.amoplefttype OPERATOR(pg_catalog.=) 0::pg_catalog.oid THEN NULL ELSE a.amoplefttype::pg_catalog.regtype::pg_catalog.text END COLLATE pg_catalog."C", CASE WHEN a.amoprighttype OPERATOR(pg_catalog.=) 0::pg_catalog.oid THEN NULL ELSE a.amoprighttype::pg_catalog.regtype::pg_catalog.text END COLLATE pg_catalog."C") FROM pg_catalog.pg_amop a WHERE a.amopfamily OPERATOR(pg_catalog.=) f.oid),
               'procs', (SELECT pg_catalog.jsonb_agg(pg_catalog.jsonb_build_array(a.amprocnum, CASE WHEN a.amproc::pg_catalog.oid OPERATOR(pg_catalog.=) 0::pg_catalog.oid THEN NULL ELSE a.amproc::pg_catalog.oid::pg_catalog.regprocedure::pg_catalog.text END, CASE WHEN a.amproclefttype OPERATOR(pg_catalog.=) 0::pg_catalog.oid THEN NULL ELSE a.amproclefttype::pg_catalog.regtype::pg_catalog.text END, CASE WHEN a.amprocrighttype OPERATOR(pg_catalog.=) 0::pg_catalog.oid THEN NULL ELSE a.amprocrighttype::pg_catalog.regtype::pg_catalog.text END)
                   ORDER BY a.amprocnum, CASE WHEN a.amproclefttype OPERATOR(pg_catalog.=) 0::pg_catalog.oid THEN NULL ELSE a.amproclefttype::pg_catalog.regtype::pg_catalog.text END COLLATE pg_catalog."C", CASE WHEN a.amprocrighttype OPERATOR(pg_catalog.=) 0::pg_catalog.oid THEN NULL ELSE a.amprocrighttype::pg_catalog.regtype::pg_catalog.text END COLLATE pg_catalog."C") FROM pg_catalog.pg_amproc a WHERE a.amprocfamily OPERATOR(pg_catalog.=) f.oid))::pg_catalog.text
        FROM pg_catalog.pg_opfamily f JOIN pg_catalog.pg_am m ON m.oid OPERATOR(pg_catalog.=) f.opfmethod WHERE f.opfnamespace OPERATOR(pg_catalog.=) ANY (SELECT n.oid FROM pg_catalog.pg_namespace n
         WHERE n.nspname OPERATOR(pg_catalog.=) 'public' OR (n.nspowner OPERATOR(pg_catalog.=) (SELECT r.oid FROM pg_catalog.pg_roles r WHERE r.rolname OPERATOR(pg_catalog.=) 'postgres')
           AND n.nspname OPERATOR(pg_catalog.<>) ALL (ARRAY['pg_catalog', 'information_schema', 'pg_toast']::pg_catalog.name[]) AND n.nspname::pg_catalog.text OPERATOR(pg_catalog.!~) '^pg_'))
      UNION ALL
      SELECT 'cast:' OPERATOR(pg_catalog.||) k.castsource::pg_catalog.regtype::pg_catalog.text OPERATOR(pg_catalog.||) '->' OPERATOR(pg_catalog.||) k.casttarget::pg_catalog.regtype::pg_catalog.text,
             pg_catalog.jsonb_build_object('funcion', CASE WHEN k.castfunc::pg_catalog.oid OPERATOR(pg_catalog.=) 0::pg_catalog.oid THEN NULL ELSE k.castfunc::pg_catalog.oid::pg_catalog.regprocedure::pg_catalog.text END, 'contexto', k.castcontext::pg_catalog.text, 'metodo', k.castmethod::pg_catalog.text, 'fila', ((pg_catalog.to_jsonb(k) OPERATOR(pg_catalog.-) (SELECT pg_catalog.array_agg(a.attname::pg_catalog.text) FROM pg_catalog.pg_attribute a
         WHERE a.attrelid OPERATOR(pg_catalog.=) 'pg_catalog.pg_cast'::pg_catalog.regclass AND a.attnum OPERATOR(pg_catalog.>) 0
           AND (pg_catalog.format_type(a.atttypid, NULL) OPERATOR(pg_catalog.=) ANY (ARRAY['oid', 'oid[]', 'regproc', 'regproc[]', 'regprocedure', 'regclass', 'regtype', 'regtype[]', 'regnamespace', 'regrole', 'regcollation',
                   'regoperator', 'regconfig', 'regdictionary', 'oidvector', 'int2vector', 'pg_node_tree', 'xid', 'xid8', 'pg_lsn']::pg_catalog.text[]) OR a.atttypid OPERATOR(pg_catalog.=) 'pg_catalog.timestamptz'::pg_catalog.regtype)))
       OPERATOR(pg_catalog.||) COALESCE((SELECT pg_catalog.jsonb_object_agg(a.attname::pg_catalog.text,
           pg_catalog.to_jsonb(pg_catalog.timezone('UTC'::pg_catalog.text, (pg_catalog.to_jsonb(k) OPERATOR(pg_catalog.->>) a.attname::pg_catalog.text)::pg_catalog.timestamptz)))
         FROM pg_catalog.pg_attribute a WHERE a.attrelid OPERATOR(pg_catalog.=) 'pg_catalog.pg_cast'::pg_catalog.regclass AND a.attnum OPERATOR(pg_catalog.>) 0
           AND a.atttypid OPERATOR(pg_catalog.=) 'pg_catalog.timestamptz'::pg_catalog.regtype AND NOT (false)), '{}'::pg_catalog.jsonb)))::pg_catalog.text
        FROM pg_catalog.pg_cast k WHERE k.oid OPERATOR(pg_catalog.>=) 16384::pg_catalog.oid
      UNION ALL
      SELECT 'disp:' OPERATOR(pg_catalog.||) t.tgrelid::pg_catalog.regclass::pg_catalog.text OPERATOR(pg_catalog.||) '.' OPERATOR(pg_catalog.||) t.tgname::pg_catalog.text,
             pg_catalog.jsonb_build_object('def', pg_catalog.md5(pg_catalog.pg_get_triggerdef(t.oid)), 'enabled', t.tgenabled::pg_catalog.text, 'fila', ((pg_catalog.to_jsonb(t) OPERATOR(pg_catalog.-) (SELECT pg_catalog.array_agg(a.attname::pg_catalog.text) FROM pg_catalog.pg_attribute a
         WHERE a.attrelid OPERATOR(pg_catalog.=) 'pg_catalog.pg_trigger'::pg_catalog.regclass AND a.attnum OPERATOR(pg_catalog.>) 0
           AND (pg_catalog.format_type(a.atttypid, NULL) OPERATOR(pg_catalog.=) ANY (ARRAY['oid', 'oid[]', 'regproc', 'regproc[]', 'regprocedure', 'regclass', 'regtype', 'regtype[]', 'regnamespace', 'regrole', 'regcollation',
                   'regoperator', 'regconfig', 'regdictionary', 'oidvector', 'int2vector', 'pg_node_tree', 'xid', 'xid8', 'pg_lsn']::pg_catalog.text[]) OR a.atttypid OPERATOR(pg_catalog.=) 'pg_catalog.timestamptz'::pg_catalog.regtype OR a.attname OPERATOR(pg_catalog.=) ANY (ARRAY['tgname']::pg_catalog.name[]))))
       OPERATOR(pg_catalog.||) COALESCE((SELECT pg_catalog.jsonb_object_agg(a.attname::pg_catalog.text,
           pg_catalog.to_jsonb(pg_catalog.timezone('UTC'::pg_catalog.text, (pg_catalog.to_jsonb(t) OPERATOR(pg_catalog.->>) a.attname::pg_catalog.text)::pg_catalog.timestamptz)))
         FROM pg_catalog.pg_attribute a WHERE a.attrelid OPERATOR(pg_catalog.=) 'pg_catalog.pg_trigger'::pg_catalog.regclass AND a.attnum OPERATOR(pg_catalog.>) 0
           AND a.atttypid OPERATOR(pg_catalog.=) 'pg_catalog.timestamptz'::pg_catalog.regtype AND NOT (false OR a.attname OPERATOR(pg_catalog.=) ANY (ARRAY['tgname']::pg_catalog.name[]))), '{}'::pg_catalog.jsonb)))::pg_catalog.text
        FROM pg_catalog.pg_trigger t JOIN pg_catalog.pg_proc p ON p.oid OPERATOR(pg_catalog.=) t.tgfoid JOIN pg_catalog.pg_class c ON c.oid OPERATOR(pg_catalog.=) t.tgrelid
       WHERE NOT t.tgisinternal AND p.pronamespace OPERATOR(pg_catalog.=) ANY (SELECT n.oid FROM pg_catalog.pg_namespace n
         WHERE n.nspname OPERATOR(pg_catalog.=) 'public' OR (n.nspowner OPERATOR(pg_catalog.=) (SELECT r.oid FROM pg_catalog.pg_roles r WHERE r.rolname OPERATOR(pg_catalog.=) 'postgres')
           AND n.nspname OPERATOR(pg_catalog.<>) ALL (ARRAY['pg_catalog', 'information_schema', 'pg_toast']::pg_catalog.name[]) AND n.nspname::pg_catalog.text OPERATOR(pg_catalog.!~) '^pg_')) AND NOT c.relnamespace OPERATOR(pg_catalog.=) ANY (SELECT n.oid FROM pg_catalog.pg_namespace n
         WHERE n.nspname OPERATOR(pg_catalog.=) 'public' OR (n.nspowner OPERATOR(pg_catalog.=) (SELECT r.oid FROM pg_catalog.pg_roles r WHERE r.rolname OPERATOR(pg_catalog.=) 'postgres')
           AND n.nspname OPERATOR(pg_catalog.<>) ALL (ARRAY['pg_catalog', 'information_schema', 'pg_toast']::pg_catalog.name[]) AND n.nspname::pg_catalog.text OPERATOR(pg_catalog.!~) '^pg_'))
      UNION ALL
      SELECT 'pub:' OPERATOR(pg_catalog.||) b.pubname::pg_catalog.text, pg_catalog.jsonb_build_object('dueño', (SELECT cc_r.rolname::pg_catalog.text FROM pg_catalog.pg_roles cc_r WHERE cc_r.oid OPERATOR(pg_catalog.=) b.pubowner), 'fila', ((pg_catalog.to_jsonb(b) OPERATOR(pg_catalog.-) (SELECT pg_catalog.array_agg(a.attname::pg_catalog.text) FROM pg_catalog.pg_attribute a
         WHERE a.attrelid OPERATOR(pg_catalog.=) 'pg_catalog.pg_publication'::pg_catalog.regclass AND a.attnum OPERATOR(pg_catalog.>) 0
           AND (pg_catalog.format_type(a.atttypid, NULL) OPERATOR(pg_catalog.=) ANY (ARRAY['oid', 'oid[]', 'regproc', 'regproc[]', 'regprocedure', 'regclass', 'regtype', 'regtype[]', 'regnamespace', 'regrole', 'regcollation',
                   'regoperator', 'regconfig', 'regdictionary', 'oidvector', 'int2vector', 'pg_node_tree', 'xid', 'xid8', 'pg_lsn']::pg_catalog.text[]) OR a.atttypid OPERATOR(pg_catalog.=) 'pg_catalog.timestamptz'::pg_catalog.regtype OR a.attname OPERATOR(pg_catalog.=) ANY (ARRAY['pubname']::pg_catalog.name[]))))
       OPERATOR(pg_catalog.||) COALESCE((SELECT pg_catalog.jsonb_object_agg(a.attname::pg_catalog.text,
           pg_catalog.to_jsonb(pg_catalog.timezone('UTC'::pg_catalog.text, (pg_catalog.to_jsonb(b) OPERATOR(pg_catalog.->>) a.attname::pg_catalog.text)::pg_catalog.timestamptz)))
         FROM pg_catalog.pg_attribute a WHERE a.attrelid OPERATOR(pg_catalog.=) 'pg_catalog.pg_publication'::pg_catalog.regclass AND a.attnum OPERATOR(pg_catalog.>) 0
           AND a.atttypid OPERATOR(pg_catalog.=) 'pg_catalog.timestamptz'::pg_catalog.regtype AND NOT (false OR a.attname OPERATOR(pg_catalog.=) ANY (ARRAY['pubname']::pg_catalog.name[]))), '{}'::pg_catalog.jsonb)), 'todas', b.puballtables, 'insert', b.pubinsert,
               'update', b.pubupdate, 'delete', b.pubdelete, 'truncate', b.pubtruncate, 'raiz', b.pubviaroot,
               'tablas', (SELECT pg_catalog.jsonb_agg(pg_catalog.jsonb_build_array(r.prrelid::pg_catalog.regclass::pg_catalog.text, pg_catalog.to_jsonb(r.prattrs::pg_catalog.int2[]),
                   pg_catalog.md5(pg_catalog.pg_get_expr(r.prqual, r.prrelid))) ORDER BY r.prrelid::pg_catalog.regclass::pg_catalog.text COLLATE pg_catalog."C")
                 FROM pg_catalog.pg_publication_rel r WHERE r.prpubid OPERATOR(pg_catalog.=) b.oid),
               'esquemas', (SELECT pg_catalog.jsonb_agg(n.pnnspid::pg_catalog.regnamespace::pg_catalog.text ORDER BY n.pnnspid::pg_catalog.regnamespace::pg_catalog.text COLLATE pg_catalog."C")
                 FROM pg_catalog.pg_publication_namespace n WHERE n.pnpubid OPERATOR(pg_catalog.=) b.oid))::pg_catalog.text
        FROM pg_catalog.pg_publication b
      UNION ALL
      -- revisión adversaria de la v6: los AGREGADOS (su estado y sus funciones), las POLÍTICAS de tablas de otros esquemas
      -- (Storage: lo que un alumno lee en los buckets), la BÚSQUEDA DE TEXTO, las COLACIONES y las CONVERSIONES de la app
      SELECT 'agg:' OPERATOR(pg_catalog.||) g.aggfnoid::pg_catalog.oid::pg_catalog.regprocedure::pg_catalog.text, pg_catalog.jsonb_build_object('tipo', g.aggkind::pg_catalog.text,
               'directos', g.aggnumdirectargs, 'trans', CASE WHEN g.aggtransfn::pg_catalog.oid OPERATOR(pg_catalog.=) 0::pg_catalog.oid THEN NULL ELSE g.aggtransfn::pg_catalog.oid::pg_catalog.regprocedure::pg_catalog.text END, 'final', CASE WHEN g.aggfinalfn::pg_catalog.oid OPERATOR(pg_catalog.=) 0::pg_catalog.oid THEN NULL ELSE g.aggfinalfn::pg_catalog.oid::pg_catalog.regprocedure::pg_catalog.text END, 'combina', CASE WHEN g.aggcombinefn::pg_catalog.oid OPERATOR(pg_catalog.=) 0::pg_catalog.oid THEN NULL ELSE g.aggcombinefn::pg_catalog.oid::pg_catalog.regprocedure::pg_catalog.text END, 'serial', CASE WHEN g.aggserialfn::pg_catalog.oid OPERATOR(pg_catalog.=) 0::pg_catalog.oid THEN NULL ELSE g.aggserialfn::pg_catalog.oid::pg_catalog.regprocedure::pg_catalog.text END,
               'deserial', CASE WHEN g.aggdeserialfn::pg_catalog.oid OPERATOR(pg_catalog.=) 0::pg_catalog.oid THEN NULL ELSE g.aggdeserialfn::pg_catalog.oid::pg_catalog.regprocedure::pg_catalog.text END, 'mtrans', CASE WHEN g.aggmtransfn::pg_catalog.oid OPERATOR(pg_catalog.=) 0::pg_catalog.oid THEN NULL ELSE g.aggmtransfn::pg_catalog.oid::pg_catalog.regprocedure::pg_catalog.text END, 'minv', CASE WHEN g.aggminvtransfn::pg_catalog.oid OPERATOR(pg_catalog.=) 0::pg_catalog.oid THEN NULL ELSE g.aggminvtransfn::pg_catalog.oid::pg_catalog.regprocedure::pg_catalog.text END, 'mfinal', CASE WHEN g.aggmfinalfn::pg_catalog.oid OPERATOR(pg_catalog.=) 0::pg_catalog.oid THEN NULL ELSE g.aggmfinalfn::pg_catalog.oid::pg_catalog.regprocedure::pg_catalog.text END,
               'finalextra', g.aggfinalextra, 'mfinalextra', g.aggmfinalextra, 'finalmod', g.aggfinalmodify::pg_catalog.text, 'mfinalmod', g.aggmfinalmodify::pg_catalog.text,
               'orden', CASE WHEN g.aggsortop OPERATOR(pg_catalog.<>) 0::pg_catalog.oid THEN g.aggsortop::pg_catalog.regoperator::pg_catalog.text END,
               'estado', CASE WHEN g.aggtranstype OPERATOR(pg_catalog.=) 0::pg_catalog.oid THEN NULL ELSE g.aggtranstype::pg_catalog.regtype::pg_catalog.text END, 'mestado', CASE WHEN g.aggmtranstype OPERATOR(pg_catalog.=) 0::pg_catalog.oid THEN NULL ELSE g.aggmtranstype::pg_catalog.regtype::pg_catalog.text END, 'inicial', g.agginitval, 'minicial', g.aggminitval, 'fila', ((pg_catalog.to_jsonb(g) OPERATOR(pg_catalog.-) (SELECT pg_catalog.array_agg(a.attname::pg_catalog.text) FROM pg_catalog.pg_attribute a
         WHERE a.attrelid OPERATOR(pg_catalog.=) 'pg_catalog.pg_aggregate'::pg_catalog.regclass AND a.attnum OPERATOR(pg_catalog.>) 0
           AND (pg_catalog.format_type(a.atttypid, NULL) OPERATOR(pg_catalog.=) ANY (ARRAY['oid', 'oid[]', 'regproc', 'regproc[]', 'regprocedure', 'regclass', 'regtype', 'regtype[]', 'regnamespace', 'regrole', 'regcollation',
                   'regoperator', 'regconfig', 'regdictionary', 'oidvector', 'int2vector', 'pg_node_tree', 'xid', 'xid8', 'pg_lsn']::pg_catalog.text[]) OR a.atttypid OPERATOR(pg_catalog.=) 'pg_catalog.timestamptz'::pg_catalog.regtype)))
       OPERATOR(pg_catalog.||) COALESCE((SELECT pg_catalog.jsonb_object_agg(a.attname::pg_catalog.text,
           pg_catalog.to_jsonb(pg_catalog.timezone('UTC'::pg_catalog.text, (pg_catalog.to_jsonb(g) OPERATOR(pg_catalog.->>) a.attname::pg_catalog.text)::pg_catalog.timestamptz)))
         FROM pg_catalog.pg_attribute a WHERE a.attrelid OPERATOR(pg_catalog.=) 'pg_catalog.pg_aggregate'::pg_catalog.regclass AND a.attnum OPERATOR(pg_catalog.>) 0
           AND a.atttypid OPERATOR(pg_catalog.=) 'pg_catalog.timestamptz'::pg_catalog.regtype AND NOT (false)), '{}'::pg_catalog.jsonb)))::pg_catalog.text
        FROM pg_catalog.pg_aggregate g JOIN pg_catalog.pg_proc p ON p.oid OPERATOR(pg_catalog.=) g.aggfnoid WHERE p.pronamespace OPERATOR(pg_catalog.=) ANY (SELECT n.oid FROM pg_catalog.pg_namespace n
         WHERE n.nspname OPERATOR(pg_catalog.=) 'public' OR (n.nspowner OPERATOR(pg_catalog.=) (SELECT r.oid FROM pg_catalog.pg_roles r WHERE r.rolname OPERATOR(pg_catalog.=) 'postgres')
           AND n.nspname OPERATOR(pg_catalog.<>) ALL (ARRAY['pg_catalog', 'information_schema', 'pg_toast']::pg_catalog.name[]) AND n.nspname::pg_catalog.text OPERATOR(pg_catalog.!~) '^pg_'))
      UNION ALL
      SELECT 'pol:' OPERATOR(pg_catalog.||) o.polrelid::pg_catalog.regclass::pg_catalog.text OPERATOR(pg_catalog.||) '.' OPERATOR(pg_catalog.||) o.polname::pg_catalog.text,
             pg_catalog.jsonb_build_object('cmd', o.polcmd::pg_catalog.text, 'permisiva', o.polpermissive,
               'roles', (SELECT pg_catalog.jsonb_agg(z.n ORDER BY z.n::pg_catalog.text COLLATE pg_catalog."C") FROM (SELECT CASE WHEN r.r OPERATOR(pg_catalog.=) 0::pg_catalog.oid THEN '{"public":true}'::pg_catalog.jsonb
                  ELSE pg_catalog.to_jsonb((SELECT cc_r.rolname::pg_catalog.text FROM pg_catalog.pg_roles cc_r WHERE cc_r.oid OPERATOR(pg_catalog.=) r.r)) END n FROM pg_catalog.unnest(o.polroles) r(r)) z),
               'using', pg_catalog.md5(pg_catalog.pg_get_expr(o.polqual, o.polrelid)), 'check', pg_catalog.md5(pg_catalog.pg_get_expr(o.polwithcheck, o.polrelid)),
               'rls', c.relrowsecurity, 'force', c.relforcerowsecurity, 'acl', pg_catalog.to_jsonb(c.relacl::pg_catalog.text[]), 'fila', ((pg_catalog.to_jsonb(o) OPERATOR(pg_catalog.-) (SELECT pg_catalog.array_agg(a.attname::pg_catalog.text) FROM pg_catalog.pg_attribute a
         WHERE a.attrelid OPERATOR(pg_catalog.=) 'pg_catalog.pg_policy'::pg_catalog.regclass AND a.attnum OPERATOR(pg_catalog.>) 0
           AND (pg_catalog.format_type(a.atttypid, NULL) OPERATOR(pg_catalog.=) ANY (ARRAY['oid', 'oid[]', 'regproc', 'regproc[]', 'regprocedure', 'regclass', 'regtype', 'regtype[]', 'regnamespace', 'regrole', 'regcollation',
                   'regoperator', 'regconfig', 'regdictionary', 'oidvector', 'int2vector', 'pg_node_tree', 'xid', 'xid8', 'pg_lsn']::pg_catalog.text[]) OR a.atttypid OPERATOR(pg_catalog.=) 'pg_catalog.timestamptz'::pg_catalog.regtype OR a.attname OPERATOR(pg_catalog.=) ANY (ARRAY['polname']::pg_catalog.name[]))))
       OPERATOR(pg_catalog.||) COALESCE((SELECT pg_catalog.jsonb_object_agg(a.attname::pg_catalog.text,
           pg_catalog.to_jsonb(pg_catalog.timezone('UTC'::pg_catalog.text, (pg_catalog.to_jsonb(o) OPERATOR(pg_catalog.->>) a.attname::pg_catalog.text)::pg_catalog.timestamptz)))
         FROM pg_catalog.pg_attribute a WHERE a.attrelid OPERATOR(pg_catalog.=) 'pg_catalog.pg_policy'::pg_catalog.regclass AND a.attnum OPERATOR(pg_catalog.>) 0
           AND a.atttypid OPERATOR(pg_catalog.=) 'pg_catalog.timestamptz'::pg_catalog.regtype AND NOT (false OR a.attname OPERATOR(pg_catalog.=) ANY (ARRAY['polname']::pg_catalog.name[]))), '{}'::pg_catalog.jsonb)),
               'dueño', (SELECT cc_r.rolname::pg_catalog.text FROM pg_catalog.pg_roles cc_r WHERE cc_r.oid OPERATOR(pg_catalog.=) c.relowner), 'dueño_rol', (SELECT pg_catalog.jsonb_build_object('super', r.rolsuper, 'bypassrls', r.rolbypassrls, 'login', r.rolcanlogin, 'inherit', r.rolinherit,
          'createrole', r.rolcreaterole, 'createdb', r.rolcreatedb, 'replication', r.rolreplication,
          'config', (SELECT pg_catalog.jsonb_agg(z.z ORDER BY z.z COLLATE pg_catalog."C") FROM pg_catalog.unnest(r.rolconfig) z(z)),
          'miembro_de', (WITH RECURSIVE cc_up(oid) AS (SELECT r.oid UNION SELECT m.roleid FROM pg_catalog.pg_auth_members m JOIN cc_up ON m.member OPERATOR(pg_catalog.=) cc_up.oid)
            SELECT pg_catalog.jsonb_agg(pg_catalog.jsonb_build_array((SELECT cc_r.rolname::pg_catalog.text FROM pg_catalog.pg_roles cc_r WHERE cc_r.oid OPERATOR(pg_catalog.=) m.member), (SELECT cc_r.rolname::pg_catalog.text FROM pg_catalog.pg_roles cc_r WHERE cc_r.oid OPERATOR(pg_catalog.=) m.roleid),
                     m.admin_option, m.inherit_option, m.set_option, (SELECT u.rolsuper OR u.rolbypassrls FROM pg_catalog.pg_roles u WHERE u.oid OPERATOR(pg_catalog.=) m.roleid))
                     ORDER BY (SELECT cc_r.rolname::pg_catalog.text FROM pg_catalog.pg_roles cc_r WHERE cc_r.oid OPERATOR(pg_catalog.=) m.member) COLLATE pg_catalog."C", (SELECT cc_r.rolname::pg_catalog.text FROM pg_catalog.pg_roles cc_r WHERE cc_r.oid OPERATOR(pg_catalog.=) m.roleid) COLLATE pg_catalog."C")
              FROM pg_catalog.pg_auth_members m WHERE m.member OPERATOR(pg_catalog.=) ANY (SELECT cc_up.oid FROM cc_up)))
        FROM pg_catalog.pg_roles r WHERE r.oid OPERATOR(pg_catalog.=) c.relowner),
               -- CANON6-02: la ficha de cada función que la política usa DIRECTAMENTE (también de la plataforma: auth.uid()), y
               -- los permisos de columna de su tabla
               'funciones', (SELECT pg_catalog.jsonb_object_agg(x.f::pg_catalog.regprocedure::pg_catalog.text, (SELECT pg_catalog.jsonb_build_object(
        'dueño', (SELECT cc_r.rolname::pg_catalog.text FROM pg_catalog.pg_roles cc_r WHERE cc_r.oid OPERATOR(pg_catalog.=) p.proowner),
        'dueño_rol', (SELECT pg_catalog.jsonb_build_object('super', r.rolsuper, 'bypassrls', r.rolbypassrls, 'login', r.rolcanlogin, 'inherit', r.rolinherit,
          'createrole', r.rolcreaterole, 'createdb', r.rolcreatedb, 'replication', r.rolreplication,
          'config', (SELECT pg_catalog.jsonb_agg(z.z ORDER BY z.z COLLATE pg_catalog."C") FROM pg_catalog.unnest(r.rolconfig) z(z)),
          'miembro_de', (WITH RECURSIVE cc_up(oid) AS (SELECT r.oid UNION SELECT m.roleid FROM pg_catalog.pg_auth_members m JOIN cc_up ON m.member OPERATOR(pg_catalog.=) cc_up.oid)
            SELECT pg_catalog.jsonb_agg(pg_catalog.jsonb_build_array((SELECT cc_r.rolname::pg_catalog.text FROM pg_catalog.pg_roles cc_r WHERE cc_r.oid OPERATOR(pg_catalog.=) m.member), (SELECT cc_r.rolname::pg_catalog.text FROM pg_catalog.pg_roles cc_r WHERE cc_r.oid OPERATOR(pg_catalog.=) m.roleid),
                     m.admin_option, m.inherit_option, m.set_option, (SELECT u.rolsuper OR u.rolbypassrls FROM pg_catalog.pg_roles u WHERE u.oid OPERATOR(pg_catalog.=) m.roleid))
                     ORDER BY (SELECT cc_r.rolname::pg_catalog.text FROM pg_catalog.pg_roles cc_r WHERE cc_r.oid OPERATOR(pg_catalog.=) m.member) COLLATE pg_catalog."C", (SELECT cc_r.rolname::pg_catalog.text FROM pg_catalog.pg_roles cc_r WHERE cc_r.oid OPERATOR(pg_catalog.=) m.roleid) COLLATE pg_catalog."C")
              FROM pg_catalog.pg_auth_members m WHERE m.member OPERATOR(pg_catalog.=) ANY (SELECT cc_up.oid FROM cc_up)))
        FROM pg_catalog.pg_roles r WHERE r.oid OPERATOR(pg_catalog.=) p.proowner),
        'acl', pg_catalog.to_jsonb(p.proacl::pg_catalog.text[]),
        'ret', p.prorettype::pg_catalog.regtype::pg_catalog.text,
        'setof', p.proretset,
        'args', (SELECT pg_catalog.jsonb_agg(t.t::pg_catalog.regtype::pg_catalog.text ORDER BY t.o) FROM pg_catalog.unnest(p.proargtypes::pg_catalog.oid[]) WITH ORDINALITY t(t, o)),
        'todos', (SELECT pg_catalog.jsonb_agg(t.t::pg_catalog.regtype::pg_catalog.text ORDER BY t.o) FROM pg_catalog.unnest(p.proallargtypes) WITH ORDINALITY t(t, o)),
        'modos', pg_catalog.to_jsonb(p.proargmodes::pg_catalog.text[]),
        'nombres', pg_catalog.to_jsonb(p.proargnames),
        'ndefaults', p.pronargdefaults,
        'defaults', pg_catalog.md5(pg_catalog.pg_get_expr(p.proargdefaults, 0::pg_catalog.oid)),
        'variadic', p.provariadic::pg_catalog.regtype::pg_catalog.text,
        'config', (SELECT pg_catalog.jsonb_agg(c.c ORDER BY c.c COLLATE pg_catalog."C") FROM pg_catalog.unnest(p.proconfig) c(c)),
        'vol', p.provolatile::pg_catalog.text,
        'strict', p.proisstrict,
        'definer', p.prosecdef,
        'leakproof', p.proleakproof,
        'par', p.proparallel::pg_catalog.text,
        'cost', p.procost,
        'rows', p.prorows,
        'kind', p.prokind::pg_catalog.text,
        'lang', l.lanname::pg_catalog.text,
        'soporte', p.prosupport::pg_catalog.text,
        'bin', p.probin,
        'cuerpo', pg_catalog.md5(p.prosrc),
        'sqlbody', pg_catalog.md5(pg_catalog.pg_get_function_sqlbody(p.oid)),
        'trf', (SELECT pg_catalog.jsonb_agg(t.t::pg_catalog.regtype::pg_catalog.text ORDER BY t.o) FROM pg_catalog.unnest(p.protrftypes) WITH ORDINALITY t(t, o)),
        'rettipo', (SELECT pg_catalog.jsonb_agg(pg_catalog.jsonb_build_array(a.attname::pg_catalog.text, pg_catalog.format_type(a.atttypid, a.atttypmod)) ORDER BY a.attnum)
          FROM pg_catalog.pg_type y JOIN pg_catalog.pg_attribute a ON a.attrelid OPERATOR(pg_catalog.=) y.typrelid
         WHERE y.oid OPERATOR(pg_catalog.=) p.prorettype AND a.attnum OPERATOR(pg_catalog.>) 0 AND NOT a.attisdropped),
        'homonimos', (SELECT pg_catalog.jsonb_agg(o.oid::pg_catalog.regprocedure::pg_catalog.text ORDER BY o.oid::pg_catalog.regprocedure::pg_catalog.text COLLATE pg_catalog."C")
          FROM pg_catalog.pg_proc o WHERE o.proname OPERATOR(pg_catalog.=) p.proname AND o.pronamespace OPERATOR(pg_catalog.=) p.pronamespace),
        'fila', ((pg_catalog.to_jsonb(p) OPERATOR(pg_catalog.-) (SELECT pg_catalog.array_agg(a.attname::pg_catalog.text) FROM pg_catalog.pg_attribute a
         WHERE a.attrelid OPERATOR(pg_catalog.=) 'pg_catalog.pg_proc'::pg_catalog.regclass AND a.attnum OPERATOR(pg_catalog.>) 0
           AND (pg_catalog.format_type(a.atttypid, NULL) OPERATOR(pg_catalog.=) ANY (ARRAY['oid', 'oid[]', 'regproc', 'regproc[]', 'regprocedure', 'regclass', 'regtype', 'regtype[]', 'regnamespace', 'regrole', 'regcollation',
                   'regoperator', 'regconfig', 'regdictionary', 'oidvector', 'int2vector', 'pg_node_tree', 'xid', 'xid8', 'pg_lsn']::pg_catalog.text[]) OR a.atttypid OPERATOR(pg_catalog.=) 'pg_catalog.timestamptz'::pg_catalog.regtype OR a.attname OPERATOR(pg_catalog.=) ANY (ARRAY['prosrc', 'proname']::pg_catalog.name[]))))
       OPERATOR(pg_catalog.||) COALESCE((SELECT pg_catalog.jsonb_object_agg(a.attname::pg_catalog.text,
           pg_catalog.to_jsonb(pg_catalog.timezone('UTC'::pg_catalog.text, (pg_catalog.to_jsonb(p) OPERATOR(pg_catalog.->>) a.attname::pg_catalog.text)::pg_catalog.timestamptz)))
         FROM pg_catalog.pg_attribute a WHERE a.attrelid OPERATOR(pg_catalog.=) 'pg_catalog.pg_proc'::pg_catalog.regclass AND a.attnum OPERATOR(pg_catalog.>) 0
           AND a.atttypid OPERATOR(pg_catalog.=) 'pg_catalog.timestamptz'::pg_catalog.regtype AND NOT (false OR a.attname OPERATOR(pg_catalog.=) ANY (ARRAY['prosrc', 'proname']::pg_catalog.name[]))), '{}'::pg_catalog.jsonb))) FROM pg_catalog.pg_proc p JOIN pg_catalog.pg_language l ON l.oid OPERATOR(pg_catalog.=) p.prolang WHERE p.oid OPERATOR(pg_catalog.=) x.f)) FROM (
                   SELECT d.refobjid f FROM pg_catalog.pg_depend d WHERE d.classid OPERATOR(pg_catalog.=) 'pg_catalog.pg_policy'::pg_catalog.regclass AND d.objid OPERATOR(pg_catalog.=) o.oid
                      AND d.refclassid OPERATOR(pg_catalog.=) 'pg_catalog.pg_proc'::pg_catalog.regclass
                   UNION SELECT q.oprcode::pg_catalog.oid FROM pg_catalog.pg_depend d JOIN pg_catalog.pg_operator q ON q.oid OPERATOR(pg_catalog.=) d.refobjid
                    WHERE d.classid OPERATOR(pg_catalog.=) 'pg_catalog.pg_policy'::pg_catalog.regclass AND d.objid OPERATOR(pg_catalog.=) o.oid AND d.refclassid OPERATOR(pg_catalog.=) 'pg_catalog.pg_operator'::pg_catalog.regclass
                   UNION SELECT k.castfunc FROM pg_catalog.pg_depend d JOIN pg_catalog.pg_cast k ON k.oid OPERATOR(pg_catalog.=) d.refobjid
                    WHERE d.classid OPERATOR(pg_catalog.=) 'pg_catalog.pg_policy'::pg_catalog.regclass AND d.objid OPERATOR(pg_catalog.=) o.oid AND d.refclassid OPERATOR(pg_catalog.=) 'pg_catalog.pg_cast'::pg_catalog.regclass
                      AND k.castfunc OPERATOR(pg_catalog.<>) 0::pg_catalog.oid) x),
               'acl_columnas', (SELECT pg_catalog.jsonb_object_agg(a.attname::pg_catalog.text, pg_catalog.to_jsonb(a.attacl::pg_catalog.text[])) FROM pg_catalog.pg_attribute a
                   WHERE a.attrelid OPERATOR(pg_catalog.=) c.oid AND a.attnum OPERATOR(pg_catalog.>) 0 AND NOT a.attisdropped AND a.attacl IS NOT NULL))::pg_catalog.text
        FROM pg_catalog.pg_policy o JOIN pg_catalog.pg_class c ON c.oid OPERATOR(pg_catalog.=) o.polrelid JOIN pg_catalog.pg_namespace n ON n.oid OPERATOR(pg_catalog.=) c.relnamespace
       WHERE NOT c.relnamespace OPERATOR(pg_catalog.=) ANY (SELECT n.oid FROM pg_catalog.pg_namespace n
         WHERE n.nspname OPERATOR(pg_catalog.=) 'public' OR (n.nspowner OPERATOR(pg_catalog.=) (SELECT r.oid FROM pg_catalog.pg_roles r WHERE r.rolname OPERATOR(pg_catalog.=) 'postgres')
           AND n.nspname OPERATOR(pg_catalog.<>) ALL (ARRAY['pg_catalog', 'information_schema', 'pg_toast']::pg_catalog.name[]) AND n.nspname::pg_catalog.text OPERATOR(pg_catalog.!~) '^pg_')) AND n.nspname OPERATOR(pg_catalog.<>) ALL (ARRAY['pg_catalog', 'information_schema']::pg_catalog.name[])
         -- CANON8-02 (v9): la política de una partición de plataforma va, por contenido, en el perfil de su raíz
         AND NOT (c.relispartition AND NOT (SELECT rr.relnamespace FROM pg_catalog.pg_class rr WHERE rr.oid OPERATOR(pg_catalog.=) pg_catalog.pg_partition_root(c.oid)::pg_catalog.oid) OPERATOR(pg_catalog.=) ANY (SELECT n.oid FROM pg_catalog.pg_namespace n
         WHERE n.nspname OPERATOR(pg_catalog.=) 'public' OR (n.nspowner OPERATOR(pg_catalog.=) (SELECT r.oid FROM pg_catalog.pg_roles r WHERE r.rolname OPERATOR(pg_catalog.=) 'postgres')
           AND n.nspname OPERATOR(pg_catalog.<>) ALL (ARRAY['pg_catalog', 'information_schema', 'pg_toast']::pg_catalog.name[]) AND n.nspname::pg_catalog.text OPERATOR(pg_catalog.!~) '^pg_')))
      UNION ALL
      SELECT 'tsd:' OPERATOR(pg_catalog.||) d.dictnamespace::pg_catalog.regnamespace::pg_catalog.text OPERATOR(pg_catalog.||) '.' OPERATOR(pg_catalog.||) d.dictname::pg_catalog.text,
             pg_catalog.jsonb_build_object('dueño', (SELECT cc_r.rolname::pg_catalog.text FROM pg_catalog.pg_roles cc_r WHERE cc_r.oid OPERATOR(pg_catalog.=) d.dictowner), 'plantilla', (SELECT x.tmplnamespace::pg_catalog.regnamespace::pg_catalog.text OPERATOR(pg_catalog.||) '.' OPERATOR(pg_catalog.||) x.tmplname::pg_catalog.text
                 FROM pg_catalog.pg_ts_template x WHERE x.oid OPERATOR(pg_catalog.=) d.dicttemplate), 'opciones', pg_catalog.md5(d.dictinitoption), 'fila', ((pg_catalog.to_jsonb(d) OPERATOR(pg_catalog.-) (SELECT pg_catalog.array_agg(a.attname::pg_catalog.text) FROM pg_catalog.pg_attribute a
         WHERE a.attrelid OPERATOR(pg_catalog.=) 'pg_catalog.pg_ts_dict'::pg_catalog.regclass AND a.attnum OPERATOR(pg_catalog.>) 0
           AND (pg_catalog.format_type(a.atttypid, NULL) OPERATOR(pg_catalog.=) ANY (ARRAY['oid', 'oid[]', 'regproc', 'regproc[]', 'regprocedure', 'regclass', 'regtype', 'regtype[]', 'regnamespace', 'regrole', 'regcollation',
                   'regoperator', 'regconfig', 'regdictionary', 'oidvector', 'int2vector', 'pg_node_tree', 'xid', 'xid8', 'pg_lsn']::pg_catalog.text[]) OR a.atttypid OPERATOR(pg_catalog.=) 'pg_catalog.timestamptz'::pg_catalog.regtype OR a.attname OPERATOR(pg_catalog.=) ANY (ARRAY['dictname']::pg_catalog.name[]))))
       OPERATOR(pg_catalog.||) COALESCE((SELECT pg_catalog.jsonb_object_agg(a.attname::pg_catalog.text,
           pg_catalog.to_jsonb(pg_catalog.timezone('UTC'::pg_catalog.text, (pg_catalog.to_jsonb(d) OPERATOR(pg_catalog.->>) a.attname::pg_catalog.text)::pg_catalog.timestamptz)))
         FROM pg_catalog.pg_attribute a WHERE a.attrelid OPERATOR(pg_catalog.=) 'pg_catalog.pg_ts_dict'::pg_catalog.regclass AND a.attnum OPERATOR(pg_catalog.>) 0
           AND a.atttypid OPERATOR(pg_catalog.=) 'pg_catalog.timestamptz'::pg_catalog.regtype AND NOT (false OR a.attname OPERATOR(pg_catalog.=) ANY (ARRAY['dictname']::pg_catalog.name[]))), '{}'::pg_catalog.jsonb)))::pg_catalog.text
        FROM pg_catalog.pg_ts_dict d WHERE d.dictnamespace OPERATOR(pg_catalog.=) ANY (SELECT n.oid FROM pg_catalog.pg_namespace n
         WHERE n.nspname OPERATOR(pg_catalog.=) 'public' OR (n.nspowner OPERATOR(pg_catalog.=) (SELECT r.oid FROM pg_catalog.pg_roles r WHERE r.rolname OPERATOR(pg_catalog.=) 'postgres')
           AND n.nspname OPERATOR(pg_catalog.<>) ALL (ARRAY['pg_catalog', 'information_schema', 'pg_toast']::pg_catalog.name[]) AND n.nspname::pg_catalog.text OPERATOR(pg_catalog.!~) '^pg_'))
      UNION ALL
      SELECT 'tsc:' OPERATOR(pg_catalog.||) f.cfgnamespace::pg_catalog.regnamespace::pg_catalog.text OPERATOR(pg_catalog.||) '.' OPERATOR(pg_catalog.||) f.cfgname::pg_catalog.text,
             pg_catalog.jsonb_build_object('dueño', (SELECT cc_r.rolname::pg_catalog.text FROM pg_catalog.pg_roles cc_r WHERE cc_r.oid OPERATOR(pg_catalog.=) f.cfgowner), 'parser', (SELECT x.prsnamespace::pg_catalog.regnamespace::pg_catalog.text OPERATOR(pg_catalog.||) '.' OPERATOR(pg_catalog.||) x.prsname::pg_catalog.text
                 FROM pg_catalog.pg_ts_parser x WHERE x.oid OPERATOR(pg_catalog.=) f.cfgparser),
               'mapa', (SELECT pg_catalog.jsonb_agg(pg_catalog.jsonb_build_array(m.maptokentype, m.mapseqno,
                   (SELECT y.dictnamespace::pg_catalog.regnamespace::pg_catalog.text OPERATOR(pg_catalog.||) '.' OPERATOR(pg_catalog.||) y.dictname::pg_catalog.text FROM pg_catalog.pg_ts_dict y WHERE y.oid OPERATOR(pg_catalog.=) m.mapdict))
                   ORDER BY m.maptokentype, m.mapseqno) FROM pg_catalog.pg_ts_config_map m WHERE m.mapcfg OPERATOR(pg_catalog.=) f.oid), 'fila', ((pg_catalog.to_jsonb(f) OPERATOR(pg_catalog.-) (SELECT pg_catalog.array_agg(a.attname::pg_catalog.text) FROM pg_catalog.pg_attribute a
         WHERE a.attrelid OPERATOR(pg_catalog.=) 'pg_catalog.pg_ts_config'::pg_catalog.regclass AND a.attnum OPERATOR(pg_catalog.>) 0
           AND (pg_catalog.format_type(a.atttypid, NULL) OPERATOR(pg_catalog.=) ANY (ARRAY['oid', 'oid[]', 'regproc', 'regproc[]', 'regprocedure', 'regclass', 'regtype', 'regtype[]', 'regnamespace', 'regrole', 'regcollation',
                   'regoperator', 'regconfig', 'regdictionary', 'oidvector', 'int2vector', 'pg_node_tree', 'xid', 'xid8', 'pg_lsn']::pg_catalog.text[]) OR a.atttypid OPERATOR(pg_catalog.=) 'pg_catalog.timestamptz'::pg_catalog.regtype OR a.attname OPERATOR(pg_catalog.=) ANY (ARRAY['cfgname']::pg_catalog.name[]))))
       OPERATOR(pg_catalog.||) COALESCE((SELECT pg_catalog.jsonb_object_agg(a.attname::pg_catalog.text,
           pg_catalog.to_jsonb(pg_catalog.timezone('UTC'::pg_catalog.text, (pg_catalog.to_jsonb(f) OPERATOR(pg_catalog.->>) a.attname::pg_catalog.text)::pg_catalog.timestamptz)))
         FROM pg_catalog.pg_attribute a WHERE a.attrelid OPERATOR(pg_catalog.=) 'pg_catalog.pg_ts_config'::pg_catalog.regclass AND a.attnum OPERATOR(pg_catalog.>) 0
           AND a.atttypid OPERATOR(pg_catalog.=) 'pg_catalog.timestamptz'::pg_catalog.regtype AND NOT (false OR a.attname OPERATOR(pg_catalog.=) ANY (ARRAY['cfgname']::pg_catalog.name[]))), '{}'::pg_catalog.jsonb)))::pg_catalog.text
        FROM pg_catalog.pg_ts_config f WHERE f.cfgnamespace OPERATOR(pg_catalog.=) ANY (SELECT n.oid FROM pg_catalog.pg_namespace n
         WHERE n.nspname OPERATOR(pg_catalog.=) 'public' OR (n.nspowner OPERATOR(pg_catalog.=) (SELECT r.oid FROM pg_catalog.pg_roles r WHERE r.rolname OPERATOR(pg_catalog.=) 'postgres')
           AND n.nspname OPERATOR(pg_catalog.<>) ALL (ARRAY['pg_catalog', 'information_schema', 'pg_toast']::pg_catalog.name[]) AND n.nspname::pg_catalog.text OPERATOR(pg_catalog.!~) '^pg_'))
      UNION ALL
      SELECT 'tsp:' OPERATOR(pg_catalog.||) x.prsnamespace::pg_catalog.regnamespace::pg_catalog.text OPERATOR(pg_catalog.||) '.' OPERATOR(pg_catalog.||) x.prsname::pg_catalog.text,
             pg_catalog.jsonb_build_array(CASE WHEN x.prsstart::pg_catalog.oid OPERATOR(pg_catalog.=) 0::pg_catalog.oid THEN NULL ELSE x.prsstart::pg_catalog.oid::pg_catalog.regprocedure::pg_catalog.text END, CASE WHEN x.prstoken::pg_catalog.oid OPERATOR(pg_catalog.=) 0::pg_catalog.oid THEN NULL ELSE x.prstoken::pg_catalog.oid::pg_catalog.regprocedure::pg_catalog.text END, CASE WHEN x.prsend::pg_catalog.oid OPERATOR(pg_catalog.=) 0::pg_catalog.oid THEN NULL ELSE x.prsend::pg_catalog.oid::pg_catalog.regprocedure::pg_catalog.text END, CASE WHEN x.prsheadline::pg_catalog.oid OPERATOR(pg_catalog.=) 0::pg_catalog.oid THEN NULL ELSE x.prsheadline::pg_catalog.oid::pg_catalog.regprocedure::pg_catalog.text END, CASE WHEN x.prslextype::pg_catalog.oid OPERATOR(pg_catalog.=) 0::pg_catalog.oid THEN NULL ELSE x.prslextype::pg_catalog.oid::pg_catalog.regprocedure::pg_catalog.text END)::pg_catalog.text
        FROM pg_catalog.pg_ts_parser x WHERE x.prsnamespace OPERATOR(pg_catalog.=) ANY (SELECT n.oid FROM pg_catalog.pg_namespace n
         WHERE n.nspname OPERATOR(pg_catalog.=) 'public' OR (n.nspowner OPERATOR(pg_catalog.=) (SELECT r.oid FROM pg_catalog.pg_roles r WHERE r.rolname OPERATOR(pg_catalog.=) 'postgres')
           AND n.nspname OPERATOR(pg_catalog.<>) ALL (ARRAY['pg_catalog', 'information_schema', 'pg_toast']::pg_catalog.name[]) AND n.nspname::pg_catalog.text OPERATOR(pg_catalog.!~) '^pg_'))
      UNION ALL
      SELECT 'tst:' OPERATOR(pg_catalog.||) x.tmplnamespace::pg_catalog.regnamespace::pg_catalog.text OPERATOR(pg_catalog.||) '.' OPERATOR(pg_catalog.||) x.tmplname::pg_catalog.text,
             pg_catalog.jsonb_build_array(CASE WHEN x.tmplinit::pg_catalog.oid OPERATOR(pg_catalog.=) 0::pg_catalog.oid THEN NULL ELSE x.tmplinit::pg_catalog.oid::pg_catalog.regprocedure::pg_catalog.text END, CASE WHEN x.tmpllexize::pg_catalog.oid OPERATOR(pg_catalog.=) 0::pg_catalog.oid THEN NULL ELSE x.tmpllexize::pg_catalog.oid::pg_catalog.regprocedure::pg_catalog.text END)::pg_catalog.text
        FROM pg_catalog.pg_ts_template x WHERE x.tmplnamespace OPERATOR(pg_catalog.=) ANY (SELECT n.oid FROM pg_catalog.pg_namespace n
         WHERE n.nspname OPERATOR(pg_catalog.=) 'public' OR (n.nspowner OPERATOR(pg_catalog.=) (SELECT r.oid FROM pg_catalog.pg_roles r WHERE r.rolname OPERATOR(pg_catalog.=) 'postgres')
           AND n.nspname OPERATOR(pg_catalog.<>) ALL (ARRAY['pg_catalog', 'information_schema', 'pg_toast']::pg_catalog.name[]) AND n.nspname::pg_catalog.text OPERATOR(pg_catalog.!~) '^pg_'))
      UNION ALL
      SELECT 'col:' OPERATOR(pg_catalog.||) x.oid::pg_catalog.regcollation::pg_catalog.text, pg_catalog.jsonb_build_object('dueño', (SELECT cc_r.rolname::pg_catalog.text FROM pg_catalog.pg_roles cc_r WHERE cc_r.oid OPERATOR(pg_catalog.=) x.collowner), 'proveedor', x.collprovider::pg_catalog.text,
               'determinista', x.collisdeterministic, 'collate', x.collcollate, 'ctype', x.collctype, 'locale', x.colllocale, 'reglas', x.collicurules,
               'codificacion', x.collencoding, 'fila', ((pg_catalog.to_jsonb(x) OPERATOR(pg_catalog.-) (SELECT pg_catalog.array_agg(a.attname::pg_catalog.text) FROM pg_catalog.pg_attribute a
         WHERE a.attrelid OPERATOR(pg_catalog.=) 'pg_catalog.pg_collation'::pg_catalog.regclass AND a.attnum OPERATOR(pg_catalog.>) 0
           AND (pg_catalog.format_type(a.atttypid, NULL) OPERATOR(pg_catalog.=) ANY (ARRAY['oid', 'oid[]', 'regproc', 'regproc[]', 'regprocedure', 'regclass', 'regtype', 'regtype[]', 'regnamespace', 'regrole', 'regcollation',
                   'regoperator', 'regconfig', 'regdictionary', 'oidvector', 'int2vector', 'pg_node_tree', 'xid', 'xid8', 'pg_lsn']::pg_catalog.text[]) OR a.atttypid OPERATOR(pg_catalog.=) 'pg_catalog.timestamptz'::pg_catalog.regtype OR a.attname OPERATOR(pg_catalog.=) ANY (ARRAY['collname']::pg_catalog.name[]))))
       OPERATOR(pg_catalog.||) COALESCE((SELECT pg_catalog.jsonb_object_agg(a.attname::pg_catalog.text,
           pg_catalog.to_jsonb(pg_catalog.timezone('UTC'::pg_catalog.text, (pg_catalog.to_jsonb(x) OPERATOR(pg_catalog.->>) a.attname::pg_catalog.text)::pg_catalog.timestamptz)))
         FROM pg_catalog.pg_attribute a WHERE a.attrelid OPERATOR(pg_catalog.=) 'pg_catalog.pg_collation'::pg_catalog.regclass AND a.attnum OPERATOR(pg_catalog.>) 0
           AND a.atttypid OPERATOR(pg_catalog.=) 'pg_catalog.timestamptz'::pg_catalog.regtype AND NOT (false OR a.attname OPERATOR(pg_catalog.=) ANY (ARRAY['collname']::pg_catalog.name[]))), '{}'::pg_catalog.jsonb)))::pg_catalog.text
        FROM pg_catalog.pg_collation x WHERE x.collnamespace OPERATOR(pg_catalog.=) ANY (SELECT n.oid FROM pg_catalog.pg_namespace n
         WHERE n.nspname OPERATOR(pg_catalog.=) 'public' OR (n.nspowner OPERATOR(pg_catalog.=) (SELECT r.oid FROM pg_catalog.pg_roles r WHERE r.rolname OPERATOR(pg_catalog.=) 'postgres')
           AND n.nspname OPERATOR(pg_catalog.<>) ALL (ARRAY['pg_catalog', 'information_schema', 'pg_toast']::pg_catalog.name[]) AND n.nspname::pg_catalog.text OPERATOR(pg_catalog.!~) '^pg_'))
      UNION ALL
      SELECT 'conv:' OPERATOR(pg_catalog.||) x.connamespace::pg_catalog.regnamespace::pg_catalog.text OPERATOR(pg_catalog.||) '.' OPERATOR(pg_catalog.||) x.conname::pg_catalog.text,
             pg_catalog.jsonb_build_object('dueño', (SELECT cc_r.rolname::pg_catalog.text FROM pg_catalog.pg_roles cc_r WHERE cc_r.oid OPERATOR(pg_catalog.=) x.conowner), 'de', pg_catalog.pg_encoding_to_char(x.conforencoding), 'a', pg_catalog.pg_encoding_to_char(x.contoencoding),
               'funcion', CASE WHEN x.conproc::pg_catalog.oid OPERATOR(pg_catalog.=) 0::pg_catalog.oid THEN NULL ELSE x.conproc::pg_catalog.oid::pg_catalog.regprocedure::pg_catalog.text END, 'defecto', x.condefault, 'fila', ((pg_catalog.to_jsonb(x) OPERATOR(pg_catalog.-) (SELECT pg_catalog.array_agg(a.attname::pg_catalog.text) FROM pg_catalog.pg_attribute a
         WHERE a.attrelid OPERATOR(pg_catalog.=) 'pg_catalog.pg_conversion'::pg_catalog.regclass AND a.attnum OPERATOR(pg_catalog.>) 0
           AND (pg_catalog.format_type(a.atttypid, NULL) OPERATOR(pg_catalog.=) ANY (ARRAY['oid', 'oid[]', 'regproc', 'regproc[]', 'regprocedure', 'regclass', 'regtype', 'regtype[]', 'regnamespace', 'regrole', 'regcollation',
                   'regoperator', 'regconfig', 'regdictionary', 'oidvector', 'int2vector', 'pg_node_tree', 'xid', 'xid8', 'pg_lsn']::pg_catalog.text[]) OR a.atttypid OPERATOR(pg_catalog.=) 'pg_catalog.timestamptz'::pg_catalog.regtype OR a.attname OPERATOR(pg_catalog.=) ANY (ARRAY['conname']::pg_catalog.name[]))))
       OPERATOR(pg_catalog.||) COALESCE((SELECT pg_catalog.jsonb_object_agg(a.attname::pg_catalog.text,
           pg_catalog.to_jsonb(pg_catalog.timezone('UTC'::pg_catalog.text, (pg_catalog.to_jsonb(x) OPERATOR(pg_catalog.->>) a.attname::pg_catalog.text)::pg_catalog.timestamptz)))
         FROM pg_catalog.pg_attribute a WHERE a.attrelid OPERATOR(pg_catalog.=) 'pg_catalog.pg_conversion'::pg_catalog.regclass AND a.attnum OPERATOR(pg_catalog.>) 0
           AND a.atttypid OPERATOR(pg_catalog.=) 'pg_catalog.timestamptz'::pg_catalog.regtype AND NOT (false OR a.attname OPERATOR(pg_catalog.=) ANY (ARRAY['conname']::pg_catalog.name[]))), '{}'::pg_catalog.jsonb)))::pg_catalog.text
        FROM pg_catalog.pg_conversion x WHERE x.connamespace OPERATOR(pg_catalog.=) ANY (SELECT n.oid FROM pg_catalog.pg_namespace n
         WHERE n.nspname OPERATOR(pg_catalog.=) 'public' OR (n.nspowner OPERATOR(pg_catalog.=) (SELECT r.oid FROM pg_catalog.pg_roles r WHERE r.rolname OPERATOR(pg_catalog.=) 'postgres')
           AND n.nspname OPERATOR(pg_catalog.<>) ALL (ARRAY['pg_catalog', 'information_schema', 'pg_toast']::pg_catalog.name[]) AND n.nspname::pg_catalog.text OPERATOR(pg_catalog.!~) '^pg_'))
      UNION ALL
      -- CANON7-01 (v8): TODAS las relaciones de PLATAFORMA (no de la app ni del sistema ni temporales), tengan o no RLS o
      -- permisos del modelo: su dueño, RLS, FORCE y ACL de tabla y de columna. Con las pertenencias enteras en 'global',
      -- cualquier cambio del acceso efectivo (por un rol intermedio, heredado o con SET ROLE; GRANT, REVOKE o dueño) la mueve
      SELECT 'plat:' OPERATOR(pg_catalog.||) c.oid::pg_catalog.regclass::pg_catalog.text, pg_catalog.jsonb_build_object('dueño', (SELECT cc_r.rolname::pg_catalog.text FROM pg_catalog.pg_roles cc_r WHERE cc_r.oid OPERATOR(pg_catalog.=) c.relowner), 'dueño_rol', (SELECT pg_catalog.jsonb_build_object('super', r.rolsuper, 'bypassrls', r.rolbypassrls, 'login', r.rolcanlogin, 'inherit', r.rolinherit,
          'createrole', r.rolcreaterole, 'createdb', r.rolcreatedb, 'replication', r.rolreplication,
          'config', (SELECT pg_catalog.jsonb_agg(z.z ORDER BY z.z COLLATE pg_catalog."C") FROM pg_catalog.unnest(r.rolconfig) z(z)),
          'miembro_de', (WITH RECURSIVE cc_up(oid) AS (SELECT r.oid UNION SELECT m.roleid FROM pg_catalog.pg_auth_members m JOIN cc_up ON m.member OPERATOR(pg_catalog.=) cc_up.oid)
            SELECT pg_catalog.jsonb_agg(pg_catalog.jsonb_build_array((SELECT cc_r.rolname::pg_catalog.text FROM pg_catalog.pg_roles cc_r WHERE cc_r.oid OPERATOR(pg_catalog.=) m.member), (SELECT cc_r.rolname::pg_catalog.text FROM pg_catalog.pg_roles cc_r WHERE cc_r.oid OPERATOR(pg_catalog.=) m.roleid),
                     m.admin_option, m.inherit_option, m.set_option, (SELECT u.rolsuper OR u.rolbypassrls FROM pg_catalog.pg_roles u WHERE u.oid OPERATOR(pg_catalog.=) m.roleid))
                     ORDER BY (SELECT cc_r.rolname::pg_catalog.text FROM pg_catalog.pg_roles cc_r WHERE cc_r.oid OPERATOR(pg_catalog.=) m.member) COLLATE pg_catalog."C", (SELECT cc_r.rolname::pg_catalog.text FROM pg_catalog.pg_roles cc_r WHERE cc_r.oid OPERATOR(pg_catalog.=) m.roleid) COLLATE pg_catalog."C")
              FROM pg_catalog.pg_auth_members m WHERE m.member OPERATOR(pg_catalog.=) ANY (SELECT cc_up.oid FROM cc_up)))
        FROM pg_catalog.pg_roles r WHERE r.oid OPERATOR(pg_catalog.=) c.relowner),
               'rls', c.relrowsecurity, 'force', c.relforcerowsecurity, 'acl', pg_catalog.to_jsonb(c.relacl::pg_catalog.text[]),
               'acl_columnas', (SELECT pg_catalog.jsonb_object_agg(a.attname::pg_catalog.text, pg_catalog.to_jsonb(a.attacl::pg_catalog.text[])) FROM pg_catalog.pg_attribute a
                   WHERE a.attrelid OPERATOR(pg_catalog.=) c.oid AND a.attnum OPERATOR(pg_catalog.>) 0 AND NOT a.attisdropped AND a.attacl IS NOT NULL),
               'fila', ((pg_catalog.to_jsonb(c) OPERATOR(pg_catalog.-) (SELECT pg_catalog.array_agg(a.attname::pg_catalog.text) FROM pg_catalog.pg_attribute a
         WHERE a.attrelid OPERATOR(pg_catalog.=) 'pg_catalog.pg_class'::pg_catalog.regclass AND a.attnum OPERATOR(pg_catalog.>) 0
           AND (pg_catalog.format_type(a.atttypid, NULL) OPERATOR(pg_catalog.=) ANY (ARRAY['oid', 'oid[]', 'regproc', 'regproc[]', 'regprocedure', 'regclass', 'regtype', 'regtype[]', 'regnamespace', 'regrole', 'regcollation',
                   'regoperator', 'regconfig', 'regdictionary', 'oidvector', 'int2vector', 'pg_node_tree', 'xid', 'xid8', 'pg_lsn']::pg_catalog.text[]) OR a.atttypid OPERATOR(pg_catalog.=) 'pg_catalog.timestamptz'::pg_catalog.regtype OR a.attname OPERATOR(pg_catalog.=) ANY (ARRAY['relname', 'relpages', 'reltuples', 'relallvisible', 'relhasindex', 'relhasrules', 'relhastriggers', 'relhassubclass', 'relnatts']::pg_catalog.name[]))))
       OPERATOR(pg_catalog.||) COALESCE((SELECT pg_catalog.jsonb_object_agg(a.attname::pg_catalog.text,
           pg_catalog.to_jsonb(pg_catalog.timezone('UTC'::pg_catalog.text, (pg_catalog.to_jsonb(c) OPERATOR(pg_catalog.->>) a.attname::pg_catalog.text)::pg_catalog.timestamptz)))
         FROM pg_catalog.pg_attribute a WHERE a.attrelid OPERATOR(pg_catalog.=) 'pg_catalog.pg_class'::pg_catalog.regclass AND a.attnum OPERATOR(pg_catalog.>) 0
           AND a.atttypid OPERATOR(pg_catalog.=) 'pg_catalog.timestamptz'::pg_catalog.regtype AND NOT (false OR a.attname OPERATOR(pg_catalog.=) ANY (ARRAY['relname', 'relpages', 'reltuples', 'relallvisible', 'relhasindex', 'relhasrules', 'relhastriggers', 'relhassubclass', 'relnatts']::pg_catalog.name[]))), '{}'::pg_catalog.jsonb)),
               -- CANON9-01 (v10): las particiones (a cualquier profundidad) no tienen clave propia: la raíz lleva su FORMA de hija
               -- por nivel (una; si hay más, el bloque PARA) y, una sola vez, la ficha de las funciones de sus políticas
               'formas_hijas', (SELECT pg_catalog.jsonb_object_agg(z.nv::pg_catalog.text, z.ps) FROM (SELECT y.nv, pg_catalog.jsonb_agg(y.p ORDER BY y.p::pg_catalog.text COLLATE pg_catalog."C") ps
          FROM (SELECT DISTINCT pt.level nv, pg_catalog.jsonb_build_object('tipo', hh.relkind::pg_catalog.text, 'orden', (SELECT pg_catalog.jsonb_agg(a.attname::pg_catalog.text ORDER BY a.attnum) FROM pg_catalog.pg_attribute a
                WHERE a.attrelid OPERATOR(pg_catalog.=) hh.oid AND a.attnum OPERATOR(pg_catalog.>) 0 AND NOT a.attisdropped), 'dueño', (SELECT cc_r.rolname::pg_catalog.text FROM pg_catalog.pg_roles cc_r WHERE cc_r.oid OPERATOR(pg_catalog.=) hh.relowner),
                   'rls', hh.relrowsecurity, 'force', hh.relforcerowsecurity,
                   'acl', (SELECT pg_catalog.jsonb_agg(z.z ORDER BY z.z::pg_catalog.text COLLATE pg_catalog."C") FROM (SELECT DISTINCT pg_catalog.jsonb_build_array(CASE WHEN e.grantor OPERATOR(pg_catalog.=) 0::pg_catalog.oid THEN '{"public":true}'::pg_catalog.jsonb ELSE pg_catalog.to_jsonb((SELECT cc_r.rolname::pg_catalog.text FROM pg_catalog.pg_roles cc_r WHERE cc_r.oid OPERATOR(pg_catalog.=) e.grantor)) END, CASE WHEN e.grantee OPERATOR(pg_catalog.=) 0::pg_catalog.oid THEN '{"public":true}'::pg_catalog.jsonb ELSE pg_catalog.to_jsonb((SELECT cc_r.rolname::pg_catalog.text FROM pg_catalog.pg_roles cc_r WHERE cc_r.oid OPERATOR(pg_catalog.=) e.grantee)) END, e.privilege_type, e.is_grantable)
                 FROM pg_catalog.aclexplode(COALESCE(hh.relacl, pg_catalog.acldefault('r'::pg_catalog."char", hh.relowner))) e) z(z)),
                   'acl_columnas', (SELECT pg_catalog.jsonb_agg(z.z ORDER BY z.z::pg_catalog.text COLLATE pg_catalog."C") FROM (SELECT DISTINCT pg_catalog.jsonb_build_array(a.attname::pg_catalog.text, CASE WHEN e.grantor OPERATOR(pg_catalog.=) 0::pg_catalog.oid THEN '{"public":true}'::pg_catalog.jsonb ELSE pg_catalog.to_jsonb((SELECT cc_r.rolname::pg_catalog.text FROM pg_catalog.pg_roles cc_r WHERE cc_r.oid OPERATOR(pg_catalog.=) e.grantor)) END, CASE WHEN e.grantee OPERATOR(pg_catalog.=) 0::pg_catalog.oid THEN '{"public":true}'::pg_catalog.jsonb ELSE pg_catalog.to_jsonb((SELECT cc_r.rolname::pg_catalog.text FROM pg_catalog.pg_roles cc_r WHERE cc_r.oid OPERATOR(pg_catalog.=) e.grantee)) END, e.privilege_type, e.is_grantable)
                 FROM pg_catalog.pg_attribute a, pg_catalog.aclexplode(a.attacl) e
                WHERE a.attrelid OPERATOR(pg_catalog.=) hh.oid AND a.attnum OPERATOR(pg_catalog.>) 0 AND NOT a.attisdropped) z(z)),
                   'politicas', (SELECT pg_catalog.jsonb_agg(z.z ORDER BY z.z::pg_catalog.text COLLATE pg_catalog."C") FROM (SELECT pg_catalog.jsonb_build_array(o.polname::pg_catalog.text, o.polcmd::pg_catalog.text, o.polpermissive,
                   (SELECT pg_catalog.jsonb_agg(CASE WHEN x.x OPERATOR(pg_catalog.=) 0::pg_catalog.oid THEN '{"public":true}'::pg_catalog.jsonb ELSE pg_catalog.to_jsonb((SELECT cc_r.rolname::pg_catalog.text FROM pg_catalog.pg_roles cc_r WHERE cc_r.oid OPERATOR(pg_catalog.=) x.x)) END ORDER BY (CASE WHEN x.x OPERATOR(pg_catalog.=) 0::pg_catalog.oid THEN '{"public":true}'::pg_catalog.jsonb ELSE pg_catalog.to_jsonb((SELECT cc_r.rolname::pg_catalog.text FROM pg_catalog.pg_roles cc_r WHERE cc_r.oid OPERATOR(pg_catalog.=) x.x)) END)::pg_catalog.text COLLATE pg_catalog."C") FROM pg_catalog.unnest(o.polroles) x(x)),
                   pg_catalog.md5(pg_catalog.pg_get_expr(o.polqual, o.polrelid)), pg_catalog.md5(pg_catalog.pg_get_expr(o.polwithcheck, o.polrelid)),
                   (SELECT pg_catalog.jsonb_agg(f.f::pg_catalog.regprocedure::pg_catalog.text ORDER BY f.f::pg_catalog.regprocedure::pg_catalog.text COLLATE pg_catalog."C") FROM (SELECT d.refobjid FROM pg_catalog.pg_depend d WHERE d.classid OPERATOR(pg_catalog.=) 'pg_catalog.pg_policy'::pg_catalog.regclass AND d.objid OPERATOR(pg_catalog.=) o.oid
           AND d.refclassid OPERATOR(pg_catalog.=) 'pg_catalog.pg_proc'::pg_catalog.regclass
        UNION SELECT q.oprcode::pg_catalog.oid FROM pg_catalog.pg_depend d JOIN pg_catalog.pg_operator q ON q.oid OPERATOR(pg_catalog.=) d.refobjid
         WHERE d.classid OPERATOR(pg_catalog.=) 'pg_catalog.pg_policy'::pg_catalog.regclass AND d.objid OPERATOR(pg_catalog.=) o.oid AND d.refclassid OPERATOR(pg_catalog.=) 'pg_catalog.pg_operator'::pg_catalog.regclass
        UNION SELECT k.castfunc FROM pg_catalog.pg_depend d JOIN pg_catalog.pg_cast k ON k.oid OPERATOR(pg_catalog.=) d.refobjid
         WHERE d.classid OPERATOR(pg_catalog.=) 'pg_catalog.pg_policy'::pg_catalog.regclass AND d.objid OPERATOR(pg_catalog.=) o.oid AND d.refclassid OPERATOR(pg_catalog.=) 'pg_catalog.pg_cast'::pg_catalog.regclass
           AND k.castfunc OPERATOR(pg_catalog.<>) 0::pg_catalog.oid) f(f)))
                 FROM pg_catalog.pg_policy o WHERE o.polrelid OPERATOR(pg_catalog.=) hh.oid) z(z)),
                   'indices', (SELECT pg_catalog.jsonb_agg(z.z ORDER BY z.z::pg_catalog.text COLLATE pg_catalog."C") FROM (SELECT pg_catalog.jsonb_build_array(i.indisunique, i.indisprimary, i.indisexclusion, i.indnullsnotdistinct, i.indimmediate, i.indisvalid, i.indisreplident, i.indnkeyatts,
                   (SELECT m.amname::pg_catalog.text FROM pg_catalog.pg_class ic JOIN pg_catalog.pg_am m ON m.oid OPERATOR(pg_catalog.=) ic.relam WHERE ic.oid OPERATOR(pg_catalog.=) i.indexrelid),
                   (SELECT pg_catalog.jsonb_agg(pg_catalog.jsonb_build_array(pg_catalog.pg_get_indexdef(i.indexrelid, k.k, true),
                     (SELECT cl.oid::pg_catalog.regcollation::pg_catalog.text FROM pg_catalog.pg_collation cl WHERE cl.oid OPERATOR(pg_catalog.=) (i.indcollation::pg_catalog.oid[])[k.k OPERATOR(pg_catalog.-) 1]),
                     (SELECT oc.opcnamespace::pg_catalog.regnamespace::pg_catalog.text OPERATOR(pg_catalog.||) '.' OPERATOR(pg_catalog.||) oc.opcname::pg_catalog.text FROM pg_catalog.pg_opclass oc WHERE oc.oid OPERATOR(pg_catalog.=) (i.indclass::pg_catalog.oid[])[k.k OPERATOR(pg_catalog.-) 1]),
                     (i.indoption::pg_catalog.int2[])[k.k OPERATOR(pg_catalog.-) 1],
                     (SELECT pg_catalog.to_jsonb(ia.attoptions) FROM pg_catalog.pg_attribute ia WHERE ia.attrelid OPERATOR(pg_catalog.=) i.indexrelid AND ia.attnum OPERATOR(pg_catalog.=) k.k))
                   ORDER BY k.k) FROM pg_catalog.generate_series(1, i.indnatts::pg_catalog.int4) k(k)), pg_catalog.md5(pg_catalog.pg_get_expr(i.indpred, i.indrelid)),
                   EXISTS (SELECT FROM pg_catalog.pg_inherits x WHERE x.inhrelid OPERATOR(pg_catalog.=) i.indexrelid))
                 FROM pg_catalog.pg_index i WHERE i.indrelid OPERATOR(pg_catalog.=) hh.oid) z(z)), 'replica', hh.relreplident::pg_catalog.text,
                   'restricciones', (SELECT pg_catalog.jsonb_agg(z.z ORDER BY z.z::pg_catalog.text COLLATE pg_catalog."C") FROM (SELECT pg_catalog.jsonb_build_array(CASE WHEN k.contype OPERATOR(pg_catalog.=) 'c' OR (k.conislocal AND k.contype OPERATOR(pg_catalog.=) ANY (ARRAY['u', 'p', 'x']::pg_catalog."char"[])) THEN k.conname::pg_catalog.text END, k.contype::pg_catalog.text, k.conislocal, k.connoinherit, k.convalidated, k.condeferrable, k.condeferred,
                   pg_catalog.md5(pg_catalog.pg_get_constraintdef(k.oid)))
                 FROM pg_catalog.pg_constraint k WHERE k.conrelid OPERATOR(pg_catalog.=) hh.oid) z(z)),
                   'columnas', (SELECT pg_catalog.jsonb_agg(z.z ORDER BY z.z::pg_catalog.text COLLATE pg_catalog."C") FROM (SELECT pg_catalog.jsonb_build_array(a.attname::pg_catalog.text, pg_catalog.format_type(a.atttypid, a.atttypmod), a.attnotnull,
                   pg_catalog.md5(pg_catalog.pg_get_expr(d.adbin, d.adrelid)), a.attgenerated::pg_catalog.text, a.attidentity::pg_catalog.text,
                   CASE WHEN a.attcollation OPERATOR(pg_catalog.<>) 0::pg_catalog.oid THEN a.attcollation::pg_catalog.regcollation::pg_catalog.text END)
                 FROM pg_catalog.pg_attribute a LEFT JOIN pg_catalog.pg_attrdef d ON d.adrelid OPERATOR(pg_catalog.=) a.attrelid AND d.adnum OPERATOR(pg_catalog.=) a.attnum
                WHERE a.attrelid OPERATOR(pg_catalog.=) hh.oid AND a.attnum OPERATOR(pg_catalog.>) 0 AND NOT a.attisdropped) z(z)),
                   'clave', pg_catalog.pg_get_partkeydef(hh.oid),
                   'estrategia_padre', (SELECT x.partstrat::pg_catalog.text FROM pg_catalog.pg_partitioned_table x WHERE x.partrelid OPERATOR(pg_catalog.=) pt.parentrelid)) p FROM pg_catalog.pg_partition_tree(c.oid) pt JOIN pg_catalog.pg_class hh ON hh.oid OPERATOR(pg_catalog.=) pt.relid WHERE pt.level OPERATOR(pg_catalog.>) 0) y GROUP BY y.nv) z), 'limites_hijas', (SELECT pg_catalog.jsonb_agg(pg_catalog.jsonb_build_array(pt.level, pt.parentrelid::pg_catalog.regclass::pg_catalog.text, hh.oid::pg_catalog.regclass::pg_catalog.text,
                   pg_catalog.pg_get_expr(hh.relpartbound, hh.oid), pg_catalog.jsonb_build_object('relkind', hh.relkind::pg_catalog.text, 'relowner', (SELECT cc_r.rolname::pg_catalog.text FROM pg_catalog.pg_roles cc_r WHERE cc_r.oid OPERATOR(pg_catalog.=) hh.relowner),
                     'relacl', pg_catalog.to_jsonb(hh.relacl::pg_catalog.text[]), 'relrowsecurity', hh.relrowsecurity, 'relforcerowsecurity', hh.relforcerowsecurity,
                     'relpersistence', hh.relpersistence::pg_catalog.text, 'reloptions', pg_catalog.to_jsonb(hh.reloptions::pg_catalog.text[]),
                     'relreplident', hh.relreplident::pg_catalog.text, 'relispartition', hh.relispartition,
                     'relam', (SELECT m.amname::pg_catalog.text FROM pg_catalog.pg_am m WHERE m.oid OPERATOR(pg_catalog.=) hh.relam),
                     'reltablespace', CASE WHEN hh.reltablespace OPERATOR(pg_catalog.=) 0::pg_catalog.oid THEN '{"defecto":true}'::pg_catalog.jsonb
                       ELSE pg_catalog.to_jsonb((SELECT ts.spcname::pg_catalog.text FROM pg_catalog.pg_tablespace ts WHERE ts.oid OPERATOR(pg_catalog.=) hh.reltablespace)) END),
                   (SELECT pg_catalog.jsonb_agg(pg_catalog.jsonb_build_array(k.contype::pg_catalog.text, k.conname::pg_catalog.text, k.conislocal)
                   ORDER BY k.contype::pg_catalog.text COLLATE pg_catalog."C", k.conname::pg_catalog.text COLLATE pg_catalog."C")
                 FROM pg_catalog.pg_constraint k WHERE k.conrelid OPERATOR(pg_catalog.=) hh.oid AND k.contype OPERATOR(pg_catalog.=) ANY (ARRAY['u', 'p', 'x', 'f']::pg_catalog."char"[]))) ORDER BY pt.level, hh.oid::pg_catalog.regclass::pg_catalog.text COLLATE pg_catalog."C")
          FROM pg_catalog.pg_partition_tree(c.oid) pt JOIN pg_catalog.pg_class hh ON hh.oid OPERATOR(pg_catalog.=) pt.relid WHERE pt.level OPERATOR(pg_catalog.>) 0), 'orden', (SELECT pg_catalog.jsonb_agg(a.attname::pg_catalog.text ORDER BY a.attnum) FROM pg_catalog.pg_attribute a
                WHERE a.attrelid OPERATOR(pg_catalog.=) c.oid AND a.attnum OPERATOR(pg_catalog.>) 0 AND NOT a.attisdropped), 'funciones_hijas', (SELECT pg_catalog.jsonb_object_agg(f.f::pg_catalog.regprocedure::pg_catalog.text, (SELECT pg_catalog.jsonb_build_object(
        'dueño', (SELECT cc_r.rolname::pg_catalog.text FROM pg_catalog.pg_roles cc_r WHERE cc_r.oid OPERATOR(pg_catalog.=) p.proowner),
        'dueño_rol', (SELECT pg_catalog.jsonb_build_object('super', r.rolsuper, 'bypassrls', r.rolbypassrls, 'login', r.rolcanlogin, 'inherit', r.rolinherit,
          'createrole', r.rolcreaterole, 'createdb', r.rolcreatedb, 'replication', r.rolreplication,
          'config', (SELECT pg_catalog.jsonb_agg(z.z ORDER BY z.z COLLATE pg_catalog."C") FROM pg_catalog.unnest(r.rolconfig) z(z)),
          'miembro_de', (WITH RECURSIVE cc_up(oid) AS (SELECT r.oid UNION SELECT m.roleid FROM pg_catalog.pg_auth_members m JOIN cc_up ON m.member OPERATOR(pg_catalog.=) cc_up.oid)
            SELECT pg_catalog.jsonb_agg(pg_catalog.jsonb_build_array((SELECT cc_r.rolname::pg_catalog.text FROM pg_catalog.pg_roles cc_r WHERE cc_r.oid OPERATOR(pg_catalog.=) m.member), (SELECT cc_r.rolname::pg_catalog.text FROM pg_catalog.pg_roles cc_r WHERE cc_r.oid OPERATOR(pg_catalog.=) m.roleid),
                     m.admin_option, m.inherit_option, m.set_option, (SELECT u.rolsuper OR u.rolbypassrls FROM pg_catalog.pg_roles u WHERE u.oid OPERATOR(pg_catalog.=) m.roleid))
                     ORDER BY (SELECT cc_r.rolname::pg_catalog.text FROM pg_catalog.pg_roles cc_r WHERE cc_r.oid OPERATOR(pg_catalog.=) m.member) COLLATE pg_catalog."C", (SELECT cc_r.rolname::pg_catalog.text FROM pg_catalog.pg_roles cc_r WHERE cc_r.oid OPERATOR(pg_catalog.=) m.roleid) COLLATE pg_catalog."C")
              FROM pg_catalog.pg_auth_members m WHERE m.member OPERATOR(pg_catalog.=) ANY (SELECT cc_up.oid FROM cc_up)))
        FROM pg_catalog.pg_roles r WHERE r.oid OPERATOR(pg_catalog.=) p.proowner),
        'acl', pg_catalog.to_jsonb(p.proacl::pg_catalog.text[]),
        'ret', p.prorettype::pg_catalog.regtype::pg_catalog.text,
        'setof', p.proretset,
        'args', (SELECT pg_catalog.jsonb_agg(t.t::pg_catalog.regtype::pg_catalog.text ORDER BY t.o) FROM pg_catalog.unnest(p.proargtypes::pg_catalog.oid[]) WITH ORDINALITY t(t, o)),
        'todos', (SELECT pg_catalog.jsonb_agg(t.t::pg_catalog.regtype::pg_catalog.text ORDER BY t.o) FROM pg_catalog.unnest(p.proallargtypes) WITH ORDINALITY t(t, o)),
        'modos', pg_catalog.to_jsonb(p.proargmodes::pg_catalog.text[]),
        'nombres', pg_catalog.to_jsonb(p.proargnames),
        'ndefaults', p.pronargdefaults,
        'defaults', pg_catalog.md5(pg_catalog.pg_get_expr(p.proargdefaults, 0::pg_catalog.oid)),
        'variadic', p.provariadic::pg_catalog.regtype::pg_catalog.text,
        'config', (SELECT pg_catalog.jsonb_agg(c.c ORDER BY c.c COLLATE pg_catalog."C") FROM pg_catalog.unnest(p.proconfig) c(c)),
        'vol', p.provolatile::pg_catalog.text,
        'strict', p.proisstrict,
        'definer', p.prosecdef,
        'leakproof', p.proleakproof,
        'par', p.proparallel::pg_catalog.text,
        'cost', p.procost,
        'rows', p.prorows,
        'kind', p.prokind::pg_catalog.text,
        'lang', l.lanname::pg_catalog.text,
        'soporte', p.prosupport::pg_catalog.text,
        'bin', p.probin,
        'cuerpo', pg_catalog.md5(p.prosrc),
        'sqlbody', pg_catalog.md5(pg_catalog.pg_get_function_sqlbody(p.oid)),
        'trf', (SELECT pg_catalog.jsonb_agg(t.t::pg_catalog.regtype::pg_catalog.text ORDER BY t.o) FROM pg_catalog.unnest(p.protrftypes) WITH ORDINALITY t(t, o)),
        'rettipo', (SELECT pg_catalog.jsonb_agg(pg_catalog.jsonb_build_array(a.attname::pg_catalog.text, pg_catalog.format_type(a.atttypid, a.atttypmod)) ORDER BY a.attnum)
          FROM pg_catalog.pg_type y JOIN pg_catalog.pg_attribute a ON a.attrelid OPERATOR(pg_catalog.=) y.typrelid
         WHERE y.oid OPERATOR(pg_catalog.=) p.prorettype AND a.attnum OPERATOR(pg_catalog.>) 0 AND NOT a.attisdropped),
        'homonimos', (SELECT pg_catalog.jsonb_agg(o.oid::pg_catalog.regprocedure::pg_catalog.text ORDER BY o.oid::pg_catalog.regprocedure::pg_catalog.text COLLATE pg_catalog."C")
          FROM pg_catalog.pg_proc o WHERE o.proname OPERATOR(pg_catalog.=) p.proname AND o.pronamespace OPERATOR(pg_catalog.=) p.pronamespace),
        'fila', ((pg_catalog.to_jsonb(p) OPERATOR(pg_catalog.-) (SELECT pg_catalog.array_agg(a.attname::pg_catalog.text) FROM pg_catalog.pg_attribute a
         WHERE a.attrelid OPERATOR(pg_catalog.=) 'pg_catalog.pg_proc'::pg_catalog.regclass AND a.attnum OPERATOR(pg_catalog.>) 0
           AND (pg_catalog.format_type(a.atttypid, NULL) OPERATOR(pg_catalog.=) ANY (ARRAY['oid', 'oid[]', 'regproc', 'regproc[]', 'regprocedure', 'regclass', 'regtype', 'regtype[]', 'regnamespace', 'regrole', 'regcollation',
                   'regoperator', 'regconfig', 'regdictionary', 'oidvector', 'int2vector', 'pg_node_tree', 'xid', 'xid8', 'pg_lsn']::pg_catalog.text[]) OR a.atttypid OPERATOR(pg_catalog.=) 'pg_catalog.timestamptz'::pg_catalog.regtype OR a.attname OPERATOR(pg_catalog.=) ANY (ARRAY['prosrc', 'proname']::pg_catalog.name[]))))
       OPERATOR(pg_catalog.||) COALESCE((SELECT pg_catalog.jsonb_object_agg(a.attname::pg_catalog.text,
           pg_catalog.to_jsonb(pg_catalog.timezone('UTC'::pg_catalog.text, (pg_catalog.to_jsonb(p) OPERATOR(pg_catalog.->>) a.attname::pg_catalog.text)::pg_catalog.timestamptz)))
         FROM pg_catalog.pg_attribute a WHERE a.attrelid OPERATOR(pg_catalog.=) 'pg_catalog.pg_proc'::pg_catalog.regclass AND a.attnum OPERATOR(pg_catalog.>) 0
           AND a.atttypid OPERATOR(pg_catalog.=) 'pg_catalog.timestamptz'::pg_catalog.regtype AND NOT (false OR a.attname OPERATOR(pg_catalog.=) ANY (ARRAY['prosrc', 'proname']::pg_catalog.name[]))), '{}'::pg_catalog.jsonb))) FROM pg_catalog.pg_proc p JOIN pg_catalog.pg_language l ON l.oid OPERATOR(pg_catalog.=) p.prolang WHERE p.oid OPERATOR(pg_catalog.=) f.f)) FROM (SELECT DISTINCT x.f
          FROM pg_catalog.pg_partition_tree(c.oid) pt JOIN pg_catalog.pg_class hh ON hh.oid OPERATOR(pg_catalog.=) pt.relid JOIN pg_catalog.pg_policy o ON o.polrelid OPERATOR(pg_catalog.=) hh.oid, LATERAL (SELECT d.refobjid FROM pg_catalog.pg_depend d WHERE d.classid OPERATOR(pg_catalog.=) 'pg_catalog.pg_policy'::pg_catalog.regclass AND d.objid OPERATOR(pg_catalog.=) o.oid
           AND d.refclassid OPERATOR(pg_catalog.=) 'pg_catalog.pg_proc'::pg_catalog.regclass
        UNION SELECT q.oprcode::pg_catalog.oid FROM pg_catalog.pg_depend d JOIN pg_catalog.pg_operator q ON q.oid OPERATOR(pg_catalog.=) d.refobjid
         WHERE d.classid OPERATOR(pg_catalog.=) 'pg_catalog.pg_policy'::pg_catalog.regclass AND d.objid OPERATOR(pg_catalog.=) o.oid AND d.refclassid OPERATOR(pg_catalog.=) 'pg_catalog.pg_operator'::pg_catalog.regclass
        UNION SELECT k.castfunc FROM pg_catalog.pg_depend d JOIN pg_catalog.pg_cast k ON k.oid OPERATOR(pg_catalog.=) d.refobjid
         WHERE d.classid OPERATOR(pg_catalog.=) 'pg_catalog.pg_policy'::pg_catalog.regclass AND d.objid OPERATOR(pg_catalog.=) o.oid AND d.refclassid OPERATOR(pg_catalog.=) 'pg_catalog.pg_cast'::pg_catalog.regclass
           AND k.castfunc OPERATOR(pg_catalog.<>) 0::pg_catalog.oid) x(f)
         WHERE pt.level OPERATOR(pg_catalog.>) 0) f))::pg_catalog.text
        FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid OPERATOR(pg_catalog.=) c.relnamespace
       WHERE c.relkind OPERATOR(pg_catalog.=) ANY (ARRAY['r', 'p', 'v', 'm', 'f', 'S']::pg_catalog."char"[]) AND NOT c.relnamespace OPERATOR(pg_catalog.=) ANY (SELECT n.oid FROM pg_catalog.pg_namespace n
         WHERE n.nspname OPERATOR(pg_catalog.=) 'public' OR (n.nspowner OPERATOR(pg_catalog.=) (SELECT r.oid FROM pg_catalog.pg_roles r WHERE r.rolname OPERATOR(pg_catalog.=) 'postgres')
           AND n.nspname OPERATOR(pg_catalog.<>) ALL (ARRAY['pg_catalog', 'information_schema', 'pg_toast']::pg_catalog.name[]) AND n.nspname::pg_catalog.text OPERATOR(pg_catalog.!~) '^pg_'))
         AND n.nspname OPERATOR(pg_catalog.<>) ALL (ARRAY['pg_catalog', 'information_schema', 'pg_toast']::pg_catalog.name[])
         AND n.nspname::pg_catalog.text OPERATOR(pg_catalog.!~) '^pg_(temp|toast_temp)_'
         -- orden 1-113: una partición cuya raíz no es de la app va en 'hijas' de su raíz, sin clave propia (crear, borrar,
         -- renombrar o mover los límites de una partición diaria no mueve la huella)
         AND NOT (c.relispartition AND NOT (SELECT rr.relnamespace FROM pg_catalog.pg_class rr WHERE rr.oid OPERATOR(pg_catalog.=) pg_catalog.pg_partition_root(c.oid)::pg_catalog.oid) OPERATOR(pg_catalog.=) ANY (SELECT n.oid FROM pg_catalog.pg_namespace n
         WHERE n.nspname OPERATOR(pg_catalog.=) 'public' OR (n.nspowner OPERATOR(pg_catalog.=) (SELECT r.oid FROM pg_catalog.pg_roles r WHERE r.rolname OPERATOR(pg_catalog.=) 'postgres')
           AND n.nspname OPERATOR(pg_catalog.<>) ALL (ARRAY['pg_catalog', 'information_schema', 'pg_toast']::pg_catalog.name[]) AND n.nspname::pg_catalog.text OPERATOR(pg_catalog.!~) '^pg_')))
      UNION ALL
      -- CANON9-03 (v10): la COBERTURA de las particiones de plataforma, en una clave aparte por raíz: un contrato (estrategia,
      -- DEFAULT, rangos contiguos, hash completo) por nivel, sin rangos ni nombres: el ciclo diario no la mueve
      SELECT 'cob:' OPERATOR(pg_catalog.||) c.oid::pg_catalog.regclass::pg_catalog.text, (SELECT pg_catalog.jsonb_object_agg(z.nv::pg_catalog.text, z.cs) FROM (SELECT y.nv, pg_catalog.jsonb_agg(y.k ORDER BY y.k::pg_catalog.text COLLATE pg_catalog."C") cs
          FROM (SELECT DISTINCT pt.level nv, (WITH cb(b) AS (SELECT pg_catalog.pg_get_expr(ch.relpartbound, ch.oid) FROM pg_catalog.pg_inherits ih JOIN pg_catalog.pg_class ch ON ch.oid OPERATOR(pg_catalog.=) ih.inhrelid
                                WHERE ih.inhparent OPERATOR(pg_catalog.=) hh.oid),
            -- CANON10-04 (v11): cada valor es un literal entrecomillado (con '' dentro) o un token sin comillas ni paréntesis;
            -- «) TO (» solo se reconoce FUERA de un literal. Un límite que no se lee así PARA (ilegible)
            cr(f, t) AS (SELECT m.m[1], m.m[2] FROM cb, pg_catalog.regexp_match(cb.b, '^FOR VALUES FROM \(((?:''(?:[^'']|'''')*''|[^''()])*)\) TO \(((?:''(?:[^'']|'''')*''|[^''()])*)\)$') m(m) WHERE m.m IS NOT NULL)
       SELECT pg_catalog.jsonb_build_object('estrategia', (SELECT x.partstrat::pg_catalog.text FROM pg_catalog.pg_partitioned_table x WHERE x.partrelid OPERATOR(pg_catalog.=) hh.oid),
         'con_default', EXISTS (SELECT FROM cb WHERE cb.b OPERATOR(pg_catalog.=) 'DEFAULT'),
         'ilegible', EXISTS (SELECT FROM cb WHERE cb.b OPERATOR(pg_catalog.<>) 'DEFAULT' AND cb.b OPERATOR(pg_catalog.!~) '^FOR VALUES FROM \(((?:''(?:[^'']|'''')*''|[^''()])*)\) TO \(((?:''(?:[^'']|'''')*''|[^''()])*)\)$'
                       AND cb.b OPERATOR(pg_catalog.!~) '^FOR VALUES WITH \(modulus \d+, remainder \d+\)$' AND cb.b OPERATOR(pg_catalog.!~) '^FOR VALUES IN \(((?:''(?:[^'']|'''')*''|[^''()])*)\)$'),
         'contigua', (SELECT pg_catalog.count(*) FROM cr WHERE cr.t OPERATOR(pg_catalog.<>) ALL (SELECT cr2.f FROM cr cr2)) OPERATOR(pg_catalog.<=) 1
                 AND (SELECT pg_catalog.count(*) FROM cr WHERE cr.f OPERATOR(pg_catalog.<>) ALL (SELECT cr2.t FROM cr cr2)) OPERATOR(pg_catalog.<=) 1,
         'hash_completa', pg_catalog.round((SELECT COALESCE(pg_catalog.sum(1::pg_catalog.numeric OPERATOR(pg_catalog./) m.m[1]::pg_catalog.numeric), 0::pg_catalog.numeric)
                 FROM cb, pg_catalog.regexp_match(cb.b, '^FOR VALUES WITH \(modulus (\d+), remainder \d+\)$') m(m) WHERE m.m IS NOT NULL), 10) OPERATOR(pg_catalog.=) 1::pg_catalog.numeric)) k FROM pg_catalog.pg_partition_tree(c.oid) pt JOIN pg_catalog.pg_class hh ON hh.oid OPERATOR(pg_catalog.=) pt.relid WHERE hh.relkind OPERATOR(pg_catalog.=) 'p') y GROUP BY y.nv) z)::pg_catalog.text
        FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid OPERATOR(pg_catalog.=) c.relnamespace WHERE c.relkind OPERATOR(pg_catalog.=) ANY (ARRAY['r', 'p', 'v', 'm', 'f', 'S']::pg_catalog."char"[]) AND NOT c.relnamespace OPERATOR(pg_catalog.=) ANY (SELECT n.oid FROM pg_catalog.pg_namespace n
         WHERE n.nspname OPERATOR(pg_catalog.=) 'public' OR (n.nspowner OPERATOR(pg_catalog.=) (SELECT r.oid FROM pg_catalog.pg_roles r WHERE r.rolname OPERATOR(pg_catalog.=) 'postgres')
           AND n.nspname OPERATOR(pg_catalog.<>) ALL (ARRAY['pg_catalog', 'information_schema', 'pg_toast']::pg_catalog.name[]) AND n.nspname::pg_catalog.text OPERATOR(pg_catalog.!~) '^pg_'))
         AND n.nspname OPERATOR(pg_catalog.<>) ALL (ARRAY['pg_catalog', 'information_schema', 'pg_toast']::pg_catalog.name[])
         AND n.nspname::pg_catalog.text OPERATOR(pg_catalog.!~) '^pg_(temp|toast_temp)_' AND c.relkind OPERATOR(pg_catalog.=) 'p' AND NOT (c.relispartition AND NOT (SELECT rr.relnamespace FROM pg_catalog.pg_class rr WHERE rr.oid OPERATOR(pg_catalog.=) pg_catalog.pg_partition_root(c.oid)::pg_catalog.oid) OPERATOR(pg_catalog.=) ANY (SELECT n.oid FROM pg_catalog.pg_namespace n
         WHERE n.nspname OPERATOR(pg_catalog.=) 'public' OR (n.nspowner OPERATOR(pg_catalog.=) (SELECT r.oid FROM pg_catalog.pg_roles r WHERE r.rolname OPERATOR(pg_catalog.=) 'postgres')
           AND n.nspname OPERATOR(pg_catalog.<>) ALL (ARRAY['pg_catalog', 'information_schema', 'pg_toast']::pg_catalog.name[]) AND n.nspname::pg_catalog.text OPERATOR(pg_catalog.!~) '^pg_')))      UNION ALL
      -- las clases de operadores de la app en una familia de fuera de la app (la familia no tiene clave propia)
      SELECT 'opc:' OPERATOR(pg_catalog.||) c.opcnamespace::pg_catalog.regnamespace::pg_catalog.text OPERATOR(pg_catalog.||) '.' OPERATOR(pg_catalog.||) c.opcname::pg_catalog.text,
             pg_catalog.jsonb_build_object('familia', (SELECT f.opfnamespace::pg_catalog.regnamespace::pg_catalog.text OPERATOR(pg_catalog.||) '.' OPERATOR(pg_catalog.||) f.opfname::pg_catalog.text
                 FROM pg_catalog.pg_opfamily f WHERE f.oid OPERATOR(pg_catalog.=) c.opcfamily), 'metodo', (SELECT m.amname::pg_catalog.text FROM pg_catalog.pg_am m WHERE m.oid OPERATOR(pg_catalog.=) c.opcmethod),
               'tipo', CASE WHEN c.opcintype OPERATOR(pg_catalog.=) 0::pg_catalog.oid THEN NULL ELSE c.opcintype::pg_catalog.regtype::pg_catalog.text END, 'clave', CASE WHEN c.opckeytype OPERATOR(pg_catalog.=) 0::pg_catalog.oid THEN NULL ELSE c.opckeytype::pg_catalog.regtype::pg_catalog.text END, 'fila', ((pg_catalog.to_jsonb(c) OPERATOR(pg_catalog.-) (SELECT pg_catalog.array_agg(a.attname::pg_catalog.text) FROM pg_catalog.pg_attribute a
         WHERE a.attrelid OPERATOR(pg_catalog.=) 'pg_catalog.pg_opclass'::pg_catalog.regclass AND a.attnum OPERATOR(pg_catalog.>) 0
           AND (pg_catalog.format_type(a.atttypid, NULL) OPERATOR(pg_catalog.=) ANY (ARRAY['oid', 'oid[]', 'regproc', 'regproc[]', 'regprocedure', 'regclass', 'regtype', 'regtype[]', 'regnamespace', 'regrole', 'regcollation',
                   'regoperator', 'regconfig', 'regdictionary', 'oidvector', 'int2vector', 'pg_node_tree', 'xid', 'xid8', 'pg_lsn']::pg_catalog.text[]) OR a.atttypid OPERATOR(pg_catalog.=) 'pg_catalog.timestamptz'::pg_catalog.regtype OR a.attname OPERATOR(pg_catalog.=) ANY (ARRAY['opcname']::pg_catalog.name[]))))
       OPERATOR(pg_catalog.||) COALESCE((SELECT pg_catalog.jsonb_object_agg(a.attname::pg_catalog.text,
           pg_catalog.to_jsonb(pg_catalog.timezone('UTC'::pg_catalog.text, (pg_catalog.to_jsonb(c) OPERATOR(pg_catalog.->>) a.attname::pg_catalog.text)::pg_catalog.timestamptz)))
         FROM pg_catalog.pg_attribute a WHERE a.attrelid OPERATOR(pg_catalog.=) 'pg_catalog.pg_opclass'::pg_catalog.regclass AND a.attnum OPERATOR(pg_catalog.>) 0
           AND a.atttypid OPERATOR(pg_catalog.=) 'pg_catalog.timestamptz'::pg_catalog.regtype AND NOT (false OR a.attname OPERATOR(pg_catalog.=) ANY (ARRAY['opcname']::pg_catalog.name[]))), '{}'::pg_catalog.jsonb)))::pg_catalog.text
        FROM pg_catalog.pg_opclass c WHERE c.opcnamespace OPERATOR(pg_catalog.=) ANY (SELECT n.oid FROM pg_catalog.pg_namespace n
         WHERE n.nspname OPERATOR(pg_catalog.=) 'public' OR (n.nspowner OPERATOR(pg_catalog.=) (SELECT r.oid FROM pg_catalog.pg_roles r WHERE r.rolname OPERATOR(pg_catalog.=) 'postgres')
           AND n.nspname OPERATOR(pg_catalog.<>) ALL (ARRAY['pg_catalog', 'information_schema', 'pg_toast']::pg_catalog.name[]) AND n.nspname::pg_catalog.text OPERATOR(pg_catalog.!~) '^pg_'))
         AND NOT EXISTS (SELECT FROM pg_catalog.pg_opfamily f WHERE f.oid OPERATOR(pg_catalog.=) c.opcfamily AND f.opfnamespace OPERATOR(pg_catalog.=) ANY (SELECT n.oid FROM pg_catalog.pg_namespace n
         WHERE n.nspname OPERATOR(pg_catalog.=) 'public' OR (n.nspowner OPERATOR(pg_catalog.=) (SELECT r.oid FROM pg_catalog.pg_roles r WHERE r.rolname OPERATOR(pg_catalog.=) 'postgres')
           AND n.nspname OPERATOR(pg_catalog.<>) ALL (ARRAY['pg_catalog', 'information_schema', 'pg_toast']::pg_catalog.name[]) AND n.nspname::pg_catalog.text OPERATOR(pg_catalog.!~) '^pg_')))
      UNION ALL
      -- los comentarios y las etiquetas de seguridad de los objetos de la app (pg_graphql lee directivas de los comentarios)
      SELECT 'comentarios', (SELECT pg_catalog.jsonb_agg(pg_catalog.jsonb_build_array(z.o, z.m) ORDER BY z.o COLLATE pg_catalog."C", z.m)
          FROM (SELECT pg_catalog.pg_describe_object(d.classoid, d.objoid, d.objsubid) o, pg_catalog.md5(d.description) m
                  FROM pg_catalog.pg_description d, pg_catalog.pg_identify_object(d.classoid, d.objoid, d.objsubid) i
                 WHERE i.schema OPERATOR(pg_catalog.=) ANY (SELECT n.nspname::pg_catalog.text FROM pg_catalog.pg_namespace n WHERE n.oid OPERATOR(pg_catalog.=) ANY (SELECT n.oid FROM pg_catalog.pg_namespace n
         WHERE n.nspname OPERATOR(pg_catalog.=) 'public' OR (n.nspowner OPERATOR(pg_catalog.=) (SELECT r.oid FROM pg_catalog.pg_roles r WHERE r.rolname OPERATOR(pg_catalog.=) 'postgres')
           AND n.nspname OPERATOR(pg_catalog.<>) ALL (ARRAY['pg_catalog', 'information_schema', 'pg_toast']::pg_catalog.name[]) AND n.nspname::pg_catalog.text OPERATOR(pg_catalog.!~) '^pg_'))) OR (d.classoid OPERATOR(pg_catalog.=) 'pg_catalog.pg_namespace'::pg_catalog.regclass AND d.objoid OPERATOR(pg_catalog.=) ANY (SELECT n.oid FROM pg_catalog.pg_namespace n
         WHERE n.nspname OPERATOR(pg_catalog.=) 'public' OR (n.nspowner OPERATOR(pg_catalog.=) (SELECT r.oid FROM pg_catalog.pg_roles r WHERE r.rolname OPERATOR(pg_catalog.=) 'postgres')
           AND n.nspname OPERATOR(pg_catalog.<>) ALL (ARRAY['pg_catalog', 'information_schema', 'pg_toast']::pg_catalog.name[]) AND n.nspname::pg_catalog.text OPERATOR(pg_catalog.!~) '^pg_')))) z)::pg_catalog.text
      UNION ALL
      SELECT 'etiquetas', (SELECT pg_catalog.jsonb_agg(pg_catalog.jsonb_build_array(z.o, z.p, z.m) ORDER BY z.o COLLATE pg_catalog."C", z.p COLLATE pg_catalog."C")
          FROM (SELECT pg_catalog.pg_describe_object(l.classoid, l.objoid, l.objsubid) o, l.provider::pg_catalog.text p, pg_catalog.md5(l.label) m
                  FROM pg_catalog.pg_seclabel l, pg_catalog.pg_identify_object(l.classoid, l.objoid, l.objsubid) i
                 WHERE i.schema OPERATOR(pg_catalog.=) ANY (SELECT n.nspname::pg_catalog.text FROM pg_catalog.pg_namespace n WHERE n.oid OPERATOR(pg_catalog.=) ANY (SELECT n.oid FROM pg_catalog.pg_namespace n
         WHERE n.nspname OPERATOR(pg_catalog.=) 'public' OR (n.nspowner OPERATOR(pg_catalog.=) (SELECT r.oid FROM pg_catalog.pg_roles r WHERE r.rolname OPERATOR(pg_catalog.=) 'postgres')
           AND n.nspname OPERATOR(pg_catalog.<>) ALL (ARRAY['pg_catalog', 'information_schema', 'pg_toast']::pg_catalog.name[]) AND n.nspname::pg_catalog.text OPERATOR(pg_catalog.!~) '^pg_')))) z)::pg_catalog.text
      UNION ALL
      SELECT 'dependencias', (SELECT pg_catalog.jsonb_agg(pg_catalog.jsonb_build_array(z.a, z.b, z.t) ORDER BY z.a COLLATE pg_catalog."C", z.b COLLATE pg_catalog."C", z.t)
          FROM (SELECT DISTINCT pg_catalog.pg_describe_object(d.classid, d.objid, d.objsubid) a, pg_catalog.pg_describe_object(d.refclassid, d.refobjid, d.refobjsubid) b, d.deptype::pg_catalog.text t
                  FROM pg_catalog.pg_depend d, pg_catalog.pg_identify_object(d.classid, d.objid, d.objsubid) ia, pg_catalog.pg_identify_object(d.refclassid, d.refobjid, d.refobjsubid) ib
                 WHERE (ia.schema OPERATOR(pg_catalog.=) ANY (SELECT n.nspname::pg_catalog.text FROM pg_catalog.pg_namespace n WHERE n.oid OPERATOR(pg_catalog.=) ANY (SELECT n.oid FROM pg_catalog.pg_namespace n
         WHERE n.nspname OPERATOR(pg_catalog.=) 'public' OR (n.nspowner OPERATOR(pg_catalog.=) (SELECT r.oid FROM pg_catalog.pg_roles r WHERE r.rolname OPERATOR(pg_catalog.=) 'postgres')
           AND n.nspname OPERATOR(pg_catalog.<>) ALL (ARRAY['pg_catalog', 'information_schema', 'pg_toast']::pg_catalog.name[]) AND n.nspname::pg_catalog.text OPERATOR(pg_catalog.!~) '^pg_'))) OR ib.schema OPERATOR(pg_catalog.=) ANY (SELECT n.nspname::pg_catalog.text FROM pg_catalog.pg_namespace n WHERE n.oid OPERATOR(pg_catalog.=) ANY (SELECT n.oid FROM pg_catalog.pg_namespace n
         WHERE n.nspname OPERATOR(pg_catalog.=) 'public' OR (n.nspowner OPERATOR(pg_catalog.=) (SELECT r.oid FROM pg_catalog.pg_roles r WHERE r.rolname OPERATOR(pg_catalog.=) 'postgres')
           AND n.nspname OPERATOR(pg_catalog.<>) ALL (ARRAY['pg_catalog', 'information_schema', 'pg_toast']::pg_catalog.name[]) AND n.nspname::pg_catalog.text OPERATOR(pg_catalog.!~) '^pg_'))))
                   -- la tabla TOAST se llama por el oid de su tabla (pg_toast_NNNN): cambia de una base a otra y no es de la app
                   AND ia.schema IS DISTINCT FROM 'pg_toast' AND ib.schema IS DISTINCT FROM 'pg_toast'
                   -- CANON9-04 (v10): los objetos de una HIJA de plataforma (la hija, sus índices, columnas, defaults, restricciones,
                   -- disparadores y políticas) no se describen por hija: lo que importa va, una vez, en su forma y sus funciones
                   AND NOT EXISTS (SELECT FROM pg_catalog.pg_class hc WHERE (hc.relispartition AND NOT (SELECT rr.relnamespace FROM pg_catalog.pg_class rr WHERE rr.oid OPERATOR(pg_catalog.=) pg_catalog.pg_partition_root(hc.oid)::pg_catalog.oid) OPERATOR(pg_catalog.=) ANY (SELECT n.oid FROM pg_catalog.pg_namespace n
         WHERE n.nspname OPERATOR(pg_catalog.=) 'public' OR (n.nspowner OPERATOR(pg_catalog.=) (SELECT r.oid FROM pg_catalog.pg_roles r WHERE r.rolname OPERATOR(pg_catalog.=) 'postgres')
           AND n.nspname OPERATOR(pg_catalog.<>) ALL (ARRAY['pg_catalog', 'information_schema', 'pg_toast']::pg_catalog.name[]) AND n.nspname::pg_catalog.text OPERATOR(pg_catalog.!~) '^pg_'))) AND hc.oid OPERATOR(pg_catalog.=) CASE
                         WHEN d.classid OPERATOR(pg_catalog.=) 'pg_catalog.pg_class'::pg_catalog.regclass THEN COALESCE((SELECT i.indrelid FROM pg_catalog.pg_index i WHERE i.indexrelid OPERATOR(pg_catalog.=) d.objid), d.objid)
                         WHEN d.classid OPERATOR(pg_catalog.=) 'pg_catalog.pg_policy'::pg_catalog.regclass THEN (SELECT o.polrelid FROM pg_catalog.pg_policy o WHERE o.oid OPERATOR(pg_catalog.=) d.objid)
                         WHEN d.classid OPERATOR(pg_catalog.=) 'pg_catalog.pg_attrdef'::pg_catalog.regclass THEN (SELECT x.adrelid FROM pg_catalog.pg_attrdef x WHERE x.oid OPERATOR(pg_catalog.=) d.objid)
                         WHEN d.classid OPERATOR(pg_catalog.=) 'pg_catalog.pg_constraint'::pg_catalog.regclass THEN (SELECT x.conrelid FROM pg_catalog.pg_constraint x WHERE x.oid OPERATOR(pg_catalog.=) d.objid)
                         WHEN d.classid OPERATOR(pg_catalog.=) 'pg_catalog.pg_trigger'::pg_catalog.regclass THEN (SELECT x.tgrelid FROM pg_catalog.pg_trigger x WHERE x.oid OPERATOR(pg_catalog.=) d.objid)
                         WHEN d.classid OPERATOR(pg_catalog.=) 'pg_catalog.pg_type'::pg_catalog.regclass THEN (SELECT x.typrelid FROM pg_catalog.pg_type x WHERE x.oid OPERATOR(pg_catalog.=) d.objid)
                       END)) z)::pg_catalog.text
      UNION ALL
      SELECT 'global', (WITH cc_db(oid) AS (SELECT d.oid FROM pg_catalog.pg_database d WHERE d.datname OPERATOR(pg_catalog.=) pg_catalog.current_database())
      SELECT pg_catalog.jsonb_build_object(
        'roles', (SELECT pg_catalog.jsonb_object_agg(a.rolname::pg_catalog.text, pg_catalog.jsonb_build_object(
                 'super', a.rolsuper, 'bypassrls', a.rolbypassrls, 'login', a.rolcanlogin, 'inherit', a.rolinherit, 'createrole', a.rolcreaterole,
                 'createdb', a.rolcreatedb, 'replication', a.rolreplication, 'connlimit', a.rolconnlimit, 'validuntil', pg_catalog.date_part('epoch', a.rolvaliduntil),
                 'config', (SELECT pg_catalog.jsonb_agg(z.z ORDER BY z.z COLLATE pg_catalog."C") FROM pg_catalog.unnest(a.rolconfig) z(z)), 'fila', ((pg_catalog.to_jsonb(a) OPERATOR(pg_catalog.-) (SELECT pg_catalog.array_agg(a.attname::pg_catalog.text) FROM pg_catalog.pg_attribute a
         WHERE a.attrelid OPERATOR(pg_catalog.=) 'pg_catalog.pg_roles'::pg_catalog.regclass AND a.attnum OPERATOR(pg_catalog.>) 0
           AND (pg_catalog.format_type(a.atttypid, NULL) OPERATOR(pg_catalog.=) ANY (ARRAY['oid', 'oid[]', 'regproc', 'regproc[]', 'regprocedure', 'regclass', 'regtype', 'regtype[]', 'regnamespace', 'regrole', 'regcollation',
                   'regoperator', 'regconfig', 'regdictionary', 'oidvector', 'int2vector', 'pg_node_tree', 'xid', 'xid8', 'pg_lsn']::pg_catalog.text[]) OR a.atttypid OPERATOR(pg_catalog.=) 'pg_catalog.timestamptz'::pg_catalog.regtype OR a.attname OPERATOR(pg_catalog.=) ANY (ARRAY['rolname']::pg_catalog.name[]))))
       OPERATOR(pg_catalog.||) COALESCE((SELECT pg_catalog.jsonb_object_agg(a.attname::pg_catalog.text,
           pg_catalog.to_jsonb(pg_catalog.timezone('UTC'::pg_catalog.text, (pg_catalog.to_jsonb(a) OPERATOR(pg_catalog.->>) a.attname::pg_catalog.text)::pg_catalog.timestamptz)))
         FROM pg_catalog.pg_attribute a WHERE a.attrelid OPERATOR(pg_catalog.=) 'pg_catalog.pg_roles'::pg_catalog.regclass AND a.attnum OPERATOR(pg_catalog.>) 0
           AND a.atttypid OPERATOR(pg_catalog.=) 'pg_catalog.timestamptz'::pg_catalog.regtype AND NOT (false OR a.attname OPERATOR(pg_catalog.=) ANY (ARRAY['rolname']::pg_catalog.name[]))), '{}'::pg_catalog.jsonb)))) FROM pg_catalog.pg_roles a),
        'miembros', (SELECT pg_catalog.jsonb_agg(pg_catalog.jsonb_build_array((SELECT cc_r.rolname::pg_catalog.text FROM pg_catalog.pg_roles cc_r WHERE cc_r.oid OPERATOR(pg_catalog.=) m.member), (SELECT cc_r.rolname::pg_catalog.text FROM pg_catalog.pg_roles cc_r WHERE cc_r.oid OPERATOR(pg_catalog.=) m.roleid), m.admin_option, m.inherit_option, m.set_option, (SELECT cc_r.rolname::pg_catalog.text FROM pg_catalog.pg_roles cc_r WHERE cc_r.oid OPERATOR(pg_catalog.=) m.grantor))
                 ORDER BY (SELECT cc_r.rolname::pg_catalog.text FROM pg_catalog.pg_roles cc_r WHERE cc_r.oid OPERATOR(pg_catalog.=) m.member) COLLATE pg_catalog."C", (SELECT cc_r.rolname::pg_catalog.text FROM pg_catalog.pg_roles cc_r WHERE cc_r.oid OPERATOR(pg_catalog.=) m.roleid) COLLATE pg_catalog."C", (SELECT cc_r.rolname::pg_catalog.text FROM pg_catalog.pg_roles cc_r WHERE cc_r.oid OPERATOR(pg_catalog.=) m.grantor) COLLATE pg_catalog."C") FROM pg_catalog.pg_auth_members m),
        'ajustes', (SELECT pg_catalog.jsonb_agg(pg_catalog.jsonb_build_array(CASE WHEN r.setrole OPERATOR(pg_catalog.=) 0::pg_catalog.oid THEN '{"todos":true}'::pg_catalog.jsonb ELSE pg_catalog.to_jsonb((SELECT cc_r.rolname::pg_catalog.text FROM pg_catalog.pg_roles cc_r WHERE cc_r.oid OPERATOR(pg_catalog.=) r.setrole)) END,
                 CASE WHEN r.setdatabase OPERATOR(pg_catalog.=) 0::pg_catalog.oid THEN '*' ELSE 'esta' END, (SELECT pg_catalog.jsonb_agg(z.z ORDER BY z.z COLLATE pg_catalog."C") FROM pg_catalog.unnest(r.setconfig) z(z)))
                 ORDER BY (CASE WHEN r.setrole OPERATOR(pg_catalog.=) 0::pg_catalog.oid THEN '{"todos":true}'::pg_catalog.jsonb ELSE pg_catalog.to_jsonb((SELECT cc_r.rolname::pg_catalog.text FROM pg_catalog.pg_roles cc_r WHERE cc_r.oid OPERATOR(pg_catalog.=) r.setrole)) END)::pg_catalog.text COLLATE pg_catalog."C", r.setdatabase)
          FROM pg_catalog.pg_db_role_setting r WHERE r.setdatabase OPERATOR(pg_catalog.=) 0::pg_catalog.oid OR r.setdatabase OPERATOR(pg_catalog.=) (SELECT cc_db.oid FROM cc_db)),
        'acl_por_defecto', (SELECT pg_catalog.jsonb_agg(pg_catalog.jsonb_build_array((SELECT cc_r.rolname::pg_catalog.text FROM pg_catalog.pg_roles cc_r WHERE cc_r.oid OPERATOR(pg_catalog.=) d.defaclrole),
                 COALESCE((SELECT pg_catalog.to_jsonb(n.nspname::pg_catalog.text) FROM pg_catalog.pg_namespace n WHERE n.oid OPERATOR(pg_catalog.=) d.defaclnamespace), '{"todos":true}'::pg_catalog.jsonb), d.defaclobjtype::pg_catalog.text,
                 pg_catalog.to_jsonb(d.defaclacl::pg_catalog.text[]))
                 ORDER BY (SELECT cc_r.rolname::pg_catalog.text FROM pg_catalog.pg_roles cc_r WHERE cc_r.oid OPERATOR(pg_catalog.=) d.defaclrole) COLLATE pg_catalog."C", (COALESCE((SELECT pg_catalog.to_jsonb(n.nspname::pg_catalog.text) FROM pg_catalog.pg_namespace n WHERE n.oid OPERATOR(pg_catalog.=) d.defaclnamespace), '{"todos":true}'::pg_catalog.jsonb))::pg_catalog.text COLLATE pg_catalog."C", d.defaclobjtype)
          FROM pg_catalog.pg_default_acl d),
        'parametros', (SELECT pg_catalog.jsonb_object_agg(x.parname, pg_catalog.to_jsonb(x.paracl::pg_catalog.text[])) FROM pg_catalog.pg_parameter_acl x),
        'eventos', (SELECT pg_catalog.jsonb_object_agg(e.evtname::pg_catalog.text, pg_catalog.jsonb_build_object('evento', e.evtevent::pg_catalog.text,
                 'enabled', e.evtenabled::pg_catalog.text, 'dueño', (SELECT cc_r.rolname::pg_catalog.text FROM pg_catalog.pg_roles cc_r WHERE cc_r.oid OPERATOR(pg_catalog.=) e.evtowner), 'tags', (SELECT pg_catalog.jsonb_agg(z.z ORDER BY z.z COLLATE pg_catalog."C") FROM pg_catalog.unnest(e.evttags) z(z)),
                 'funcion', e.evtfoid::pg_catalog.regprocedure::pg_catalog.text, 'fila', ((pg_catalog.to_jsonb(e) OPERATOR(pg_catalog.-) (SELECT pg_catalog.array_agg(a.attname::pg_catalog.text) FROM pg_catalog.pg_attribute a
         WHERE a.attrelid OPERATOR(pg_catalog.=) 'pg_catalog.pg_event_trigger'::pg_catalog.regclass AND a.attnum OPERATOR(pg_catalog.>) 0
           AND (pg_catalog.format_type(a.atttypid, NULL) OPERATOR(pg_catalog.=) ANY (ARRAY['oid', 'oid[]', 'regproc', 'regproc[]', 'regprocedure', 'regclass', 'regtype', 'regtype[]', 'regnamespace', 'regrole', 'regcollation',
                   'regoperator', 'regconfig', 'regdictionary', 'oidvector', 'int2vector', 'pg_node_tree', 'xid', 'xid8', 'pg_lsn']::pg_catalog.text[]) OR a.atttypid OPERATOR(pg_catalog.=) 'pg_catalog.timestamptz'::pg_catalog.regtype OR a.attname OPERATOR(pg_catalog.=) ANY (ARRAY['evtname']::pg_catalog.name[]))))
       OPERATOR(pg_catalog.||) COALESCE((SELECT pg_catalog.jsonb_object_agg(a.attname::pg_catalog.text,
           pg_catalog.to_jsonb(pg_catalog.timezone('UTC'::pg_catalog.text, (pg_catalog.to_jsonb(e) OPERATOR(pg_catalog.->>) a.attname::pg_catalog.text)::pg_catalog.timestamptz)))
         FROM pg_catalog.pg_attribute a WHERE a.attrelid OPERATOR(pg_catalog.=) 'pg_catalog.pg_event_trigger'::pg_catalog.regclass AND a.attnum OPERATOR(pg_catalog.>) 0
           AND a.atttypid OPERATOR(pg_catalog.=) 'pg_catalog.timestamptz'::pg_catalog.regtype AND NOT (false OR a.attname OPERATOR(pg_catalog.=) ANY (ARRAY['evtname']::pg_catalog.name[]))), '{}'::pg_catalog.jsonb)))) FROM pg_catalog.pg_event_trigger e),
        'base_datos', (SELECT pg_catalog.jsonb_build_object('dueño', (SELECT cc_r.rolname::pg_catalog.text FROM pg_catalog.pg_roles cc_r WHERE cc_r.oid OPERATOR(pg_catalog.=) d.datdba), 'acl', pg_catalog.to_jsonb(d.datacl::pg_catalog.text[]),
                 'espacio', (SELECT x.spcname::pg_catalog.text FROM pg_catalog.pg_tablespace x WHERE x.oid OPERATOR(pg_catalog.=) d.dattablespace),
                 -- CANON6-04: collation, ctype, proveedor de locale, codificación… (todo salvo el nombre de la base)
                 'fila', ((pg_catalog.to_jsonb(d) OPERATOR(pg_catalog.-) (SELECT pg_catalog.array_agg(a.attname::pg_catalog.text) FROM pg_catalog.pg_attribute a
         WHERE a.attrelid OPERATOR(pg_catalog.=) 'pg_catalog.pg_database'::pg_catalog.regclass AND a.attnum OPERATOR(pg_catalog.>) 0
           AND (pg_catalog.format_type(a.atttypid, NULL) OPERATOR(pg_catalog.=) ANY (ARRAY['oid', 'oid[]', 'regproc', 'regproc[]', 'regprocedure', 'regclass', 'regtype', 'regtype[]', 'regnamespace', 'regrole', 'regcollation',
                   'regoperator', 'regconfig', 'regdictionary', 'oidvector', 'int2vector', 'pg_node_tree', 'xid', 'xid8', 'pg_lsn']::pg_catalog.text[]) OR a.atttypid OPERATOR(pg_catalog.=) 'pg_catalog.timestamptz'::pg_catalog.regtype OR a.attname OPERATOR(pg_catalog.=) ANY (ARRAY['datname']::pg_catalog.name[]))))
       OPERATOR(pg_catalog.||) COALESCE((SELECT pg_catalog.jsonb_object_agg(a.attname::pg_catalog.text,
           pg_catalog.to_jsonb(pg_catalog.timezone('UTC'::pg_catalog.text, (pg_catalog.to_jsonb(d) OPERATOR(pg_catalog.->>) a.attname::pg_catalog.text)::pg_catalog.timestamptz)))
         FROM pg_catalog.pg_attribute a WHERE a.attrelid OPERATOR(pg_catalog.=) 'pg_catalog.pg_database'::pg_catalog.regclass AND a.attnum OPERATOR(pg_catalog.>) 0
           AND a.atttypid OPERATOR(pg_catalog.=) 'pg_catalog.timestamptz'::pg_catalog.regtype AND NOT (false OR a.attname OPERATOR(pg_catalog.=) ANY (ARRAY['datname']::pg_catalog.name[]))), '{}'::pg_catalog.jsonb)))
          FROM pg_catalog.pg_database d WHERE d.oid OPERATOR(pg_catalog.=) (SELECT cc_db.oid FROM cc_db)),
        'esquemas', (SELECT pg_catalog.jsonb_object_agg(n.nspname::pg_catalog.text, pg_catalog.jsonb_build_object('dueño', (SELECT cc_r.rolname::pg_catalog.text FROM pg_catalog.pg_roles cc_r WHERE cc_r.oid OPERATOR(pg_catalog.=) n.nspowner),
                 'acl', pg_catalog.to_jsonb(n.nspacl::pg_catalog.text[]), 'app', n.oid OPERATOR(pg_catalog.=) ANY (SELECT n.oid FROM pg_catalog.pg_namespace n
         WHERE n.nspname OPERATOR(pg_catalog.=) 'public' OR (n.nspowner OPERATOR(pg_catalog.=) (SELECT r.oid FROM pg_catalog.pg_roles r WHERE r.rolname OPERATOR(pg_catalog.=) 'postgres')
           AND n.nspname OPERATOR(pg_catalog.<>) ALL (ARRAY['pg_catalog', 'information_schema', 'pg_toast']::pg_catalog.name[]) AND n.nspname::pg_catalog.text OPERATOR(pg_catalog.!~) '^pg_')), 'fila', ((pg_catalog.to_jsonb(n) OPERATOR(pg_catalog.-) (SELECT pg_catalog.array_agg(a.attname::pg_catalog.text) FROM pg_catalog.pg_attribute a
         WHERE a.attrelid OPERATOR(pg_catalog.=) 'pg_catalog.pg_namespace'::pg_catalog.regclass AND a.attnum OPERATOR(pg_catalog.>) 0
           AND (pg_catalog.format_type(a.atttypid, NULL) OPERATOR(pg_catalog.=) ANY (ARRAY['oid', 'oid[]', 'regproc', 'regproc[]', 'regprocedure', 'regclass', 'regtype', 'regtype[]', 'regnamespace', 'regrole', 'regcollation',
                   'regoperator', 'regconfig', 'regdictionary', 'oidvector', 'int2vector', 'pg_node_tree', 'xid', 'xid8', 'pg_lsn']::pg_catalog.text[]) OR a.atttypid OPERATOR(pg_catalog.=) 'pg_catalog.timestamptz'::pg_catalog.regtype OR a.attname OPERATOR(pg_catalog.=) ANY (ARRAY['nspname']::pg_catalog.name[]))))
       OPERATOR(pg_catalog.||) COALESCE((SELECT pg_catalog.jsonb_object_agg(a.attname::pg_catalog.text,
           pg_catalog.to_jsonb(pg_catalog.timezone('UTC'::pg_catalog.text, (pg_catalog.to_jsonb(n) OPERATOR(pg_catalog.->>) a.attname::pg_catalog.text)::pg_catalog.timestamptz)))
         FROM pg_catalog.pg_attribute a WHERE a.attrelid OPERATOR(pg_catalog.=) 'pg_catalog.pg_namespace'::pg_catalog.regclass AND a.attnum OPERATOR(pg_catalog.>) 0
           AND a.atttypid OPERATOR(pg_catalog.=) 'pg_catalog.timestamptz'::pg_catalog.regtype AND NOT (false OR a.attname OPERATOR(pg_catalog.=) ANY (ARRAY['nspname']::pg_catalog.name[]))), '{}'::pg_catalog.jsonb))))
          FROM pg_catalog.pg_namespace n WHERE n.nspname::pg_catalog.text OPERATOR(pg_catalog.!~) '^pg_(temp|toast_temp)_'),
        'lenguajes', (SELECT pg_catalog.jsonb_object_agg(g.lanname::pg_catalog.text, pg_catalog.jsonb_build_object('dueño', (SELECT cc_r.rolname::pg_catalog.text FROM pg_catalog.pg_roles cc_r WHERE cc_r.oid OPERATOR(pg_catalog.=) g.lanowner),
                 'acl', pg_catalog.to_jsonb(g.lanacl::pg_catalog.text[]), 'confiable', g.lanpltrusted, 'manejador', g.lanplcallfoid::pg_catalog.regprocedure::pg_catalog.text,
                 'inline', CASE WHEN g.laninline::pg_catalog.oid OPERATOR(pg_catalog.=) 0::pg_catalog.oid THEN NULL ELSE g.laninline::pg_catalog.oid::pg_catalog.regprocedure::pg_catalog.text END, 'validador', CASE WHEN g.lanvalidator::pg_catalog.oid OPERATOR(pg_catalog.=) 0::pg_catalog.oid THEN NULL ELSE g.lanvalidator::pg_catalog.oid::pg_catalog.regprocedure::pg_catalog.text END, 'fila', ((pg_catalog.to_jsonb(g) OPERATOR(pg_catalog.-) (SELECT pg_catalog.array_agg(a.attname::pg_catalog.text) FROM pg_catalog.pg_attribute a
         WHERE a.attrelid OPERATOR(pg_catalog.=) 'pg_catalog.pg_language'::pg_catalog.regclass AND a.attnum OPERATOR(pg_catalog.>) 0
           AND (pg_catalog.format_type(a.atttypid, NULL) OPERATOR(pg_catalog.=) ANY (ARRAY['oid', 'oid[]', 'regproc', 'regproc[]', 'regprocedure', 'regclass', 'regtype', 'regtype[]', 'regnamespace', 'regrole', 'regcollation',
                   'regoperator', 'regconfig', 'regdictionary', 'oidvector', 'int2vector', 'pg_node_tree', 'xid', 'xid8', 'pg_lsn']::pg_catalog.text[]) OR a.atttypid OPERATOR(pg_catalog.=) 'pg_catalog.timestamptz'::pg_catalog.regtype OR a.attname OPERATOR(pg_catalog.=) ANY (ARRAY['lanname']::pg_catalog.name[]))))
       OPERATOR(pg_catalog.||) COALESCE((SELECT pg_catalog.jsonb_object_agg(a.attname::pg_catalog.text,
           pg_catalog.to_jsonb(pg_catalog.timezone('UTC'::pg_catalog.text, (pg_catalog.to_jsonb(g) OPERATOR(pg_catalog.->>) a.attname::pg_catalog.text)::pg_catalog.timestamptz)))
         FROM pg_catalog.pg_attribute a WHERE a.attrelid OPERATOR(pg_catalog.=) 'pg_catalog.pg_language'::pg_catalog.regclass AND a.attnum OPERATOR(pg_catalog.>) 0
           AND a.atttypid OPERATOR(pg_catalog.=) 'pg_catalog.timestamptz'::pg_catalog.regtype AND NOT (false OR a.attname OPERATOR(pg_catalog.=) ANY (ARRAY['lanname']::pg_catalog.name[]))), '{}'::pg_catalog.jsonb))))
          FROM pg_catalog.pg_language g),
        'extensiones', (SELECT pg_catalog.jsonb_object_agg(x.extname::pg_catalog.text, pg_catalog.jsonb_build_object('version', x.extversion,
                 'esquema', x.extnamespace::pg_catalog.regnamespace::pg_catalog.text, 'dueño', (SELECT cc_r.rolname::pg_catalog.text FROM pg_catalog.pg_roles cc_r WHERE cc_r.oid OPERATOR(pg_catalog.=) x.extowner), 'fila', ((pg_catalog.to_jsonb(x) OPERATOR(pg_catalog.-) (SELECT pg_catalog.array_agg(a.attname::pg_catalog.text) FROM pg_catalog.pg_attribute a
         WHERE a.attrelid OPERATOR(pg_catalog.=) 'pg_catalog.pg_extension'::pg_catalog.regclass AND a.attnum OPERATOR(pg_catalog.>) 0
           AND (pg_catalog.format_type(a.atttypid, NULL) OPERATOR(pg_catalog.=) ANY (ARRAY['oid', 'oid[]', 'regproc', 'regproc[]', 'regprocedure', 'regclass', 'regtype', 'regtype[]', 'regnamespace', 'regrole', 'regcollation',
                   'regoperator', 'regconfig', 'regdictionary', 'oidvector', 'int2vector', 'pg_node_tree', 'xid', 'xid8', 'pg_lsn']::pg_catalog.text[]) OR a.atttypid OPERATOR(pg_catalog.=) 'pg_catalog.timestamptz'::pg_catalog.regtype OR a.attname OPERATOR(pg_catalog.=) ANY (ARRAY['extname']::pg_catalog.name[]))))
       OPERATOR(pg_catalog.||) COALESCE((SELECT pg_catalog.jsonb_object_agg(a.attname::pg_catalog.text,
           pg_catalog.to_jsonb(pg_catalog.timezone('UTC'::pg_catalog.text, (pg_catalog.to_jsonb(x) OPERATOR(pg_catalog.->>) a.attname::pg_catalog.text)::pg_catalog.timestamptz)))
         FROM pg_catalog.pg_attribute a WHERE a.attrelid OPERATOR(pg_catalog.=) 'pg_catalog.pg_extension'::pg_catalog.regclass AND a.attnum OPERATOR(pg_catalog.>) 0
           AND a.atttypid OPERATOR(pg_catalog.=) 'pg_catalog.timestamptz'::pg_catalog.regtype AND NOT (false OR a.attname OPERATOR(pg_catalog.=) ANY (ARRAY['extname']::pg_catalog.name[]))), '{}'::pg_catalog.jsonb))))
          FROM pg_catalog.pg_extension x),
        'servidores', (SELECT pg_catalog.jsonb_object_agg(s.srvname::pg_catalog.text, pg_catalog.jsonb_build_object('dueño', (SELECT cc_r.rolname::pg_catalog.text FROM pg_catalog.pg_roles cc_r WHERE cc_r.oid OPERATOR(pg_catalog.=) s.srvowner),
                 'acl', pg_catalog.to_jsonb(s.srvacl::pg_catalog.text[]), 'envoltorio', (SELECT w.fdwname::pg_catalog.text FROM pg_catalog.pg_foreign_data_wrapper w WHERE w.oid OPERATOR(pg_catalog.=) s.srvfdw),
                 'fila', ((pg_catalog.to_jsonb(s) OPERATOR(pg_catalog.-) (SELECT pg_catalog.array_agg(a.attname::pg_catalog.text) FROM pg_catalog.pg_attribute a
         WHERE a.attrelid OPERATOR(pg_catalog.=) 'pg_catalog.pg_foreign_server'::pg_catalog.regclass AND a.attnum OPERATOR(pg_catalog.>) 0
           AND (pg_catalog.format_type(a.atttypid, NULL) OPERATOR(pg_catalog.=) ANY (ARRAY['oid', 'oid[]', 'regproc', 'regproc[]', 'regprocedure', 'regclass', 'regtype', 'regtype[]', 'regnamespace', 'regrole', 'regcollation',
                   'regoperator', 'regconfig', 'regdictionary', 'oidvector', 'int2vector', 'pg_node_tree', 'xid', 'xid8', 'pg_lsn']::pg_catalog.text[]) OR a.atttypid OPERATOR(pg_catalog.=) 'pg_catalog.timestamptz'::pg_catalog.regtype OR a.attname OPERATOR(pg_catalog.=) ANY (ARRAY['srvname', 'srvoptions']::pg_catalog.name[]))))
       OPERATOR(pg_catalog.||) COALESCE((SELECT pg_catalog.jsonb_object_agg(a.attname::pg_catalog.text,
           pg_catalog.to_jsonb(pg_catalog.timezone('UTC'::pg_catalog.text, (pg_catalog.to_jsonb(s) OPERATOR(pg_catalog.->>) a.attname::pg_catalog.text)::pg_catalog.timestamptz)))
         FROM pg_catalog.pg_attribute a WHERE a.attrelid OPERATOR(pg_catalog.=) 'pg_catalog.pg_foreign_server'::pg_catalog.regclass AND a.attnum OPERATOR(pg_catalog.>) 0
           AND a.atttypid OPERATOR(pg_catalog.=) 'pg_catalog.timestamptz'::pg_catalog.regtype AND NOT (false OR a.attname OPERATOR(pg_catalog.=) ANY (ARRAY['srvname', 'srvoptions']::pg_catalog.name[]))), '{}'::pg_catalog.jsonb)),
                 -- pg_user_mapping es solo de superusuario: la vista pública, sin las opciones (límite declarado)
                 'usuarios', (SELECT pg_catalog.jsonb_agg(u.usename::pg_catalog.text ORDER BY u.usename::pg_catalog.text COLLATE pg_catalog."C")
                                FROM pg_catalog.pg_user_mappings u WHERE u.srvid OPERATOR(pg_catalog.=) s.oid)))
          FROM pg_catalog.pg_foreign_server s),
        -- ADV6-D (ALTER SYSTEM, ALTER DATABASE/ROLE … SET): el valor con que EMPIEZA una sesión (reset_val, no el de esta, que
        -- la migración cambia con SET LOCAL) de los parámetros que cambian el comportamiento; no los que pone el cliente
        -- revisión adversaria de la v7: TODOS los parámetros (también los propios, como app.modo), salvo, por nombre, los
        -- que pone el cliente al conectar o son de la sesión (application_name, client_encoding, la identidad y la
        -- transacción) y la marca de este bloque (cc.*: set_config la crea en la sesión que valida)
        'servidor', (SELECT pg_catalog.jsonb_object_agg(g.name, g.reset_val) FROM pg_catalog.pg_settings g
                 WHERE g.name OPERATOR(pg_catalog.<>) ALL (ARRAY['application_name', 'client_encoding', 'is_superuser', 'session_authorization', 'role',
                   'transaction_isolation', 'transaction_read_only', 'transaction_deferrable', 'in_hot_standby']::pg_catalog.text[])
                   AND g.name OPERATOR(pg_catalog.!~~) 'cc.%'
                   -- los de una biblioteca (plpgsql.*…) solo existen en pg_settings si la sesión la ha cargado (medir la carga
                   -- antes: CARGA). CANON7-04 (v8): entran si su valor de ARRANQUE (reset_val) no es el de compilación
                   -- (boot_val): puestos en el fichero, con ALTER SYSTEM o ALTER DATABASE/ROLE … SET. Nunca según la
                   -- procedencia ACTUAL (source), que un SET de sesión cambia aunque el valor de arranque sea el mismo
                   AND NOT (g.name OPERATOR(pg_catalog.~~) '%.%' AND g.reset_val IS NOT DISTINCT FROM g.boot_val)),
        'objetos_grandes', (SELECT pg_catalog.jsonb_agg(pg_catalog.jsonb_build_array(o.oid::pg_catalog.text, (SELECT cc_r.rolname::pg_catalog.text FROM pg_catalog.pg_roles cc_r WHERE cc_r.oid OPERATOR(pg_catalog.=) o.lomowner), pg_catalog.to_jsonb(o.lomacl::pg_catalog.text[]))
                 ORDER BY o.oid) FROM pg_catalog.pg_largeobject_metadata o),
        'base_atributos', (SELECT pg_catalog.jsonb_build_object('conexiones', d.datallowconn, 'limite', d.datconnlimit, 'plantilla', d.datistemplate)
          FROM pg_catalog.pg_database d WHERE d.oid OPERATOR(pg_catalog.=) (SELECT cc_db.oid FROM cc_db)),
        'envoltorios', (SELECT pg_catalog.jsonb_object_agg(w.fdwname::pg_catalog.text, pg_catalog.jsonb_build_object('dueño', (SELECT cc_r.rolname::pg_catalog.text FROM pg_catalog.pg_roles cc_r WHERE cc_r.oid OPERATOR(pg_catalog.=) w.fdwowner),
                 'acl', pg_catalog.to_jsonb(w.fdwacl::pg_catalog.text[]), 'manejador', CASE WHEN w.fdwhandler::pg_catalog.oid OPERATOR(pg_catalog.=) 0::pg_catalog.oid THEN NULL ELSE w.fdwhandler::pg_catalog.oid::pg_catalog.regprocedure::pg_catalog.text END, 'validador', CASE WHEN w.fdwvalidator::pg_catalog.oid OPERATOR(pg_catalog.=) 0::pg_catalog.oid THEN NULL ELSE w.fdwvalidator::pg_catalog.oid::pg_catalog.regprocedure::pg_catalog.text END, 'fila', ((pg_catalog.to_jsonb(w) OPERATOR(pg_catalog.-) (SELECT pg_catalog.array_agg(a.attname::pg_catalog.text) FROM pg_catalog.pg_attribute a
         WHERE a.attrelid OPERATOR(pg_catalog.=) 'pg_catalog.pg_foreign_data_wrapper'::pg_catalog.regclass AND a.attnum OPERATOR(pg_catalog.>) 0
           AND (pg_catalog.format_type(a.atttypid, NULL) OPERATOR(pg_catalog.=) ANY (ARRAY['oid', 'oid[]', 'regproc', 'regproc[]', 'regprocedure', 'regclass', 'regtype', 'regtype[]', 'regnamespace', 'regrole', 'regcollation',
                   'regoperator', 'regconfig', 'regdictionary', 'oidvector', 'int2vector', 'pg_node_tree', 'xid', 'xid8', 'pg_lsn']::pg_catalog.text[]) OR a.atttypid OPERATOR(pg_catalog.=) 'pg_catalog.timestamptz'::pg_catalog.regtype OR a.attname OPERATOR(pg_catalog.=) ANY (ARRAY['fdwname']::pg_catalog.name[]))))
       OPERATOR(pg_catalog.||) COALESCE((SELECT pg_catalog.jsonb_object_agg(a.attname::pg_catalog.text,
           pg_catalog.to_jsonb(pg_catalog.timezone('UTC'::pg_catalog.text, (pg_catalog.to_jsonb(w) OPERATOR(pg_catalog.->>) a.attname::pg_catalog.text)::pg_catalog.timestamptz)))
         FROM pg_catalog.pg_attribute a WHERE a.attrelid OPERATOR(pg_catalog.=) 'pg_catalog.pg_foreign_data_wrapper'::pg_catalog.regclass AND a.attnum OPERATOR(pg_catalog.>) 0
           AND a.atttypid OPERATOR(pg_catalog.=) 'pg_catalog.timestamptz'::pg_catalog.regtype AND NOT (false OR a.attname OPERATOR(pg_catalog.=) ANY (ARRAY['fdwname']::pg_catalog.name[]))), '{}'::pg_catalog.jsonb))))
          FROM pg_catalog.pg_foreign_data_wrapper w),
        -- pg_subscription: subconninfo es solo de superusuario (límite); to_jsonb de la fila entera daría «permiso denegado»
        'suscripciones', (SELECT pg_catalog.jsonb_object_agg(x.subname::pg_catalog.text, pg_catalog.jsonb_build_object('dueño', (SELECT cc_r.rolname::pg_catalog.text FROM pg_catalog.pg_roles cc_r WHERE cc_r.oid OPERATOR(pg_catalog.=) x.subowner),
                 'activa', x.subenabled, 'publicaciones', pg_catalog.to_jsonb(x.subpublications::pg_catalog.text[]), 'base', (SELECT d.datname::pg_catalog.text FROM pg_catalog.pg_database d WHERE d.oid OPERATOR(pg_catalog.=) x.subdbid),
                 'binario', x.subbinary, 'flujo', x.substream, 'dos_fases', x.subtwophasestate, 'error_desactiva', x.subdisableonerr, 'clave_requerida', x.subpasswordrequired,
                 'como_dueño', x.subrunasowner, 'conmuta', x.subfailover, 'ranura', x.subslotname, 'sincrono', x.subsynccommit, 'origen', x.suborigin))
          FROM pg_catalog.pg_subscription x),
        'metodos_acceso', (SELECT pg_catalog.jsonb_object_agg(m.amname::pg_catalog.text, pg_catalog.jsonb_build_array(m.amtype::pg_catalog.text, CASE WHEN m.amhandler::pg_catalog.oid OPERATOR(pg_catalog.=) 0::pg_catalog.oid THEN NULL ELSE m.amhandler::pg_catalog.oid::pg_catalog.regprocedure::pg_catalog.text END)) FROM pg_catalog.pg_am m),
        'espacios', (SELECT pg_catalog.jsonb_object_agg(x.spcname::pg_catalog.text, pg_catalog.jsonb_build_object('dueño', (SELECT cc_r.rolname::pg_catalog.text FROM pg_catalog.pg_roles cc_r WHERE cc_r.oid OPERATOR(pg_catalog.=) x.spcowner), 'acl', pg_catalog.to_jsonb(x.spcacl::pg_catalog.text[]),
                 'opciones', pg_catalog.to_jsonb(x.spcoptions))) FROM pg_catalog.pg_tablespace x),
        'transformaciones', (SELECT pg_catalog.jsonb_agg(pg_catalog.jsonb_build_array(CASE WHEN t.trftype OPERATOR(pg_catalog.=) 0::pg_catalog.oid THEN NULL ELSE t.trftype::pg_catalog.regtype::pg_catalog.text END, (SELECT g.lanname::pg_catalog.text FROM pg_catalog.pg_language g WHERE g.oid OPERATOR(pg_catalog.=) t.trflang),
                 CASE WHEN t.trffromsql::pg_catalog.oid OPERATOR(pg_catalog.=) 0::pg_catalog.oid THEN NULL ELSE t.trffromsql::pg_catalog.oid::pg_catalog.regprocedure::pg_catalog.text END, CASE WHEN t.trftosql::pg_catalog.oid OPERATOR(pg_catalog.=) 0::pg_catalog.oid THEN NULL ELSE t.trftosql::pg_catalog.oid::pg_catalog.regprocedure::pg_catalog.text END) ORDER BY CASE WHEN t.trftype OPERATOR(pg_catalog.=) 0::pg_catalog.oid THEN NULL ELSE t.trftype::pg_catalog.regtype::pg_catalog.text END COLLATE pg_catalog."C") FROM pg_catalog.pg_transform t),
        'parametros_del_modelo', (WITH RECURSIVE cc_r(oid) AS (
        SELECT a.oid FROM pg_catalog.pg_roles a WHERE a.rolname OPERATOR(pg_catalog.=) ANY (ARRAY['anon', 'authenticated', 'service_role', 'authenticator']::pg_catalog.name[])
        UNION SELECT m.roleid FROM pg_catalog.pg_auth_members m JOIN cc_r ON m.member OPERATOR(pg_catalog.=) cc_r.oid) SELECT pg_catalog.jsonb_agg(pg_catalog.jsonb_build_array(a.rolname::pg_catalog.text, s.name, q.q)
                 ORDER BY a.rolname::pg_catalog.text COLLATE pg_catalog."C", s.name COLLATE pg_catalog."C", q.q)
          FROM pg_catalog.pg_roles a JOIN cc_r ON a.oid OPERATOR(pg_catalog.=) cc_r.oid, pg_catalog.pg_settings s, (VALUES ('SET'), ('ALTER SYSTEM')) q(q)
         WHERE (s.context OPERATOR(pg_catalog.=) 'superuser' OR q.q OPERATOR(pg_catalog.=) 'ALTER SYSTEM') AND pg_catalog.has_parameter_privilege(a.oid, s.name, q.q))
      )::pg_catalog.text)
    ) h);
    -- CANON9-01 (v10): una sola FORMA de hija por raíz y nivel; más de una PARA aunque la huella esperada la recoja
    SELECT pg_catalog.string_agg(y.r OPERATOR(pg_catalog.||) ' nivel ' OPERATOR(pg_catalog.||) y.nv::pg_catalog.text OPERATOR(pg_catalog.||) ' (' OPERATOR(pg_catalog.||) y.k::pg_catalog.text OPERATOR(pg_catalog.||) ' formas)', ', '
             ORDER BY y.r COLLATE pg_catalog."C", y.nv)
      FROM (SELECT c.oid::pg_catalog.regclass::pg_catalog.text r, x.nv, pg_catalog.count(*) k
              FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid OPERATOR(pg_catalog.=) c.relnamespace,
                   LATERAL (SELECT DISTINCT pt.level nv, pg_catalog.jsonb_build_object('tipo', hh.relkind::pg_catalog.text, 'orden', (SELECT pg_catalog.jsonb_agg(a.attname::pg_catalog.text ORDER BY a.attnum) FROM pg_catalog.pg_attribute a
                WHERE a.attrelid OPERATOR(pg_catalog.=) hh.oid AND a.attnum OPERATOR(pg_catalog.>) 0 AND NOT a.attisdropped), 'dueño', (SELECT cc_r.rolname::pg_catalog.text FROM pg_catalog.pg_roles cc_r WHERE cc_r.oid OPERATOR(pg_catalog.=) hh.relowner),
                   'rls', hh.relrowsecurity, 'force', hh.relforcerowsecurity,
                   'acl', (SELECT pg_catalog.jsonb_agg(z.z ORDER BY z.z::pg_catalog.text COLLATE pg_catalog."C") FROM (SELECT DISTINCT pg_catalog.jsonb_build_array(CASE WHEN e.grantor OPERATOR(pg_catalog.=) 0::pg_catalog.oid THEN '{"public":true}'::pg_catalog.jsonb ELSE pg_catalog.to_jsonb((SELECT cc_r.rolname::pg_catalog.text FROM pg_catalog.pg_roles cc_r WHERE cc_r.oid OPERATOR(pg_catalog.=) e.grantor)) END, CASE WHEN e.grantee OPERATOR(pg_catalog.=) 0::pg_catalog.oid THEN '{"public":true}'::pg_catalog.jsonb ELSE pg_catalog.to_jsonb((SELECT cc_r.rolname::pg_catalog.text FROM pg_catalog.pg_roles cc_r WHERE cc_r.oid OPERATOR(pg_catalog.=) e.grantee)) END, e.privilege_type, e.is_grantable)
                 FROM pg_catalog.aclexplode(COALESCE(hh.relacl, pg_catalog.acldefault('r'::pg_catalog."char", hh.relowner))) e) z(z)),
                   'acl_columnas', (SELECT pg_catalog.jsonb_agg(z.z ORDER BY z.z::pg_catalog.text COLLATE pg_catalog."C") FROM (SELECT DISTINCT pg_catalog.jsonb_build_array(a.attname::pg_catalog.text, CASE WHEN e.grantor OPERATOR(pg_catalog.=) 0::pg_catalog.oid THEN '{"public":true}'::pg_catalog.jsonb ELSE pg_catalog.to_jsonb((SELECT cc_r.rolname::pg_catalog.text FROM pg_catalog.pg_roles cc_r WHERE cc_r.oid OPERATOR(pg_catalog.=) e.grantor)) END, CASE WHEN e.grantee OPERATOR(pg_catalog.=) 0::pg_catalog.oid THEN '{"public":true}'::pg_catalog.jsonb ELSE pg_catalog.to_jsonb((SELECT cc_r.rolname::pg_catalog.text FROM pg_catalog.pg_roles cc_r WHERE cc_r.oid OPERATOR(pg_catalog.=) e.grantee)) END, e.privilege_type, e.is_grantable)
                 FROM pg_catalog.pg_attribute a, pg_catalog.aclexplode(a.attacl) e
                WHERE a.attrelid OPERATOR(pg_catalog.=) hh.oid AND a.attnum OPERATOR(pg_catalog.>) 0 AND NOT a.attisdropped) z(z)),
                   'politicas', (SELECT pg_catalog.jsonb_agg(z.z ORDER BY z.z::pg_catalog.text COLLATE pg_catalog."C") FROM (SELECT pg_catalog.jsonb_build_array(o.polname::pg_catalog.text, o.polcmd::pg_catalog.text, o.polpermissive,
                   (SELECT pg_catalog.jsonb_agg(CASE WHEN x.x OPERATOR(pg_catalog.=) 0::pg_catalog.oid THEN '{"public":true}'::pg_catalog.jsonb ELSE pg_catalog.to_jsonb((SELECT cc_r.rolname::pg_catalog.text FROM pg_catalog.pg_roles cc_r WHERE cc_r.oid OPERATOR(pg_catalog.=) x.x)) END ORDER BY (CASE WHEN x.x OPERATOR(pg_catalog.=) 0::pg_catalog.oid THEN '{"public":true}'::pg_catalog.jsonb ELSE pg_catalog.to_jsonb((SELECT cc_r.rolname::pg_catalog.text FROM pg_catalog.pg_roles cc_r WHERE cc_r.oid OPERATOR(pg_catalog.=) x.x)) END)::pg_catalog.text COLLATE pg_catalog."C") FROM pg_catalog.unnest(o.polroles) x(x)),
                   pg_catalog.md5(pg_catalog.pg_get_expr(o.polqual, o.polrelid)), pg_catalog.md5(pg_catalog.pg_get_expr(o.polwithcheck, o.polrelid)),
                   (SELECT pg_catalog.jsonb_agg(f.f::pg_catalog.regprocedure::pg_catalog.text ORDER BY f.f::pg_catalog.regprocedure::pg_catalog.text COLLATE pg_catalog."C") FROM (SELECT d.refobjid FROM pg_catalog.pg_depend d WHERE d.classid OPERATOR(pg_catalog.=) 'pg_catalog.pg_policy'::pg_catalog.regclass AND d.objid OPERATOR(pg_catalog.=) o.oid
           AND d.refclassid OPERATOR(pg_catalog.=) 'pg_catalog.pg_proc'::pg_catalog.regclass
        UNION SELECT q.oprcode::pg_catalog.oid FROM pg_catalog.pg_depend d JOIN pg_catalog.pg_operator q ON q.oid OPERATOR(pg_catalog.=) d.refobjid
         WHERE d.classid OPERATOR(pg_catalog.=) 'pg_catalog.pg_policy'::pg_catalog.regclass AND d.objid OPERATOR(pg_catalog.=) o.oid AND d.refclassid OPERATOR(pg_catalog.=) 'pg_catalog.pg_operator'::pg_catalog.regclass
        UNION SELECT k.castfunc FROM pg_catalog.pg_depend d JOIN pg_catalog.pg_cast k ON k.oid OPERATOR(pg_catalog.=) d.refobjid
         WHERE d.classid OPERATOR(pg_catalog.=) 'pg_catalog.pg_policy'::pg_catalog.regclass AND d.objid OPERATOR(pg_catalog.=) o.oid AND d.refclassid OPERATOR(pg_catalog.=) 'pg_catalog.pg_cast'::pg_catalog.regclass
           AND k.castfunc OPERATOR(pg_catalog.<>) 0::pg_catalog.oid) f(f)))
                 FROM pg_catalog.pg_policy o WHERE o.polrelid OPERATOR(pg_catalog.=) hh.oid) z(z)),
                   'indices', (SELECT pg_catalog.jsonb_agg(z.z ORDER BY z.z::pg_catalog.text COLLATE pg_catalog."C") FROM (SELECT pg_catalog.jsonb_build_array(i.indisunique, i.indisprimary, i.indisexclusion, i.indnullsnotdistinct, i.indimmediate, i.indisvalid, i.indisreplident, i.indnkeyatts,
                   (SELECT m.amname::pg_catalog.text FROM pg_catalog.pg_class ic JOIN pg_catalog.pg_am m ON m.oid OPERATOR(pg_catalog.=) ic.relam WHERE ic.oid OPERATOR(pg_catalog.=) i.indexrelid),
                   (SELECT pg_catalog.jsonb_agg(pg_catalog.jsonb_build_array(pg_catalog.pg_get_indexdef(i.indexrelid, k.k, true),
                     (SELECT cl.oid::pg_catalog.regcollation::pg_catalog.text FROM pg_catalog.pg_collation cl WHERE cl.oid OPERATOR(pg_catalog.=) (i.indcollation::pg_catalog.oid[])[k.k OPERATOR(pg_catalog.-) 1]),
                     (SELECT oc.opcnamespace::pg_catalog.regnamespace::pg_catalog.text OPERATOR(pg_catalog.||) '.' OPERATOR(pg_catalog.||) oc.opcname::pg_catalog.text FROM pg_catalog.pg_opclass oc WHERE oc.oid OPERATOR(pg_catalog.=) (i.indclass::pg_catalog.oid[])[k.k OPERATOR(pg_catalog.-) 1]),
                     (i.indoption::pg_catalog.int2[])[k.k OPERATOR(pg_catalog.-) 1],
                     (SELECT pg_catalog.to_jsonb(ia.attoptions) FROM pg_catalog.pg_attribute ia WHERE ia.attrelid OPERATOR(pg_catalog.=) i.indexrelid AND ia.attnum OPERATOR(pg_catalog.=) k.k))
                   ORDER BY k.k) FROM pg_catalog.generate_series(1, i.indnatts::pg_catalog.int4) k(k)), pg_catalog.md5(pg_catalog.pg_get_expr(i.indpred, i.indrelid)),
                   EXISTS (SELECT FROM pg_catalog.pg_inherits x WHERE x.inhrelid OPERATOR(pg_catalog.=) i.indexrelid))
                 FROM pg_catalog.pg_index i WHERE i.indrelid OPERATOR(pg_catalog.=) hh.oid) z(z)), 'replica', hh.relreplident::pg_catalog.text,
                   'restricciones', (SELECT pg_catalog.jsonb_agg(z.z ORDER BY z.z::pg_catalog.text COLLATE pg_catalog."C") FROM (SELECT pg_catalog.jsonb_build_array(CASE WHEN k.contype OPERATOR(pg_catalog.=) 'c' OR (k.conislocal AND k.contype OPERATOR(pg_catalog.=) ANY (ARRAY['u', 'p', 'x']::pg_catalog."char"[])) THEN k.conname::pg_catalog.text END, k.contype::pg_catalog.text, k.conislocal, k.connoinherit, k.convalidated, k.condeferrable, k.condeferred,
                   pg_catalog.md5(pg_catalog.pg_get_constraintdef(k.oid)))
                 FROM pg_catalog.pg_constraint k WHERE k.conrelid OPERATOR(pg_catalog.=) hh.oid) z(z)),
                   'columnas', (SELECT pg_catalog.jsonb_agg(z.z ORDER BY z.z::pg_catalog.text COLLATE pg_catalog."C") FROM (SELECT pg_catalog.jsonb_build_array(a.attname::pg_catalog.text, pg_catalog.format_type(a.atttypid, a.atttypmod), a.attnotnull,
                   pg_catalog.md5(pg_catalog.pg_get_expr(d.adbin, d.adrelid)), a.attgenerated::pg_catalog.text, a.attidentity::pg_catalog.text,
                   CASE WHEN a.attcollation OPERATOR(pg_catalog.<>) 0::pg_catalog.oid THEN a.attcollation::pg_catalog.regcollation::pg_catalog.text END)
                 FROM pg_catalog.pg_attribute a LEFT JOIN pg_catalog.pg_attrdef d ON d.adrelid OPERATOR(pg_catalog.=) a.attrelid AND d.adnum OPERATOR(pg_catalog.=) a.attnum
                WHERE a.attrelid OPERATOR(pg_catalog.=) hh.oid AND a.attnum OPERATOR(pg_catalog.>) 0 AND NOT a.attisdropped) z(z)),
                   'clave', pg_catalog.pg_get_partkeydef(hh.oid),
                   'estrategia_padre', (SELECT x.partstrat::pg_catalog.text FROM pg_catalog.pg_partitioned_table x WHERE x.partrelid OPERATOR(pg_catalog.=) pt.parentrelid)) p FROM pg_catalog.pg_partition_tree(c.oid) pt JOIN pg_catalog.pg_class hh ON hh.oid OPERATOR(pg_catalog.=) pt.relid WHERE pt.level OPERATOR(pg_catalog.>) 0) x
             WHERE c.relkind OPERATOR(pg_catalog.=) ANY (ARRAY['r', 'p', 'v', 'm', 'f', 'S']::pg_catalog."char"[]) AND NOT c.relnamespace OPERATOR(pg_catalog.=) ANY (SELECT n.oid FROM pg_catalog.pg_namespace n
         WHERE n.nspname OPERATOR(pg_catalog.=) 'public' OR (n.nspowner OPERATOR(pg_catalog.=) (SELECT r.oid FROM pg_catalog.pg_roles r WHERE r.rolname OPERATOR(pg_catalog.=) 'postgres')
           AND n.nspname OPERATOR(pg_catalog.<>) ALL (ARRAY['pg_catalog', 'information_schema', 'pg_toast']::pg_catalog.name[]) AND n.nspname::pg_catalog.text OPERATOR(pg_catalog.!~) '^pg_'))
         AND n.nspname OPERATOR(pg_catalog.<>) ALL (ARRAY['pg_catalog', 'information_schema', 'pg_toast']::pg_catalog.name[])
         AND n.nspname::pg_catalog.text OPERATOR(pg_catalog.!~) '^pg_(temp|toast_temp)_' AND c.relkind OPERATOR(pg_catalog.=) 'p' AND NOT (c.relispartition AND NOT (SELECT rr.relnamespace FROM pg_catalog.pg_class rr WHERE rr.oid OPERATOR(pg_catalog.=) pg_catalog.pg_partition_root(c.oid)::pg_catalog.oid) OPERATOR(pg_catalog.=) ANY (SELECT n.oid FROM pg_catalog.pg_namespace n
         WHERE n.nspname OPERATOR(pg_catalog.=) 'public' OR (n.nspowner OPERATOR(pg_catalog.=) (SELECT r.oid FROM pg_catalog.pg_roles r WHERE r.rolname OPERATOR(pg_catalog.=) 'postgres')
           AND n.nspname OPERATOR(pg_catalog.<>) ALL (ARRAY['pg_catalog', 'information_schema', 'pg_toast']::pg_catalog.name[]) AND n.nspname::pg_catalog.text OPERATOR(pg_catalog.!~) '^pg_'))) GROUP BY 1, 2 HAVING pg_catalog.count(*) OPERATOR(pg_catalog.>) 1) y INTO cc_d;
    IF cc_d IS NOT NULL THEN
      cc_mal := cc_mal OPERATOR(pg_catalog.||) 'particiones de plataforma con más de una forma de hija: ' OPERATOR(pg_catalog.||) cc_d OPERATOR(pg_catalog.||) '; ';
    END IF;
    -- CANON10-03 (v11): una sola cobertura por raíz y nivel, y ningún límite ilegible
    SELECT pg_catalog.string_agg(y.r OPERATOR(pg_catalog.||) ' nivel ' OPERATOR(pg_catalog.||) y.nv::pg_catalog.text OPERATOR(pg_catalog.||) ' (' OPERATOR(pg_catalog.||) y.q OPERATOR(pg_catalog.||) ')', ', '
             ORDER BY y.r COLLATE pg_catalog."C", y.nv)
      FROM (SELECT c.oid::pg_catalog.regclass::pg_catalog.text r, x.nv,
                   CASE WHEN pg_catalog.count(*) OPERATOR(pg_catalog.>) 1 THEN pg_catalog.count(*)::pg_catalog.text OPERATOR(pg_catalog.||) ' coberturas' ELSE 'límite ilegible' END q
              FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid OPERATOR(pg_catalog.=) c.relnamespace,
                   LATERAL (SELECT DISTINCT pt.level nv, (WITH cb(b) AS (SELECT pg_catalog.pg_get_expr(ch.relpartbound, ch.oid) FROM pg_catalog.pg_inherits ih JOIN pg_catalog.pg_class ch ON ch.oid OPERATOR(pg_catalog.=) ih.inhrelid
                                WHERE ih.inhparent OPERATOR(pg_catalog.=) hh.oid),
            -- CANON10-04 (v11): cada valor es un literal entrecomillado (con '' dentro) o un token sin comillas ni paréntesis;
            -- «) TO (» solo se reconoce FUERA de un literal. Un límite que no se lee así PARA (ilegible)
            cr(f, t) AS (SELECT m.m[1], m.m[2] FROM cb, pg_catalog.regexp_match(cb.b, '^FOR VALUES FROM \(((?:''(?:[^'']|'''')*''|[^''()])*)\) TO \(((?:''(?:[^'']|'''')*''|[^''()])*)\)$') m(m) WHERE m.m IS NOT NULL)
       SELECT pg_catalog.jsonb_build_object('estrategia', (SELECT x.partstrat::pg_catalog.text FROM pg_catalog.pg_partitioned_table x WHERE x.partrelid OPERATOR(pg_catalog.=) hh.oid),
         'con_default', EXISTS (SELECT FROM cb WHERE cb.b OPERATOR(pg_catalog.=) 'DEFAULT'),
         'ilegible', EXISTS (SELECT FROM cb WHERE cb.b OPERATOR(pg_catalog.<>) 'DEFAULT' AND cb.b OPERATOR(pg_catalog.!~) '^FOR VALUES FROM \(((?:''(?:[^'']|'''')*''|[^''()])*)\) TO \(((?:''(?:[^'']|'''')*''|[^''()])*)\)$'
                       AND cb.b OPERATOR(pg_catalog.!~) '^FOR VALUES WITH \(modulus \d+, remainder \d+\)$' AND cb.b OPERATOR(pg_catalog.!~) '^FOR VALUES IN \(((?:''(?:[^'']|'''')*''|[^''()])*)\)$'),
         'contigua', (SELECT pg_catalog.count(*) FROM cr WHERE cr.t OPERATOR(pg_catalog.<>) ALL (SELECT cr2.f FROM cr cr2)) OPERATOR(pg_catalog.<=) 1
                 AND (SELECT pg_catalog.count(*) FROM cr WHERE cr.f OPERATOR(pg_catalog.<>) ALL (SELECT cr2.t FROM cr cr2)) OPERATOR(pg_catalog.<=) 1,
         'hash_completa', pg_catalog.round((SELECT COALESCE(pg_catalog.sum(1::pg_catalog.numeric OPERATOR(pg_catalog./) m.m[1]::pg_catalog.numeric), 0::pg_catalog.numeric)
                 FROM cb, pg_catalog.regexp_match(cb.b, '^FOR VALUES WITH \(modulus (\d+), remainder \d+\)$') m(m) WHERE m.m IS NOT NULL), 10) OPERATOR(pg_catalog.=) 1::pg_catalog.numeric)) k FROM pg_catalog.pg_partition_tree(c.oid) pt JOIN pg_catalog.pg_class hh ON hh.oid OPERATOR(pg_catalog.=) pt.relid WHERE hh.relkind OPERATOR(pg_catalog.=) 'p') x
             WHERE c.relkind OPERATOR(pg_catalog.=) ANY (ARRAY['r', 'p', 'v', 'm', 'f', 'S']::pg_catalog."char"[]) AND NOT c.relnamespace OPERATOR(pg_catalog.=) ANY (SELECT n.oid FROM pg_catalog.pg_namespace n
         WHERE n.nspname OPERATOR(pg_catalog.=) 'public' OR (n.nspowner OPERATOR(pg_catalog.=) (SELECT r.oid FROM pg_catalog.pg_roles r WHERE r.rolname OPERATOR(pg_catalog.=) 'postgres')
           AND n.nspname OPERATOR(pg_catalog.<>) ALL (ARRAY['pg_catalog', 'information_schema', 'pg_toast']::pg_catalog.name[]) AND n.nspname::pg_catalog.text OPERATOR(pg_catalog.!~) '^pg_'))
         AND n.nspname OPERATOR(pg_catalog.<>) ALL (ARRAY['pg_catalog', 'information_schema', 'pg_toast']::pg_catalog.name[])
         AND n.nspname::pg_catalog.text OPERATOR(pg_catalog.!~) '^pg_(temp|toast_temp)_' AND c.relkind OPERATOR(pg_catalog.=) 'p' AND NOT (c.relispartition AND NOT (SELECT rr.relnamespace FROM pg_catalog.pg_class rr WHERE rr.oid OPERATOR(pg_catalog.=) pg_catalog.pg_partition_root(c.oid)::pg_catalog.oid) OPERATOR(pg_catalog.=) ANY (SELECT n.oid FROM pg_catalog.pg_namespace n
         WHERE n.nspname OPERATOR(pg_catalog.=) 'public' OR (n.nspowner OPERATOR(pg_catalog.=) (SELECT r.oid FROM pg_catalog.pg_roles r WHERE r.rolname OPERATOR(pg_catalog.=) 'postgres')
           AND n.nspname OPERATOR(pg_catalog.<>) ALL (ARRAY['pg_catalog', 'information_schema', 'pg_toast']::pg_catalog.name[]) AND n.nspname::pg_catalog.text OPERATOR(pg_catalog.!~) '^pg_'))) GROUP BY 1, 2
            HAVING pg_catalog.count(*) OPERATOR(pg_catalog.>) 1 OR pg_catalog.bool_or((x.k OPERATOR(pg_catalog.->>) 'ilegible')::pg_catalog.bool)) y INTO cc_d;
    IF cc_d IS NOT NULL THEN
      cc_mal := cc_mal OPERATOR(pg_catalog.||) 'particiones de plataforma con más de una cobertura o un límite ilegible: ' OPERATOR(pg_catalog.||) cc_d OPERATOR(pg_catalog.||) '; ';
    END IF;
    PERFORM pg_catalog.set_config('quote_all_identifiers', cc_aj[1], true);
    PERFORM pg_catalog.set_config('bytea_output', cc_aj[2], true);
    PERFORM pg_catalog.set_config('DateStyle', cc_aj[3], true);
    PERFORM pg_catalog.set_config('IntervalStyle', cc_aj[4], true);
    PERFORM pg_catalog.set_config('TimeZone', cc_aj[5], true);
    PERFORM pg_catalog.set_config('extra_float_digits', cc_aj[6], true);
    PERFORM pg_catalog.set_config('standard_conforming_strings', cc_aj[7], true);
    PERFORM pg_catalog.set_config('search_path', cc_aj[8], true);
    PERFORM pg_catalog.set_config('lc_monetary', cc_aj[9], true);
    PERFORM pg_catalog.set_config('lc_numeric', cc_aj[10], true);
    PERFORM pg_catalog.set_config('lc_time', cc_aj[11], true);
    PERFORM pg_catalog.set_config('xmloption', cc_aj[12], true);
    PERFORM pg_catalog.set_config('xmlbinary', cc_aj[13], true);
    IF cc_h IS NULL OR NOT (cc_h OPERATOR(pg_catalog.?) 'global') THEN
      RAISE EXCEPTION '%-CC: el contexto no es el esperado: la huella del catálogo no se pudo medir. Nada cambiado; avisar al CTO', CC_PREFIJO;
    END IF;
    SELECT pg_catalog.string_agg(z.k, ', ' ORDER BY z.k COLLATE pg_catalog."C") INTO cc_v
      FROM pg_catalog.jsonb_object_keys(cc_h OPERATOR(pg_catalog.||) CC_ESPERADA) z(k)
     WHERE COALESCE(cc_h OPERATOR(pg_catalog.->>) z.k, 'ausente') OPERATOR(pg_catalog.<>) COALESCE(CC_ESPERADA OPERATOR(pg_catalog.->>) z.k, 'ausente');
    IF cc_v IS NOT NULL THEN
      cc_mal := cc_mal OPERATOR(pg_catalog.||) 'la huella del catálogo es OTRA en: ' OPERATOR(pg_catalog.||) pg_catalog.left(cc_v, 3000) OPERATOR(pg_catalog.||) '; ';
    END IF;
    -- CANON5-04 y CANON6-03: ningún rol del modelo alcanza al dueño de una función o relación de la aplicación, ni a un
    -- superusuario: por las aristas (también ADMIN, sin herencia ni SET) y por la semántica de PostgreSQL (pg_has_role:
    -- también pg_database_owner, del que es miembro implícito el dueño de la base)
    WITH RECURSIVE cc_r(oid) AS (
        SELECT a.oid FROM pg_catalog.pg_roles a WHERE a.rolname OPERATOR(pg_catalog.=) ANY (ARRAY['anon', 'authenticated', 'service_role', 'authenticator']::pg_catalog.name[])
        UNION SELECT m.roleid FROM pg_catalog.pg_auth_members m JOIN cc_r ON m.member OPERATOR(pg_catalog.=) cc_r.oid)
    SELECT pg_catalog.string_agg(DISTINCT a.rolname::pg_catalog.text, ',') INTO cc_v
      FROM pg_catalog.pg_roles a
     WHERE (a.rolsuper OR a.oid OPERATOR(pg_catalog.=) ANY (SELECT p.proowner FROM pg_catalog.pg_proc p WHERE p.pronamespace OPERATOR(pg_catalog.=) ANY (SELECT n.oid FROM pg_catalog.pg_namespace n
         WHERE n.nspname OPERATOR(pg_catalog.=) 'public' OR (n.nspowner OPERATOR(pg_catalog.=) (SELECT r.oid FROM pg_catalog.pg_roles r WHERE r.rolname OPERATOR(pg_catalog.=) 'postgres')
           AND n.nspname OPERATOR(pg_catalog.<>) ALL (ARRAY['pg_catalog', 'information_schema', 'pg_toast']::pg_catalog.name[]) AND n.nspname::pg_catalog.text OPERATOR(pg_catalog.!~) '^pg_')))
            OR a.oid OPERATOR(pg_catalog.=) ANY (SELECT c.relowner FROM pg_catalog.pg_class c WHERE c.relnamespace OPERATOR(pg_catalog.=) ANY (SELECT n.oid FROM pg_catalog.pg_namespace n
         WHERE n.nspname OPERATOR(pg_catalog.=) 'public' OR (n.nspowner OPERATOR(pg_catalog.=) (SELECT r.oid FROM pg_catalog.pg_roles r WHERE r.rolname OPERATOR(pg_catalog.=) 'postgres')
           AND n.nspname OPERATOR(pg_catalog.<>) ALL (ARRAY['pg_catalog', 'information_schema', 'pg_toast']::pg_catalog.name[]) AND n.nspname::pg_catalog.text OPERATOR(pg_catalog.!~) '^pg_')))
            -- y el dueño de una tabla de plataforma con RLS o con políticas (el dueño se salta la RLS)
            OR a.oid OPERATOR(pg_catalog.=) ANY (SELECT c.relowner FROM pg_catalog.pg_class c WHERE c.relrowsecurity OR EXISTS (SELECT FROM pg_catalog.pg_policy o WHERE o.polrelid OPERATOR(pg_catalog.=) c.oid))
            -- CANON7-01 (v8): y el de CUALQUIER relación de plataforma (las que inventaría 'plat:')
            OR a.oid OPERATOR(pg_catalog.=) ANY (SELECT c.relowner FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid OPERATOR(pg_catalog.=) c.relnamespace
                                                  WHERE c.relkind OPERATOR(pg_catalog.=) ANY (ARRAY['r', 'p', 'v', 'm', 'f', 'S']::pg_catalog."char"[]) AND NOT c.relnamespace OPERATOR(pg_catalog.=) ANY (SELECT n.oid FROM pg_catalog.pg_namespace n
         WHERE n.nspname OPERATOR(pg_catalog.=) 'public' OR (n.nspowner OPERATOR(pg_catalog.=) (SELECT r.oid FROM pg_catalog.pg_roles r WHERE r.rolname OPERATOR(pg_catalog.=) 'postgres')
           AND n.nspname OPERATOR(pg_catalog.<>) ALL (ARRAY['pg_catalog', 'information_schema', 'pg_toast']::pg_catalog.name[]) AND n.nspname::pg_catalog.text OPERATOR(pg_catalog.!~) '^pg_'))
         AND n.nspname OPERATOR(pg_catalog.<>) ALL (ARRAY['pg_catalog', 'information_schema', 'pg_toast']::pg_catalog.name[])
         AND n.nspname::pg_catalog.text OPERATOR(pg_catalog.!~) '^pg_(temp|toast_temp)_')
            -- CANON7-02 (v8): y el de cada función que usa DIRECTAMENTE una política de cualquier tabla (con las de sus operadores
            -- y casts) o un objeto de CUALQUIER tabla (defaults, restricciones, disparadores, índices, reglas, CHECK de
            -- dominios: también los de Storage) y la de cada disparador de evento: quien la puede reemplazar cambia el
            -- predicado o lo que se ejecuta
            OR a.oid OPERATOR(pg_catalog.=) ANY (SELECT p.proowner FROM pg_catalog.pg_proc p WHERE p.oid OPERATOR(pg_catalog.=) ANY (SELECT x.f FROM (SELECT d.refobjid FROM pg_catalog.pg_depend d WHERE d.classid OPERATOR(pg_catalog.=) 'pg_catalog.pg_policy'::pg_catalog.regclass
           AND d.refclassid OPERATOR(pg_catalog.=) 'pg_catalog.pg_proc'::pg_catalog.regclass
        UNION SELECT q.oprcode::pg_catalog.oid FROM pg_catalog.pg_depend d JOIN pg_catalog.pg_operator q ON q.oid OPERATOR(pg_catalog.=) d.refobjid
         WHERE d.classid OPERATOR(pg_catalog.=) 'pg_catalog.pg_policy'::pg_catalog.regclass AND d.refclassid OPERATOR(pg_catalog.=) 'pg_catalog.pg_operator'::pg_catalog.regclass
        UNION SELECT k.castfunc FROM pg_catalog.pg_depend d JOIN pg_catalog.pg_cast k ON k.oid OPERATOR(pg_catalog.=) d.refobjid
         WHERE d.classid OPERATOR(pg_catalog.=) 'pg_catalog.pg_policy'::pg_catalog.regclass AND d.refclassid OPERATOR(pg_catalog.=) 'pg_catalog.pg_cast'::pg_catalog.regclass
           AND k.castfunc OPERATOR(pg_catalog.<>) 0::pg_catalog.oid
                                                  UNION SELECT dp.refobjid FROM pg_catalog.pg_depend dp WHERE dp.refclassid OPERATOR(pg_catalog.=) 'pg_catalog.pg_proc'::pg_catalog.regclass AND ((dp.classid OPERATOR(pg_catalog.=) 'pg_catalog.pg_attrdef'::pg_catalog.regclass AND dp.objid OPERATOR(pg_catalog.=) ANY (SELECT d.oid FROM pg_catalog.pg_attrdef d WHERE d.adrelid IS NOT NULL))
             OR (dp.classid OPERATOR(pg_catalog.=) 'pg_catalog.pg_constraint'::pg_catalog.regclass AND dp.objid OPERATOR(pg_catalog.=) ANY (SELECT k.oid FROM pg_catalog.pg_constraint k WHERE k.conrelid IS NOT NULL))
             OR (dp.classid OPERATOR(pg_catalog.=) 'pg_catalog.pg_policy'::pg_catalog.regclass AND dp.objid OPERATOR(pg_catalog.=) ANY (SELECT o.oid FROM pg_catalog.pg_policy o WHERE o.polrelid IS NOT NULL))
             OR (dp.classid OPERATOR(pg_catalog.=) 'pg_catalog.pg_trigger'::pg_catalog.regclass AND dp.objid OPERATOR(pg_catalog.=) ANY (SELECT t.oid FROM pg_catalog.pg_trigger t WHERE t.tgrelid IS NOT NULL))
             OR (dp.classid OPERATOR(pg_catalog.=) 'pg_catalog.pg_class'::pg_catalog.regclass AND dp.objid OPERATOR(pg_catalog.=) ANY (SELECT i.indexrelid FROM pg_catalog.pg_index i WHERE i.indrelid IS NOT NULL))
             OR (dp.classid OPERATOR(pg_catalog.=) 'pg_catalog.pg_rewrite'::pg_catalog.regclass AND dp.objid OPERATOR(pg_catalog.=) ANY (SELECT w.oid FROM pg_catalog.pg_rewrite w WHERE w.ev_class IS NOT NULL)))
        UNION SELECT o.oprcode::pg_catalog.oid FROM pg_catalog.pg_depend dp JOIN pg_catalog.pg_operator o ON o.oid OPERATOR(pg_catalog.=) dp.refobjid
         WHERE dp.refclassid OPERATOR(pg_catalog.=) 'pg_catalog.pg_operator'::pg_catalog.regclass AND ((dp.classid OPERATOR(pg_catalog.=) 'pg_catalog.pg_attrdef'::pg_catalog.regclass AND dp.objid OPERATOR(pg_catalog.=) ANY (SELECT d.oid FROM pg_catalog.pg_attrdef d WHERE d.adrelid IS NOT NULL))
             OR (dp.classid OPERATOR(pg_catalog.=) 'pg_catalog.pg_constraint'::pg_catalog.regclass AND dp.objid OPERATOR(pg_catalog.=) ANY (SELECT k.oid FROM pg_catalog.pg_constraint k WHERE k.conrelid IS NOT NULL))
             OR (dp.classid OPERATOR(pg_catalog.=) 'pg_catalog.pg_policy'::pg_catalog.regclass AND dp.objid OPERATOR(pg_catalog.=) ANY (SELECT o.oid FROM pg_catalog.pg_policy o WHERE o.polrelid IS NOT NULL))
             OR (dp.classid OPERATOR(pg_catalog.=) 'pg_catalog.pg_trigger'::pg_catalog.regclass AND dp.objid OPERATOR(pg_catalog.=) ANY (SELECT t.oid FROM pg_catalog.pg_trigger t WHERE t.tgrelid IS NOT NULL))
             OR (dp.classid OPERATOR(pg_catalog.=) 'pg_catalog.pg_class'::pg_catalog.regclass AND dp.objid OPERATOR(pg_catalog.=) ANY (SELECT i.indexrelid FROM pg_catalog.pg_index i WHERE i.indrelid IS NOT NULL))
             OR (dp.classid OPERATOR(pg_catalog.=) 'pg_catalog.pg_rewrite'::pg_catalog.regclass AND dp.objid OPERATOR(pg_catalog.=) ANY (SELECT w.oid FROM pg_catalog.pg_rewrite w WHERE w.ev_class IS NOT NULL)))
        UNION SELECT c.castfunc FROM pg_catalog.pg_depend dp JOIN pg_catalog.pg_cast c ON c.oid OPERATOR(pg_catalog.=) dp.refobjid
         WHERE dp.refclassid OPERATOR(pg_catalog.=) 'pg_catalog.pg_cast'::pg_catalog.regclass AND c.castfunc OPERATOR(pg_catalog.<>) 0::pg_catalog.oid AND ((dp.classid OPERATOR(pg_catalog.=) 'pg_catalog.pg_attrdef'::pg_catalog.regclass AND dp.objid OPERATOR(pg_catalog.=) ANY (SELECT d.oid FROM pg_catalog.pg_attrdef d WHERE d.adrelid IS NOT NULL))
             OR (dp.classid OPERATOR(pg_catalog.=) 'pg_catalog.pg_constraint'::pg_catalog.regclass AND dp.objid OPERATOR(pg_catalog.=) ANY (SELECT k.oid FROM pg_catalog.pg_constraint k WHERE k.conrelid IS NOT NULL))
             OR (dp.classid OPERATOR(pg_catalog.=) 'pg_catalog.pg_policy'::pg_catalog.regclass AND dp.objid OPERATOR(pg_catalog.=) ANY (SELECT o.oid FROM pg_catalog.pg_policy o WHERE o.polrelid IS NOT NULL))
             OR (dp.classid OPERATOR(pg_catalog.=) 'pg_catalog.pg_trigger'::pg_catalog.regclass AND dp.objid OPERATOR(pg_catalog.=) ANY (SELECT t.oid FROM pg_catalog.pg_trigger t WHERE t.tgrelid IS NOT NULL))
             OR (dp.classid OPERATOR(pg_catalog.=) 'pg_catalog.pg_class'::pg_catalog.regclass AND dp.objid OPERATOR(pg_catalog.=) ANY (SELECT i.indexrelid FROM pg_catalog.pg_index i WHERE i.indrelid IS NOT NULL))
             OR (dp.classid OPERATOR(pg_catalog.=) 'pg_catalog.pg_rewrite'::pg_catalog.regclass AND dp.objid OPERATOR(pg_catalog.=) ANY (SELECT w.oid FROM pg_catalog.pg_rewrite w WHERE w.ev_class IS NOT NULL)))
        UNION SELECT dk.refobjid FROM pg_catalog.pg_attribute a JOIN pg_catalog.pg_constraint k ON k.contypid OPERATOR(pg_catalog.=) a.atttypid
          JOIN pg_catalog.pg_depend dk ON dk.classid OPERATOR(pg_catalog.=) 'pg_catalog.pg_constraint'::pg_catalog.regclass AND dk.objid OPERATOR(pg_catalog.=) k.oid
           AND dk.refclassid OPERATOR(pg_catalog.=) 'pg_catalog.pg_proc'::pg_catalog.regclass
         WHERE a.attrelid IS NOT NULL AND a.attnum OPERATOR(pg_catalog.>) 0 AND NOT a.attisdropped
                                                  UNION SELECT e.evtfoid FROM pg_catalog.pg_event_trigger e) x(f))))
       AND (a.oid OPERATOR(pg_catalog.=) ANY (SELECT cc_r.oid FROM cc_r)
            OR EXISTS (SELECT FROM pg_catalog.pg_roles m WHERE m.rolname OPERATOR(pg_catalog.=) ANY (ARRAY['anon', 'authenticated', 'service_role', 'authenticator']::pg_catalog.name[])
                        AND (pg_catalog.pg_has_role(m.oid, a.oid, 'MEMBER') OR pg_catalog.pg_has_role(m.oid, a.oid, 'USAGE'))));
    IF cc_v IS NOT NULL THEN
      cc_mal := cc_mal OPERATOR(pg_catalog.||) 'roles del modelo que alcanzan al dueño o a un superusuario: ' OPERATOR(pg_catalog.||) cc_v OPERATOR(pg_catalog.||) '; ';
    END IF;
    WITH RECURSIVE cc_r(oid) AS (
        SELECT a.oid FROM pg_catalog.pg_roles a WHERE a.rolname OPERATOR(pg_catalog.=) ANY (ARRAY['anon', 'authenticated', 'service_role', 'authenticator']::pg_catalog.name[])
        UNION SELECT m.roleid FROM pg_catalog.pg_auth_members m JOIN cc_r ON m.member OPERATOR(pg_catalog.=) cc_r.oid)
    SELECT pg_catalog.string_agg(a.rolname::pg_catalog.text OPERATOR(pg_catalog.||) ':' OPERATOR(pg_catalog.||) s.name OPERATOR(pg_catalog.||) ':' OPERATOR(pg_catalog.||) q.q, ','
             ORDER BY a.rolname::pg_catalog.text COLLATE pg_catalog."C", s.name COLLATE pg_catalog."C", q.q) INTO cc_v
      FROM pg_catalog.pg_roles a JOIN cc_r ON a.oid OPERATOR(pg_catalog.=) cc_r.oid, pg_catalog.pg_settings s, (VALUES ('SET'), ('ALTER SYSTEM')) q(q)
     WHERE (s.context OPERATOR(pg_catalog.=) 'superuser' OR q.q OPERATOR(pg_catalog.=) 'ALTER SYSTEM') AND pg_catalog.has_parameter_privilege(a.oid, s.name, q.q);
    IF cc_v IS NOT NULL THEN
      cc_mal := cc_mal OPERATOR(pg_catalog.||) 'roles del modelo que pueden cambiar parámetros de superusuario: ' OPERATOR(pg_catalog.||) cc_v OPERATOR(pg_catalog.||) '; ';
    END IF;
    -- CANON1-02/CC3-07: 0 huérfanos en cada FK de la aplicación (solo una cuenta; MATCH FULL o SIMPLE; row_security = off)
    cc_rs := pg_catalog.current_setting('row_security');
    PERFORM pg_catalog.set_config('row_security', 'off', true);
    FOR cc_k IN SELECT k.oid, k.conname, k.conrelid, k.confrelid, k.confmatchtype,
          (SELECT pg_catalog.string_agg(pg_catalog.format('c.%I IS NOT NULL', a.attname), ' AND ' ORDER BY x.n)
             FROM pg_catalog.unnest(k.conkey) WITH ORDINALITY x(a, n) JOIN pg_catalog.pg_attribute a ON a.attrelid OPERATOR(pg_catalog.=) k.conrelid AND a.attnum OPERATOR(pg_catalog.=) x.a) nn,
          (SELECT pg_catalog.string_agg(pg_catalog.format('c.%I IS NULL', a.attname), ' AND ' ORDER BY x.n)
             FROM pg_catalog.unnest(k.conkey) WITH ORDINALITY x(a, n) JOIN pg_catalog.pg_attribute a ON a.attrelid OPERATOR(pg_catalog.=) k.conrelid AND a.attnum OPERATOR(pg_catalog.=) x.a) tn,
          (SELECT pg_catalog.string_agg(pg_catalog.format('c.%I IS NULL', a.attname), ' OR ' ORDER BY x.n)
             FROM pg_catalog.unnest(k.conkey) WITH ORDINALITY x(a, n) JOIN pg_catalog.pg_attribute a ON a.attrelid OPERATOR(pg_catalog.=) k.conrelid AND a.attnum OPERATOR(pg_catalog.=) x.a) an,
          (SELECT pg_catalog.string_agg(pg_catalog.format('p.%I OPERATOR(pg_catalog.=) c.%I', pa.attname, ca.attname), ' AND ' ORDER BY x.n)
             FROM ROWS FROM (pg_catalog.unnest(k.conkey), pg_catalog.unnest(k.confkey)) WITH ORDINALITY x(a, b, n)
             JOIN pg_catalog.pg_attribute ca ON ca.attrelid OPERATOR(pg_catalog.=) k.conrelid AND ca.attnum OPERATOR(pg_catalog.=) x.a
             JOIN pg_catalog.pg_attribute pa ON pa.attrelid OPERATOR(pg_catalog.=) k.confrelid AND pa.attnum OPERATOR(pg_catalog.=) x.b) eq
        FROM pg_catalog.pg_constraint k JOIN pg_catalog.pg_class c ON c.oid OPERATOR(pg_catalog.=) k.conrelid
       WHERE k.contype OPERATOR(pg_catalog.=) 'f' AND c.relnamespace OPERATOR(pg_catalog.=) ANY (SELECT n.oid FROM pg_catalog.pg_namespace n
         WHERE n.nspname OPERATOR(pg_catalog.=) 'public' OR (n.nspowner OPERATOR(pg_catalog.=) (SELECT r.oid FROM pg_catalog.pg_roles r WHERE r.rolname OPERATOR(pg_catalog.=) 'postgres')
           AND n.nspname OPERATOR(pg_catalog.<>) ALL (ARRAY['pg_catalog', 'information_schema', 'pg_toast']::pg_catalog.name[]) AND n.nspname::pg_catalog.text OPERATOR(pg_catalog.!~) '^pg_'))
       ORDER BY k.conname COLLATE pg_catalog."C" LOOP
      IF cc_k.confmatchtype OPERATOR(pg_catalog.=) 'f' THEN
        EXECUTE pg_catalog.format('SELECT pg_catalog.count(*) FROM %s c WHERE NOT (%s) AND ((%s) OR NOT EXISTS (SELECT 1 FROM %s p WHERE %s))',
                cc_k.conrelid::pg_catalog.regclass, cc_k.tn, cc_k.an, cc_k.confrelid::pg_catalog.regclass, cc_k.eq) INTO cc_n;
      ELSE
        EXECUTE pg_catalog.format('SELECT pg_catalog.count(*) FROM %s c WHERE %s AND NOT EXISTS (SELECT 1 FROM %s p WHERE %s)',
                cc_k.conrelid::pg_catalog.regclass, cc_k.nn, cc_k.confrelid::pg_catalog.regclass, cc_k.eq) INTO cc_n;
      END IF;
      IF cc_n OPERATOR(pg_catalog.<>) 0 THEN
        cc_mal := cc_mal OPERATOR(pg_catalog.||) cc_k.conname OPERATOR(pg_catalog.||) ' tiene ' OPERATOR(pg_catalog.||) cc_n::pg_catalog.text OPERATOR(pg_catalog.||) ' filas huérfanas; ';
      END IF;
    END LOOP;
    PERFORM pg_catalog.set_config('row_security', cc_rs, true);
    IF cc_mal OPERATOR(pg_catalog.<>) '' THEN
      RAISE EXCEPTION '%-CC: el contexto no es el esperado: %. Nada cambiado; avisar al CTO', CC_PREFIJO, cc_mal;
    END IF;
    -- MCQ-02: la marca (local a esta transacción) que exige VEREDICTO()
    PERFORM pg_catalog.set_config('cc.contexto', CC_PREFIJO OPERATOR(pg_catalog.||) ':' OPERATOR(pg_catalog.||) pg_catalog.pg_backend_pid()::pg_catalog.text OPERATOR(pg_catalog.||) ':' OPERATOR(pg_catalog.||) EXTRACT(epoch FROM pg_catalog.now())::pg_catalog.text, true);
  END;
  -- ⟦/contexto-completo⟧

END
$sim011$;
select x.seccion, x.detalle from (
select 'funcion' seccion, pg_catalog.format('%s · cuerpo sha256=%s · security_definer=%s · execute: anon=%s authenticated=%s service_role=%s',
         p.oid::pg_catalog.regprocedure, pg_catalog.left(pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(p.prosrc, 'UTF8')), 'hex'), 16), p.prosecdef,
         pg_catalog.has_function_privilege('anon', p.oid, 'EXECUTE'), pg_catalog.has_function_privilege('authenticated', p.oid, 'EXECUTE'),
         pg_catalog.has_function_privilege('service_role', p.oid, 'EXECUTE')) detalle
  from pg_catalog.pg_proc p where p.pronamespace OPERATOR(pg_catalog.=) 'public'::pg_catalog.regnamespace
   and p.proname OPERATOR(pg_catalog.=) ANY (ARRAY['sim_legado_cerrada', 'enforce_sim_session_limit']::pg_catalog.name[])
union all
select 'disparador', t.tgrelid::pg_catalog.regclass::pg_catalog.text from pg_catalog.pg_trigger t where t.tgname OPERATOR(pg_catalog.=) 'sim_legado_cerrada'
union all
select 'sesiones', pg_catalog.format('v0 vivas sin marca de legado: %s · legado marcadas por sim-011: %s · legado en total: %s · v1: %s',
         (select pg_catalog.count(*) from public.sim_sessions s where s.motor_version OPERATOR(pg_catalog.=) 0 and not s.legado and s.terminal is distinct from 'borrada'),
         (select pg_catalog.count(*) from public.sim_sessions s where s.legado and (s.legado_snapshot OPERATOR(pg_catalog.->>) 'origen') OPERATOR(pg_catalog.=) 'sim-011'),
         (select pg_catalog.count(*) from public.sim_sessions s where s.legado),
         (select pg_catalog.count(*) from public.sim_sessions s where s.motor_version OPERATOR(pg_catalog.=) 1))
union all
select 'FIN', 'sim-011 aplicada (Simulador anterior en solo lectura y fuera del cupo)'
) x order by x.seccion OPERATOR(pg_catalog.=) 'FIN', x.seccion, x.detalle;
commit;
