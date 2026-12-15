/**
 * PL2-H6 · LA FILA PROVISIONAL DEL JOURNAL LO DICE (orden 1-354, hallazgo 6 de PLAYLOCAL1)
 *
 * La pantalla v1 marca con provisional: true las filas que el navegador calculo y el servidor aun no confirmo
 * (lib/sim/v1/pantalla.js filaProvisional). SessionPanels las pintaba igual que las confirmadas. Ahora, en la columna
 * RESULT, la provisional dice «Pendiente de confirmar» (texto propuesto, PENDIENTE-RAMON) y la confirmada su WIN/LOSS.
 * Se pintan las dos clases de fila con el componente real. Contra 2291e8e: rojo (no hay etiqueta).
 */
const { titulo, ver, oraculo, fin, importa, monta } = await import('../lib.mjs')
const SP = await importa('components/SessionPanels.js')
const ETIQUETA = 'Pendiente de confirmar'

titulo('H6 · JOURNAL: provisional frente a confirmada')
{
  const base = { pair: 'EUR/USD', side: 'BUY', entry: 1.10003, exit: 1.1005, lots: 1, rrReal: 0.5, pnl: 44, result: 'WIN', openTime: 1736150400, closeTime: 1736150460 }
  const pinta = filas => { const r = monta(SP.default, { showPos: false, setShowPos() {}, openPositions: [], closePosition() {}, currentPrice: 1.1, activePair: 'EUR/USD', setCloseModal() {},
    showOrders: false, setShowOrders() {}, pendingOrders: [], cancelLimitOrder() {}, showTrades: true, setShowTrades() {}, allTrades: filas, ocupadas: new Set() }); const t = r.texto(); r.desmonta(); return t }
  const conf = pinta([{ ...base, id: 't1' }]), prov = pinta([{ ...base, id: 'v1-t0', provisional: true }])
  ver('control: el JOURNAL se pinta (la cabecera y la fila)', conf.includes('JOURNAL') && conf.includes('RESULT') && prov.includes('JOURNAL'), conf.slice(0, 200))
  oraculo('PL2-H6', 'la fila provisional dice «Pendiente de confirmar» y no su WIN', prov.includes(ETIQUETA) && !prov.includes('WIN'), prov.slice(0, 400))
  oraculo('PL2-H6', 'la fila confirmada sigue con su WIN y sin la etiqueta', conf.includes('WIN') && !conf.includes(ETIQUETA), conf.slice(0, 400))
}
fin()
