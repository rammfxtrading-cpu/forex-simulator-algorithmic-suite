// node pruebas/genera-sim-011.mjs → reescribe sql/sim-011-simulador-anterior.sql y sql/sim-011-vuelta-atras.sql (ORDEN 1-233 del
// CTO: D-13/D-14/D-15, decisiones de Ramon del 10 y el 12-oct, confirmadas el 6-nov 19:57). El dia del corte se RETIRA el
// simulador viejo: las sesiones v0 pasan a «Simulador anterior» (legado), en solo lectura (se ven: grafico, operaciones y
// resultado; se pueden borrar; no se escriben ni se avanzan) y fuera del cupo. Tres piezas, una migracion, dentro de la ventana
// de mantenimiento (sim_servicio.mantenimiento = true: la v0 no escribe y el aviso se ve):
//   1 · EL MARCADO: todas las sesiones motor_version = 0 vivas (no lapidas: REV1233-02) sin legado → legado = true, con legado_snapshot = { origen: 'sim-011',
//       saldo (el numeric como texto), last_timestamp, n_trades } (la foto para la comprobacion y para la vuelta atras: la vuelta
//       solo desmarca las que marco esta migracion).
//   2 · LA BASE LAS CIERRA: public.sim_legado_cerrada() y su disparador sim_legado_cerrada (BEFORE INSERT OR UPDATE OR DELETE,
//       por fila) en las cuatro tablas de una sesion (sim_sessions, sim_trades, session_drawings, session_chart_config):
//         · ninguna sesion v0 nueva (motor_version distinto de 1): ni el cliente (dashboard), ni la API (challenge/create), ni una
//           RPC (sim_avanzar_fase_v0, la hija de un pase de fase v0)
//         · una sesion v0 no se cambia (progreso, marco, saldo, estado del reto, pase de fase: sim_cierre_v0 y sim_avanzar_fase_v0
//           incluidas, porque escriben en estas tablas) y su marca de legado tampoco. Solo pasa el servidor (no authenticated ni
//           anon) cuando borra: la lapida de sim_borrar_legacy / sim_borrar_alumno (terminal → 'borrada'), el +1 de rev_saldo que
//           pone sim_trades_rev_saldo al borrar sus trades y el SET NULL de challenge_parent_id al borrar la madre (la FK)
//         · nada se escribe en los trades, dibujos o configuracion de una sesion v0 (INSERT/UPDATE: nadie; DELETE: el alumno no,
//           salvo de una lapida; el servidor si: el wipe del admin y las RPC de borrado)
//         · BORRAR la sesion sigue igual (el alumno, por /api/sim/borrar → sim_borrar_legacy; el hub y el wipe, como hoy)
//   3 · EL CUPO: el cuerpo de public.enforce_sim_session_limit() (el de produccion, s04: sha256 16cecbd9…) con la misma cuenta que
//       sim_crear_sesion (sim-003): raices que no son legado ni lapida. Misma firma, dueño, ACL, SECURITY DEFINER y search_path.
// La canonica v15 (pruebas/contexto-v15.mjs): BLOQUE y ORIGEN tal cual; CC_PARTIDA/DESTINO/CAMBIA con el ⟦HUECO s-contexto v15⟧.
// NO editar los .sql a mano.
import { readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import path from 'node:path'
import { pathToFileURL, fileURLToPath } from 'node:url'
import * as CCv from './contexto-v15.mjs'
const CC = CCv.CC
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const sha = t => createHash('sha256').update(t, 'utf8').digest('hex')

export const FICHEROS = { migracion: 'sql/sim-011-simulador-anterior.sql', vuelta: 'sql/sim-011-vuelta-atras.sql' }
export const TABLAS = ['public.sim_sessions', 'public.sim_trades', 'public.session_drawings', 'public.session_chart_config']
export const FIRMA = 'public.sim_legado_cerrada()'
export const FIRMA_CUPO = 'public.enforce_sim_session_limit()'
export const MENSAJE = 'sim_legado_cerrada: la sesion % es del Simulador anterior: solo lectura; no se ha cambiado nada'
export const MENSAJE_NUEVA = 'sim_legado_cerrada: el Simulador anterior esta retirado: no se crean sesiones suyas (la sesion % no es del simulador nuevo); no se ha cambiado nada'
export const MENSAJE_MARCA = 'sim_legado_cerrada: la marca «Simulador anterior» de la sesion % no se cambia; no se ha cambiado nada'

export const CERRADA = `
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
        RAISE EXCEPTION '${MENSAJE_NUEVA}', NEW.id;
      END IF;
      RETURN NEW;
    END IF;
    IF NEW.legado IS DISTINCT FROM OLD.legado THEN
      RAISE EXCEPTION '${MENSAJE_MARCA}', OLD.id;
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
      RAISE EXCEPTION '${MENSAJE}', OLD.id;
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
      RAISE EXCEPTION '${MENSAJE}', v_s;
    END IF;
    RETURN OLD;
  END IF;
  SELECT min(s.id::text)::uuid INTO v_s FROM public.sim_sessions s WHERE s.id = ANY (v_ses) AND s.motor_version IS DISTINCT FROM 1;
  IF v_s IS NOT NULL THEN
    RAISE EXCEPTION '${MENSAJE}', v_s;
  END IF;
  RETURN NEW;
END
`
const DISP = t => `CREATE TRIGGER sim_legado_cerrada BEFORE INSERT OR DELETE OR UPDATE ON ${t} FOR EACH ROW EXECUTE FUNCTION public.sim_legado_cerrada()`
export const DISPARADORES = TABLAS.map(DISP)

// el cupo: el cuerpo de produccion (s04, el que la s16 midio tras sim-004b: sha256 16cecbd9…), tal cual lo monta estado-s04.mjs
const S04 = readFileSync(path.join(REPO, 'pruebas/estado-s04.mjs'), 'utf8')
const i0 = S04.indexOf('create function public.enforce_sim_session_limit()')
const a0 = S04.indexOf('$function$', i0) + '$function$'.length
export const CUPO_VIEJO = S04.slice(a0, S04.indexOf('$function$', a0))
export const SHA_CUPO_VIEJO = '16cecbd9686b423fa48e75a8a18bfa0a99bff07382c0c5438bc7ba402ae67505'
if (sha(CUPO_VIEJO) !== SHA_CUPO_VIEJO) throw new Error(`genera-sim-011: el cuerpo del cupo de estado-s04 no es el de produccion (${sha(CUPO_VIEJO)})`)
const ANCLA_CUPO = `  where user_id = new.user_id
    and challenge_parent_id is null;
`
if (CUPO_VIEJO.split(ANCLA_CUPO).length !== 2) throw new Error('genera-sim-011: el punto de cambio del cupo no esta exactamente una vez')
export const CUPO_NUEVO = CUPO_VIEJO.replace(ANCLA_CUPO, `  where user_id = new.user_id
    and challenge_parent_id is null
    -- sim-011 (orden 1-233; decision de Ramon del 10-oct): el Simulador anterior (legado) y las lapidas no cuentan, como en
    -- sim_crear_sesion (sim-003)
    and not legado
    and terminal is distinct from 'borrada';
`)
const CREA_CUPO = cuerpo => `    EXECUTE pg_catalog.format('CREATE OR REPLACE FUNCTION public.enforce_sim_session_limit() RETURNS trigger LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS %L', ${cuerpo});`

const DECLARE = prefijo => `DECLARE
  -- CONTEXTO COMPLETO (revisiones-suite/guardas/contexto.mjs ${CC.VERSION}, orden 1-145): la HUELLA entera del catalogo, {clave:
  -- md5}, medida con guardas/s-contexto.sql. ⟦HUECO s-contexto v15⟧: CC_PARTIDA se mide en produccion EL MISMO DIA en que
  -- se aplica; CC_DESTINO y CC_CAMBIA (las claves que cambian), con ella. Con el hueco (NULL), PARA siempre
  -- (${prefijo}-HUECO). Y ORIGEN, justo antes de cada escritura
  CC_PREFIJO constant pg_catalog.text := '${prefijo}';
${CCv.HUECOS.partida}${CCv.HUECOS.destino}${CCv.HUECOS.cambia}  CC_ESPERADA pg_catalog.jsonb;
  CERRADA constant pg_catalog.text := $c$${CERRADA}$c$;
  CUPO_VIEJO constant pg_catalog.text := $c$${CUPO_VIEJO}$c$;
  CUPO_NUEVO constant pg_catalog.text := $c$${CUPO_NUEVO}$c$;
  SHA_CUPO_VIEJO constant pg_catalog.text := '${SHA_CUPO_VIEJO}';
  SHA_CUPO_NUEVO constant pg_catalog.text := '${sha(CUPO_NUEVO)}';
  SHA_CERRADA constant pg_catalog.text := '${sha(CERRADA)}';
  DISPARADORES constant pg_catalog.text[] := ARRAY[${DISPARADORES.map(d => `'${d}'`).join(',\n    ')}];
  hay_f pg_catalog.int4;
  hay_t pg_catalog.int4;
  f_ok pg_catalog.bool;
  t_ok pg_catalog.bool;
  cupo pg_catalog.text;
  v_cupo_acl pg_catalog.text;
  v_cupo_dueno pg_catalog.oid;
  v_sin_marca pg_catalog.int8;
  v_marcadas pg_catalog.int8;
  estado pg_catalog.text;`

const GUARDA = prefijo => `  -- 00 · la guarda: el contexto de resolucion, lo primero
  IF pg_catalog.current_setting('search_path') OPERATOR(pg_catalog.<>) 'pg_catalog, pg_temp' THEN
    RAISE EXCEPTION '${prefijo}-00: el search_path no es «pg_catalog, pg_temp»: pegala ENTERA, con su BEGIN. Nada aplicado';
  END IF;
  -- ⟦HUECO s-contexto v15⟧: sin la huella del dia, PARA antes de mirar nada
  IF CC_PARTIDA IS NULL OR CC_DESTINO IS NULL OR CC_CAMBIA IS NULL THEN
    RAISE EXCEPTION '%-HUECO: CC_PARTIDA, CC_DESTINO y CC_CAMBIA sin medir (⟦HUECO s-contexto v15⟧): se miden con guardas/s-contexto.sql EL MISMO DIA en que se aplica. Nada cambiado', CC_PREFIJO;
  END IF;
  IF pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(CUPO_VIEJO, 'UTF8')), 'hex') OPERATOR(pg_catalog.<>) SHA_CUPO_VIEJO
     OR pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(CUPO_NUEVO, 'UTF8')), 'hex') OPERATOR(pg_catalog.<>) SHA_CUPO_NUEVO
     OR pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(CERRADA, 'UTF8')), 'hex') OPERATOR(pg_catalog.<>) SHA_CERRADA THEN
    RAISE EXCEPTION '${prefijo}-00: los cuerpos de este fichero no son los suyos (sha256). Nada aplicado';
  END IF;
  IF pg_catalog.to_regprocedure('${FIRMA_CUPO}') IS NULL
     OR NOT EXISTS (SELECT FROM pg_catalog.pg_attribute a WHERE a.attrelid OPERATOR(pg_catalog.=) 'public.sim_sessions'::pg_catalog.regclass
                     AND a.attname OPERATOR(pg_catalog.=) 'legado_snapshot' AND NOT a.attisdropped)
     OR NOT EXISTS (SELECT FROM pg_catalog.pg_attribute a WHERE a.attrelid OPERATOR(pg_catalog.=) 'public.sim_sessions'::pg_catalog.regclass
                     AND a.attname OPERATOR(pg_catalog.=) 'rev_saldo' AND NOT a.attisdropped) THEN
    RAISE EXCEPTION '${prefijo}-00: faltan ${FIRMA_CUPO} (s04), sim_sessions.legado_snapshot (sim-003) o sim_sessions.rev_saldo (sim-004a). Nada aplicado';
  END IF;`

// en que estado esta: partida (sin la funcion ni los disparadores; el cupo de hoy) o destino (todo exacto, el cupo nuevo); otra
// cosa, PARA. El cupo: atributos de hoy (plpgsql, VOLATILE, SECURITY DEFINER, search_path=public, devuelve trigger)
const ATRIB_CUPO = `p.prolang OPERATOR(pg_catalog.=) (SELECT l.oid FROM pg_catalog.pg_language l WHERE l.lanname OPERATOR(pg_catalog.=) 'plpgsql')
           AND p.prosecdef AND p.provolatile OPERATOR(pg_catalog.=) 'v' AND p.proconfig OPERATOR(pg_catalog.=) ARRAY['search_path=public']::pg_catalog.text[]
           AND p.prorettype OPERATOR(pg_catalog.=) 'pg_catalog.trigger'::pg_catalog.regtype`
const MIRA = `  hay_f := NULL; hay_t := NULL; f_ok := NULL; t_ok := NULL; cupo := NULL;
  SELECT pg_catalog.count(*)::pg_catalog.int4, pg_catalog.bool_and(p.prosrc OPERATOR(pg_catalog.=) CERRADA AND NOT p.prosecdef
           AND p.prorettype OPERATOR(pg_catalog.=) 'pg_catalog.trigger'::pg_catalog.regtype AND p.provolatile OPERATOR(pg_catalog.=) 'v'
           AND p.proconfig OPERATOR(pg_catalog.=) ARRAY['search_path=""']::pg_catalog.text[]
           AND NOT pg_catalog.has_function_privilege('anon', p.oid, 'EXECUTE') AND NOT pg_catalog.has_function_privilege('authenticated', p.oid, 'EXECUTE')
           AND NOT pg_catalog.has_function_privilege('service_role', p.oid, 'EXECUTE'))
    INTO hay_f, f_ok FROM pg_catalog.pg_proc p
   WHERE p.pronamespace OPERATOR(pg_catalog.=) 'public'::pg_catalog.regnamespace AND p.proname OPERATOR(pg_catalog.=) 'sim_legado_cerrada';
  SELECT pg_catalog.count(*)::pg_catalog.int4, pg_catalog.bool_and(pg_catalog.pg_get_triggerdef(t.oid) OPERATOR(pg_catalog.=) ANY (DISPARADORES) AND t.tgenabled OPERATOR(pg_catalog.=) 'O')
    INTO hay_t, t_ok FROM pg_catalog.pg_trigger t WHERE t.tgname OPERATOR(pg_catalog.=) 'sim_legado_cerrada';
  SELECT CASE WHEN NOT (${ATRIB_CUPO}) THEN 'atributos' WHEN p.prosrc OPERATOR(pg_catalog.=) CUPO_VIEJO THEN 'viejo'
              WHEN p.prosrc OPERATOR(pg_catalog.=) CUPO_NUEVO THEN 'nuevo' ELSE 'otro' END
    INTO cupo FROM pg_catalog.pg_proc p WHERE p.oid OPERATOR(pg_catalog.=) pg_catalog.to_regprocedure('${FIRMA_CUPO}');
  SELECT pg_catalog.count(*) INTO v_sin_marca FROM public.sim_sessions s WHERE s.motor_version OPERATOR(pg_catalog.=) 0 AND NOT s.legado AND s.terminal IS DISTINCT FROM 'borrada';
  SELECT pg_catalog.count(*) INTO v_marcadas FROM public.sim_sessions s WHERE s.legado AND (s.legado_snapshot OPERATOR(pg_catalog.->>) 'origen') OPERATOR(pg_catalog.=) 'sim-011';`
const ESTADO = prefijo => `  -- 01 · en que estado esta (lo demas lo decide el contexto completo)
${MIRA}
  IF hay_f OPERATOR(pg_catalog.=) 0 AND hay_t OPERATOR(pg_catalog.=) 0 AND cupo OPERATOR(pg_catalog.=) 'viejo' THEN estado := 'partida';
  ELSIF hay_f OPERATOR(pg_catalog.=) 1 AND f_ok AND hay_t OPERATOR(pg_catalog.=) 4 AND t_ok AND cupo OPERATOR(pg_catalog.=) 'nuevo' THEN estado := 'destino';
  ELSE
    RAISE EXCEPTION '${prefijo}-01: ni partida ni destino (funcion: % %, disparadores: % %, cupo: %). Nada cambiado; avisar al CTO', hay_f, f_ok, hay_t, t_ok, cupo;
  END IF;
  -- el cupo conserva dueño y ACL (se comparan al final)
  SELECT p.proowner, COALESCE(p.proacl::pg_catalog.text, '-') INTO v_cupo_dueno, v_cupo_acl FROM pg_catalog.pg_proc p
   WHERE p.oid OPERATOR(pg_catalog.=) pg_catalog.to_regprocedure('${FIRMA_CUPO}');`
const CUPO_IGUAL = prefijo => `  IF NOT EXISTS (SELECT FROM pg_catalog.pg_proc p WHERE p.oid OPERATOR(pg_catalog.=) pg_catalog.to_regprocedure('${FIRMA_CUPO}')
                   AND p.proowner OPERATOR(pg_catalog.=) v_cupo_dueno AND COALESCE(p.proacl::pg_catalog.text, '-') OPERATOR(pg_catalog.=) v_cupo_acl) THEN
    RAISE EXCEPTION '${prefijo}-04: ${FIRMA_CUPO} no conservo su dueño o su ACL. Nada aplicado';
  END IF;`

const CABECERA = (titulo, cuerpo) => `-- ============================================================================
-- ${titulo}
${cuerpo.map(l => '-- ' + l).join('\n')}
-- ⛔ NO se aplica por el buzon: la aplica Ramon con el OK del CTO, despues de Astra.
-- GENERADA por pruebas/genera-sim-011.mjs: NO editar a mano.
-- ============================================================================
`
const INFORME = fin => `select x.seccion, x.detalle from (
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
select 'FIN', '${fin}'
) x order by x.seccion OPERATOR(pg_catalog.=) 'FIN', x.seccion, x.detalle;`

const O = CC.ORIGEN
const BLOQUEA = `${O}    LOCK TABLE public.sim_sessions, public.sim_trades, public.session_drawings, public.session_chart_config IN SHARE ROW EXCLUSIVE MODE;\n`
export const MARCA = `UPDATE public.sim_sessions s
       SET legado = true,
           legado_snapshot = pg_catalog.jsonb_build_object('origen', 'sim-011', 'saldo', s.balance::pg_catalog.text, 'last_timestamp', s.last_timestamp,
             'n_trades', (SELECT pg_catalog.count(*) FROM public.sim_trades t WHERE t.session_id OPERATOR(pg_catalog.=) s.id))
     WHERE s.motor_version OPERATOR(pg_catalog.=) 0 AND NOT s.legado AND s.terminal IS DISTINCT FROM 'borrada'`
export const DESMARCA = `UPDATE public.sim_sessions s SET legado = false, legado_snapshot = NULL
     WHERE s.legado AND (s.legado_snapshot OPERATOR(pg_catalog.->>) 'origen') OPERATOR(pg_catalog.=) 'sim-011' AND s.terminal IS NULL`

export const migracion = CABECERA('sim-011 · EL SIMULADOR ANTERIOR EN SOLO LECTURA: las sesiones v0 pasan a legado, la base no las escribe ni las avanza, y el cupo no las cuenta · orden 1-233 (D-13, D-14, D-15)', [
  'POR QUE. Decision de Ramon (10 y 12-oct; confirmada el 6-nov 19:57, orden 1-233, que anula la P10 de la 1-193): el dia del',
  'corte se retira el simulador viejo. Las sesiones v0 quedan como «Simulador anterior»: se ven (grafico, operaciones y',
  'resultado, como hoy), se pueden borrar y no se pueden seguir avanzando (D-14); no cuentan en el cupo (D-15). La pantalla ya',
  'no las escribe (r4n, lib/sim/legado.js); aqui la base dice lo mismo para todo lo demas: una pestaña vieja (PostgREST), la API',
  '(challenge/advance, challenge/create) y las RPC que escriben en estas tablas (sim_cierre_v0, sim_avanzar_fase_v0).',
  'SE APLICA DENTRO DE LA VENTANA DE MANTENIMIENTO (select public.sim_mantenimiento(true) antes: la v0 no escribe y el aviso se',
  've), con el r4n ya en main y antes de encender la pantalla v1 (plan de corte r4, § 5).',
  'QUE HACE (nada mas: ni tablas, ni columnas, ni politicas, ni permisos de tablas):',
  '  1 · LOCK de las cuatro tablas (SHARE ROW EXCLUSIVE: se lee, no se escribe) y el MARCADO: toda sesion motor_version = 0',
  '      viva (las lapidas no) sin legado → legado = true y legado_snapshot = { origen: sim-011, saldo, last_timestamp, n_trades }',
  '  2 · public.sim_legado_cerrada() RETURNS trigger · plpgsql, INVOKER, VOLATILE, search_path vacio, sin EXECUTE para nadie; y',
  '      su disparador sim_legado_cerrada BEFORE INSERT OR DELETE OR UPDATE FOR EACH ROW en sim_sessions, sim_trades,',
  '      session_drawings y session_chart_config: ninguna sesion v0 nueva; una sesion v0 no se cambia (ni su marca), salvo la',
  '      lapida exacta de las RPC de borrado y, dentro de otro disparador, lo que arrastra un borrado, en el servidor; nada se escribe en sus trades, dibujos o configuracion (el',
  '      alumno tampoco borra de ahi; el servidor si). Borrar la sesion, como hoy. «sim_legado_cerrada: … solo lectura …»',
  '  3 · el cupo: public.enforce_sim_session_limit() (sha256 16cecbd9…, s04) con la cuenta de sim_crear_sesion: raices que no',
  '      son legado ni lapida (CREATE OR REPLACE: misma firma, dueño, ACL, SECURITY DEFINER y search_path = public)',
  'CONTEXTO COMPLETO (canonica v15): BLOQUE en la guarda y en la comprobacion final; ORIGEN antes de cada escritura;',
  'CC_PARTIDA/CC_DESTINO/CC_CAMBIA con el ⟦HUECO s-contexto v15⟧ (S011-HUECO). Atomica, idempotente; errores S011-NN.',
  'Comprobacion: el informe (v0 vivas sin marca de legado: 0). Vuelta atras: sql/sim-011-vuelta-atras.sql (desmarca SOLO las que',
  'marco esta migracion y siguen vivas). Ensayado en PostgreSQL 17 local (pruebas/sim-011.mjs). NO APLICADA.',
])
+ `begin;
set local search_path = pg_catalog, pg_temp;
set local lock_timeout = '5s';
DO $sim011$
${DECLARE('S011')}
BEGIN
${GUARDA('S011')}
${ESTADO('S011')}
  -- 02 · el contexto completo, ANTES del «ya estaba hecho»
  CC_ESPERADA := CASE estado WHEN 'destino' THEN CC_DESTINO ELSE CC_PARTIDA END;
${CC.BLOQUE}
  IF estado OPERATOR(pg_catalog.=) 'destino' THEN
    RAISE NOTICE 'S011: ya aplicada; no se cambia nada';
  ELSE
    -- 03 · el bloqueo, el marcado, la funcion, los cuatro disparadores y el cupo
${BLOQUEA}${O}    ${MARCA};
${O}    EXECUTE pg_catalog.format('CREATE FUNCTION public.sim_legado_cerrada() RETURNS trigger LANGUAGE plpgsql VOLATILE SECURITY INVOKER SET search_path = '''' AS %L', CERRADA);
${O}    REVOKE ALL ON FUNCTION public.sim_legado_cerrada() FROM PUBLIC, anon, authenticated, service_role;
${DISPARADORES.map(d => `${O}    EXECUTE '${d}';\n`).join('')}${O}${CREA_CUPO('CUPO_NUEVO')}
  END IF;
  -- 04 · la comprobacion final, y el contexto completo del destino
${MIRA}
  IF NOT (hay_f OPERATOR(pg_catalog.=) 1 AND f_ok AND hay_t OPERATOR(pg_catalog.=) 4 AND t_ok AND cupo OPERATOR(pg_catalog.=) 'nuevo') THEN
    RAISE EXCEPTION 'S011-04: no quedo con la definicion de destino. Nada aplicado';
  END IF;
  IF v_sin_marca OPERATOR(pg_catalog.<>) 0 THEN
    RAISE EXCEPTION 'S011-04: quedan % sesiones v0 vivas sin la marca de legado. Nada aplicado', v_sin_marca;
  END IF;
${CUPO_IGUAL('S011')}
  CC_ESPERADA := CC_DESTINO;
${CC.BLOQUE}
END
$sim011$;
${INFORME('sim-011 aplicada (Simulador anterior en solo lectura y fuera del cupo)')}
commit;
`

export const vuelta = CABECERA('sim-011 · VUELTA ATRAS: quita los cuatro disparadores sim_legado_cerrada y su funcion, el cupo vuelve al de hoy y se desmarcan las sesiones que marco la sim-011', [
  'Solo si esta con la definicion de la sim-011 (o ya no esta: idempotente); con otra, PARA (V011-01) y no toca nada.',
  'Se desmarcan (legado = false, legado_snapshot = NULL) SOLO las que marco la sim-011 (legado_snapshot.origen = sim-011) y',
  'siguen vivas (terminal NULL). Las que el alumno borro despues (lapidas: terminal = borrada, sin snapshot) se quedan como',
  'estan: no se ven en ninguna lista. Con el codigo de hoy (f5b713b) las v0 vuelven a escribirse: se aplica DENTRO de la',
  'ventana de mantenimiento y solo con el OK del CTO.',
  'Contexto completo v15 CRUZADO (CC_PARTIDA = con la sim-011, CC_DESTINO = sin ella); con el hueco, V011-HUECO. Atomica.',
])
+ `begin;
set local search_path = pg_catalog, pg_temp;
set local lock_timeout = '5s';
DO $v011$
${DECLARE('V011')}
BEGIN
${GUARDA('V011')}
${ESTADO('V011')}
  -- 02 · el contexto completo, ANTES de quitar nada (en la vuelta, «partida» de ESTADO es CC_DESTINO)
  CC_ESPERADA := CASE estado WHEN 'partida' THEN CC_DESTINO ELSE CC_PARTIDA END;
${CC.BLOQUE}
  IF estado OPERATOR(pg_catalog.=) 'partida' THEN
    RAISE NOTICE 'V011: no esta aplicada; no se cambia nada';
  ELSE
${BLOQUEA}${TABLAS.map(t => `${O}    DROP TRIGGER sim_legado_cerrada ON ${t};\n`).join('')}${O}    DROP FUNCTION public.sim_legado_cerrada();
${O}${CREA_CUPO('CUPO_VIEJO')}
${O}    ${DESMARCA};
  END IF;
${MIRA}
  IF NOT (hay_f OPERATOR(pg_catalog.=) 0 AND hay_t OPERATOR(pg_catalog.=) 0 AND cupo OPERATOR(pg_catalog.=) 'viejo') THEN
    RAISE EXCEPTION 'V011-04: no quedo sin los disparadores, sin la funcion y con el cupo de hoy. Nada cambiado';
  END IF;
  IF EXISTS (SELECT FROM public.sim_sessions s WHERE s.legado AND (s.legado_snapshot OPERATOR(pg_catalog.->>) 'origen') OPERATOR(pg_catalog.=) 'sim-011' AND s.terminal IS NULL) THEN
    RAISE EXCEPTION 'V011-04: quedan sesiones vivas marcadas por la sim-011. Nada cambiado';
  END IF;
${CUPO_IGUAL('V011')}
  CC_ESPERADA := CC_DESTINO;
${CC.BLOQUE}
END
$v011$;
${INFORME('sim-011 deshecha (sin sim_legado_cerrada; el cupo de hoy; desmarcadas las de la sim-011)')}
commit;
`
export const SHA = { cerrada: sha(CERRADA), cupoViejo: SHA_CUPO_VIEJO, cupoNuevo: sha(CUPO_NUEVO) }
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  writeFileSync(path.join(REPO, FICHEROS.migracion), migracion)
  writeFileSync(path.join(REPO, FICHEROS.vuelta), vuelta)
  console.log('sim-011 y su vuelta atras, generadas')
}
