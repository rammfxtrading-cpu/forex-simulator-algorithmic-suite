// node pruebas/genera-sim-010.mjs → reescribe sql/sim-010-rev-servidor.sql y sql/sim-010-vuelta-atras.sql
// (ORDEN 1-226 del CTO, hallazgos PSIMM12b-01..04 de Astra). LA REVISION DEL SERVIDOR en las dos filas que el simulador escribe
// con concurrencia optimista: public.session_drawings (una por sesion y par) y public.session_chart_config (una por sesion).
//   · columna `rev bigint NOT NULL DEFAULT 0` en las dos (las filas de antes quedan en 0);
//   · public.sim_rev_servidor() RETURNS trigger (plpgsql, SECURITY INVOKER, search_path vacio): en el ALTA, rev := 1; en cada
//     UPDATE, rev := OLD.rev + 1; y updated_at := now() del servidor. Lo que mande el cliente en rev o updated_at NO cuenta: el
//     cliente no puede fijar la rev;
//   · un disparador BEFORE INSERT OR UPDATE FOR EACH ROW en cada tabla (sim_rev_servidor).
// Con eso, la escritura del cliente es `UPDATE … SET … WHERE … AND rev = <esperada> RETURNING rev` (PostgREST: PATCH con
// rev=eq.<n> y select=rev; la base pone rev = rev + 1) y el alta `INSERT … RETURNING rev` (23505 si ya hay fila).
// La canonica v15 (pruebas/contexto-v15.mjs): BLOQUE y ORIGEN tal cual; CC_PARTIDA/DESTINO/CAMBIA con el ⟦HUECO s-contexto v15⟧.
// NO editar los .sql a mano.
import { writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import path from 'node:path'
import { pathToFileURL, fileURLToPath } from 'node:url'
import * as CCv from './contexto-v15.mjs'
const CC = CCv.CC
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const sha = t => createHash('sha256').update(t, 'utf8').digest('hex')

export const FIRMA = 'public.sim_rev_servidor()'
export const TABLAS = ['session_drawings', 'session_chart_config']
export const DISPARADOR = 'sim_rev_servidor'
export const CUERPO = `
BEGIN
  -- sim-010 (orden 1-226, PSIMM12b): la revision la pone el servidor. Lo que mande el cliente en rev o updated_at no cuenta
  IF TG_OP OPERATOR(pg_catalog.=) 'INSERT' THEN
    NEW.rev := 1;
  ELSE
    NEW.rev := OLD.rev OPERATOR(pg_catalog.+) 1;
  END IF;
  NEW.updated_at := pg_catalog.now();
  RETURN NEW;
END
`
export const CREA = `CREATE FUNCTION public.sim_rev_servidor() RETURNS trigger LANGUAGE plpgsql VOLATILE SECURITY INVOKER SET search_path = '''' AS %L`
// tgtype: ROW (1) + BEFORE (2) + INSERT (4) + UPDATE (16)
const TGTYPE = 23

const DECLARE = prefijo => `DECLARE
  -- CONTEXTO COMPLETO (revisiones-suite/guardas/contexto.mjs ${CC.VERSION}, orden 1-145): la HUELLA entera del catalogo, {clave:
  -- md5}, medida con guardas/s-contexto.sql. ⟦HUECO s-contexto v15⟧: CC_PARTIDA se mide en produccion EL MISMO DIA en que
  -- se aplica; CC_DESTINO y CC_CAMBIA (las claves que cambian), con ella. Con el hueco (NULL), PARA siempre
  -- (${prefijo}-HUECO). Y ORIGEN, justo antes de cada escritura
  CC_PREFIJO constant pg_catalog.text := '${prefijo}';
${CCv.HUECOS.partida}${CCv.HUECOS.destino}${CCv.HUECOS.cambia}  CC_ESPERADA pg_catalog.jsonb;
  CUERPO constant pg_catalog.text := $c$${CUERPO}$c$;
  n_col pg_catalog.int4;
  col_ok pg_catalog.bool;
  hay_f pg_catalog.int4;
  f_ok pg_catalog.bool;
  n_trg pg_catalog.int4;
  trg_ok pg_catalog.bool;
  estado pg_catalog.text;`

const LISTA = `ARRAY[${TABLAS.map(t => `'public.${t}'`).join(', ')}]::pg_catalog.regclass[]`
const GUARDA = prefijo => `  -- 00 · la guarda: el contexto de resolucion, lo primero
  IF pg_catalog.current_setting('search_path') OPERATOR(pg_catalog.<>) 'pg_catalog, pg_temp' THEN
    RAISE EXCEPTION '${prefijo}-00: el search_path no es «pg_catalog, pg_temp»: pegala ENTERA, con su BEGIN. Nada aplicado';
  END IF;
  -- ⟦HUECO s-contexto v15⟧: sin la huella del dia, PARA antes de mirar nada
  IF CC_PARTIDA IS NULL OR CC_DESTINO IS NULL OR CC_CAMBIA IS NULL THEN
    RAISE EXCEPTION '%-HUECO: CC_PARTIDA, CC_DESTINO y CC_CAMBIA sin medir (⟦HUECO s-contexto v15⟧): se miden con guardas/s-contexto.sql EL MISMO DIA en que se aplica. Nada cambiado', CC_PREFIJO;
  END IF;
  -- lo que usa: las dos tablas con su updated_at
  IF pg_catalog.to_regclass('public.session_drawings') IS NULL OR pg_catalog.to_regclass('public.session_chart_config') IS NULL
     OR (SELECT pg_catalog.count(*) FROM pg_catalog.pg_attribute a WHERE a.attrelid OPERATOR(pg_catalog.=) ANY (${LISTA}) AND NOT a.attisdropped
           AND a.attname OPERATOR(pg_catalog.=) 'updated_at') OPERATOR(pg_catalog.<>) 2 THEN
    RAISE EXCEPTION '${prefijo}-00: faltan public.session_drawings o public.session_chart_config, o su columna updated_at. Nada aplicado';
  END IF;`

// en que estado esta: partida (ni columnas, ni funcion, ni disparadores) o destino (todo, exacto); otra cosa, PARA
const MIRA = `  SELECT pg_catalog.count(*)::pg_catalog.int4, pg_catalog.bool_and(a.atttypid OPERATOR(pg_catalog.=) 'pg_catalog.int8'::pg_catalog.regtype AND a.attnotnull
           AND pg_catalog.pg_get_expr(d.adbin, d.adrelid) OPERATOR(pg_catalog.=) '0')
    INTO n_col, col_ok
    FROM pg_catalog.pg_attribute a LEFT JOIN pg_catalog.pg_attrdef d ON d.adrelid OPERATOR(pg_catalog.=) a.attrelid AND d.adnum OPERATOR(pg_catalog.=) a.attnum
   WHERE a.attrelid OPERATOR(pg_catalog.=) ANY (${LISTA}) AND NOT a.attisdropped AND a.attname OPERATOR(pg_catalog.=) 'rev';
  SELECT pg_catalog.count(*)::pg_catalog.int4, pg_catalog.bool_and(
           p.oid OPERATOR(pg_catalog.=) pg_catalog.to_regprocedure('${FIRMA}') AND p.prosrc OPERATOR(pg_catalog.=) CUERPO AND NOT p.prosecdef
           AND p.prorettype OPERATOR(pg_catalog.=) 'pg_catalog.trigger'::pg_catalog.regtype AND p.provolatile OPERATOR(pg_catalog.=) 'v'
           AND p.proconfig OPERATOR(pg_catalog.=) ARRAY['search_path=""']::pg_catalog.text[]
           AND NOT pg_catalog.has_function_privilege('anon', p.oid, 'EXECUTE') AND NOT pg_catalog.has_function_privilege('authenticated', p.oid, 'EXECUTE'))
    INTO hay_f, f_ok FROM pg_catalog.pg_proc p
   WHERE p.pronamespace OPERATOR(pg_catalog.=) 'public'::pg_catalog.regnamespace AND p.proname OPERATOR(pg_catalog.=) 'sim_rev_servidor';
  SELECT pg_catalog.count(*)::pg_catalog.int4, pg_catalog.bool_and(t.tgrelid OPERATOR(pg_catalog.=) ANY (${LISTA})
           AND t.tgfoid OPERATOR(pg_catalog.=) pg_catalog.to_regprocedure('${FIRMA}') AND t.tgtype OPERATOR(pg_catalog.=) ${TGTYPE}
           AND t.tgenabled OPERATOR(pg_catalog.=) 'O' AND NOT t.tgisinternal AND t.tgqual IS NULL AND t.tgattr OPERATOR(pg_catalog.=) ''::pg_catalog.int2vector)
    INTO n_trg, trg_ok FROM pg_catalog.pg_trigger t
   WHERE t.tgname OPERATOR(pg_catalog.=) '${DISPARADOR}';`
const ESTADO = prefijo => `  -- 01 · en que estado esta (lo demas lo decide el contexto completo)
${MIRA}
  IF n_col OPERATOR(pg_catalog.=) 0 AND hay_f OPERATOR(pg_catalog.=) 0 AND n_trg OPERATOR(pg_catalog.=) 0 THEN estado := 'partida';
  ELSIF n_col OPERATOR(pg_catalog.=) 2 AND col_ok AND hay_f OPERATOR(pg_catalog.=) 1 AND f_ok AND n_trg OPERATOR(pg_catalog.=) 2 AND trg_ok THEN estado := 'destino';
  ELSE
    RAISE EXCEPTION '${prefijo}-01: ni partida ni destino (columnas rev: % %, funcion: % %, disparadores: % %). Nada cambiado; avisar al CTO', n_col, col_ok, hay_f, f_ok, n_trg, trg_ok;
  END IF;`

const CABECERA = (titulo, cuerpo) => `-- ============================================================================
-- ${titulo}
${cuerpo.map(l => '-- ' + l).join('\n')}
-- ⛔ NO se aplica por el buzon: la aplica Ramon con el OK del CTO, despues de Astra.
-- GENERADA por pruebas/genera-sim-010.mjs: NO editar a mano.
-- ============================================================================
`
const INFORME = fin => `select x.seccion, x.detalle from (
select 'columna' seccion, pg_catalog.format('%s.rev %s not null=%s default=%s', a.attrelid::pg_catalog.regclass, pg_catalog.format_type(a.atttypid, a.atttypmod), a.attnotnull,
         pg_catalog.pg_get_expr(d.adbin, d.adrelid)) detalle
  from pg_catalog.pg_attribute a left join pg_catalog.pg_attrdef d on d.adrelid OPERATOR(pg_catalog.=) a.attrelid and d.adnum OPERATOR(pg_catalog.=) a.attnum
 where a.attrelid OPERATOR(pg_catalog.=) ANY (${LISTA}) and not a.attisdropped and a.attname OPERATOR(pg_catalog.=) 'rev'
union all
select 'disparador', pg_catalog.format('%s · %s', t.tgrelid::pg_catalog.regclass, pg_catalog.pg_get_triggerdef(t.oid)) from pg_catalog.pg_trigger t where t.tgname OPERATOR(pg_catalog.=) '${DISPARADOR}'
union all
select 'funcion', pg_catalog.format('%s · cuerpo sha256=%s · security_definer=%s', p.oid::pg_catalog.regprocedure,
         pg_catalog.left(pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(p.prosrc, 'UTF8')), 'hex'), 16), p.prosecdef)
  from pg_catalog.pg_proc p where p.pronamespace OPERATOR(pg_catalog.=) 'public'::pg_catalog.regnamespace and p.proname OPERATOR(pg_catalog.=) 'sim_rev_servidor'
union all
select 'FIN', '${fin}'
) x order by x.seccion OPERATOR(pg_catalog.=) 'FIN', x.seccion, x.detalle;`

const O = CC.ORIGEN
export const migracion = CABECERA('sim-010 · LA REVISION DEL SERVIDOR EN LOS DIBUJOS Y LA CONFIGURACION DEL GRAFICO · orden 1-226 (PSIMM12b-01..04)', [
  'POR QUE. El cliente usaba como version de session_drawings y session_chart_config un updated_at que generaba el mismo',
  '(new Date()): dos pestañas podian repetirlo (el CAS de las dos casaba y se perdia un dibujo o un color confirmado) y un',
  'reloj atrasado hacia que una lectura fresca pareciera vieja (PSIMM12b-03). Aqui la version es una revision que pone la base.',
  'QUE CREA (nada mas: ni tablas, ni politicas, ni permisos de tablas):',
  `  · columna rev bigint NOT NULL DEFAULT 0 en public.${TABLAS[0]} y public.${TABLAS[1]} (las filas de antes, rev 0);`,
  `  · ${FIRMA} RETURNS trigger (plpgsql, SECURITY INVOKER, VOLATILE, search_path vacio; sin EXECUTE para PUBLIC, anon ni`,
  '    authenticated): ALTA → rev 1; UPDATE → rev = OLD.rev + 1; las dos → updated_at = now() del servidor. Lo que mande el',
  '    cliente en rev o updated_at no cuenta (el cliente no puede fijar la rev);',
  `  · disparador ${DISPARADOR} BEFORE INSERT OR UPDATE FOR EACH ROW en las dos tablas.`,
  'La escritura del cliente: UPDATE … WHERE … AND rev = <esperada> RETURNING rev (0 filas: otra escritura por medio → relee y',
  'fusiona); el alta: INSERT … RETURNING rev (23505: ya hay fila → relee y fusiona). Las lecturas con rev menor que la',
  'conocida se descartan.',
  'CONTEXTO COMPLETO (canonica v15): BLOQUE en la guarda y en la comprobacion final; ORIGEN antes de cada escritura;',
  'CC_PARTIDA/CC_DESTINO/CC_CAMBIA con el ⟦HUECO s-contexto v15⟧ (S010-HUECO). Atomica, idempotente; errores S010-NN.',
  'Vuelta atras: sql/sim-010-vuelta-atras.sql. Ensayado en PostgreSQL 17 local (pruebas/sim-010.mjs). NO APLICADA.',
  'Se aplica ANTES de desplegar el cliente que la usa (sin ella, el cliente pide la columna rev y no carga ni guarda dibujos ni',
  'configuracion: avisa y no escribe nada). El cliente de antes sigue funcionando con ella (no manda rev; su updated_at se ignora).',
])
+ `begin;
set local search_path = pg_catalog, pg_temp;
set local lock_timeout = '5s';
DO $sim010$
${DECLARE('S010')}
BEGIN
${GUARDA('S010')}
${ESTADO('S010')}
  -- 02 · el contexto completo, ANTES del «ya estaba hecho»
  CC_ESPERADA := CASE estado WHEN 'destino' THEN CC_DESTINO ELSE CC_PARTIDA END;
${CC.BLOQUE}
  IF estado OPERATOR(pg_catalog.=) 'destino' THEN
    RAISE NOTICE 'S010: ya aplicada; no se cambia nada';
  ELSE
    -- 03 · las columnas, la funcion y los disparadores
${TABLAS.map(t => `${O}    ALTER TABLE public.${t} ADD COLUMN rev pg_catalog.int8 NOT NULL DEFAULT 0;\n`).join('')}${O}    EXECUTE pg_catalog.format('${CREA}', CUERPO);
${O}    REVOKE ALL ON FUNCTION ${FIRMA} FROM PUBLIC, anon, authenticated;
${TABLAS.map(t => `${O}    CREATE TRIGGER ${DISPARADOR} BEFORE INSERT OR UPDATE ON public.${t} FOR EACH ROW EXECUTE FUNCTION ${FIRMA};\n`).join('')}  END IF;
  -- 04 · la comprobacion final, y el contexto completo del destino
${MIRA}
  IF NOT (n_col OPERATOR(pg_catalog.=) 2 AND col_ok AND hay_f OPERATOR(pg_catalog.=) 1 AND f_ok AND n_trg OPERATOR(pg_catalog.=) 2 AND trg_ok) THEN
    RAISE EXCEPTION 'S010-04: no quedo con la definicion de destino. Nada aplicado';
  END IF;
  CC_ESPERADA := CC_DESTINO;
${CC.BLOQUE}
END
$sim010$;
${INFORME('sim-010 aplicada (rev del servidor en session_drawings y session_chart_config)')}
commit;
`

export const vuelta = CABECERA('sim-010 · VUELTA ATRAS: quita la revision del servidor (disparadores, funcion y columnas rev)', [
  'Solo si esta con la definicion de la sim-010 (o ya no esta: idempotente); con otra, PARA (V010-01). Las filas se quedan',
  'como esten (sin la columna rev). ANTES, el cliente que la usa (r4m) tiene que estar retirado: sin la columna rev, no carga',
  'ni guarda dibujos ni configuracion.',
  'Contexto completo v15 CRUZADO (CC_PARTIDA = con la sim-010, CC_DESTINO = sin ella); con el hueco, V010-HUECO. Atomica.',
])
+ `begin;
set local search_path = pg_catalog, pg_temp;
set local lock_timeout = '5s';
DO $v010$
${DECLARE('V010')}
BEGIN
${GUARDA('V010')}
${ESTADO('V010')}
  -- 02 · el contexto completo, ANTES de quitar nada (en la vuelta, «partida» de ESTADO es CC_DESTINO)
  CC_ESPERADA := CASE estado WHEN 'partida' THEN CC_DESTINO ELSE CC_PARTIDA END;
${CC.BLOQUE}
  IF estado OPERATOR(pg_catalog.=) 'partida' THEN
    RAISE NOTICE 'V010: no esta aplicada; no se cambia nada';
  ELSE
${TABLAS.map(t => `${O}    DROP TRIGGER ${DISPARADOR} ON public.${t};\n`).join('')}${O}    DROP FUNCTION ${FIRMA};
${TABLAS.map(t => `${O}    ALTER TABLE public.${t} DROP COLUMN rev;\n`).join('')}  END IF;
${MIRA}
  IF NOT (n_col OPERATOR(pg_catalog.=) 0 AND hay_f OPERATOR(pg_catalog.=) 0 AND n_trg OPERATOR(pg_catalog.=) 0) THEN
    RAISE EXCEPTION 'V010-04: no quedo sin la sim-010. Nada cambiado';
  END IF;
  CC_ESPERADA := CC_DESTINO;
${CC.BLOQUE}
END
$v010$;
${INFORME('sim-010 deshecha (sin rev del servidor)')}
commit;
`
export const SHA = { cuerpo: sha(CUERPO) }
export const FICHEROS = { migracion: 'sql/sim-010-rev-servidor.sql', vuelta: 'sql/sim-010-vuelta-atras.sql' }
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  writeFileSync(path.join(REPO, FICHEROS.migracion), migracion)
  writeFileSync(path.join(REPO, FICHEROS.vuelta), vuelta)
  console.log('sim-010 y su vuelta atras, generadas')
}
