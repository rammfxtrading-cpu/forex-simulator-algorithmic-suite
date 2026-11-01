// node pruebas/genera-sim-007.mjs → reescribe sql/sim-007-cierre-v0-sin-v1.sql y sql/sim-007-vuelta-atras.sql (ORDEN 1-193,
// P7, r4f). sim_cierre_v0 (el cierre de la pantalla de hoy, sim-004a-preparatoria) rechaza una sesion del motor nuevo
// (motor_version = 1) con un mensaje claro y sin guardar nada. Apagar la pantalla v1 (mantenimiento = true + bandera de
// pantalla apagada) deja las sesiones v1 CERRADAS a escritura: la pantalla de hoy no las abre (lib/sim/v1/bandera.js,
// v0CerradaParaV1) y, si una pestaña vieja lo intenta, la base dice que no. Con la pantalla encendida nada cambia: una
// sesion v1 escribe por sim_comando, nunca por aqui.
// La canonica v15 (la viva, por pruebas/contexto-v15.mjs): BLOQUE y ORIGEN tal cual, y CC_PARTIDA, CC_DESTINO y CC_CAMBIA
// con el ⟦HUECO s-contexto v15⟧ (los rellena la herramienta de despliegue con la medida del dia). NO editar los .sql a mano.
import { readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import path from 'node:path'
import { pathToFileURL, fileURLToPath } from 'node:url'
import * as CCv from './contexto-v15.mjs'
const CC = CCv.CC
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const sha = t => createHash('sha256').update(t, 'utf8').digest('hex')

// el cuerpo de HOY, el de sim-004a-preparatoria (sha256 3f116e57…, el que la s16 midio en produccion tras sim-004b)
const PREP = readFileSync(path.join(REPO, 'sql/sim-004a-preparatoria.sql'), 'utf8')
const desde = PREP.indexOf('v_cierre text := $c$') + 'v_cierre text := $c$'.length
export const VIEJO = PREP.slice(desde, PREP.indexOf('$c$;', desde))
export const SHA_VIEJO = '3f116e57f9ba0c4ef6b2d1176f0a91997548106ab186b9e3eff9c0f27126d70b'
if (sha(VIEJO) !== SHA_VIEJO) throw new Error(`genera-sim-007: el cuerpo de sim_cierre_v0 de sim-004a no es el aplicado (${sha(VIEJO)})`)
// el NUEVO: el de hoy con UNA comprobacion mas, antes de escribir nada (tras validar el trade, antes del INSERT)
const ANCLA = `  IF nullif(p_trade ->> 'id', '') IS NULL THEN
    RAISE EXCEPTION 'sim_cierre_v0: el trade necesita su id (lo genera el cliente)';
  END IF;
`
export const MENSAJE = 'sim_cierre_v0: sesion v1: la sesion % es del simulador nuevo y no se cierra por aqui; no se ha guardado nada'
export const CAMBIO = `  -- sim-007 (orden 1-193, P7): una sesion del motor nuevo (motor_version = 1) nunca se escribe por el cierre de la
  -- pantalla de hoy: con la pantalla v1 encendida escribe por sim_comando; apagada, queda cerrada a escritura
  IF EXISTS (SELECT 1 FROM public.sim_sessions s WHERE s.id = p_session_id AND s.motor_version = 1) THEN
    RAISE EXCEPTION '${MENSAJE}', p_session_id;
  END IF;
`
if (VIEJO.split(ANCLA).length !== 2) throw new Error('genera-sim-007: el punto de insercion no esta exactamente una vez')
export const NUEVO = VIEJO.replace(ANCLA, ANCLA + CAMBIO)
export const FIRMA = 'public.sim_cierre_v0(uuid,numeric,bigint,jsonb)'
const CREA = cuerpo => `    EXECUTE pg_catalog.format('CREATE OR REPLACE FUNCTION public.sim_cierre_v0(p_session_id uuid, p_balance numeric, p_last_timestamp bigint, p_trade jsonb) '
                   'RETURNS uuid LANGUAGE plpgsql VOLATILE SECURITY INVOKER SET search_path = '''' AS %L', ${cuerpo});`

const DECLARE = prefijo => `DECLARE
  -- CONTEXTO COMPLETO (revisiones-suite/guardas/contexto.mjs ${CC.VERSION}, orden 1-145): la HUELLA entera del catalogo, {clave:
  -- md5}, medida con guardas/s-contexto.sql. ⟦HUECO s-contexto v15⟧: CC_PARTIDA se mide en produccion EL MISMO DIA en que
  -- se aplica; CC_DESTINO y CC_CAMBIA (las claves que cambian), con ella. Con el hueco (NULL), PARA siempre
  -- (${prefijo}-HUECO). Y ORIGEN, justo antes de cada escritura
  CC_PREFIJO constant pg_catalog.text := '${prefijo}';
${CCv.HUECOS.partida}${CCv.HUECOS.destino}${CCv.HUECOS.cambia}  CC_ESPERADA pg_catalog.jsonb;
  VIEJO constant pg_catalog.text := $c$${VIEJO}$c$;
  NUEVO constant pg_catalog.text := $c$${NUEVO}$c$;
  SHA_VIEJO constant pg_catalog.text := '${SHA_VIEJO}';
  SHA_NUEVO constant pg_catalog.text := '${sha(NUEVO)}';
  v_oid pg_catalog.oid;
  v_src pg_catalog.text;
  v_acl pg_catalog.text;
  v_dueno pg_catalog.oid;
  v_ok pg_catalog.bool;
  estado pg_catalog.text;`

// los atributos de hoy (sim-004a): plpgsql, VOLATILE, INVOKER, search_path vacio, devuelve uuid; EXECUTE solo authenticated
const ATRIBUTOS = `p.prolang OPERATOR(pg_catalog.=) (SELECT l.oid FROM pg_catalog.pg_language l WHERE l.lanname OPERATOR(pg_catalog.=) 'plpgsql')
           AND NOT p.prosecdef AND p.provolatile OPERATOR(pg_catalog.=) 'v' AND p.proconfig OPERATOR(pg_catalog.=) ARRAY['search_path=""']::pg_catalog.text[]
           AND p.prorettype OPERATOR(pg_catalog.=) 'pg_catalog.uuid'::pg_catalog.regtype`
const PERMISOS = prefijo => `  IF pg_catalog.has_function_privilege('anon', v_oid, 'EXECUTE') OR NOT pg_catalog.has_function_privilege('authenticated', v_oid, 'EXECUTE')
     OR EXISTS (SELECT FROM pg_catalog.pg_proc p, pg_catalog.aclexplode(COALESCE(p.proacl, pg_catalog.acldefault('f', p.proowner))) a
                 WHERE p.oid OPERATOR(pg_catalog.=) v_oid AND a.grantee OPERATOR(pg_catalog.=) 0::pg_catalog.oid) THEN
    RAISE EXCEPTION '${prefijo}-03: EXECUTE de sim_cierre_v0 no es el de hoy (solo authenticated, ni anon ni PUBLIC). Nada cambiado; avisar al CTO';
  END IF;`

// en que estado esta: partida (el cuerpo de hoy) o destino (el nuevo), con los atributos de hoy; otra cosa, PARA
const ESTADO = (prefijo, nombre) => `  -- 01 · en que estado esta (por el cuerpo y los atributos; lo demas lo decide el contexto completo)
  v_oid := pg_catalog.to_regprocedure('${FIRMA}');
  IF v_oid IS NULL THEN
    RAISE EXCEPTION '${prefijo}-01: no existe ${FIRMA} (¿sim-004a aplicada?). Nada cambiado';
  END IF;
  SELECT p.prosrc, COALESCE(p.proacl::pg_catalog.text, '-'), p.proowner, (${ATRIBUTOS})
    INTO v_src, v_acl, v_dueno, v_ok FROM pg_catalog.pg_proc p WHERE p.oid OPERATOR(pg_catalog.=) v_oid;
  IF NOT v_ok THEN
    RAISE EXCEPTION '${prefijo}-01: sim_cierre_v0 no tiene los atributos de hoy (plpgsql, VOLATILE, INVOKER, search_path vacio, uuid). Nada cambiado; avisar al CTO';
  END IF;
  IF v_src OPERATOR(pg_catalog.=) VIEJO THEN estado := 'partida';
  ELSIF v_src OPERATOR(pg_catalog.=) NUEVO THEN estado := 'destino';
  ELSE
    RAISE EXCEPTION '${prefijo}-01: sim_cierre_v0 no tiene ni el cuerpo de hoy (sha256 ${SHA_VIEJO.slice(0, 8)}…) ni el de sim-007 (sha256 %…): tiene %…. Nada cambiado; avisar al CTO',
      pg_catalog.left(SHA_NUEVO, 8), pg_catalog.left(pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(v_src, 'UTF8')), 'hex'), 8);
  END IF;
${PERMISOS(prefijo)}`

const GUARDA = prefijo => `  -- 00 · la guarda: el contexto de resolucion, lo primero
  IF pg_catalog.current_setting('search_path') OPERATOR(pg_catalog.<>) 'pg_catalog, pg_temp' THEN
    RAISE EXCEPTION '${prefijo}-00: el search_path no es «pg_catalog, pg_temp»: pegala ENTERA, con su BEGIN. Nada aplicado';
  END IF;
  -- ⟦HUECO s-contexto v15⟧: sin la huella del dia, PARA antes de mirar nada
  IF CC_PARTIDA IS NULL OR CC_DESTINO IS NULL OR CC_CAMBIA IS NULL THEN
    RAISE EXCEPTION '%-HUECO: CC_PARTIDA, CC_DESTINO y CC_CAMBIA sin medir (⟦HUECO s-contexto v15⟧): se miden con guardas/s-contexto.sql EL MISMO DIA en que se aplica. Nada cambiado', CC_PREFIJO;
  END IF;
  IF pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(VIEJO, 'UTF8')), 'hex') OPERATOR(pg_catalog.<>) SHA_VIEJO
     OR pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(NUEVO, 'UTF8')), 'hex') OPERATOR(pg_catalog.<>) SHA_NUEVO THEN
    RAISE EXCEPTION '${prefijo}-00: los cuerpos de este fichero no son los suyos (sha256). Nada aplicado';
  END IF;`

// la comprobacion final: el cuerpo esperado, los atributos, el MISMO dueño y la MISMA ACL que antes
const FINAL = (prefijo, cuerpo) => `  SELECT p.prosrc OPERATOR(pg_catalog.=) ${cuerpo} AND (${ATRIBUTOS})
           AND p.proowner OPERATOR(pg_catalog.=) v_dueno AND COALESCE(p.proacl::pg_catalog.text, '-') OPERATOR(pg_catalog.=) v_acl
    INTO v_ok FROM pg_catalog.pg_proc p WHERE p.oid OPERATOR(pg_catalog.=) v_oid;
  IF NOT COALESCE(v_ok, false) THEN
    RAISE EXCEPTION '${prefijo}-04: sim_cierre_v0 no quedo con el cuerpo, los atributos, el dueño o la ACL previstos. Nada aplicado';
  END IF;
${PERMISOS(prefijo)}`

const CABECERA = (titulo, cuerpo) => `-- ============================================================================
-- ${titulo}
${cuerpo.map(l => '-- ' + l).join('\n')}
-- ⛔ NO se aplica por el buzon: la aplica Ramon con el OK del CTO, despues de Astra.
-- GENERADA por pruebas/genera-sim-007.mjs: NO editar a mano.
-- ============================================================================
`
const INFORME = fin => `select 'funcion' seccion, pg_catalog.format('%s · cuerpo sha256=%s · security_definer=%s · config=%s · execute: anon=%s authenticated=%s',
         p.oid::pg_catalog.regprocedure, pg_catalog.left(pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(p.prosrc, 'UTF8')), 'hex'), 16), p.prosecdef,
         pg_catalog.array_to_string(p.proconfig, ','), pg_catalog.has_function_privilege('anon', p.oid, 'EXECUTE'),
         pg_catalog.has_function_privilege('authenticated', p.oid, 'EXECUTE')) detalle
  from pg_catalog.pg_proc p where p.oid OPERATOR(pg_catalog.=) pg_catalog.to_regprocedure('${FIRMA}')
union all
select 'FIN', '${fin}'
order by 1 desc;`

export const migracion = CABECERA('sim-007 · sim_cierre_v0 RECHAZA LAS SESIONES DEL MOTOR NUEVO (motor_version = 1) · orden 1-193 (P7) del CTO', [
  'POR QUE. Apagar la pantalla v1 con sesiones v1 ya creadas: la pantalla de hoy (lib/sim/v1/bandera.js) las abriria y su',
  'cierre (sim_cierre_v0, sim-004a-preparatoria) no mira motor_version: una sesion v1 recibiria escrituras v0 (plan de corte,',
  '§ 5, P7). Decision del CTO: apagar = sim_servicio.mantenimiento = true + bandera apagada; las sesiones v1 quedan cerradas',
  'a escritura hasta volver a encender y nunca se abren por la pantalla de hoy. La pantalla no las abre (mensaje claro); y',
  'si una pestaña vieja lo intenta, la base dice que no: «sim_cierre_v0: sesion v1: …», sin guardar nada.',
  'QUE CAMBIA: SOLO el cuerpo de public.sim_cierre_v0(uuid, numeric, bigint, jsonb) (CREATE OR REPLACE: misma firma, dueño,',
  'ACL, INVOKER, VOLATILE y search_path vacio): el de hoy (sha256 3f116e57…) con UNA comprobacion mas, antes de escribir nada.',
  'Una sesion v0 (motor_version = 0, todas las de hoy) se cierra exactamente igual. Nada mas: ni tablas, ni politicas, ni',
  'permisos, ni otras funciones.',
  'CONTEXTO COMPLETO (canonica v15, CTO 1-145): el BLOQUE de revisiones-suite/guardas/contexto.mjs, tal cual, en la guarda',
  '(antes del «ya estaba hecho») y en la comprobacion final; ORIGEN justo antes de la escritura. CC_PARTIDA, CC_DESTINO y',
  'CC_CAMBIA con el ⟦HUECO s-contexto v15⟧: con el hueco, PARA siempre (S007-HUECO) sin tocar nada. Atomica, idempotente,',
  'guarda primero; errores S007-NN. Vuelta atras: sql/sim-007-vuelta-atras.sql.',
  '⚠️ Tras aplicarla, sim-004b NO se vuelve a ejecutar (su inventario espera el cuerpo 3f116e57… de sim_cierre_v0) y la s16',
  'y el inventario de sim-004b veran otro cuerpo: su esperado se actualiza en la misma hoja.',
  'Ensayado en PostgreSQL 17 local (pruebas/sim-007.mjs). No prueba el editor de Supabase. NO APLICADA.',
])
+ `begin;
set local search_path = pg_catalog, pg_temp;
set local lock_timeout = '5s';
DO $sim007$
${DECLARE('S007')}
BEGIN
${GUARDA('S007')}
${ESTADO('S007')}
  -- 02 · el contexto completo, ANTES del «ya estaba hecho»
  CC_ESPERADA := CASE estado WHEN 'destino' THEN CC_DESTINO ELSE CC_PARTIDA END;
${CC.BLOQUE}
  IF estado OPERATOR(pg_catalog.=) 'destino' THEN
    RAISE NOTICE 'S007: ya aplicada; no se cambia nada';
  ELSE
    -- 03 · el cuerpo nuevo (misma firma: dueño, ACL y atributos se quedan)
${CC.ORIGEN}${CREA('NUEVO')}
  END IF;
  -- 04 · la comprobacion final, y el contexto completo del destino
${FINAL('S007', 'NUEVO')}
  CC_ESPERADA := CC_DESTINO;
${CC.BLOQUE}
END
$sim007$;
${INFORME('sim-007 aplicada (sim_cierre_v0 rechaza las sesiones v1)')}
commit;
`

export const vuelta = CABECERA('sim-007 · VUELTA ATRAS: sim_cierre_v0 vuelve al cuerpo de hoy (sim-004a, sha256 3f116e57…)', [
  'Solo si tiene el cuerpo de sim-007 (o ya el de hoy: idempotente); con otro, PARA (V007-01) y no toca nada.',
  'Mismo contexto completo v15 que la sim-007, CRUZADO (como las vueltas de Eirene y del Hub): aqui CC_PARTIDA es el estado',
  'con sim-007 y CC_DESTINO, sin ella; con el ⟦HUECO s-contexto v15⟧, PARA siempre (V007-HUECO). Atomica. Errores V007-NN.',
  'Tras la vuelta, sim_cierre_v0 vuelve a no mirar motor_version (el riesgo del § 5 del plan de corte).',
])
+ `begin;
set local search_path = pg_catalog, pg_temp;
set local lock_timeout = '5s';
DO $v007$
${DECLARE('V007')}
BEGIN
${GUARDA('V007')}
${ESTADO('V007')}
  -- 02 · el contexto completo, ANTES de tocar nada (en la vuelta, CC_PARTIDA es el estado con sim-007: «destino» de
  -- ESTADO; el cuerpo de hoy, «partida» de ESTADO, es CC_DESTINO)
  CC_ESPERADA := CASE estado WHEN 'partida' THEN CC_DESTINO ELSE CC_PARTIDA END;
${CC.BLOQUE}
  IF estado OPERATOR(pg_catalog.=) 'partida' THEN
    RAISE NOTICE 'V007: no esta aplicada; no se cambia nada';
  ELSE
${CC.ORIGEN}${CREA('VIEJO')}
  END IF;
${FINAL('V007', 'VIEJO')}
  CC_ESPERADA := CC_DESTINO;
${CC.BLOQUE}
END
$v007$;
${INFORME('sim-007 deshecha (sim_cierre_v0 con el cuerpo de hoy)')}
commit;
`

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  writeFileSync(path.join(REPO, 'sql/sim-007-cierre-v0-sin-v1.sql'), migracion)
  writeFileSync(path.join(REPO, 'sql/sim-007-vuelta-atras.sql'), vuelta)
  console.log('sim-007 y su vuelta atras, generadas')
}
