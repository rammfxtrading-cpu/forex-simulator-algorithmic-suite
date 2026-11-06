// node pruebas/genera-sim-009.mjs → reescribe sql/sim-009-avanzar-fase-v0.sql y sql/sim-009-vuelta-atras.sql
// (ORDEN 1-205 del CTO, hallazgo D07 / PSIMM11-03). Una pieza:
//   public.sim_avanzar_fase_v0(p_session_id uuid, p_rev_saldo bigint, p_balance_leido numeric, p_balance numeric,
//     p_last_timestamp bigint, p_hija jsonb) → jsonb. El «pass parcial» de /api/challenge/advance (pasar de fase cuando no
//     es la ultima) en UNA transaccion: bloquea la madre (FOR UPDATE); si ya esta passed_phase y tiene hija, devuelve esa
//     hija sin cambiar nada (respuesta perdida + reintento, o dos peticiones a la vez → la misma hija); si no, el CAS de hoy
//     (rev_saldo, balance y status NULL o 'active'): si no casa, «saldo_cambiado» sin cambiar nada; si casa, marca la madre
//     passed_phase (balance y last_timestamp nuevos) e inserta la hija (la fila que arma la API, lista cerrada de claves).
//     SECURITY DEFINER, search_path vacio; EXECUTE solo service_role (la llama la API con supabaseAdmin).
//   Resultados: { resultado: 'avanzada' | 'ya_avanzada', session, next_session } · { resultado: 'saldo_cambiado' } ·
//     { resultado: 'cerrada', status } (la madre esta cerrada y no tiene hija) · { resultado: 'no_existe' }.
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

export const FIRMA = 'public.sim_avanzar_fase_v0(uuid,bigint,numeric,numeric,bigint,jsonb)'
export const ARGS = ['p_session_id', 'p_rev_saldo', 'p_balance_leido', 'p_balance', 'p_last_timestamp', 'p_hija']
// las claves de la fila de la hija: exactamente las que arma hoy nextPayload en pages/api/challenge/advance.js
export const CLAVES_HIJA = ['balance', 'capital', 'challenge_parent_id', 'challenge_phase', 'challenge_type', 'date_from', 'date_to', 'last_timestamp', 'name', 'pair', 'status', 'timeframe', 'user_id']
export const CUERPO = `
DECLARE
  v_madre public.sim_sessions%ROWTYPE;
  v_hija public.sim_sessions%ROWTYPE;
  v_claves text[];
BEGIN
  -- sim-009 (orden 1-205, D07 / PSIMM11-03): el pase de fase de un reto v0 (no la ultima) en UNA transaccion: la madre
  -- passed_phase y su hija, las dos o ninguna
  IF p_session_id IS NULL OR p_hija IS NULL OR pg_catalog.jsonb_typeof(p_hija) <> 'object' THEN
    RAISE EXCEPTION 'sim_avanzar_fase_v0: faltan la sesion o la fila de la fase siguiente; no se ha cambiado nada';
  END IF;
  -- la madre, bloqueada: dos avances a la vez se ponen en fila aqui
  SELECT * INTO v_madre FROM public.sim_sessions s WHERE s.id = p_session_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN pg_catalog.jsonb_build_object('resultado', 'no_existe');
  END IF;
  IF v_madre.motor_version = 1 OR v_madre.challenge_type IS NULL THEN
    RAISE EXCEPTION 'sim_avanzar_fase_v0: la sesion % no es un reto del simulador de hoy; no se ha cambiado nada', p_session_id;
  END IF;
  -- idempotente por la madre: ya pasada y con hija → esa hija, sin cambiar nada
  IF v_madre.status = 'passed_phase' THEN
    SELECT * INTO v_hija FROM public.sim_sessions h WHERE h.challenge_parent_id = p_session_id ORDER BY h.created_at, h.id LIMIT 1;
    IF FOUND THEN
      RETURN pg_catalog.jsonb_build_object('resultado', 'ya_avanzada', 'session', pg_catalog.to_jsonb(v_madre), 'next_session', pg_catalog.to_jsonb(v_hija));
    END IF;
  END IF;
  IF v_madre.status IS NOT NULL AND v_madre.status <> 'active' THEN
    RETURN pg_catalog.jsonb_build_object('resultado', 'cerrada', 'status', v_madre.status);
  END IF;
  -- el CAS de hoy: el contador de revision del saldo y el saldo leidos por la API
  IF v_madre.rev_saldo IS DISTINCT FROM p_rev_saldo OR v_madre.balance IS DISTINCT FROM p_balance_leido THEN
    RETURN pg_catalog.jsonb_build_object('resultado', 'saldo_cambiado');
  END IF;
  -- la fila de la hija: la lista cerrada de claves, de la misma alumna y colgada de esta madre
  SELECT pg_catalog.array_agg(k ORDER BY k COLLATE "C") INTO v_claves FROM pg_catalog.jsonb_object_keys(p_hija) k;
  IF v_claves IS DISTINCT FROM ARRAY[${CLAVES_HIJA.map(k => `'${k}'`).join(', ')}]::text[] THEN
    RAISE EXCEPTION 'sim_avanzar_fase_v0: la fila de la fase siguiente no trae exactamente sus claves (%); no se ha cambiado nada', pg_catalog.array_to_string(v_claves, ',');
  END IF;
  IF (p_hija ->> 'challenge_parent_id') IS DISTINCT FROM p_session_id::text OR (p_hija ->> 'user_id') IS DISTINCT FROM v_madre.user_id::text THEN
    RAISE EXCEPTION 'sim_avanzar_fase_v0: la fase siguiente no cuelga de la sesion % o no es de su alumna; no se ha cambiado nada', p_session_id;
  END IF;
  UPDATE public.sim_sessions s SET status = 'passed_phase', balance = p_balance, last_timestamp = p_last_timestamp
   WHERE s.id = p_session_id RETURNING * INTO v_madre;
  INSERT INTO public.sim_sessions (user_id, name, pair, timeframe, date_from, date_to, capital, balance, status, challenge_type, challenge_phase, challenge_parent_id, last_timestamp)
  SELECT r.user_id, r.name, r.pair, r.timeframe, r.date_from, r.date_to, r.capital, r.balance, r.status, r.challenge_type, r.challenge_phase, r.challenge_parent_id, r.last_timestamp
    FROM pg_catalog.jsonb_populate_record(NULL::public.sim_sessions, p_hija) r
  RETURNING * INTO v_hija;
  -- orden 1-226 (defensa que sugiere Astra en PSIMM12b): si el INSERT no deja fila (p. ej. un disparador BEFORE INSERT que
  -- devuelve NULL), no hay hija: error y la transaccion entera se deshace (la madre no queda passed_phase sin hija)
  IF NOT FOUND OR v_hija.id IS NULL THEN
    RAISE EXCEPTION 'sim_avanzar_fase_v0: la fase siguiente no se ha creado (la base no devolvio la fila); no se ha cambiado nada';
  END IF;
  RETURN pg_catalog.jsonb_build_object('resultado', 'avanzada', 'session', pg_catalog.to_jsonb(v_madre), 'next_session', pg_catalog.to_jsonb(v_hija));
END
`
export const CREA = `CREATE FUNCTION public.sim_avanzar_fase_v0(p_session_id uuid, p_rev_saldo bigint, p_balance_leido numeric, p_balance numeric, p_last_timestamp bigint, p_hija jsonb) RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = '''' AS %L`

const DECLARE = prefijo => `DECLARE
  -- CONTEXTO COMPLETO (revisiones-suite/guardas/contexto.mjs ${CC.VERSION}, orden 1-145): la HUELLA entera del catalogo, {clave:
  -- md5}, medida con guardas/s-contexto.sql. ⟦HUECO s-contexto v15⟧: CC_PARTIDA se mide en produccion EL MISMO DIA en que
  -- se aplica; CC_DESTINO y CC_CAMBIA (las claves que cambian), con ella. Con el hueco (NULL), PARA siempre
  -- (${prefijo}-HUECO). Y ORIGEN, justo antes de cada escritura
  CC_PREFIJO constant pg_catalog.text := '${prefijo}';
${CCv.HUECOS.partida}${CCv.HUECOS.destino}${CCv.HUECOS.cambia}  CC_ESPERADA pg_catalog.jsonb;
  CUERPO constant pg_catalog.text := $c$${CUERPO}$c$;
  hay_f pg_catalog.int4;
  f_ok pg_catalog.bool;
  estado pg_catalog.text;`

const GUARDA = prefijo => `  -- 00 · la guarda: el contexto de resolucion, lo primero
  IF pg_catalog.current_setting('search_path') OPERATOR(pg_catalog.<>) 'pg_catalog, pg_temp' THEN
    RAISE EXCEPTION '${prefijo}-00: el search_path no es «pg_catalog, pg_temp»: pegala ENTERA, con su BEGIN. Nada aplicado';
  END IF;
  -- ⟦HUECO s-contexto v15⟧: sin la huella del dia, PARA antes de mirar nada
  IF CC_PARTIDA IS NULL OR CC_DESTINO IS NULL OR CC_CAMBIA IS NULL THEN
    RAISE EXCEPTION '%-HUECO: CC_PARTIDA, CC_DESTINO y CC_CAMBIA sin medir (⟦HUECO s-contexto v15⟧): se miden con guardas/s-contexto.sql EL MISMO DIA en que se aplica. Nada cambiado', CC_PREFIJO;
  END IF;
  -- lo que usa el cuerpo: sim_sessions con rev_saldo (sim-004a) y motor_version (sim-003)
  IF pg_catalog.to_regclass('public.sim_sessions') IS NULL OR (SELECT pg_catalog.count(*) FROM pg_catalog.pg_attribute a
       WHERE a.attrelid OPERATOR(pg_catalog.=) 'public.sim_sessions'::pg_catalog.regclass AND NOT a.attisdropped
         AND a.attname OPERATOR(pg_catalog.=) ANY (ARRAY['rev_saldo', 'motor_version', 'challenge_parent_id', 'status', 'balance']::pg_catalog.name[])) OPERATOR(pg_catalog.<>) 5 THEN
    RAISE EXCEPTION '${prefijo}-00: a public.sim_sessions le faltan rev_saldo (sim-004a), motor_version (sim-003) u otras columnas. Nada aplicado';
  END IF;`

// en que estado esta: partida (no esta la funcion) o destino (esta, exacta); otra cosa, PARA
const MIRA = `  hay_f := NULL; f_ok := NULL;
  SELECT pg_catalog.count(*)::pg_catalog.int4, pg_catalog.bool_and(
           p.oid OPERATOR(pg_catalog.=) pg_catalog.to_regprocedure('${FIRMA}') AND p.prosrc OPERATOR(pg_catalog.=) CUERPO AND p.prosecdef
           AND p.prorettype OPERATOR(pg_catalog.=) 'pg_catalog.jsonb'::pg_catalog.regtype AND p.provolatile OPERATOR(pg_catalog.=) 'v'
           AND p.proconfig OPERATOR(pg_catalog.=) ARRAY['search_path=""']::pg_catalog.text[]
           AND p.proargnames OPERATOR(pg_catalog.=) ARRAY[${ARGS.map(a => `'${a}'`).join(', ')}]::pg_catalog.text[]
           AND NOT pg_catalog.has_function_privilege('anon', p.oid, 'EXECUTE') AND NOT pg_catalog.has_function_privilege('authenticated', p.oid, 'EXECUTE')
           AND pg_catalog.has_function_privilege('service_role', p.oid, 'EXECUTE'))
    INTO hay_f, f_ok FROM pg_catalog.pg_proc p
   WHERE p.pronamespace OPERATOR(pg_catalog.=) 'public'::pg_catalog.regnamespace AND p.proname OPERATOR(pg_catalog.=) 'sim_avanzar_fase_v0';`
const ESTADO = prefijo => `  -- 01 · en que estado esta (lo demas lo decide el contexto completo)
${MIRA}
  IF hay_f OPERATOR(pg_catalog.=) 0 THEN estado := 'partida';
  ELSIF hay_f OPERATOR(pg_catalog.=) 1 AND f_ok THEN estado := 'destino';
  ELSE
    RAISE EXCEPTION '${prefijo}-01: ni partida ni destino (sim_avanzar_fase_v0: % %). Nada cambiado; avisar al CTO', hay_f, f_ok;
  END IF;`

const CABECERA = (titulo, cuerpo) => `-- ============================================================================
-- ${titulo}
${cuerpo.map(l => '-- ' + l).join('\n')}
-- ⛔ NO se aplica por el buzon: la aplica Ramon con el OK del CTO, despues de Astra.
-- GENERADA por pruebas/genera-sim-009.mjs: NO editar a mano.
-- ============================================================================
`
const INFORME = fin => `select x.seccion, x.detalle from (
select 'funcion' seccion, pg_catalog.format('%s · cuerpo sha256=%s · security_definer=%s · execute: anon=%s authenticated=%s service_role=%s',
         p.oid::pg_catalog.regprocedure, pg_catalog.left(pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(p.prosrc, 'UTF8')), 'hex'), 16), p.prosecdef,
         pg_catalog.has_function_privilege('anon', p.oid, 'EXECUTE'), pg_catalog.has_function_privilege('authenticated', p.oid, 'EXECUTE'),
         pg_catalog.has_function_privilege('service_role', p.oid, 'EXECUTE')) detalle
  from pg_catalog.pg_proc p where p.pronamespace OPERATOR(pg_catalog.=) 'public'::pg_catalog.regnamespace
   and p.proname OPERATOR(pg_catalog.=) 'sim_avanzar_fase_v0'
union all
select 'FIN', '${fin}'
) x order by x.seccion OPERATOR(pg_catalog.=) 'FIN', x.seccion, x.detalle;`

const O = CC.ORIGEN
export const migracion = CABECERA('sim-009 · EL PASE DE FASE DE UN RETO v0 EN UNA TRANSACCION: sim_avanzar_fase_v0 · orden 1-205 (D07 / PSIMM11-03)', [
  'POR QUE. /api/challenge/advance, en el «pass parcial» (pasar de fase cuando no es la ultima), hacia a mano un UPDATE con',
  'CAS de la madre a passed_phase, el INSERT de la hija y, si el insert fallaba, un rollback best-effort. D07 (Astra): si el',
  'insert y el rollback fallan, queda una fase pasada sin hija y la respuesta dice «se ha revertido»; si el insert entra y',
  'su respuesta se pierde, el rollback reactiva la madre con la hija ya creada. Aqui, las dos escrituras en UNA transaccion.',
  'QUE CREA (nada mas: ni tablas, ni columnas, ni politicas, ni disparadores, ni permisos de tablas):',
  `  ${FIRMA} RETURNS jsonb`,
  '    plpgsql, SECURITY DEFINER, VOLATILE, search_path vacio; EXECUTE solo service_role (la API, con supabaseAdmin).',
  '    Bloquea la madre (FOR UPDATE). Ya passed_phase con hija → { resultado: ya_avanzada, session, next_session } sin cambiar',
  '    nada (idempotente por la madre: respuesta perdida + reintento, o dos peticiones a la vez → UNA hija). Cerrada sin hija',
  '    → { resultado: cerrada, status }. CAS (rev_saldo, balance, status NULL o active) que no casa → { resultado:',
  '    saldo_cambiado } sin cambiar nada. Si casa: la madre passed_phase con balance y last_timestamp nuevos, y la hija',
  `    (p_hija, lista cerrada de claves: ${CLAVES_HIJA.join(', ')};`,
  '    colgada de la madre y de su alumna) → { resultado: avanzada, session, next_session }. Una sesion v1 o que no es reto:',
  '    error «sim_avanzar_fase_v0: …» y nada cambia.',
  'CONTEXTO COMPLETO (canonica v15): BLOQUE en la guarda y en la comprobacion final; ORIGEN antes de cada escritura;',
  'CC_PARTIDA/CC_DESTINO/CC_CAMBIA con el ⟦HUECO s-contexto v15⟧ (S009-HUECO). Atomica, idempotente; errores S009-NN.',
  'Vuelta atras: sql/sim-009-vuelta-atras.sql. Ensayado en PostgreSQL 17 local (pruebas/sim-009.mjs). NO APLICADA.',
  'Se aplica ANTES de desplegar el advance.js que la llama (sin ella, el pase de fase responde 500 y no cambia nada).',
])
+ `begin;
set local search_path = pg_catalog, pg_temp;
set local lock_timeout = '5s';
DO $sim009$
${DECLARE('S009')}
BEGIN
${GUARDA('S009')}
${ESTADO('S009')}
  -- 02 · el contexto completo, ANTES del «ya estaba hecho»
  CC_ESPERADA := CASE estado WHEN 'destino' THEN CC_DESTINO ELSE CC_PARTIDA END;
${CC.BLOQUE}
  IF estado OPERATOR(pg_catalog.=) 'destino' THEN
    RAISE NOTICE 'S009: ya aplicada; no se cambia nada';
  ELSE
    -- 03 · la funcion y sus permisos
${O}    EXECUTE pg_catalog.format('${CREA}', CUERPO);
${O}    REVOKE ALL ON FUNCTION ${FIRMA} FROM PUBLIC, anon, authenticated, service_role;
${O}    GRANT EXECUTE ON FUNCTION ${FIRMA} TO service_role;
  END IF;
  -- 04 · la comprobacion final, y el contexto completo del destino
${MIRA}
  IF NOT (hay_f OPERATOR(pg_catalog.=) 1 AND f_ok) THEN
    RAISE EXCEPTION 'S009-04: no quedo con la definicion de destino. Nada aplicado';
  END IF;
  CC_ESPERADA := CC_DESTINO;
${CC.BLOQUE}
END
$sim009$;
${INFORME('sim-009 aplicada (sim_avanzar_fase_v0)')}
commit;
`

export const vuelta = CABECERA('sim-009 · VUELTA ATRAS: quita public.sim_avanzar_fase_v0', [
  'Solo si esta con la definicion de la sim-009 (o ya no esta: idempotente); con otra, PARA (V009-01). No toca ninguna fila:',
  'las fases ya pasadas y sus hijas se quedan como esten. ANTES, el advance.js que la llama tiene que estar retirado',
  '(sin ella, el pase de fase responde 500 y no cambia nada).',
  'Contexto completo v15 CRUZADO (CC_PARTIDA = con la sim-009, CC_DESTINO = sin ella); con el hueco, V009-HUECO. Atomica.',
])
+ `begin;
set local search_path = pg_catalog, pg_temp;
set local lock_timeout = '5s';
DO $v009$
${DECLARE('V009')}
BEGIN
${GUARDA('V009')}
${ESTADO('V009')}
  -- 02 · el contexto completo, ANTES de quitar nada (en la vuelta, «partida» de ESTADO es CC_DESTINO)
  CC_ESPERADA := CASE estado WHEN 'partida' THEN CC_DESTINO ELSE CC_PARTIDA END;
${CC.BLOQUE}
  IF estado OPERATOR(pg_catalog.=) 'partida' THEN
    RAISE NOTICE 'V009: no esta aplicada; no se cambia nada';
  ELSE
${O}    DROP FUNCTION ${FIRMA};
  END IF;
${MIRA}
  IF NOT (hay_f OPERATOR(pg_catalog.=) 0) THEN
    RAISE EXCEPTION 'V009-04: no quedo sin la funcion. Nada cambiado';
  END IF;
  CC_ESPERADA := CC_DESTINO;
${CC.BLOQUE}
END
$v009$;
${INFORME('sim-009 deshecha (sin sim_avanzar_fase_v0)')}
commit;
`
export const SHA = { cuerpo: sha(CUERPO) }
export const FICHEROS = { migracion: 'sql/sim-009-avanzar-fase-v0.sql', vuelta: 'sql/sim-009-vuelta-atras.sql' }
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  writeFileSync(path.join(REPO, FICHEROS.migracion), migracion)
  writeFileSync(path.join(REPO, FICHEROS.vuelta), vuelta)
  console.log('sim-009 y su vuelta atras, generadas')
}
