import { useState, useEffect, useRef } from 'react'
import { supabase } from '../lib/supabase'
import { avisa, avisaSiError } from '../lib/sim/avisos'
import { escribeFirmada } from '../lib/sim/v1/firma-sesion'
import { esDeLaSesionMontada } from '../lib/sim/sesion-montada'
import { creaPantallaConfig } from '../lib/sim/version-config'

const DEFAULT_CONFIG = {
  bullCandleBody:   '#26a69a',
  bullCandleBorder: '#26a69a',
  bullCandleWick:   '#26a69a',
  bearCandleBody:   '#ef5350',
  bearCandleBorder: '#ef5350',
  bearCandleWick:   '#ef5350',
  bgColor:          '#040a18',
  bgGradient:       false,
  bgGradientTo:     '#0a1628',
  crosshair:        true,
  grid:             false,
}

// orden 1-195 (H8) y 1-197 (PSIMM8-01): session_chart_config se guarda firmada con la sesion A LA QUE VA (sessionId), no con
// la cargada en la pagina (que va por detras al cambiar de sesion): lib/sim/v1/firma-sesion.js
export function useChartConfig({ sessionId, userId, soloLectura = () => false }) {
  const [config, setConfig] = useState(DEFAULT_CONFIG)
  const [loaded, setLoaded] = useState(false)
  // ORDEN 1-226 (r4m, PSIMM12b-03): la configuracion de ESTA pagina (lib/sim/version-config.js): revision del servidor (sim-010),
  // estado de carga (antes de cargar no se escribe: el cambio se apunta y se fusiona al cargar) y fusion por clave
  const pantallaRef = useRef(null)

  useEffect(() => {
    if (!sessionId || !userId) return
    // orden 1-199 (PSIMM9-03): una lectura de OTRA sesion que llega tarde no pisa la configuracion de esta (la pantalla se cierra)
    const p = creaPantallaConfig({ sid: sessionId, uid: userId, supabase, escribeFirmada, avisa, porDefecto: DEFAULT_CONFIG, soloLectura })
    pantallaRef.current = p
    p.carga().then(vista => {
      if (!vista || pantallaRef.current !== p) return
      setConfig(vista)
      setLoaded(true)
    })
    return () => { p.cierra(); if (pantallaRef.current === p) pantallaRef.current = null }
  }, [sessionId, userId])

  const saveConfig = async (newConfig) => {
    setConfig(newConfig)
    if (!sessionId || !userId) return
    // orden 1-233 (D-14): con una sesion del Simulador anterior la configuracion se ve, pero no se guarda (ni la de la sesion ni la
    // del usuario: la pagina de una sesion de solo lectura no escribe nada)
    if (soloLectura()) return
    if (!esDeLaSesionMontada(sessionId, 'la configuración del gráfico')) return
    const p = pantallaRef.current
    if (!p) return
    // con carga, se pide el guardado; sin carga, se apunta (y la del usuario tampoco se toca: no se sabe aun cual es la de la sesion)
    const pedido = p.guarda(newConfig)
    if (!p.cargada()) return
    if (pedido) pedido.catch(() => {})
    supabase.from('user_chart_config').upsert(
      { user_id: userId, config: newConfig, updated_at: new Date().toISOString() },
      { onConflict: 'user_id' }
    ).then(avisaSiError('la configuración del gráfico')).catch(()=>avisa('No se ha podido guardar la configuración del gráfico. Comprueba tu conexión.'))
  }

  return { config, saveConfig, loaded }
}

export function applyChartConfig(chartMap, pair, config) {
  const cr = chartMap?.current?.[pair]
  if (!cr?.chart || !cr?.series) return
  try {
    // Candle colors
    cr.series.applyOptions({
      upColor:          config.bullCandleBody,
      downColor:        config.bearCandleBody,
      borderUpColor:    config.bullCandleBorder,
      borderDownColor:  config.bearCandleBorder,
      wickUpColor:      config.bullCandleWick,
      wickDownColor:    config.bearCandleWick,
    })
    // Background
    cr.chart.applyOptions({
      layout: {
        background: config.bgGradient
          ? { type: 'gradient', topColor: config.bgColor, bottomColor: config.bgGradientTo }
          : { type: 'solid', color: config.bgColor },
        textColor: 'rgba(255,255,255,0.7)',
      },
      crosshair: {
        mode: config.crosshair ? 1 : 0,
      },
      grid: {
        vertLines: { visible: config.grid, color: 'rgba(255,255,255,0.04)' },
        horzLines: { visible: config.grid, color: 'rgba(255,255,255,0.04)' },
      },
    })
  } catch (e) {}
}

// Hoisted to module scope: defining these inside the component gave them a new
// identity on every render, so React remounted the <input type="color"> on each
// change event and Chrome closed the native picker instantly (no drag possible).

const s = {
  overlay: {
    position: 'fixed', inset: 0, zIndex: 2000,
    display: 'flex', alignItems: 'center', justifyContent: 'center',
  },
  backdrop: {
    position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.4)',
    backdropFilter: 'blur(4px)', WebkitBackdropFilter: 'blur(4px)',
  },
  panel: {
    position: 'relative', zIndex: 1,
    background: 'rgba(8,16,36,0.82)',
    border: '1px solid rgba(30,144,255,0.25)',
    borderRadius: 20,
    boxShadow: '0 20px 80px rgba(0,0,0,0.7), inset 0 1px 0 rgba(255,255,255,0.07)',
    backdropFilter: 'blur(40px)', WebkitBackdropFilter: 'blur(40px)',
    width: 380, maxHeight: '85vh', overflowY: 'auto',
    fontFamily: "'Montserrat',sans-serif",
    padding: '0 0 20px',
  },
  header: {
    padding: '18px 20px 14px',
    borderBottom: '1px solid rgba(255,255,255,0.06)',
    display: 'flex', alignItems: 'center', justifyContent: 'space-between',
  },
  title: { fontSize: 13, fontWeight: 700, color: '#fff', letterSpacing: 1 },
  closeBtn: {
    background: 'none', border: 'none', color: 'rgba(255,255,255,0.4)',
    cursor: 'pointer', fontSize: 18, lineHeight: 1, padding: 0,
  },
  section: { padding: '14px 20px 0' },
  sectionTitle: {
    fontSize: 9, fontWeight: 700, letterSpacing: 2,
    color: 'rgba(30,144,255,0.7)', textTransform: 'uppercase',
    marginBottom: 10,
  },
  row: {
    display: 'flex', alignItems: 'center', justifyContent: 'space-between',
    marginBottom: 8,
  },
  label: { fontSize: 11, color: 'rgba(255,255,255,0.6)', fontWeight: 500 },
  colorWrap: {
    display: 'flex', alignItems: 'center', gap: 6,
  },
  colorInput: {
    width: 32, height: 24, borderRadius: 6, border: '1px solid rgba(255,255,255,0.15)',
    cursor: 'pointer', padding: 2, background: 'none',
  },
  toggle: (active) => ({
    width: 36, height: 20, borderRadius: 10, cursor: 'pointer', border: 'none',
    background: active ? '#1E90FF' : 'rgba(255,255,255,0.1)',
    position: 'relative', transition: 'background 0.2s',
    flexShrink: 0,
  }),
  toggleKnob: (active) => ({
    position: 'absolute', top: 2, left: active ? 18 : 2,
    width: 16, height: 16, borderRadius: 8,
    background: '#fff', transition: 'left 0.2s',
  }),
  divider: {
    height: 1, background: 'rgba(255,255,255,0.05)',
    margin: '14px 20px 0',
  },
  saveBtn: {
    margin: '18px 20px 0',
    width: 'calc(100% - 40px)',
    padding: '10px 0',
    background: 'linear-gradient(135deg,#1E90FF,#0a5cbf)',
    border: 'none', borderRadius: 10,
    color: '#fff', fontSize: 12, fontWeight: 700,
    cursor: 'pointer', letterSpacing: 1,
  },
}

const Toggle = ({ active, onChange }) => (
  <button style={s.toggle(active)} onClick={() => onChange(!active)}>
    <div style={s.toggleKnob(active)} />
  </button>
)

const ColorRow = ({ label, value, onChange }) => (
  <div style={s.row}>
    <span style={s.label}>{label}</span>
    <div style={s.colorWrap}>
      <span style={{ fontSize: 10, color: 'rgba(255,255,255,0.3)', fontFamily: 'monospace' }}>{value}</span>
      <input type="color" value={value} onChange={e => onChange(e.target.value)} style={s.colorInput} />
    </div>
  </div>
)

export default function ChartConfigPanel({ open, onClose, config, onSave }) {
  const [local, setLocal] = useState(config)
  const panelRef = useRef(null)

  useEffect(() => { setLocal(config) }, [config])

  useEffect(() => {
    if (!open) return
    const handleKey = (e) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', handleKey)
    return () => window.removeEventListener('keydown', handleKey)
  }, [open, onClose])

  if (!open) return null

  const set = (key, val) => setLocal(p => ({ ...p, [key]: val }))




  return (
    <div style={s.overlay}>
      <div style={s.backdrop} onClick={onClose} />
      <div style={s.panel} ref={panelRef}>
        <div style={s.header}>
          <span style={s.title}>⚙ CONFIGURACIÓN DEL GRÁFICO</span>
          <button style={s.closeBtn} onClick={onClose}>×</button>
        </div>

        {/* VELAS ALCISTAS */}
        <div style={s.section}>
          <div style={s.sectionTitle}>Velas Alcistas</div>
          <ColorRow label="Cuerpo" value={local.bullCandleBody} onChange={v => set('bullCandleBody', v)} />
          <ColorRow label="Borde" value={local.bullCandleBorder} onChange={v => set('bullCandleBorder', v)} />
          <ColorRow label="Mecha" value={local.bullCandleWick} onChange={v => set('bullCandleWick', v)} />
        </div>

        <div style={s.divider} />

        {/* VELAS BAJISTAS */}
        <div style={s.section}>
          <div style={s.sectionTitle}>Velas Bajistas</div>
          <ColorRow label="Cuerpo" value={local.bearCandleBody} onChange={v => set('bearCandleBody', v)} />
          <ColorRow label="Borde" value={local.bearCandleBorder} onChange={v => set('bearCandleBorder', v)} />
          <ColorRow label="Mecha" value={local.bearCandleWick} onChange={v => set('bearCandleWick', v)} />
        </div>

        <div style={s.divider} />

        {/* FONDO */}
        <div style={s.section}>
          <div style={s.sectionTitle}>Fondo</div>
          <ColorRow label="Color base" value={local.bgColor} onChange={v => set('bgColor', v)} />
          <div style={s.row}>
            <span style={s.label}>Gradiente</span>
            <Toggle active={local.bgGradient} onChange={v => set('bgGradient', v)} />
          </div>
          {local.bgGradient && (
            <ColorRow label="Color gradiente" value={local.bgGradientTo} onChange={v => set('bgGradientTo', v)} />
          )}
        </div>

        <div style={s.divider} />

        {/* OPCIONES */}
        <div style={s.section}>
          <div style={s.sectionTitle}>Opciones</div>
          <div style={s.row}>
            <span style={s.label}>Crosshair (cursor)</span>
            <Toggle active={local.crosshair} onChange={v => set('crosshair', v)} />
          </div>
          <div style={s.row}>
            <span style={s.label}>Cuadrícula</span>
            <Toggle active={local.grid} onChange={v => set('grid', v)} />
          </div>
        </div>

        <button style={s.saveBtn} onClick={() => { onSave(local); onClose() }}>
          GUARDAR CONFIGURACIÓN
        </button>
      </div>
    </div>
  )
}
