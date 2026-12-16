#!/bin/sh
# ============================================================================
# LA TANDA COMPLETA DEL SIMULADOR. Antes de cada commit, entera.
#
#   sh pruebas/tanda.sh
#
# ⛔ SIN RED, SIN SECRETOS, SIN SUPABASE NI DUKASCOPY. Cada prueba corre con
#    `env -i` (ni una variable del entorno, tampoco las de .env.local) y con
#    sin-red.mjs delante. Supabase y el proveedor de velas son dobles en memoria
#    (ver pruebas/cargador.mjs). Cero escrituras en la base.
#
# Orden: el arnes primero (si el arnes miente, todo lo demas tambien), luego
# las pruebas de pruebas/*.mjs, y despues las de ACEPTACION de lo ya arreglado
# (pruebas/aceptacion/), que tienen que salir en verde: codigo 0, ningun
# oraculo en rojo, y al menos los oraculos de pruebas/aceptacion/minimos.json
# (H04). Al final, OBLIGATORIO (H04, bloque D 5-oct): el contraste historico
# (pruebas/historicas.sh): cada aceptacion tiene que salir en ROJO contra el
# codigo auditado, o aprueba en vacio. Aparte (ver pruebas/LEEME.md):
#   sh pruebas/fase1.sh       lo que sigue roto (en rojo a proposito)
#
# Salida: el detalle va a .pruebas/tanda.log; en pantalla, una linea por
# prueba. Codigo 0 solo si TODO esta en verde. Se juzga por el codigo de
# salida, nunca por lo que diga una tuberia.
# ============================================================================
cd "$(dirname "$0")/.." || exit 2
. pruebas/aislar.sh
mkdir -p .pruebas
LOG=.pruebas/tanda.log
: > "$LOG"
fallos=""
n=0

corre() {  # corre ETIQUETA COMANDO...
  etiqueta=$1; shift
  n=$((n + 1))
  printf '\n######## %s\n' "$etiqueta" >> "$LOG"
  desde=$(wc -l < "$LOG")
  # perl alarm: macOS no trae `timeout`
  if env -i PATH="$PATH" HOME="$HOME" TZ="Europe/Madrid" NODE_OPTIONS="$NODE_OPTS_RED" PRUEBAS_AISLADO="$AISLA_MODO" \
       perl -e 'alarm shift; exec @ARGV' 300 $AISLA "$@" < /dev/null >> "$LOG" 2>&1; then
    # comprobaciones omitidas a proposito (pruebas/lib.mjs, omitido): a la vista tambien aqui
    om=$(tail -n +$((desde + 1)) "$LOG" | grep -c '⚪ OMITIDA')
    if [ "$om" -gt 0 ]; then echo "  ✓ $etiqueta   ($om omitidas: ver $LOG)"; else echo "  ✓ $etiqueta"; fi
  else
    echo "  ✗ $etiqueta   (ver $LOG)"
    fallos="$fallos $etiqueta"
  fi
}

NODO="node --import ./pruebas/sin-red.mjs --import ./pruebas/registro.mjs"

# Ordenes 1-185 (02) y 1-187: antes de la primera prueba, el RECUENTO de los clusters simpg-* que parecen huerfanos (ruta, pid de
# su dueño, estado). No para ni borra nada (cada proceso para lo suyo al salir). Fuera del aislamiento (kill 0 tiene que ver los
# procesos). En pantalla y en el log
printf '\n######## recuento de huerfanos\n' >> "$LOG"
node pruebas/barre-huerfanos.mjs 2>&1 | tee -a "$LOG"

echo "pruebas/"
corre arnes $NODO pruebas/arnes.mjs
for f in pruebas/*.mjs; do
  case "$(basename "$f")" in
    arnes.mjs|lib.mjs|cargador.mjs|registro.mjs|sin-red.mjs|mercado-ancla.mjs|entorno.mjs|supabase-falso.mjs|react-falso.mjs|next-falso.mjs|decorado-falso.mjs|proveedor-falso.mjs|pg-ensayo.mjs|banco-motor.mjs|script-falso.mjs|estado-s04.mjs|cerrojo-falso.mjs|storage-supabase.mjs|montaje-v1.mjs|genera-sim-005.mjs|genera-sim-007.mjs|genera-sim-008.mjs|genera-sim-009.mjs|genera-sim-010.mjs|genera-sim-011.mjs|base-rev-falsa.mjs|barre-huerfanos.mjs|contexto-v15.mjs|storage-api-falsa.mjs|escenarios-429.mjs|solo-socket.mjs) continue ;;
  esac
  corre "$(basename "$f" .mjs)" $NODO "$f"
done

echo "pruebas/aceptacion/"
for f in pruebas/aceptacion/*.mjs; do
  [ -f "$f" ] || continue
  corre "aceptacion/$(basename "$f" .mjs)" $NODO "$f"
done

echo "pruebas/motor/"
for f in pruebas/motor/*.mjs; do
  [ -f "$f" ] || continue
  corre "motor/$(basename "$f" .mjs)" $NODO "$f"
done

# Los workflows, contra las reglas de GitHub (CTO 10-oct: 76f06b4 llego a main con
# un yml que GitHub rechazo y la tanda en verde). Con actionlint instalado, un
# error es rojo; sin el, aviso visible y no cuenta (brew install actionlint).
echo "workflows (actionlint):"
if command -v actionlint > /dev/null 2>&1; then
  n=$((n + 1))
  printf '\n######## actionlint\n' >> "$LOG"
  if actionlint -no-color .github/workflows/*.yml >> "$LOG" 2>&1; then
    echo "  ✓ actionlint ($(ls .github/workflows/*.yml | wc -l | tr -d ' ') workflows)"
  else
    echo "  ✗ actionlint   (ver $LOG)"
    fallos="$fallos actionlint"
  fi
else
  echo "  ⚠️  actionlint no esta instalado: los workflows NO se han validado (brew install actionlint)"
fi

echo "contraste historico (obligatorio):"
n=$((n + 1))
printf '\n######## historicas\n' >> "$LOG"
if sh pruebas/historicas.sh >> "$LOG" 2>&1; then
  # ORDEN 1-360 (PLAYLOCAL2-04): con el desglose (fallo funcional / ausencia de la funcion / fuera del contraste)
  echo "  ✓ historicas ($(grep '^en rojo contra' "$LOG" | tail -1))"
else
  echo "  ✗ historicas   (ver $LOG y .pruebas/auditado-*/.pruebas/historicas.log)"
  fallos="$fallos historicas"
fi

if [ -z "$fallos" ]; then
  printf '\ntodo verde · %s pruebas\n' "$n"
  exit 0
fi
printf '\nEN ROJO:%s\n' "$fallos"
exit 1
