// node pruebas/genera-sim-012.mjs → reescribe sql/sim-012-segundo-plano.sql y sql/sim-012-vuelta-atras.sql (ORDEN 1-335 del CTO,
// O2; diseño del Play local, revisiones-suite/2026-10-31-corte-simulador/diseno-play-local-1-333.md § 4.2–4.3). El Play de v1
// es LOCAL (orden 1-334, bloque 3) y el servidor confirma POR DETRAS: un avanzar con motivo «segundo_plano» cada ~2 s hasta el
// minuto visible. Con los topes de sim-006 no llega a ∞ (play: 100 min por comando; goto: 2.400 min pero 5 s entre avances).
// La 012 le da a ESE motivo lo suyo, sin relajar los del alumno:
//   · un avanzar «segundo_plano» llega como mucho a 2.400 minutos de mercado (LIMITES.minutos de lib/servidor/calculo.mjs, el
//     mismo tope y el mismo presupuesto de 6 s que el goto), declarado por el servidor en resumen.minutos; mas, o sin
//     declararlo: 422 avance_demasiado_grande («sim-012: …»), sin efectos;
//   · su barrera: 1 s entre dos «segundo_plano» del mismo alumno (columna nueva sim_alumnos.segundo_plano_desde): antes, 429
//     demasiados_segundo_plano con reintentar_en_ms, sin efectos. No mira los 5 s de siguiente_avance_desde;
//   · al confirmarse pone segundo_plano_desde = ahora Y siguiente_avance_desde = ahora + 5 s, como cualquier avance: el goto y
//     el checkpoint conservan EXACTAMENTE su limite (429 si hubo un avance del alumno en los ultimos 5 s); paso y play, el suyo
//     (sim-006: 10 por segundo, 1 vela / 100 min). El motivo nuevo no sirve para saltarse ninguno: no toca la ventana de pasos
//     ni la de goto, y un reintento con la misma clave devuelve su recibo antes de la barrera (como sim-006).
// EL TOPE, PARAMETRIZADO (addenda 18:35 de la 1-335: «deja la 012 parametrizada para poder subir el tope sin rehacerla»):
// sim_comando no lleva el numero; lo lee de public.sim_tope_segundo_plano() (SQL, STABLE, INVOKER, search_path vacio, sin
// EXECUTE para PUBLIC/anon/authenticated; su dueño, el de sim_comando, que es quien la llama). La 012 la crea con
// TOPE_MINUTOS; subirlo (o bajarlo) es `node pruebas/genera-sim-012.mjs --tope N` → sql/sim-012-tope-N.sql: SOLO
// reemplaza el cuerpo de esa funcion (mismo dueño y ACL), con su guarda y el contexto completo; sim_comando no se toca. El
// lado Node va aparte: TOPE_AVANCE.segundo_plano (lib/sim/v1/topes.mjs) y el presupuesto LIMITES.ms; pruebas/sim-012.mjs
// comprueba que el de Node es el de la base de la 012.
// El cuerpo nuevo es el de sim-006 con SOLO los cambios de CAMBIOS (anclados: cada uno aparece UNA vez); pruebas/sim-012.mjs
// lo comprueba al caracter. La canonica v15 (pruebas/contexto-v15.mjs): BLOQUE y ORIGEN tal cual; CC_PARTIDA/DESTINO/CAMBIA
// con el ⟦HUECO s-contexto v15⟧. NO editar los .sql a mano.
import { readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import path from 'node:path'
import { pathToFileURL, fileURLToPath } from 'node:url'
import * as CCv from './contexto-v15.mjs'
const CC = CCv.CC
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const sha = t => createHash('sha256').update(t, 'utf8').digest('hex')

export const FICHEROS = { migracion: 'sql/sim-012-segundo-plano.sql', vuelta: 'sql/sim-012-vuelta-atras.sql' }
export const FIRMA = 'public.sim_comando(uuid,uuid,uuid,text,text,integer,bigint,text,text,jsonb)'
export const TOPE_MINUTOS = 2400
export const FN_TOPE = 'public.sim_tope_segundo_plano()'
export const CUERPO_TOPE = n => {
  if (!Number.isInteger(n) || n < 1 || n > 100000) throw new Error(`genera-sim-012: tope invalido: ${n}`)
  return `SELECT ${n}::integer`
}
const RE_TOPE = '^SELECT [1-9][0-9]*::integer$'
export const COLS_006 = 'user_id:uuid:true:-,siguiente_avance_desde:timestamp with time zone:false:-,creado:timestamp with time zone:true:now(),pasos_ventana_desde:timestamp with time zone:false:-,pasos_en_ventana:integer:true:0'
export const COLS_012 = COLS_006 + ',segundo_plano_desde:timestamp with time zone:false:-'

// el cuerpo de sim_comando de sim-006 (el aplicado: ninguna migracion posterior lo cambia)
const S006 = readFileSync(path.join(REPO, 'sql/sim-006-tope-de-pasos.sql'), 'utf8')
const DECL = 'v_nuevo pg_catalog.text := $c$'
const i006 = S006.indexOf(DECL)
if (i006 < 0 || S006.indexOf(DECL, i006 + 1) >= 0) throw new Error('genera-sim-012: el cuerpo de sim-006 no esta una vez')
export const CUERPO_006 = S006.slice(i006 + DECL.length, S006.indexOf('$c$;', i006 + DECL.length))

export const CAMBIOS = [
  // las variables
  ['      v_avance boolean; v_paso boolean; v_ventana timestamptz; v_pasos integer;\n',
   '      v_avance boolean; v_paso boolean; v_ventana timestamptz; v_pasos integer; v_segundo boolean; v_sp timestamptz; v_tope integer;\n'],
  // el motivo
  ["      v_paso := coalesce(p_tipo = 'avanzar' AND v_sobre->'payload'->>'motivo' IN ('paso', 'play'), false);\n",
   "      v_paso := coalesce(p_tipo = 'avanzar' AND v_sobre->'payload'->>'motivo' IN ('paso', 'play'), false);\n" +
   "      -- sim-012 (orden 1-335): la confirmacion en segundo plano del Play local (motivo segundo_plano)\n" +
   "      v_segundo := coalesce(p_tipo = 'avanzar' AND v_sobre->'payload'->>'motivo' = 'segundo_plano', false);\n"],
  // el tope de tamaño y la barrera de 1 s: un ELSIF propio, antes de los 5 s del goto (que no mira); paso y play, igual
  ["      ELSIF v_avance AND (v_al->>'siguiente_avance_desde')::timestamptz > v_t THEN\n        RETURN public.sim_error(429, 'demasiados_avances');\n      END IF;\n",
   "      ELSIF v_segundo THEN\n" +
   "        -- sim-012 (orden 1-335): su tope de TAMAÑO, declarado por lib/servidor/comando.mjs en resumen.minutos (los minutos de\n" +
   "        -- mercado), el de public.sim_tope_segundo_plano() (addenda 18:35: se sube sin rehacer la 012); mas, o sin declarar,\n" +
   "        -- rechazo puro sin efectos\n" +
   "        v_tope := public.sim_tope_segundo_plano();\n" +
   "        IF jsonb_typeof(p_resultado->'resumen'->'minutos') IS DISTINCT FROM 'number'\n" +
   "           OR (p_resultado->'resumen'->>'minutos')::numeric NOT BETWEEN 0 AND v_tope THEN\n" +
   "          RETURN public.sim_error(422, 'avance_demasiado_grande', jsonb_build_object(\n" +
   "            'mensaje', format('sim-012: un avance segundo_plano llega como mucho a %s minutos de mercado', v_tope),\n" +
   "            'tope', v_tope, 'unidad', 'minutos', 'minutos', p_resultado->'resumen'->'minutos'));\n" +
   "        END IF;\n" +
   "        -- y su barrera: 1 s entre dos segundo_plano del alumno (no mira los 5 s del goto ni cuenta en la ventana de pasos)\n" +
   "        SELECT a.segundo_plano_desde INTO v_sp FROM public.sim_alumnos a WHERE a.user_id = p_actor;\n" +
   "        IF v_sp IS NOT NULL AND v_t < v_sp + interval '1 second' THEN\n" +
   "          RETURN public.sim_error(429, 'demasiados_segundo_plano', jsonb_build_object(\n" +
   "            'mensaje', 'sim-012: un avance segundo_plano por segundo y alumno; reintentar con la misma clave',\n" +
   "            'tope', 1, 'ventana_ms', 1000,\n" +
   "            'reintentar_en_ms', greatest(1, ceil(extract(epoch FROM (v_sp + interval '1 second' - v_t)) * 1000))::integer));\n" +
   "        END IF;\n" +
   "      ELSIF v_avance AND (v_al->>'siguiente_avance_desde')::timestamptz > v_t THEN\n        RETURN public.sim_error(429, 'demasiados_avances');\n      END IF;\n"],
  // al confirmar: su marca, y los 5 s como cualquier avance
  ["      ELSIF v_avance THEN\n        UPDATE public.sim_alumnos SET siguiente_avance_desde = v_t + interval '5 seconds' WHERE user_id = p_actor;\n      END IF;\n",
   "      ELSIF v_segundo THEN\n" +
   "        UPDATE public.sim_alumnos SET siguiente_avance_desde = v_t + interval '5 seconds', segundo_plano_desde = v_t WHERE user_id = p_actor;\n" +
   "      ELSIF v_avance THEN\n        UPDATE public.sim_alumnos SET siguiente_avance_desde = v_t + interval '5 seconds' WHERE user_id = p_actor;\n      END IF;\n"],
]
export const CUERPO_012 = (() => {
  let t = CUERPO_006
  for (const [a, b] of CAMBIOS) { if (t.split(a).length !== 2) throw new Error(`genera-sim-012: el ancla no esta una vez: ${a.slice(0, 80)}`); t = t.replace(a, b) }
  return t
})()
for (const c of [CUERPO_006, CUERPO_012]) if (c.includes('$c$')) throw new Error('genera-sim-012: un cuerpo lleva $c$')
export const SHA = { c006: sha(CUERPO_006), c012: sha(CUERPO_012) }

const COLS_Q = `SELECT pg_catalog.string_agg(a.attname OPERATOR(pg_catalog.||) ':' OPERATOR(pg_catalog.||) pg_catalog.format_type(a.atttypid, a.atttypmod) OPERATOR(pg_catalog.||) ':' OPERATOR(pg_catalog.||) a.attnotnull OPERATOR(pg_catalog.||) ':' OPERATOR(pg_catalog.||) COALESCE(pg_catalog.pg_get_expr(d.adbin, d.adrelid), '-'), ',' ORDER BY a.attnum)
    INTO v_tcols
    FROM pg_catalog.pg_attribute a LEFT JOIN pg_catalog.pg_attrdef d ON d.adrelid OPERATOR(pg_catalog.=) a.attrelid AND d.adnum OPERATOR(pg_catalog.=) a.attnum
   WHERE a.attrelid OPERATOR(pg_catalog.=) 'public.sim_alumnos'::pg_catalog.regclass AND a.attnum OPERATOR(pg_catalog.>) 0 AND NOT a.attisdropped;`
const CREA = cuerpo => `    EXECUTE pg_catalog.format('CREATE OR REPLACE FUNCTION public.sim_comando(p_actor uuid, p_session_id uuid, p_command_id uuid, p_tipo text, p_sobre text, '
                   'p_epoca integer, p_version_esperada bigint, p_cliente_id text, p_testigo text, p_resultado jsonb) '
                   'RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = '''' AS %L', ${cuerpo});`

const DECLARE = prefijo => `DECLARE
  -- CONTEXTO COMPLETO (revisiones-suite/guardas/contexto.mjs ${CC.VERSION}, orden 1-145): la HUELLA entera del catalogo, {clave:
  -- md5}, medida con guardas/s-contexto.sql. ⟦HUECO s-contexto v15⟧: CC_PARTIDA se mide EL MISMO DIA en que se aplica;
  -- CC_DESTINO y CC_CAMBIA (las claves que cambian), con ella. Con el hueco (NULL), PARA siempre (${prefijo}-HUECO). Y
  -- ORIGEN, justo antes de cada escritura
  CC_PREFIJO constant pg_catalog.text := '${prefijo}';
${CCv.HUECOS.partida}${CCv.HUECOS.destino}${CCv.HUECOS.cambia}  CC_ESPERADA pg_catalog.jsonb;
  CUERPO_006 constant pg_catalog.text := $c$${CUERPO_006}$c$;
  CUERPO_012 constant pg_catalog.text := $c$${CUERPO_012}$c$;
  SHA_006 constant pg_catalog.text := '${SHA.c006}';
  SHA_012 constant pg_catalog.text := '${SHA.c012}';
  COLS_006 constant pg_catalog.text := '${COLS_006}';
  COLS_012 constant pg_catalog.text := '${COLS_012}';
  CUERPO_TOPE constant pg_catalog.text := '${CUERPO_TOPE(TOPE_MINUTOS)}';
  RE_TOPE constant pg_catalog.text := '${RE_TOPE}';
  v_oid pg_catalog.oid;
  v_fn pg_catalog.oid;
  v_ftope pg_catalog.text;
  v_src pg_catalog.text;
  v_acl pg_catalog.text;
  v_dueno pg_catalog.oid;
  v_tacl pg_catalog.text;
  v_tcols pg_catalog.text;
  estado pg_catalog.text;`

const GUARDA = prefijo => `  -- 00 · la guarda: el contexto de resolucion, lo primero
  IF pg_catalog.current_setting('search_path') OPERATOR(pg_catalog.<>) 'pg_catalog, pg_temp' THEN
    RAISE EXCEPTION '${prefijo}-00: el search_path no es «pg_catalog, pg_temp»: pegala ENTERA, con su BEGIN. Nada aplicado';
  END IF;
  -- ⟦HUECO s-contexto v15⟧: sin la huella del dia, PARA antes de mirar nada
  IF CC_PARTIDA IS NULL OR CC_DESTINO IS NULL OR CC_CAMBIA IS NULL THEN
    RAISE EXCEPTION '%-HUECO: CC_PARTIDA, CC_DESTINO y CC_CAMBIA sin medir (⟦HUECO s-contexto v15⟧): se miden con guardas/s-contexto.sql EL MISMO DIA en que se aplica. Nada cambiado', CC_PREFIJO;
  END IF;
  IF pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(CUERPO_006, 'UTF8')), 'hex') OPERATOR(pg_catalog.<>) SHA_006
     OR pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(CUERPO_012, 'UTF8')), 'hex') OPERATOR(pg_catalog.<>) SHA_012 THEN
    RAISE EXCEPTION '${prefijo}-00: los cuerpos de este fichero no son los suyos (sha256). Nada aplicado';
  END IF;
  v_oid := pg_catalog.to_regprocedure('${FIRMA}');
  IF v_oid IS NULL OR pg_catalog.to_regclass('public.sim_alumnos') IS NULL THEN
    RAISE EXCEPTION '${prefijo}-00: falta public.sim_comando o public.sim_alumnos (¿sim-003, sim-004b y sim-006 aplicadas?). Nada aplicado';
  END IF;`

const MIRA = `  v_fn := pg_catalog.to_regprocedure('${FN_TOPE}');
  SELECT p.prosrc INTO v_ftope FROM pg_catalog.pg_proc p WHERE p.oid OPERATOR(pg_catalog.=) v_fn;
  SELECT p.prosrc, COALESCE(p.proacl::pg_catalog.text, '-'), p.proowner INTO v_src, v_acl, v_dueno FROM pg_catalog.pg_proc p WHERE p.oid OPERATOR(pg_catalog.=) v_oid;
  ${COLS_Q}`
// partida: el cuerpo de sim-006 y sus columnas; destino: el de sim-012 y la columna nueva; otra cosa, PARA
const ESTADO = prefijo => `  -- 01 · en que estado esta (lo demas lo decide el contexto completo)
${MIRA}
  SELECT COALESCE(c.relacl::pg_catalog.text, '-') INTO v_tacl FROM pg_catalog.pg_class c WHERE c.oid OPERATOR(pg_catalog.=) 'public.sim_alumnos'::pg_catalog.regclass;
  IF v_src OPERATOR(pg_catalog.=) CUERPO_006 AND v_tcols OPERATOR(pg_catalog.=) COLS_006 AND v_fn IS NULL THEN estado := 'partida';
  ELSIF v_src OPERATOR(pg_catalog.=) CUERPO_012 AND v_tcols OPERATOR(pg_catalog.=) COLS_012 AND v_ftope OPERATOR(pg_catalog.~) RE_TOPE THEN estado := 'destino';
  ELSE
    RAISE EXCEPTION '${prefijo}-01: ni partida ni destino (cuerpo de sim_comando sha256 %…; columnas de sim_alumnos: %; ${FN_TOPE}: %). Nada cambiado; avisar al CTO',
      pg_catalog.left(pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(v_src, 'UTF8')), 'hex'), 16), v_tcols, COALESCE(v_ftope, 'no esta');
  END IF;`
// la comprobacion final: el cuerpo y sus atributos (definer, volatil, search_path vacio, plpgsql, devuelve jsonb, mismo dueño
// y ACL), EXECUTE solo de service_role, las columnas, sin ACL de columna, la ACL y la RLS de la tabla iguales, nadie del cliente lee
// y la funcion del tope: con la 012, SQL, STABLE, INVOKER, search_path vacio, devuelve integer, cuerpo «SELECT N::integer»,
// del dueño de sim_comando (que la puede ejecutar) y sin EXECUTE para PUBLIC, anon ni authenticated; sin la 012, no esta
const TOPE_OK = prefijo => `  IF NOT EXISTS (SELECT FROM pg_catalog.pg_proc p WHERE p.oid OPERATOR(pg_catalog.=) pg_catalog.to_regprocedure('${FN_TOPE}')
                  AND p.prosrc OPERATOR(pg_catalog.~) RE_TOPE AND NOT p.prosecdef AND p.provolatile OPERATOR(pg_catalog.=) 's'
                  AND p.proconfig OPERATOR(pg_catalog.=) ARRAY['search_path=""']::pg_catalog.text[]
                  AND p.prorettype OPERATOR(pg_catalog.=) 'pg_catalog.int4'::pg_catalog.regtype
                  AND p.prolang OPERATOR(pg_catalog.=) (SELECT l.oid FROM pg_catalog.pg_language l WHERE l.lanname OPERATOR(pg_catalog.=) 'sql')
                  AND p.proowner OPERATOR(pg_catalog.=) v_dueno AND pg_catalog.has_function_privilege(v_dueno, p.oid, 'EXECUTE')
                  AND NOT pg_catalog.has_function_privilege('anon', p.oid, 'EXECUTE') AND NOT pg_catalog.has_function_privilege('authenticated', p.oid, 'EXECUTE')
                  AND NOT EXISTS (SELECT FROM pg_catalog.aclexplode(COALESCE(p.proacl, pg_catalog.acldefault('f', p.proowner))) a WHERE a.grantee OPERATOR(pg_catalog.=) 0)) THEN
    RAISE EXCEPTION '${prefijo}-04: ${FN_TOPE} no tiene la definicion prevista (SQL, STABLE, INVOKER, search_path vacio, integer, «SELECT N::integer», dueño el de sim_comando, sin EXECUTE de PUBLIC/anon/authenticated). Nada aplicado';
  END IF;`
const SIN_TOPE = prefijo => `  IF pg_catalog.to_regprocedure('${FN_TOPE}') IS NOT NULL THEN
    RAISE EXCEPTION '${prefijo}-04: ${FN_TOPE} sigue ahi. Nada aplicado';
  END IF;`
const COMPRUEBA = (prefijo, cuerpo, cols, conTope) => `${conTope ? TOPE_OK(prefijo) : SIN_TOPE(prefijo)}
  IF NOT EXISTS (SELECT FROM pg_catalog.pg_proc p WHERE p.oid OPERATOR(pg_catalog.=) v_oid AND p.prosrc OPERATOR(pg_catalog.=) ${cuerpo} AND p.prosecdef
                  AND p.provolatile OPERATOR(pg_catalog.=) 'v' AND p.proconfig OPERATOR(pg_catalog.=) ARRAY['search_path=""']::pg_catalog.text[]
                  AND p.prorettype OPERATOR(pg_catalog.=) 'pg_catalog.jsonb'::pg_catalog.regtype
                  AND p.prolang OPERATOR(pg_catalog.=) (SELECT l.oid FROM pg_catalog.pg_language l WHERE l.lanname OPERATOR(pg_catalog.=) 'plpgsql')
                  AND COALESCE(p.proacl::pg_catalog.text, '-') OPERATOR(pg_catalog.=) v_acl AND p.proowner OPERATOR(pg_catalog.=) v_dueno) THEN
    RAISE EXCEPTION '${prefijo}-04: sim_comando no tiene el cuerpo o los atributos previstos (definer, volatil, search_path vacio, plpgsql, mismo dueño y ACL). Nada aplicado';
  END IF;
  IF pg_catalog.has_function_privilege('anon', v_oid, 'EXECUTE') OR pg_catalog.has_function_privilege('authenticated', v_oid, 'EXECUTE')
     OR NOT pg_catalog.has_function_privilege('service_role', v_oid, 'EXECUTE')
     OR EXISTS (SELECT FROM pg_catalog.pg_proc p, pg_catalog.aclexplode(COALESCE(p.proacl, pg_catalog.acldefault('f', p.proowner))) a
                 WHERE p.oid OPERATOR(pg_catalog.=) v_oid AND a.grantee OPERATOR(pg_catalog.=) 0) THEN
    RAISE EXCEPTION '${prefijo}-04: EXECUTE de sim_comando no es solo de service_role. Nada aplicado';
  END IF;
  ${COLS_Q}
  IF v_tcols IS DISTINCT FROM ${cols} THEN
    RAISE EXCEPTION '${prefijo}-04: las columnas de sim_alumnos no son las previstas (%). Nada aplicado', v_tcols;
  END IF;
  IF EXISTS (SELECT FROM pg_catalog.pg_attribute a WHERE a.attrelid OPERATOR(pg_catalog.=) 'public.sim_alumnos'::pg_catalog.regclass AND a.attacl IS NOT NULL) THEN
    RAISE EXCEPTION '${prefijo}-04: sim_alumnos tiene ACL de columna. Nada aplicado';
  END IF;
  IF NOT EXISTS (SELECT FROM pg_catalog.pg_class c WHERE c.oid OPERATOR(pg_catalog.=) 'public.sim_alumnos'::pg_catalog.regclass
                  AND COALESCE(c.relacl::pg_catalog.text, '-') OPERATOR(pg_catalog.=) v_tacl AND c.relrowsecurity AND NOT c.relforcerowsecurity) THEN
    RAISE EXCEPTION '${prefijo}-04: sim_alumnos cambio de ACL o de RLS. Nada aplicado';
  END IF;
  IF pg_catalog.has_table_privilege('anon', 'public.sim_alumnos', 'SELECT') OR pg_catalog.has_table_privilege('authenticated', 'public.sim_alumnos', 'SELECT') THEN
    RAISE EXCEPTION '${prefijo}-04: anon o authenticated pueden leer sim_alumnos. Nada aplicado';
  END IF;`

const CABECERA = (titulo, cuerpo) => `-- ============================================================================
-- ${titulo}
${cuerpo.map(l => '-- ' + l).join('\n')}
-- ⛔ NO se aplica por el buzon: la aplica Ramon con el OK del CTO, primero en la RAMA (herramienta r3p, SOLO-RAMA).
-- GENERADA por pruebas/genera-sim-012.mjs: NO editar a mano.
-- ============================================================================
`
const INFORME = fin => `select x.seccion, x.detalle from (
select 'funcion' seccion, pg_catalog.format('%s · cuerpo sha256=%s · security_definer=%s · execute: anon=%s authenticated=%s service_role=%s',
         p.oid::pg_catalog.regprocedure, pg_catalog.left(pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(p.prosrc, 'UTF8')), 'hex'), 16), p.prosecdef,
         pg_catalog.has_function_privilege('anon', p.oid, 'EXECUTE'), pg_catalog.has_function_privilege('authenticated', p.oid, 'EXECUTE'),
         pg_catalog.has_function_privilege('service_role', p.oid, 'EXECUTE')) detalle
  from pg_catalog.pg_proc p where p.oid OPERATOR(pg_catalog.=) pg_catalog.to_regprocedure('${FIRMA}')
union all
select 'columnas', (select pg_catalog.string_agg(a.attname, ',' order by a.attnum) from pg_catalog.pg_attribute a
         where a.attrelid OPERATOR(pg_catalog.=) 'public.sim_alumnos'::pg_catalog.regclass and a.attnum OPERATOR(pg_catalog.>) 0 and not a.attisdropped)
union all
select 'tope', coalesce((select p.prosrc from pg_catalog.pg_proc p where p.oid OPERATOR(pg_catalog.=) pg_catalog.to_regprocedure('${FN_TOPE}')), 'sin ${FN_TOPE}')
union all
select 'FIN', '${fin}'
) x order by x.seccion OPERATOR(pg_catalog.=) 'FIN', x.seccion, x.detalle;`

const O = CC.ORIGEN
export const migracion = CABECERA('sim-012 · LA CONFIRMACION EN SEGUNDO PLANO DEL PLAY LOCAL: el motivo «segundo_plano» (hasta 2.400 min, 1 s entre dos) · orden 1-335 (O2)', [
  'POR QUE. Orden 1-333 (Ramon: el Play de v1 «a full de fluido», como produccion) y 1-334/1-335 del CTO: el Play de v1 es LOCAL',
  '(lib/sim/v1/pantalla.js) y el servidor confirma POR DETRAS, cada ~2 s, hasta el minuto visible. Con los topes de sim-006 no',
  'llega a ∞ (play: 100 min por comando; goto: 2.400 min, 5 s entre avances) y el Play se pausaria solo: Ramon fijo el 23-oct',
  'que el Play no se para nunca.',
  'QUE HACE (nada mas: ni otras tablas, ni politicas, ni permisos salvo los de su funcion nueva):',
  '  1 · sim_alumnos + segundo_plano_desde timestamptz (NULL: aun ninguno). Sin defecto, sin ACL de columna; la tabla, igual.',
  '  2 · sim_comando (CREATE OR REPLACE; misma firma, dueño, ACL, SECURITY DEFINER, search_path vacio): un avanzar con motivo',
  '      «segundo_plano»: resumen.minutos entre 0 y 2.400 (si no, 422 avance_demasiado_grande «sim-012: …»); 1 s desde el',
  '      anterior segundo_plano del alumno (si no, 429 demasiados_segundo_plano con reintentar_en_ms), sin mirar los 5 s;',
  '      al confirmarse, segundo_plano_desde = ahora y siguiente_avance_desde = ahora + 5 s. paso, play, goto y checkpoint:',
  '      EXACTAMENTE como con sim-006. Un reintento con la misma clave devuelve su recibo antes de la barrera.',
  '  3 · public.sim_tope_segundo_plano() (nueva): el tope, «SELECT 2400::integer» (SQL, STABLE, INVOKER, search_path vacio;',
  '      REVOKE ALL de PUBLIC, anon y authenticated; la llama sim_comando, que es SECURITY DEFINER de su mismo dueño). Subirlo',
  '      sin rehacer la 012: sql/sim-012-tope-N.sql (node pruebas/genera-sim-012.mjs --tope N), que solo cambia ese cuerpo.',
  '  El cuerpo nuevo es el de sim-006 con SOLO cuatro cambios (pruebas/sim-012.mjs lo comprueba al caracter).',
  'CONTEXTO COMPLETO (canonica v15): BLOQUE en la guarda y en la comprobacion final; ORIGEN antes de cada escritura;',
  'CC_PARTIDA/CC_DESTINO/CC_CAMBIA con el ⟦HUECO s-contexto v15⟧ (S012-HUECO). Atomica, idempotente; errores S012-NN.',
  'Vuelta atras: sql/sim-012-vuelta-atras.sql (el cuerpo de sim-006 y sin la columna). Ensayado en PostgreSQL 17 local',
  '(pruebas/sim-012.mjs). NO APLICADA.',
])
+ `begin;
set local search_path = pg_catalog, pg_temp;
set local lock_timeout = '5s';
DO $sim012$
${DECLARE('S012')}
BEGIN
${GUARDA('S012')}
${ESTADO('S012')}
  -- 02 · el contexto completo, ANTES del «ya estaba hecho»
  CC_ESPERADA := CASE estado WHEN 'destino' THEN CC_DESTINO ELSE CC_PARTIDA END;
${CC.BLOQUE}
  IF estado OPERATOR(pg_catalog.=) 'destino' THEN
    RAISE NOTICE 'S012: ya aplicada; no se cambia nada';
  ELSE
    -- 03 · la columna y el cuerpo (misma firma: dueño, ACL y atributos se quedan)
${O}    ALTER TABLE public.sim_alumnos ADD COLUMN segundo_plano_desde timestamptz;
${O}    EXECUTE pg_catalog.format('CREATE FUNCTION public.sim_tope_segundo_plano() RETURNS integer LANGUAGE sql STABLE SECURITY INVOKER SET search_path = '''' AS %L', CUERPO_TOPE);
${O}    REVOKE ALL ON FUNCTION public.sim_tope_segundo_plano() FROM PUBLIC, anon, authenticated;
${O}${CREA('CUERPO_012')}
  END IF;
  -- 04 · la comprobacion final, y el contexto completo del destino
${COMPRUEBA('S012', 'CUERPO_012', 'COLS_012', true)}
  CC_ESPERADA := CC_DESTINO;
${CC.BLOQUE}
END
$sim012$;
${INFORME('sim-012 aplicada (segundo_plano: 2.400 min y 1 s)')}
commit;
`

export const vuelta = CABECERA('sim-012 · VUELTA ATRAS: sim_comando vuelve al cuerpo de sim-006, sim_alumnos pierde segundo_plano_desde y se va sim_tope_segundo_plano()', [
  'Solo si esta con la definicion de la sim-012, con el tope que tenga (o ya no esta: idempotente); con otra, PARA (V012-01).',
  'Con el codigo del Play local en marcha, sus avances segundo_plano pasan a ser 429 demasiados_avances (sim-006 los trata como',
  'un goto): el Play se ve igual, pero no se confirma mas que cada 5 s. Se deshace ANTES que el codigo o con el OK del CTO.',
  'Contexto completo v15 CRUZADO (CC_PARTIDA = con la sim-012, CC_DESTINO = sin ella); con el hueco, V012-HUECO. Atomica.',
])
+ `begin;
set local search_path = pg_catalog, pg_temp;
set local lock_timeout = '5s';
DO $v012$
${DECLARE('V012')}
BEGIN
${GUARDA('V012')}
${ESTADO('V012')}
  -- 02 · el contexto completo, ANTES de quitar nada (en la vuelta, «partida» de ESTADO es CC_DESTINO)
  CC_ESPERADA := CASE estado WHEN 'partida' THEN CC_DESTINO ELSE CC_PARTIDA END;
${CC.BLOQUE}
  IF estado OPERATOR(pg_catalog.=) 'partida' THEN
    RAISE NOTICE 'V012: no esta aplicada; no se cambia nada';
  ELSE
${O}${CREA('CUERPO_006')}
${O}    DROP FUNCTION public.sim_tope_segundo_plano();
${O}    ALTER TABLE public.sim_alumnos DROP COLUMN segundo_plano_desde;
  END IF;
${COMPRUEBA('V012', 'CUERPO_006', 'COLS_006', false)}
  CC_ESPERADA := CC_DESTINO;
${CC.BLOQUE}
END
$v012$;
${INFORME('sim-012 deshecha (sim_comando de sim-006; sin segundo_plano_desde ni su tope)')}
commit;
`
// SUBIR (O BAJAR) EL TOPE SIN REHACER LA 012 (addenda 18:35): solo el cuerpo de public.sim_tope_segundo_plano() (CREATE OR
// REPLACE: mismo dueño y ACL), con la 012 aplicada (sim_comando y columnas de la 012; si no, T012-01); idempotente («ya
// tiene ese tope»); contexto completo v15 con su hueco (T012-HUECO). Su vuelta atras es la misma con el tope anterior.
export const FICHERO_TOPE = n => `sql/sim-012-tope-${n}.sql`
export const subeTope = n => {
  const nuevo = CUERPO_TOPE(n)
  return CABECERA(`sim-012 · EL TOPE DE segundo_plano A ${n} MINUTOS (solo public.sim_tope_segundo_plano(); sim_comando no se toca) · addenda 18:35 de la 1-335`, [
    `Cambia el cuerpo de public.sim_tope_segundo_plano() a «${nuevo}». Exige la sim-012 aplicada (T012-01 si no).`,
    'El lado Node va aparte y ANTES de subirlo: TOPE_AVANCE.segundo_plano (lib/sim/v1/topes.mjs) y el presupuesto LIMITES.ms',
    '(lib/servidor/calculo.mjs); si la base deja mas que Node, no pasa nada; si Node calcula mas que la base, 422.',
    'Vuelta atras: este mismo fichero generado con el tope anterior. Contexto completo v15 (T012-HUECO, T012-CC). Atomica.',
  ])
  + `begin;
set local search_path = pg_catalog, pg_temp;
set local lock_timeout = '5s';
DO $t012$
${DECLARE('T012')}
  CUERPO_NUEVO constant pg_catalog.text := '${nuevo}';
BEGIN
${GUARDA('T012')}
${MIRA}
  SELECT COALESCE(c.relacl::pg_catalog.text, '-') INTO v_tacl FROM pg_catalog.pg_class c WHERE c.oid OPERATOR(pg_catalog.=) 'public.sim_alumnos'::pg_catalog.regclass;
  IF NOT (v_src OPERATOR(pg_catalog.=) CUERPO_012 AND v_tcols OPERATOR(pg_catalog.=) COLS_012 AND v_ftope OPERATOR(pg_catalog.~) RE_TOPE) THEN
    RAISE EXCEPTION 'T012-01: la sim-012 no esta aplicada (o no como se genero): ${FN_TOPE} = %. Nada cambiado; avisar al CTO', COALESCE(v_ftope, 'no esta');
  END IF;
  estado := CASE WHEN v_ftope OPERATOR(pg_catalog.=) CUERPO_NUEVO THEN 'destino' ELSE 'partida' END;
  CC_ESPERADA := CASE estado WHEN 'destino' THEN CC_DESTINO ELSE CC_PARTIDA END;
${CC.BLOQUE}
  IF estado OPERATOR(pg_catalog.=) 'destino' THEN
    RAISE NOTICE 'T012: ya tiene ese tope; no se cambia nada';
  ELSE
${O}    EXECUTE pg_catalog.format('CREATE OR REPLACE FUNCTION public.sim_tope_segundo_plano() RETURNS integer LANGUAGE sql STABLE SECURITY INVOKER SET search_path = '''' AS %L', CUERPO_NUEVO);
  END IF;
${COMPRUEBA('T012', 'CUERPO_012', 'COLS_012', true)}
  IF (SELECT p.prosrc FROM pg_catalog.pg_proc p WHERE p.oid OPERATOR(pg_catalog.=) v_fn) IS DISTINCT FROM CUERPO_NUEVO THEN
    RAISE EXCEPTION 'T012-04: el tope no quedo en ${n}. Nada aplicado';
  END IF;
  CC_ESPERADA := CC_DESTINO;
${CC.BLOQUE}
END
$t012$;
${INFORME(`tope de segundo_plano: ${n} minutos`)}
commit;
`
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const k = process.argv.indexOf('--tope')
  if (k > 0) {
    const n = Number(process.argv[k + 1])
    writeFileSync(path.join(REPO, FICHERO_TOPE(n)), subeTope(n))
    console.log(`${FICHERO_TOPE(n)} generada (solo el tope; NO aplicada)`)
  } else {
    writeFileSync(path.join(REPO, FICHEROS.migracion), migracion)
    writeFileSync(path.join(REPO, FICHEROS.vuelta), vuelta)
    console.log(`sim-012 y su vuelta atras, generadas · cuerpo 006 ${SHA.c006.slice(0, 16)}… → 012 ${SHA.c012.slice(0, 16)}…`)
  }
}
