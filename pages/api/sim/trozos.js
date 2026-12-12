// GET /api/sim/trozos?session_id=…[&desde=…&hasta=…] — los manifiestos fijados y los trozos verificados de una sesion v1,
// los MISMOS que lee el motor del comando, para el motor del navegador (Play local; orden 1-334, bloque 1).
// Fino: lo comun en lib/servidor/http.mjs. APAGADO sin SIM_V1_ENDPOINTS=encendido (503 'apagado', como los demas /api/sim/*).
import { requireSimulador } from '../../../lib/authApi'
import { atiende } from '../../../lib/servidor/http.mjs'
import { ordenTrozos } from '../../../lib/servidor/trozos.mjs'

export default function handler(req, res) {
  return atiende(req, res, { donde: 'api/sim/trozos', orden: ordenTrozos, requireSimulador, metodo: 'GET' })
}
