/* Testigo de pruebas/mercado-r5-catalogo.mjs: la funcion de SALIDA de un tipo ajeno avisa con NOTICE «TESTIGO tipo_out».
 * Si una lectura del catalogo convierte una constante de este tipo a texto (pg_get_expr lo hace), se ve. Datos inventados. */
#include "postgres.h"
#include "fmgr.h"
#include "utils/builtins.h"
PG_MODULE_MAGIC;
PG_FUNCTION_INFO_V1(testigo_out);
Datum testigo_out(PG_FUNCTION_ARGS) {
  char *r = TextDatumGetCString(PG_GETARG_DATUM(0));
  elog(NOTICE, "TESTIGO tipo_out");
  PG_RETURN_CSTRING(r);
}
