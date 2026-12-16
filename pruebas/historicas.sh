#!/bin/sh
# ============================================================================
# REPRODUCCIONES HISTORICAS CONTRA EL CODIGO AUDITADO (H04, revision de Astra
# del 4-oct-2026).
#
#   sh pruebas/historicas.sh
#
# Extrae el commit auditado (c470c8f, el que servia produccion) con git archive
# dentro de .pruebas/ (ignorado por git), le pone el ARNES ACTUAL y corre ahi:
#   · pruebas/historicas/*.mjs  las reproducciones ORIGINALES (commit 467f7c8)
#     de los hallazgos ya arreglados o cuyas pruebas se endurecieron. Sus
#     controles describen el codigo de entonces: solo valen contra el.
#   · pruebas/aceptacion/*.mjs  los contratos de lo ya arreglado. Contra el
#     codigo auditado TIENEN que salir en rojo: si alguna sale en verde, esa
#     prueba de aceptacion aprueba en vacio (no detecta el defecto que cierra).
# Mismas reglas que la tanda: env -i, sin red (sistema y JS), dobles.
# Codigo 0 solo si TODAS salen en rojo (codigo 1) y ningun control esta roto.
# ============================================================================
cd "$(dirname "$0")/.." || exit 2
. pruebas/aislar.sh
AUDITADO=c470c8f
DIR=.pruebas/auditado-$AUDITADO
rm -rf "$DIR" && mkdir -p "$DIR" || exit 2
git archive "$AUDITADO" | tar -x -C "$DIR" || exit 2
rm -rf "$DIR/pruebas"; mkdir -p "$DIR/pruebas"
cp pruebas/*.mjs pruebas/*.cjs pruebas/*.sb "$DIR/pruebas/" && cp -R pruebas/historicas pruebas/aceptacion "$DIR/pruebas/" || exit 2
# las velas reales de las pruebas de propiedad (sg05, orden 1-083): datos, no codigo
mkdir -p "$DIR/pruebas/fixtures" && cp -R pruebas/fixtures/velas "$DIR/pruebas/fixtures/" || exit 2
ln -s "$PWD/node_modules" "$DIR/node_modules"
cd "$DIR" || exit 2
mkdir -p .pruebas
LOG=.pruebas/historicas.log
: > "$LOG"; : > .pruebas/fase1.jsonl
NODE_OPTS_RED="--import $PWD/pruebas/sin-red.mjs"
NODO="node --import ./pruebas/sin-red.mjs --import ./pruebas/registro.mjs"
mal=""
# FUERA DEL CONTRASTE contra c470c8f (orden 1-167 del CTO), DECLARADAS: aceptaciones que no pueden correr sobre el codigo
# auditado porque les falta lo que prueban; alli mueren con codigo 2 (fallo de la prueba), no con un rojo (1). Siguen en la
# tanda contra esta rama; aqui no aprueban ni reproducen nada. Medido en la tanda del 29-oct (rama paquete-simulador-motor):
#   af01-advance-end-timestamp   importa lib/sim/avisos.js (etapa 1, 324b429): no existe en c470c8f (ERR_MODULE_NOT_FOUND)
#   srk01-clave-servidor         el codigo de c470c8f lee el .env.local del repo y la guarda de .env de las pruebas lo
#                                deniega con una excepcion («LECTURA DE .env DENEGADA»): nunca llega a sus oraculos
#   v1c01..v1c05, v1c07..v1c10   el motor v1: leen sql/sim-002-lectura-estable.sql (y lib/sim/v1/), que no existen en
#                                c470c8f (ENOENT). v1c06 si corre alli y reproduce: se queda
#   v1c11, v1c12 (orden 1-175)   PSIMM1-01/02 de la pantalla v1: en c470c8f no hay lib/sim/v1/pantalla.js; alli saldrian en
#                                rojo solo por AUSENCIA (no es una reproduccion). Su rojo semantico es contra d3fa792
#                                (revisiones-suite/2026-10-30-psimm1-r2-evidencias/rojo-*.log)
#   v1c13 (orden 1-176)          igual (R2-5/R2-6/R2-7); su rojo semantico es contra 042976f (rojo-v1c13-huecos-r2-042976f.log)
#   v1c14 (orden 1-177)          igual; es una declaracion (verde ya en 16ccc74): lo vivo se ve y se cancela sin su dibujo
#   v1c15, v1c16, cv02           (orden 1-179) el rango publicado al crear, el grafico v1 del mercado v1, una carga por par
#                                y el plazo de las velas: leen lib/servidor/ y lib/sim/v1/ (no existen en c470c8f) o el
#                                banco de hoy. Su rojo semantico es contra f54e987 (revisiones-suite/2026-10-30-simulador-r3-evidencias/)
#   v1c17 (orden 1-180)          PSIMM2-01/02 de la pantalla v1 (como v1c11–v1c14); rojo semantico contra f54e987
#   v1c18, v1c19, cv04 (1-182)   PSIMM3-01/02/03: la pantalla v1, la huella generativa y el contexto v0 del banco de hoy;
#                                rojo semantico contra 2e1edc1 (revisiones-suite/2026-10-30-simulador-r4-evidencias/)
#   v1c20, cv05, pg01 (1-183)    la huella del sobre, el contexto v1 y los PostgreSQL huerfanos del arnes: leen lib/sim/v1/ y
#                                montaje-v1 (no existen en c470c8f); rojo semantico contra c5f2ac0 (mismas evidencias)
#   pg02, cv06 (1-185)           el barrido de huerfanos y la generativa del contexto (v1 y v0 del banco de hoy); rojo contra 8227506
#   cv07 (1-189)                 la frontera unica del contexto (hook de hoy y fuentes de hoy); rojo contra 568e36a
#   p1112 (1-234/1-235)          los textos P11/P12: lee sql/sim-011-simulador-anterior.sql (no existe en c470c8f, ENOENT);
#                                rojo semantico contra e2cfc4f (revisiones-suite/2026-11-09-simulador-r4o-evidencias/rojo-e2cfc4f-*.log)
#   v1c22..v1c29 (1-329..1-346)  FR y Play local: contra c470c8f mueren por importacion (ERR_MODULE_NOT_FOUND de
#                                lib/motor/binario.mjs, H8 de PLAYLOCAL1): no es una reproduccion. Rojo semantico, con el
#                                arnes de hoy, en revisiones-suite/2026-12-13-astra-play-local/evidencias/: v1c22 previo-fr.log;
#                                v1c25, v1c26, v1c27, v1c29 sus mut-*.log. v1c23 y v1c24: mutantes de Astra en PLAYLOCAL2
#                                (revisiones-suite/2026-12-15-astra-play-local-r2/). v1c28 sola no detecta el mutante de cadencia:
#                                lo detecta astra-pl1-recarga-sin-evento (h9-con-y-sin-mutante.log)
#   ic01, od01 (H8, 1-354/357/360) contra c470c8f mueren por importacion (lib/mercado/ficheros.mjs, lib/motor/binario.mjs).
#                                Contra cc3dce3^ (ic01) y bdc866d (od01) el rojo es AUSENCIA de la funcion (no existe el
#                                importador / cancelaOrdenesDeDibujos): NO es reproduccion semantica (PLAYLOCAL2-04). Negativo
#                                FUNCIONAL por mutante minimo sobre el codigo de hoy (revisiones-suite/2026-12-15-play-local-r3/):
#                                od01: borrar un dibujo cancela tambien las del menu → 2 rojos OD01 A, 0 controles rotos;
#                                ic01: --subir sin --subida-autorizada publica → 1 rojo IC01, 0 controles rotos. NO detectados por
#                                ic01 (guardas solapadas): quitar «minuto repetido» (lo para el tope de 1.440) y «OHLC incoherente»
#                                (lo para el salto de precio)
#   md03 (H8, 1-354)             contra c470c8f NO es estable: una pasada da 12 rojos con su resumen, otra muere antes (el
#                                script antiguo sale con process.exit(1)). Rojo semantico archivado en
#                                revisiones-suite/2026-12-15-play-local-r2/md03-contra-c470c8f-12-rojos.log
#   astra-pl1-* (1-354)          los casos de Astra de PLAYLOCAL1 (+ PL2-H3/D1/D2/H7): rojo semantico contra 2291e8e
#   pl2-h6-fila-provisional      H6: rojo semantico contra 2291e8e (h6-h7-con-y-contra.log)
#   astra2-* (1-360)             los casos de Astra de PLAYLOCAL2 (+ PL3-03): rojo semantico contra cf7775c
#                                (revisiones-suite/2026-12-15-play-local-r3/)
#   astra3-final (1-362)         el caso de Astra de PLAYLOCAL3: rojo semantico contra 741fda3 (ASTRA3-CIERRE)
#                                (revisiones-suite/2026-12-16-play-local-r4/astra3-final-y-solapadas.log)
#   pl4-cierre-fase-y-retoma     (1-363) pasar fase y la retoma tras cerrar: rojo semantico contra 39df72b (3 rojos)
#                                (revisiones-suite/2026-12-16-play-local-r4/pl4-con-y-contra-39df72b.log)
#   astra4-propias (1-364)       el caso de Astra de PLAYLOCAL4: rojo semantico contra 90ce6d4 (ASTRA4-AUTH)
#                                (revisiones-suite/2026-12-16-play-local-r5/cortas-y-contra-90ce6d4.log)
#                                (recarga-sin-evento y modal-servidor-lento, H9: verdes en 2291e8e; su control negativo es el
#                                mutante de Astra, cadencia 60 s y «vr = v»: h9-con-y-sin-mutante.log)
#                                (revisiones-suite/2026-12-15-play-local-r2/contra-2291e8e.log)
NO_CONTRA_AUDITADO="af01-advance-end-timestamp srk01-clave-servidor v1c01-cliente-comandos v1c02-vista-y-ordenes v1c03-ocultos-breach-reto v1c04-step-play-goto v1c05-pantalla-v1 v1c07-como-hoy v1c08-spread-a-la-vista v1c09-lote-pausa-autopausa v1c10-comision-y-pausa v1c11-ack-sin-relectura v1c12-aperturas-solapadas v1c13-huecos-r2 v1c14-huerfana-visible v1c15-rango-publicado v1c16-grafico-del-mercado-v1 cv02-una-carga-sin-espera-infinita v1c17-psimm2 v1c18-psimm3 v1c19-huella-generativa cv04-contexto-v0-rechazo v1c20-huella-sobre cv05-contexto-v1 pg01-sin-huerfanos pg02-barrido-huerfanos cv06-contexto-generativa cv07-frontera-contexto p1112-textos-crear-y-version v1c22-arreglo-fr v1c23-trozos-del-motor v1c24-igualdad-navegador v1c25-g1-reanuda v1c26-d1 v1c27-cola-al-recargar v1c28-perdida-al-recargar v1c29-guardando-go-to astra-pl1-g3-y-frontera astra-pl1-hueco-auxiliar astra-pl1-cola-recuperada astra-pl1-recarga-sin-evento astra-pl1-modal-servidor-lento pl2-h6-fila-provisional ic01-importar-csv od01-orden-del-dibujo md03-un-formato astra2-cola-modal-real astra2-cierre-y-fila astra3-final pl4-cierre-fase-y-retoma astra4-propias"
fuera=0 funcional=0 ausencia=0
# ORDEN 1-360 (PLAYLOCAL2-04): aceptaciones cuyo rojo contra c470c8f es SOLO la guarda de ausencia (la funcion no existia):
# escritas antes que su codigo. Valen como control de ausencia, no como reproduccion de un defecto. dp02 (tiradores de la
# posicion) y pc01 (peor caso de la vela): medido el 15-dic, revisiones-suite/2026-12-15-play-local-r3/historicas-r3.log
AUSENCIA_DECLARADA="dp02-tiradores-posicion pc01-peor-caso-de-la-vela"
echo "contra $AUDITADO:"
for f in pruebas/historicas/*.mjs pruebas/aceptacion/*.mjs; do
  nombre="$(basename "$(dirname "$f")")/$(basename "$f" .mjs)"
  case " $NO_CONTRA_AUDITADO " in *" $(basename "$f" .mjs) "*) [ "$(basename "$(dirname "$f")")" = aceptacion ] && { echo "  ⚪ $nombre   fuera del contraste (declarada en historicas.sh: no puede correr contra $AUDITADO)"; fuera=$((fuera + 1)); continue; } ;; esac
  printf '\n######## %s\n' "$nombre" >> "$LOG"
  # con >> (O_APPEND), como el log: con > la salida de md03 se pisa (algo dentro reabre la salida desde el principio)
  UNA="$(mktemp "${TMPDIR:-/tmp}/historica.XXXXXX")" || exit 2
  env -i PATH="$PATH" HOME="$HOME" TZ="Europe/Madrid" NODE_OPTIONS="$NODE_OPTS_RED" PRUEBAS_AISLADO="$AISLA_MODO" perl -e 'alarm shift; exec @ARGV' 300 $AISLA $NODO "$f" < /dev/null >> "$UNA" 2>&1
  cod=$?
  cat "$UNA" >> "$LOG"
  # ORDEN 1-354 (H8, PLAYLOCAL1): un codigo 1 NO basta (una importacion fallida o una excepcion de Node tambien salen con 1).
  # Reproduce solo con el resultado estructurado de lib.mjs fin(): la linea «N en rojo · M en verde · 0 controles rotos» con
  # N >= 1 (una importacion fallida o una salida antes de fin() no la imprimen). No comprueba QUE oraculo esta en rojo
  if [ "$cod" = 1 ]; then
    # (el texto de un error no vale como señal: el codigo auditado puede imprimir uno como parte de su rojo, md03)
    if ! grep -Eq '^[1-9][0-9]* en rojo · [0-9]+ en verde · 0 controles rotos' "$UNA"; then cod=4
    # ORDEN 1-360 (PLAYLOCAL2-04): AUSENCIA frente a FALLO FUNCIONAL. Si TODOS sus rojos son la guarda de ausencia (el oraculo
    # «sin X no se puede», detalle «no esta»: la funcion no existe en el codigo auditado), no se ejecuto ningun escenario: es
    # un control de ausencia, no una reproduccion del defecto. Se cuenta aparte (5), sin hacerlo pasar por fallo funcional
    elif ! grep '🔴 ROJO' "$UNA" | grep -qv '· no esta *$'; then
      # y solo vale si esta DECLARADA como control de ausencia (lista de abajo); si no, NO VALE (M6, ronda interna)
      case " $AUSENCIA_DECLARADA " in *" $(basename "$f" .mjs) "*) cod=5 ;; *) cod=6 ;; esac
    fi
  fi
  rm -f "$UNA"
  case $cod in
    1) echo "  🔴 $nombre   reproduce (fallo funcional)"; funcional=$((funcional + 1)) ;;
    6) echo "  ✗ $nombre   solo AUSENCIA de la funcion y NO declarada como control de ausencia (AUSENCIA_DECLARADA)"; mal="$mal $nombre" ;;
    5) echo "  🟠 $nombre   solo AUSENCIA de la funcion (ningun escenario ejecutado): control de ausencia, no reproduccion"; ausencia=$((ausencia + 1)) ;;
    4) echo "  ✗ $nombre   INFRAESTRUCTURA: sale con 1 sin un rojo estructurado (importacion o excepcion): no es una reproduccion (ver $DIR/$LOG)"; mal="$mal $nombre" ;;
    0) echo "  🟢 $nombre   NO REPRODUCE: aprueba el codigo auditado"; mal="$mal $nombre" ;;
    *) echo "  ✗ $nombre   CONTROL ROTO o fallo (ver $DIR/$LOG)"; mal="$mal $nombre" ;;
  esac
done
[ -z "$mal" ] && { printf '\nen rojo contra %s: %s con fallo funcional, %s solo por ausencia de la funcion; %s fuera del contraste, declaradas\n' "$AUDITADO" "$funcional" "$ausencia" "$fuera"; exit 0; }
printf '\nNO VALEN:%s\n' "$mal"; exit 1
