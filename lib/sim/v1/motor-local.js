// EL MOTOR LOCAL DE LA PANTALLA V1, DEL LADO DE LA PAGINA (orden 1-335, bloque 4; diseño del Play local § 4.1–4.5). Sin el
// motor: le habla al Worker (lib/sim/v1/motor.worker.js) por mensajes y le lleva los trozos de GET /api/sim/trozos (los
// mismos que lee el comando). Una peticion al Worker a la vez por tipo (lo que llega mientras tanto se junta: solo cuenta la
// ultima). Sin React.
//   const ml = creaMotorLocal({ llama, sessionId, creaWorker? })   creaWorker: () => { postMessage, onmessage } (el Worker
//                                                                   de verdad por defecto; las pruebas, uno en proceso)
//   await ml.inicia()                     los manifiestos fijados (una vez); false si no se puede (sin /api/sim/trozos):
//                                         la pantalla sigue SIN provisional (lo confirmado llega por detras como siempre)
//   await ml.provisional({ fila, hasta }) { estado, valoracion, resumen } (el sobre de /api/sim/estado, sin version) o null
//   await ml.compara({ fila, hasta, estado })  D1: { igual: true | false | null }
// fila: { estado, date_from } (la confirmada, o el ultimo provisional: el avance por trozos da lo mismo, § 3.8)
const DIA = 86400
const ymd = s => new Date(s * 1000).toISOString().slice(0, 10)
const VENTANA_DIAS = 15

export function workerDelNavegador() {
  return new Worker(new URL('./motor.worker.js', import.meta.url))
}

export function creaMotorLocal({ llama, sessionId, creaWorker = workerDelNavegador }) {
  let w = null, n = 0, listo = null
  const pend = new Map()
  const pide = msg => new Promise((ok, mal) => {
    const id = ++n
    pend.set(id, { ok, mal })
    w.postMessage({ id, ...msg })
  })
  async function arranca() {
    try { w = creaWorker() } catch { return false }
    w.onmessage = ({ data }) => { const p = pend.get(data?.id); if (!p) return; pend.delete(data.id); data.ok ? p.ok(data.valor) : p.mal(new Error(data.error)) }
    const r = await llama('/api/sim/trozos', { metodo: 'GET', cuerpo: { session_id: sessionId } })
    if (r?.http !== 200 || !r.cuerpo?.fijados) return false
    await pide({ op: 'inicia', fijados: r.cuerpo.fijados, manifiestos: r.cuerpo.manifiestos })
    return true
  }
  const inicia = () => (listo ??= arranca().catch(() => false))

  // los dias que faltan, en ventanas de ≤ 15 dias seguidos (las de /api/sim/trozos)
  async function cargaDias(faltan) {
    let k = 0
    while (k < faltan.length) {
      const desde = faltan[k].dia, tope = ymd(Date.parse(desde + 'T00:00:00Z') / 1000 + (VENTANA_DIAS - 1) * DIA)
      let hasta = desde
      while (k < faltan.length && faltan[k].dia <= tope) hasta = faltan[k++].dia
      const r = await llama('/api/sim/trozos', { metodo: 'GET', cuerpo: { session_id: sessionId, desde, hasta } })
      if (r?.http !== 200) return false
      await pide({ op: 'anade', trozos: r.cuerpo.trozos, faltan: r.cuerpo.faltan })
    }
    return true
  }
  // una operacion que puede pedir trozos: si faltan, se cargan y se repite (como mucho dos veces)
  async function conTrozos(msg) {
    if (!(await inicia())) return null
    for (let i = 0; i < 3; i++) {
      const r = await pide(msg)
      if (!r?.faltan) return r
      if (!(await cargaDias(r.faltan))) return null
    }
    return null
  }
  // una a la vez por tipo; lo pedido mientras tanto se junta (la ultima peticion es la que vale)
  const serie = () => {
    let enVuelo = null, siguiente = null
    return msg => {
      if (enVuelo) {
        if (siguiente) siguiente.resuelve(null)
        let resuelve
        const p = new Promise(r => { resuelve = r })
        siguiente = { msg, resuelve }
        return p
      }
      const corre = async m => {
        try { return await conTrozos(m) } catch { return null } finally {
          enVuelo = null
          if (siguiente) { const s = siguiente; siguiente = null; enVuelo = corre(s.msg).then(s.resuelve) }
        }
      }
      return (enVuelo = corre(msg))
    }
  }
  const prov = serie()
  return {
    inicia,
    provisional: ({ fila, hasta }) => prov({ op: 'provisional', fila, hasta }),
    compara: async ({ fila, hasta, estado }) => { try { const r = await conTrozos({ op: 'compara', fila, hasta, estado }); return r ?? { igual: null } } catch { return { igual: null } } },
    cierra: () => { try { w?.terminate?.() } catch {} ; for (const p of pend.values()) p.ok(null); pend.clear() },
  }
}
