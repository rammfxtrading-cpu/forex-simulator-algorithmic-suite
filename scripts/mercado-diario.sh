#!/bin/sh
# ============================================================================
# ACTUALIZACION DIARIA DE LOS NUEVE PARES (CTO 9-oct-2026, mercado diario,
# punto 3). La llama .github/workflows/mercado-diario.yml, UN PAR POR PASO:
#
#   sh scripts/mercado-diario.sh paso PAR    un par (actualizar-diario.js --subir --pares PAR)
#   sh scripts/mercado-diario.sh reintento   un reintento final de los que dieron 2
#   sh scripts/mercado-diario.sh v1          el MERCADO V1 (orden 1-193, P3): añade los dias nuevos
#   sh scripts/mercado-diario.sh resumen-v1  su resumen y su codigo (orden 1-194, H5: el job «mercado-v1»)
#   sh scripts/mercado-diario.sh resumen     tabla, bytes y codigo de la ejecucion (los nueve pares)
#
# EL MERCADO V1 (orden 1-193, P3, del CTO). Tras los nueve pares y el reintento, el publicador del mercado v1
# (scripts/mercado-v1-publica.mjs --cache-diario --incremental --publica) lee los anuales recien puestos al dia por la
# MISMA cache (MERCADO_CACHE) y dentro de lo que queda del MISMO tope (MERCADO_TOPE_BYTES), y publica en el bucket
# privado «mercado» SOLO los dias nuevos (lo ya publicado se regenera y se exige identico: si no, INCIDENTE y nada). Sin
# puntero (antes de la Fase 0) no publica nada (codigo 3): la primera publicacion es manual. Un dia que no se puede
# publicar (hueco sin aceptar, incompleto, festivo corto…) queda RETENIDO: el publicador para en el y el rango publicado
# de ese par termina el dia anterior; el diario lo AVISA (::warning de Actions y «⚠️ RETENIDO» en el resumen). El ultimo
# dia de datos queda siempre a la espera de la vela siguiente (sin_vela_siguiente): eso es lo normal y no se avisa SOLO
# si ese par publica 0 o 1 dias nuevos y tiene un solo retenido (FASER-01, orden 1-297); si no, se avisa. Una linea con
# «retenido» de forma desconocida se avisa siempre como «⚠️ RETENIDO (forma desconocida)» (falla cerrada, orden 1-301). Sin
# --anota: si hay publicaciones con huecos aceptados, el log las deja para añadirlas por commit (orden 1-193, P4).
# ORDEN 1-194 (H5): el mercado v1 va en su PROPIO job del workflow (despues del de forex-data, con su plazo): no alarga
# el de los nueve pares. En ese job, MERCADO_TOPE_BYTES es el de vars.MERCADO_V1_TOPE_BYTES y, sin ella, 0: el job v1 NO
# descarga ningun anual (solo usa la cache); el primer llenado no se hace en Actions.
# resumen-v1: v1 con 1 (incidente) sale con 1; con 3 (sin terminar, sin datos, incierto), con 3; sin ejecutar, con 4;
# con 0, 0. Un retenido avisa y no cambia el codigo (CTO 1-194: aceptado).
#
# Reglas:
#   · entre par y par, PAUSA_ENTRE_PARES_S (120 s); no antes del primero;
#   · un 429 del proveedor («PROVEEDOR LIMITA (HTTP 429)» en el log del par)
#     corta TODO: los pasos siguientes y los reintentos no piden nada;
#   · UN reintento final, con su pausa, de cada par que salio con 2 (proveedor
#     no disponible: 503, red o plazo). Los codigos 1, 3 y 4 no se reintentan;
#   · tope de descarga de la ejecucion: MERCADO_TOPE_BYTES (bytes de objetos
#     anuales). Cada par recibe en MERCADO_TOPE_BYTES lo que queda, segun la
#     linea «Transferencia» de los anteriores; si un par no la imprime, no se
#     sabe lo que descargo y los siguientes reciben 0 (solo la cache).
#   · codigo del resumen: con 429, 2 (1 si un par salio con 1: una publicacion
#     fallida no se oculta, CTO 7-oct); sin 429, manda 1, 4, 3, 2 y si no, 0.
#     Un par sin linea en el estado (paso cortado o no ejecutado) cuenta como 4.
# Cada paso sale con 0 (salvo uso incorrecto, 4): el codigo de la ejecucion lo
# da el resumen. Estado en MERCADO_ESTADO (por defecto $RUNNER_TEMP/mercado-diario).
# Para las pruebas: MERCADO_NODE (node) y MERCADO_ESPERA (sleep).
# ============================================================================
cd "$(dirname "$0")/.." || exit 4
EST="${MERCADO_ESTADO:-${RUNNER_TEMP:-/tmp}/mercado-diario}"
NODO="${MERCADO_NODE:-node}"
ESPERA="${MERCADO_ESPERA:-sleep}"
PAUSA="${PAUSA_ENTRE_PARES_S:-120}"
PARES="${MERCADO_PARES:-EURUSD GBPUSD USDJPY USDCHF AUDUSD USDCAD NZDUSD AUDCAD GBPJPY}"
TOPE="${MERCADO_TOPE_BYTES:-}"
mkdir -p "$EST" || exit 4
touch "$EST/pares"

case "$TOPE" in ''|*[!0-9]*) [ -n "$TOPE" ] && { echo "MERCADO_TOPE_BYTES no valido: un entero de bytes"; exit 4; } ;; esac
case "$PAUSA" in ''|*[!0-9]*) echo "PAUSA_ENTRE_PARES_S no valido: un entero de segundos"; exit 4 ;; esac

# AVISOS DEL RESUMEN (CTO 2-256: opcion (a), aceptar el retraso CON vigilancia).
# Solo LEE los logs de esta ejecucion: no cambia como se baja ni el codigo de
# salida. Avisa de dos cosas, por par:
#   · MAS de AVISO_DIAS_LABORABLES (2; CTO 2-258: el mismo umbral que el «descolgado»
#     de actualizar-diario.js, MAX_DIAS_MERCADO_RETRASO) dias laborables sin avanzar: el N de la
#     linea «ultima AAAA-MM-DD (retraso: N dia(s) de mercado)» que escribe
#     actualizar-diario.js (lun-vie entre la ultima vela y AYER) en el ultimo
#     intento del par que la tenga (el reintento si lo hubo y la trae; si no,
#     la del paso: los datos no retroceden). Sin esa linea en ninguno (no
#     empezado, tope, sin tiempo) se dice «retraso sin medir», que no es aviso;
#   · CUALQUIER HTTP 403 o 429 del proveedor en sus intentos («· intento i/n ·
#     HTTP 403 ·», el log de lib/mercado/descarga.mjs), y el corte por 429.
# Cada aviso sale en el log y, en Actions, como anotacion ::warning:: y en el
# resumen del job (GITHUB_STEP_SUMMARY).
AVISO_DIAS="${AVISO_DIAS_LABORABLES:-2}"
http_de() {   # http_de PAR CODIGO → cuantos intentos del par recibieron ese HTTP
  n=0
  for f in "$EST/log_$1_paso" "$EST/log_$1_reintento"; do
    [ -f "$f" ] || continue
    k=$(grep -c "· intento [0-9]*/[0-9]* · HTTP $2 ·" "$f")
    n=$((n + ${k:-0}))
  done
  echo "$n"
}
avisa() {
  echo "  ⚠️ AVISO $1"
  [ "${GITHUB_ACTIONS:-}" = true ] && echo "::warning title=Mercado diario::$1"
  [ -n "${GITHUB_STEP_SUMMARY:-}" ] && echo "- ⚠️ $1" >> "$GITHUB_STEP_SUMMARY"
  hubo_aviso=1
}
avisos() {   # avisos CODIGO_FINAL (solo para el titulo del resumen del job)
  codigo_final=$1; hubo_aviso=0
  case "$AVISO_DIAS" in ''|*[!0-9]*) echo "  AVISO_DIAS_LABORABLES no valido ($AVISO_DIAS): se usa 2"; AVISO_DIAS=2 ;; esac
  echo "  --- Avisos (mas de $AVISO_DIAS dias laborables sin avanzar, o HTTP 403/429) ---"
  [ -n "${GITHUB_STEP_SUMMARY:-}" ] && echo "### Mercado diario: avisos (codigo $codigo_final)" >> "$GITHUB_STEP_SUMMARY"
  for par in $PARES; do
    medida=""
    for f in "$EST/log_${par}_reintento" "$EST/log_${par}_paso"; do
      [ -f "$f" ] || continue
      medida=$(sed -n 's/.* ultima \([0-9]\{4\}-[0-9]\{2\}-[0-9]\{2\}\) (retraso: \([0-9][0-9]*\) dia.*/\1 \2/p' "$f" | tail -n 1)
      [ -n "$medida" ] && break
    done
    if [ -z "$medida" ]; then
      echo "  $par: retraso sin medir hoy (no es un aviso)"
    else
      set -- $medida
      [ "$2" -gt "$AVISO_DIAS" ] && avisa "$par: ultima vela $1, $2 dias laborables sin avanzar (mas de $AVISO_DIAS)"
    fi
    for h in 403 429; do
      c=$(http_de "$par" "$h")
      [ "$c" -gt 0 ] && avisa "$par: el proveedor respondio HTTP $h en $c intento(s)"
    done
  done
  [ -f "$EST/corte" ] && avisa "corte por HTTP 429: $(cat "$EST/corte")"
  [ $hubo_aviso = 0 ] && echo "  ninguno"
  [ -n "${GITHUB_STEP_SUMMARY:-}" ] && [ $hubo_aviso = 0 ] && echo "- ninguno" >> "$GITHUB_STEP_SUMMARY"
  return 0
}

consumido() { awk '$3 ~ /^[0-9]+$/ { s += $3 } END { print s + 0 }' "$EST/pares"; }
hubo_par() { awk '$2 ~ /^[0-9]+$/ { n++ } END { exit n ? 0 : 1 }' "$EST/pares"; }

# corre_par PAR FASE (paso | reintento)
corre_par() {
  par=$1; fase=$2; log="$EST/log_${par}_$fase"
  if [ -n "$TOPE" ]; then
    if [ -f "$EST/agotado" ]; then queda=0; else queda=$((TOPE - $(consumido))); [ "$queda" -lt 0 ] && queda=0; fi
    echo "== $par ($fase): tope que queda $queda de $TOPE bytes"
    MERCADO_TOPE_BYTES=$queda "$NODO" scripts/actualizar-diario.js --subir --pares "$par" > "$log" 2>&1
    c=$?
  else
    echo "== $par ($fase): sin tope"
    ( unset MERCADO_TOPE_BYTES; "$NODO" scripts/actualizar-diario.js --subir --pares "$par" ) > "$log" 2>&1
    c=$?
  fi
  cat "$log"
  bytes=$(sed -n 's/.*Transferencia (objetos anuales leidos del bucket): [0-9]* descarga(s), \([0-9]*\) bytes.*/\1/p' "$log" | tail -n 1)
  if [ -z "$bytes" ]; then
    bytes='?'
    touch "$EST/agotado"
    echo "== $par: el log no dice lo descargado; los pares siguientes no descargan (tope agotado)"
  fi
  if grep -q 'PROVEEDOR LIMITA (HTTP 429)' "$log"; then
    echo "$par $fase codigo $c" > "$EST/corte"
    echo "== $par: el proveedor limita (HTTP 429): corte total, no se pide nada mas"
  fi
  echo "$par $c $bytes $fase" >> "$EST/pares"
  echo "== $par ($fase): codigo $c, $bytes bytes descargados"
}

case "$1" in
  paso)
    par=$2
    case "$par" in [A-Z][A-Z][A-Z][A-Z][A-Z][A-Z]) ;; *) echo "paso: hace falta UN par (p. ej. EURUSD)"; exit 4 ;; esac
    if [ -f "$EST/corte" ]; then
      echo "== $par: NO EMPEZADO: el proveedor limito antes ($(cat "$EST/corte"))"
      echo "$par no-empezado - paso" >> "$EST/pares"
      exit 0
    fi
    if hubo_par; then echo "== pausa de $PAUSA s"; "$ESPERA" "$PAUSA"; fi
    corre_par "$par" paso
    exit 0
    ;;
  reintento)
    if [ -f "$EST/corte" ]; then echo "== sin reintentos: el proveedor limito ($(cat "$EST/corte"))"; exit 0; fi
    lista=$(awk '$4 == "paso" && $2 == "2" { print $1 }' "$EST/pares")
    [ -z "$lista" ] && { echo "== nada que reintentar"; exit 0; }
    for par in $lista; do
      if [ -f "$EST/corte" ]; then echo "== $par: sin reintento: el proveedor limito"; continue; fi
      echo "== pausa de $PAUSA s"; "$ESPERA" "$PAUSA"
      corre_par "$par" reintento
    done
    exit 0
    ;;
  v1)
    log="$EST/log_v1"
    if [ -n "$TOPE" ]; then
      if [ -f "$EST/agotado" ]; then queda=0; else queda=$((TOPE - $(consumido))); [ "$queda" -lt 0 ] && queda=0; fi
      echo "== mercado v1: tope que queda $queda de $TOPE bytes"
      MERCADO_TOPE_BYTES=$queda "$NODO" scripts/mercado-v1-publica.mjs --cache-diario --incremental --publica > "$log" 2>&1
      c=$?
    else
      echo "== mercado v1: sin MERCADO_TOPE_BYTES no se descarga nada: no se publica" > "$log"
      c=4
    fi
    cat "$log"
    bytes=$(sed -n 's/^  [A-Z]\{6\}: \([0-9]*\) bytes descargados; quedan .*/\1/p' "$log" | awk '{ s += $1 } END { print s + 0 }')
    : > "$EST/v1_retenidos"
    # FASER-01 (orden 1-297, regla a/c/n): el ultimo dia esperando su vela solo es normal si, en ESE par y en ESTA
    # ejecucion, (a) el motivo es exactamente sin_vela_siguiente, (c) hay un solo retenido y (n) se publican 0 o 1 dias
    # nuevos. Ponerse al dia de 2 o mas dias de golpe (p. ej. una noche que no corrio) queda visible. (b) no se mira aqui:
    # lo garantiza el bucle del publicador (lib/mercado/publicador-v1.mjs l. 144-147: para en el primer dia no publicable).
    # Cada linea sale como «PAR NUEVOS DIA MOTIVO DETALLE»; NUEVOS = ? si la linea no es «publica … (N nuevos)» ni «sin_cambios».
    # Las tres formas conocidas, en variables: las mismas sirven para capturar y, abajo, para saber que lineas NO casan.
    p1='^\([A-Z]\{6\}\) publica v1\.[0-9]* hasta [0-9-]* (\([0-9]*\) nuevos) · retenido \([0-9-]*\) \([a-z_]*\) (\(.*\))$'
    p2='^\([A-Z]\{6\}\) sin_cambios · retenido \([0-9-]*\) \([a-z_]*\) (\(.*\))$'
    p3='^\([A-Z]\{6\}\) [a-z_]*.* · retenido \([0-9-]*\) \([a-z_]*\) (\(.*\))$'
    ret=$(sed -n -e "s/$p1/\\1 \\2 \\3 \\4 \\5/p" -e 't' -e "s/$p2/\\1 0 \\2 \\3 \\4/p" -e 't' -e "s/$p3/\\1 ? \\2 \\3 \\4/p" "$log")
    # FASER-01 BAJA-1 (orden 1-301): falla CERRADA. Toda linea con «retenido» que no case con ninguna de las tres formas
    # (motivo con digitos, CRLF, detalle partido…) se queda visible como «⚠️ RETENIDO (forma desconocida)» y nunca se
    # calla. Los patrones NO se ensanchan.
    : > "$EST/v1_desconocidos"
    sed -n -e "/$p1/d" -e "/$p2/d" -e "/$p3/d" -e '/retenido/p' "$log" | tr -d '\r' | while IFS= read -r linea; do
      echo "$linea" >> "$EST/v1_desconocidos"
      echo "::warning title=Mercado v1 RETENIDO::(forma desconocida) $linea"
    done
    printf '%s\n' "$ret" | while read -r par nuevos dia motivo detalle; do
      [ -z "$par" ] && continue
      cuantos=$(printf '%s\n' "$ret" | awk -v p="$par" '$1 == p' | wc -l | tr -d ' ')
      [ "$motivo" = sin_vela_siguiente ] && [ "$cuantos" = 1 ] && { [ "$nuevos" = 0 ] || [ "$nuevos" = 1 ]; } && continue
      echo "$par $dia $motivo $detalle" >> "$EST/v1_retenidos"
      echo "::warning title=Mercado v1 RETENIDO::$par $dia ($motivo: $detalle): el rango publicado de $par termina el dia anterior"
    done
    echo "v1 $c $bytes" > "$EST/v1"
    echo "== mercado v1: codigo $c, $bytes bytes descargados"
    exit 0
    ;;
  resumen-v1)
    echo ""
    echo "=== MERCADO V1: RESUMEN ==="
    final=0
    if [ ! -f "$EST/v1" ]; then echo "  MERCADO V1  ✗ sin ejecutar (paso cortado o no corrido)"; final=4
    else
      set -- $(cat "$EST/v1")
      lv1="$EST/log_v1"
      case "$2" in
        0) echo "  MERCADO V1  ✓ codigo 0 · $3 bytes descargados" ;;
        1) echo "  MERCADO V1  ✗ codigo 1 (incidente: no se ha publicado nada) · $3 bytes"; final=1 ;;
        3) echo "  MERCADO V1  ✗ codigo 3 (sin terminar: no se ha publicado nada nuevo) · $3 bytes"; final=3 ;;
        *) echo "  MERCADO V1  ✗ codigo $2 · $3 bytes"; final=4 ;;
      esac
      if [ -f "$lv1" ]; then
        sed -n 's/^publicado \([A-Z]\{6\}\) \(v1\.[0-9]*\) (\([0-9]*\) trozos nuevos).*/    \1 \2 · \3 dia(s) nuevo(s)/p' "$lv1"
        sed -n 's/^\([A-Z]\{6\}\) publica \(v1\.[0-9]*\) hasta \([0-9-]*\).*/    \1 publicado hasta \3/p; s/^\([A-Z]\{6\}\) sin_cambios.*/    \1 sin dias nuevos/p' "$lv1"
      fi
      if [ -s "$EST/v1_retenidos" ]; then
        while read -r par dia motivo detalle; do echo "    ⚠️ RETENIDO $par $dia ($motivo: $detalle): su rango publicado termina el dia anterior"; done < "$EST/v1_retenidos"
      fi
      if [ -s "$EST/v1_desconocidos" ]; then
        while IFS= read -r linea; do echo "    ⚠️ RETENIDO (forma desconocida): $linea"; done < "$EST/v1_desconocidos"
      fi
    fi
    echo "=== codigo $final ==="
    exit $final
    ;;
  resumen)
    echo ""
    echo "=== ACTUALIZACION DIARIA: RESUMEN ==="
    final=0; hay1=0; hay4=0; hay3=0; hay2=0
    for par in $PARES; do
      linea=$(awk -v p="$par" '$1 == p' "$EST/pares" | tail -n 1)
      if [ -z "$linea" ]; then echo "  $par  ✗ sin ejecutar (paso cortado o no corrido)"; hay4=1; continue; fi
      set -- $linea
      intentos=$(awk -v p="$par" '$1 == p && $2 ~ /^[0-9]+$/' "$EST/pares" | wc -l | tr -d ' ')
      case "$2" in
        no-empezado) echo "  $par  — no empezado (corte por HTTP 429)" ;;
        0) echo "  $par  ✓ codigo 0 · $3 bytes · $intentos intento(s)" ;;
        1) echo "  $par  ✗ codigo 1 · $3 bytes · $intentos intento(s)"; hay1=1 ;;
        2) echo "  $par  ✗ codigo 2 · $3 bytes · $intentos intento(s)"; hay2=1 ;;
        3) echo "  $par  ✗ codigo 3 · $3 bytes · $intentos intento(s)"; hay3=1 ;;
        *) echo "  $par  ✗ codigo $2 · $3 bytes · $intentos intento(s)"; hay4=1 ;;
      esac
    done
    total=$(consumido)
    if [ -f "$EST/agotado" ]; then total="$total (+ desconocido)"; fi
    echo "  Total descargado (objetos anuales): $total bytes${TOPE:+ · tope $TOPE bytes}"
    if [ -f "$EST/corte" ]; then
      echo "  ✗ Corte por HTTP 429: $(cat "$EST/corte")"
      [ $hay1 = 1 ] && final=1 || final=2
    elif [ $hay1 = 1 ]; then final=1
    elif [ $hay4 = 1 ]; then final=4
    elif [ $hay3 = 1 ]; then final=3
    elif [ $hay2 = 1 ]; then final=2
    fi
    avisos "$final"
    echo "=== codigo $final ==="
    exit $final
    ;;
  *)
    echo "uso: sh scripts/mercado-diario.sh paso PAR | reintento | v1 | resumen-v1 | resumen"
    exit 4
    ;;
esac
