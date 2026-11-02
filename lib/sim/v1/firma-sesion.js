import { supabase } from '../../supabase'
import { firmaV1 } from './bandera'
// ORDEN 1-197 (PSIMM8-01, Astra): la firma de la pantalla v1 (x-sim-cliente v1/<n>, firmaV1) NO depende de la pantalla montada
// ni de la sesion cargada en ese momento (sessionRef), sino de la SESION A LA QUE VA LA ESCRITURA. La pagina /session/[id] sigue
// montada al cambiar de sesion con el router: un guardado pendiente de la sesion A (v1) que sale despues de cargar B (v0) se
// firmaba con B y sql/sim-008 lo rechazaba (dibujos perdidos). Por eso:
//   · cada sesion leida de la base se anota aqui por su id (anotaSesion), con su motor_version;
//   · una escritura captura la sesion de SU id al pedirse (sesionDe) y la lleva consigo en la cola y en los reintentos;
//   · si no se conoce, se lee de la base (resuelveSesion: id y motor_version, solo lectura, RLS de siempre);
//   · si sim-008 la rechaza por la firma («no viene de su pantalla»), se vuelve a leer la version de esa sesion y, si era
//     otra, se repite UNA vez con la firma correcta. Si vuelve a fallar, devuelve el error: quien llama avisa (nunca en silencio).
const versiones = new Map()
export const anotaSesion = s => {
  if (s?.id == null || !Object.prototype.hasOwnProperty.call(s, 'motor_version')) return
  versiones.set(String(s.id), s.motor_version ?? null)
}
export const sesionDe = sid => sid != null && versiones.has(String(sid)) ? { id: String(sid), motor_version: versiones.get(String(sid)) } : null
export async function resuelveSesion(sid, { relee = false } = {}) {
  if (!sid) return null
  if (!relee) { const s = sesionDe(sid); if (s) return s }
  try {
    const { data, error } = await supabase.from('sim_sessions').select('id,motor_version').eq('id', sid).maybeSingle()
    if (error || !data) return relee ? null : sesionDe(sid)
    anotaSesion(data)
    return sesionDe(sid)
  } catch { return null }
}
export const esRechazoDeFirma = r => r?.error?.code === 'P0001' && /no viene de su pantalla/.test(String(r?.error?.message ?? ''))
// hazConsulta: () => consulta de PostgREST nueva (sin lanzar) sobre filas de la sesion sid. sesion: la capturada al pedirla
// (null = se resuelve aqui). Devuelve la respuesta ({ data, error }) como la consulta sola.
export async function escribeFirmada(sid, hazConsulta, sesion = null) {
  const s = sesion ?? await resuelveSesion(sid)
  const r = await firmaV1(hazConsulta(), s)
  if (!esRechazoDeFirma(r)) return r
  const s2 = await resuelveSesion(sid, { relee: true })
  if (!s2 || s2.motor_version === s?.motor_version) return r
  return await firmaV1(hazConsulta(), s2)
}
