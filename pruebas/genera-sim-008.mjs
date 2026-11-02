// node pruebas/genera-sim-008.mjs → reescribe sql/sim-008-v1-cerradas-y-mantenimiento.sql y sql/sim-008-vuelta-atras.sql
// (ORDEN 1-194 del CTO, H6 y H8; r4g). Dos piezas, una migracion:
//   H6 · public.sim_mantenimiento(p_activo boolean) → jsonb: pone sim_servicio.mantenimiento (idempotente: si ya esta, no
//        toca nada ni la hora). Solo un admin (public.is_admin(), por la API) o el dueño de la funcion (el editor SQL de
//        Supabase: session_user = postgres). SECURITY DEFINER, search_path vacio; EXECUTE solo authenticated.
//   H8 · public.sim_v1_cerrada() y su disparador sim_v1_cerrada (BEFORE INSERT OR UPDATE OR DELETE, por fila) en las
//        cuatro tablas en que escribe directamente el cliente sobre una sesion (sim_sessions, sim_trades, session_drawings,
//        session_chart_config): una escritura DIRECTA de alumno (current_user authenticated o anon: PostgREST) sobre una
//        fila de una sesion motor_version = 1, con sim_servicio.mantenimiento = true, se rechaza («sim_v1_cerrada: …») y no
//        cambia nada. Apagar = mantenimiento true + bandera apagada: las sesiones v1 quedan cerradas a escritura hasta
//        volver a encender (mantenimiento false). Las RPC del servidor (sim_comando… SECURITY DEFINER), las cascadas y el
//        dueño no son «alumno» y pasan; las sesiones v0, siempre.
//   ORDEN 1-195 (H8, r4h): ademas, SIEMPRE (bandera encendida o apagada), una escritura directa de alumno sobre una sesion
//        v1 que no lleve la cabecera de la pantalla v1 (x-sim-cliente = v1/<entero>; lib/sim/version.js) se rechaza
//        («sim_v1_cerrada: … no viene de su pantalla …»): la pestaña vieja (la global de hoy es etapa1-<n>).
// La canonica v15 (la viva, por pruebas/contexto-v15.mjs): BLOQUE y ORIGEN tal cual; CC_PARTIDA/DESTINO/CAMBIA con el
// ⟦HUECO s-contexto v15⟧. NO editar los .sql a mano.
import { writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import path from 'node:path'
import { pathToFileURL, fileURLToPath } from 'node:url'
import * as CCv from './contexto-v15.mjs'
const CC = CCv.CC
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const sha = t => createHash('sha256').update(t, 'utf8').digest('hex')

export const TABLAS = ['public.sim_sessions', 'public.sim_trades', 'public.session_drawings', 'public.session_chart_config']
export const MENSAJE_CERRADA = 'sim_v1_cerrada: la sesion % es del simulador nuevo y esta cerrada a escritura (mantenimiento): no se ha cambiado nada'
// ORDEN 1-195 (H8): SIEMPRE (con la bandera encendida o apagada), una escritura de alumno sobre una sesion v1 sin la cabecera de
// la pantalla v1 (x-sim-cliente = v1/<entero>, lib/sim/version.js CABECERA_PANTALLA_V1) se rechaza: es una pestaña vieja
export const CABECERA_V1_RE = '^v1/[0-9]+$'
export const MENSAJE_SIN_PANTALLA = 'sim_v1_cerrada: la sesion % es del simulador nuevo y esta escritura no viene de su pantalla (sin la cabecera x-sim-cliente v1/…: pestaña vieja, recarga la pagina): no se ha cambiado nada'
export const CERRADA = `
DECLARE
  v_ses uuid[];
  v_n integer;
  v_s uuid;
  v_mant boolean;
  v_pantalla boolean;
BEGIN
  -- sim-008 (orden 1-194, H8): solo las escrituras DIRECTAS de alumno (PostgREST: authenticated o anon); el servidor
  -- (RPC SECURITY DEFINER), las cascadas y el dueño pasan
  IF current_user NOT IN ('authenticated', 'anon') THEN
    RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
  END IF;
  v_mant := (SELECT s.mantenimiento FROM public.sim_servicio s WHERE s.id) IS TRUE;
  -- orden 1-195 (H8): ¿viene de la pantalla v1? (su cabecera propia; la global de hoy es etapa1-<n>)
  v_pantalla := COALESCE(nullif(current_setting('request.headers', true), '')::json ->> 'x-sim-cliente', '') ~ '${CABECERA_V1_RE}';
  -- las sesiones que toca la fila (la vieja y la nueva)
  IF TG_TABLE_NAME = 'sim_sessions' THEN
    v_ses := ARRAY[CASE WHEN TG_OP = 'INSERT' THEN NULL ELSE OLD.id END, CASE WHEN TG_OP = 'DELETE' THEN NULL ELSE NEW.id END];
    -- una fila nueva o cambiada que DICE ser v1 cuenta aunque aun no este en la tabla
    IF TG_OP <> 'DELETE' AND NEW.motor_version = 1 AND v_mant THEN
      RAISE EXCEPTION '${MENSAJE_CERRADA}', NEW.id;
    END IF;
    IF TG_OP <> 'DELETE' AND NEW.motor_version = 1 AND NOT v_pantalla THEN
      RAISE EXCEPTION '${MENSAJE_SIN_PANTALLA}', NEW.id;
    END IF;
  ELSE
    v_ses := ARRAY[CASE WHEN TG_OP = 'INSERT' THEN NULL ELSE OLD.session_id END, CASE WHEN TG_OP = 'DELETE' THEN NULL ELSE NEW.session_id END];
  END IF;
  SELECT count(*), min(s.id::text)::uuid INTO v_n, v_s FROM public.sim_sessions s WHERE s.id = ANY (v_ses) AND s.motor_version = 1;
  IF v_n > 0 AND v_mant THEN
    RAISE EXCEPTION '${MENSAJE_CERRADA}', v_s;
  END IF;
  IF v_n > 0 AND NOT v_pantalla THEN
    RAISE EXCEPTION '${MENSAJE_SIN_PANTALLA}', v_s;
  END IF;
  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END
`
export const MANTENIMIENTO = `
DECLARE
  v_antes boolean;
  v_dueno oid;
BEGIN
  -- sim-008 (orden 1-194, H6): solo un admin (por la API) o el dueño de esta funcion (el editor SQL)
  IF p_activo IS NULL THEN
    RAISE EXCEPTION 'sim_mantenimiento: hace falta true o false';
  END IF;
  SELECT p.proowner INTO v_dueno FROM pg_catalog.pg_proc p WHERE p.oid = 'public.sim_mantenimiento(boolean)'::pg_catalog.regprocedure;
  IF NOT (pg_catalog.pg_has_role(session_user, v_dueno, 'MEMBER') OR COALESCE(public.is_admin(), false)) THEN
    RAISE EXCEPTION 'sim_mantenimiento: solo un admin puede cambiar el mantenimiento';
  END IF;
  SELECT s.mantenimiento INTO v_antes FROM public.sim_servicio s WHERE s.id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'sim_mantenimiento: no esta la fila de public.sim_servicio';
  END IF;
  IF v_antes IS DISTINCT FROM p_activo THEN
    UPDATE public.sim_servicio SET mantenimiento = p_activo, cambiado_en = pg_catalog.now() WHERE id;
  END IF;
  RETURN pg_catalog.jsonb_build_object('mantenimiento', p_activo, 'antes', v_antes, 'cambiado', v_antes IS DISTINCT FROM p_activo);
END
`
const DISP = t => `CREATE TRIGGER sim_v1_cerrada BEFORE INSERT OR DELETE OR UPDATE ON ${t} FOR EACH ROW EXECUTE FUNCTION public.sim_v1_cerrada()`
export const DISPARADORES = TABLAS.map(DISP)
export const FIRMAS = ['public.sim_v1_cerrada()', 'public.sim_mantenimiento(boolean)']

const DECLARE = prefijo => `DECLARE
  -- CONTEXTO COMPLETO (revisiones-suite/guardas/contexto.mjs ${CC.VERSION}, orden 1-145): la HUELLA entera del catalogo, {clave:
  -- md5}, medida con guardas/s-contexto.sql. ⟦HUECO s-contexto v15⟧: CC_PARTIDA se mide en produccion EL MISMO DIA en que
  -- se aplica; CC_DESTINO y CC_CAMBIA (las claves que cambian), con ella. Con el hueco (NULL), PARA siempre
  -- (${prefijo}-HUECO). Y ORIGEN, justo antes de cada escritura
  CC_PREFIJO constant pg_catalog.text := '${prefijo}';
${CCv.HUECOS.partida}${CCv.HUECOS.destino}${CCv.HUECOS.cambia}  CC_ESPERADA pg_catalog.jsonb;
  CERRADA constant pg_catalog.text := $c$${CERRADA}$c$;
  MANTEN constant pg_catalog.text := $c$${MANTENIMIENTO}$c$;
  DISPARADORES constant pg_catalog.text[] := ARRAY[${DISPARADORES.map(d => `'${d}'`).join(',\n    ')}];
  TABLAS constant pg_catalog.text[] := ARRAY[${TABLAS.map(t => `'${t}'`).join(', ')}];
  hay_f pg_catalog.int4;
  hay_t pg_catalog.int4;
  f_ok pg_catalog.bool;
  t_ok pg_catalog.bool;
  estado pg_catalog.text;`

const GUARDA = prefijo => `  -- 00 · la guarda: el contexto de resolucion, lo primero
  IF pg_catalog.current_setting('search_path') OPERATOR(pg_catalog.<>) 'pg_catalog, pg_temp' THEN
    RAISE EXCEPTION '${prefijo}-00: el search_path no es «pg_catalog, pg_temp»: pegala ENTERA, con su BEGIN. Nada aplicado';
  END IF;
  -- ⟦HUECO s-contexto v15⟧: sin la huella del dia, PARA antes de mirar nada
  IF CC_PARTIDA IS NULL OR CC_DESTINO IS NULL OR CC_CAMBIA IS NULL THEN
    RAISE EXCEPTION '%-HUECO: CC_PARTIDA, CC_DESTINO y CC_CAMBIA sin medir (⟦HUECO s-contexto v15⟧): se miden con guardas/s-contexto.sql EL MISMO DIA en que se aplica. Nada cambiado', CC_PREFIJO;
  END IF;
  IF pg_catalog.to_regclass('public.sim_servicio') IS NULL OR pg_catalog.to_regprocedure('public.is_admin()') IS NULL THEN
    RAISE EXCEPTION '${prefijo}-00: faltan public.sim_servicio (sim-004a) o public.is_admin(). Nada aplicado';
  END IF;`

// en que estado esta: partida (ninguna de las dos funciones ni disparadores) o destino (todo, exacto); otra cosa, PARA
const MIRA = `  hay_f := NULL; hay_t := NULL; f_ok := NULL; t_ok := NULL;
  SELECT pg_catalog.count(*)::pg_catalog.int4, pg_catalog.bool_and(
           (p.oid OPERATOR(pg_catalog.=) pg_catalog.to_regprocedure('public.sim_v1_cerrada()') AND p.prosrc OPERATOR(pg_catalog.=) CERRADA AND NOT p.prosecdef
              AND p.prorettype OPERATOR(pg_catalog.=) 'pg_catalog.trigger'::pg_catalog.regtype)
        OR (p.oid OPERATOR(pg_catalog.=) pg_catalog.to_regprocedure('public.sim_mantenimiento(boolean)') AND p.prosrc OPERATOR(pg_catalog.=) MANTEN AND p.prosecdef
              AND p.prorettype OPERATOR(pg_catalog.=) 'pg_catalog.jsonb'::pg_catalog.regtype
              AND NOT pg_catalog.has_function_privilege('anon', p.oid, 'EXECUTE') AND pg_catalog.has_function_privilege('authenticated', p.oid, 'EXECUTE')
              AND NOT pg_catalog.has_function_privilege('service_role', p.oid, 'EXECUTE'))
        AND p.provolatile OPERATOR(pg_catalog.=) 'v' AND p.proconfig OPERATOR(pg_catalog.=) ARRAY['search_path=""']::pg_catalog.text[])
    INTO hay_f, f_ok FROM pg_catalog.pg_proc p
   WHERE p.pronamespace OPERATOR(pg_catalog.=) 'public'::pg_catalog.regnamespace AND p.proname OPERATOR(pg_catalog.=) ANY (ARRAY['sim_v1_cerrada', 'sim_mantenimiento']::pg_catalog.name[]);
  SELECT pg_catalog.count(*)::pg_catalog.int4, pg_catalog.bool_and(pg_catalog.pg_get_triggerdef(t.oid) OPERATOR(pg_catalog.=) ANY (DISPARADORES) AND t.tgenabled OPERATOR(pg_catalog.=) 'O')
    INTO hay_t, t_ok FROM pg_catalog.pg_trigger t WHERE t.tgname OPERATOR(pg_catalog.=) 'sim_v1_cerrada';`
const ESTADO = prefijo => `  -- 01 · en que estado esta (lo demas lo decide el contexto completo)
${MIRA}
  IF hay_f OPERATOR(pg_catalog.=) 0 AND hay_t OPERATOR(pg_catalog.=) 0 THEN estado := 'partida';
  ELSIF hay_f OPERATOR(pg_catalog.=) 2 AND f_ok AND hay_t OPERATOR(pg_catalog.=) 4 AND t_ok THEN estado := 'destino';
  ELSE
    RAISE EXCEPTION '${prefijo}-01: ni partida ni destino (funciones: % %, disparadores: % %). Nada cambiado; avisar al CTO', hay_f, f_ok, hay_t, t_ok;
  END IF;`

const CABECERA = (titulo, cuerpo) => `-- ============================================================================
-- ${titulo}
${cuerpo.map(l => '-- ' + l).join('\n')}
-- ⛔ NO se aplica por el buzon: la aplica Ramon con el OK del CTO, despues de Astra.
-- GENERADA por pruebas/genera-sim-008.mjs: NO editar a mano.
-- ============================================================================
`
const INFORME = fin => `select x.seccion, x.detalle from (
select 'funcion' seccion, pg_catalog.format('%s · cuerpo sha256=%s · security_definer=%s · execute: anon=%s authenticated=%s service_role=%s',
         p.oid::pg_catalog.regprocedure, pg_catalog.left(pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(p.prosrc, 'UTF8')), 'hex'), 16), p.prosecdef,
         pg_catalog.has_function_privilege('anon', p.oid, 'EXECUTE'), pg_catalog.has_function_privilege('authenticated', p.oid, 'EXECUTE'),
         pg_catalog.has_function_privilege('service_role', p.oid, 'EXECUTE')) detalle
  from pg_catalog.pg_proc p where p.pronamespace OPERATOR(pg_catalog.=) 'public'::pg_catalog.regnamespace
   and p.proname OPERATOR(pg_catalog.=) ANY (ARRAY['sim_v1_cerrada', 'sim_mantenimiento']::pg_catalog.name[])
union all
select 'disparador', t.tgrelid::pg_catalog.regclass::pg_catalog.text from pg_catalog.pg_trigger t where t.tgname OPERATOR(pg_catalog.=) 'sim_v1_cerrada'
union all
select 'FIN', '${fin}'
) x order by x.seccion OPERATOR(pg_catalog.=) 'FIN', x.seccion, x.detalle;`

const O = CC.ORIGEN
export const migracion = CABECERA('sim-008 · LAS SESIONES v1 CERRADAS A LA ESCRITURA DIRECTA EN MANTENIMIENTO, Y EL INTERRUPTOR DEL MANTENIMIENTO · orden 1-194 (H6, H8)', [
  'POR QUE. Apagar la pantalla v1 (mantenimiento = true + bandera apagada) deja las sesiones v1 cerradas a escritura hasta',
  'volver a encender (1-193 P7). sim-007 cierra el cierre (sim_cierre_v0) y la pantalla de hoy ya no las abre; pero una',
  'pestaña VIEJA (codigo anterior) escribe DIRECTAMENTE por PostgREST (medido en 1-194 H8: el progreso y el marco en',
  'sim_sessions, los dibujos en session_drawings, la configuracion del grafico en session_chart_config, el borrado de la',
  'sesion). Aqui la base lo rechaza. Y el interruptor (H6), para no tocar la tabla a mano.',
  'QUE CREA (nada mas: ni tablas, ni columnas, ni politicas, ni permisos de tablas):',
  '  public.sim_v1_cerrada() RETURNS trigger · plpgsql, INVOKER, VOLATILE, search_path vacio, sin EXECUTE para nadie',
  '  disparador sim_v1_cerrada BEFORE INSERT OR DELETE OR UPDATE FOR EACH ROW en sim_sessions, sim_trades,',
  '    session_drawings y session_chart_config: escritura de alumno (current_user authenticated/anon) sobre una fila de',
  '    una sesion motor_version = 1 con mantenimiento = true → «sim_v1_cerrada: …» y nada cambia; y SIEMPRE (orden 1-195,',
  '    r4h), sin la cabecera de la pantalla v1 (x-sim-cliente = v1/<entero>) → «sim_v1_cerrada: … no viene de su',
  '    pantalla …» y nada cambia (una pestaña vieja). Lo demas, como hoy.',
  '  public.sim_mantenimiento(p_activo boolean) RETURNS jsonb · plpgsql, SECURITY DEFINER, VOLATILE, search_path vacio;',
  '    EXECUTE solo authenticated; dentro, solo un admin (public.is_admin()) o el dueño (el editor SQL). Idempotente:',
  '    { mantenimiento, antes, cambiado }. En el editor: select public.sim_mantenimiento(true);  (o false)',
  'CONTEXTO COMPLETO (canonica v15): BLOQUE en la guarda y en la comprobacion final; ORIGEN antes de cada escritura;',
  'CC_PARTIDA/CC_DESTINO/CC_CAMBIA con el ⟦HUECO s-contexto v15⟧ (S008-HUECO). Atomica, idempotente; errores S008-NN.',
  'Vuelta atras: sql/sim-008-vuelta-atras.sql. Ensayado en PostgreSQL 17 local (pruebas/sim-008.mjs). NO APLICADA.',
  'La cabecera de la pantalla v1 la manda el cliente desde r4h (lib/sim/v1/bandera.js firmaV1; pruebas/sim-008-cabecera-v1.mjs).',
])
+ `begin;
set local search_path = pg_catalog, pg_temp;
set local lock_timeout = '5s';
DO $sim008$
${DECLARE('S008')}
BEGIN
${GUARDA('S008')}
${ESTADO('S008')}
  -- 02 · el contexto completo, ANTES del «ya estaba hecho»
  CC_ESPERADA := CASE estado WHEN 'destino' THEN CC_DESTINO ELSE CC_PARTIDA END;
${CC.BLOQUE}
  IF estado OPERATOR(pg_catalog.=) 'destino' THEN
    RAISE NOTICE 'S008: ya aplicada; no se cambia nada';
  ELSE
    -- 03 · las dos funciones, sus permisos y los cuatro disparadores
${O}    EXECUTE pg_catalog.format('CREATE FUNCTION public.sim_v1_cerrada() RETURNS trigger LANGUAGE plpgsql VOLATILE SECURITY INVOKER SET search_path = '''' AS %L', CERRADA);
${O}    REVOKE ALL ON FUNCTION public.sim_v1_cerrada() FROM PUBLIC, anon, authenticated, service_role;
${O}    EXECUTE pg_catalog.format('CREATE FUNCTION public.sim_mantenimiento(p_activo boolean) RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = '''' AS %L', MANTEN);
${O}    REVOKE ALL ON FUNCTION public.sim_mantenimiento(boolean) FROM PUBLIC, anon, authenticated, service_role;
${O}    GRANT EXECUTE ON FUNCTION public.sim_mantenimiento(boolean) TO authenticated;
${DISPARADORES.map(d => `${O}    EXECUTE '${d}';\n`).join('')}  END IF;
  -- 04 · la comprobacion final, y el contexto completo del destino
${MIRA}
  IF NOT (hay_f OPERATOR(pg_catalog.=) 2 AND f_ok AND hay_t OPERATOR(pg_catalog.=) 4 AND t_ok) THEN
    RAISE EXCEPTION 'S008-04: no quedo con la definicion de destino. Nada aplicado';
  END IF;
  CC_ESPERADA := CC_DESTINO;
${CC.BLOQUE}
END
$sim008$;
${INFORME('sim-008 aplicada (v1 cerradas en mantenimiento; sim_mantenimiento)')}
commit;
`

export const vuelta = CABECERA('sim-008 · VUELTA ATRAS: quita los cuatro disparadores sim_v1_cerrada y las dos funciones', [
  'Solo si estan con la definicion de la sim-008 (o ya no estan: idempotente); con otra, PARA (V008-01). No toca sim_servicio:',
  'el mantenimiento se queda como este (se cambia antes con select public.sim_mantenimiento(false) si hace falta).',
  'Contexto completo v15 CRUZADO (CC_PARTIDA = con la sim-008, CC_DESTINO = sin ella); con el hueco, V008-HUECO. Atomica.',
])
+ `begin;
set local search_path = pg_catalog, pg_temp;
set local lock_timeout = '5s';
DO $v008$
${DECLARE('V008')}
BEGIN
${GUARDA('V008')}
${ESTADO('V008')}
  -- 02 · el contexto completo, ANTES de quitar nada (en la vuelta, «partida» de ESTADO es CC_DESTINO)
  CC_ESPERADA := CASE estado WHEN 'partida' THEN CC_DESTINO ELSE CC_PARTIDA END;
${CC.BLOQUE}
  IF estado OPERATOR(pg_catalog.=) 'partida' THEN
    RAISE NOTICE 'V008: no esta aplicada; no se cambia nada';
  ELSE
${TABLAS.map(t => `${O}    DROP TRIGGER sim_v1_cerrada ON ${t};\n`).join('')}${O}    DROP FUNCTION public.sim_v1_cerrada();
${O}    DROP FUNCTION public.sim_mantenimiento(boolean);
  END IF;
${MIRA}
  IF NOT (hay_f OPERATOR(pg_catalog.=) 0 AND hay_t OPERATOR(pg_catalog.=) 0) THEN
    RAISE EXCEPTION 'V008-04: no quedo sin los disparadores y las funciones. Nada cambiado';
  END IF;
  CC_ESPERADA := CC_DESTINO;
${CC.BLOQUE}
END
$v008$;
${INFORME('sim-008 deshecha (sin sim_v1_cerrada ni sim_mantenimiento)')}
commit;
`
export const SHA = { cerrada: sha(CERRADA), manten: sha(MANTENIMIENTO) }
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  writeFileSync(path.join(REPO, 'sql/sim-008-v1-cerradas-y-mantenimiento.sql'), migracion)
  writeFileSync(path.join(REPO, 'sql/sim-008-vuelta-atras.sql'), vuelta)
  console.log('sim-008 y su vuelta atras, generadas')
}
