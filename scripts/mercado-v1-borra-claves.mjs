// MERCADO V1 · BORRA LAS CLAVES TEMPORALES (orden 1-193, P6, del CTO). Siempre al terminar una sesion con claves de
// produccion (Fase 0, el corte), tambien tras un PARAR:
//   node scripts/mercado-v1-borra-claves.mjs
// Borra ~/.publicador.env y COMPRUEBA que ya no existe. Codigos: 0 «CLAVES BORRADAS» (o no estaba) · 1 sigue existiendo.
import { borraClaves } from '../lib/mercado/claves-publicador.mjs'
const r = borraClaves()
if (!r.borrado) { console.log(`=== ⚠️ ATENCION: ${r.fichero} SIGUE EXISTIENDO: borrarlo a mano (rm -f) y volver a comprobar (codigo 1) ===`); process.exit(1) }
console.log(`=== ✓ CLAVES BORRADAS: ${r.fichero} ${r.estaba ? 'borrado y' : 'no estaba;'} comprobado que ya no existe (codigo 0) ===`)
