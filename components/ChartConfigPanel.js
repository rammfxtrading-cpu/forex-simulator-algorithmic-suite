import { useState, useEffect, useRef } from 'react'
import { supabase } from '../lib/supabase'
import { avisa, avisaSiError } from '../lib/sim/avisos'
import { escribeFirmada } from '../lib/sim/v1/firma-sesion'
import { esDeLaSesionMontada } from '../lib/sim/sesion-montada'
import { lecturaConfig, versionConfig, confirmaConfig, ausenteConfig, fusionaConfig, pideGuardadoConfig } from '../lib/sim/version-config'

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
export function useChartConfig({ sessionId, userId }) {
  const [config, setConfig] = useState(DEFAULT_CONFIG)
  const [loaded, setLoaded] = useState(false)
  // orden 1-204 (r4l): la configuracion de la sesion de la que parte esta pagina (la cargada o la ultima pedida): base del guardado
  const baseRef = useRef(undefined)

  useEffect(() => {
    if (!sessionId || !userId) return
    // orden 1-199 (PSIMM9-03): una lectura de OTRA sesion que llega tarde no pisa la configuracion de esta
    let vigente = true
    const load = async () => {
      // Try session config first
      const { data: sc } = await supabase
        .from('session_chart_config')
        .select('config,updated_at')
        .eq('session_id', sessionId)
        .maybeSingle()
      if (!vigente) return
      // orden 1-204 (r4l): si ya se conoce una version mas nueva (una escritura confirmada despues de pedir esta lectura), vale esa
      const cfgSesion = lecturaConfig(sessionId, sc)
      baseRef.current = cfgSesion ?? undefined
      if (cfgSesion && Object.keys(cfgSesion).length > 0) {
        setConfig({ ...DEFAULT_CONFIG, ...cfgSesion })
        setLoaded(true)
        return
      }
      // Fallback to user global config
      const { data: uc } = await supabase
        .from('user_chart_config')
        .select('config')
        .eq('user_id', userId)
        .maybeSingle()
      if (!vigente) return
      if (uc?.config && Object.keys(uc.config).length > 0) {
        setConfig({ ...DEFAULT_CONFIG, ...uc.config })
      }
      setLoaded(true)
    }
    load()
    return () => { vigente = false }
  }, [sessionId, userId])

  const saveConfig = async (newConfig) => {
    setConfig(newConfig)
    if (!sessionId || !userId) return
    if (!esDeLaSesionMontada(sessionId, 'la configuración del gráfico')) return
    // orden 1-204 (r4l): con concurrencia optimista (lib/sim/version-config.js): cada escritura lleva el updated_at que espera; si
    // la base ya tiene otro, se relee, se fusiona por clave y se reintenta; nunca se pisa algo mas nuevo
    const base = baseRef.current; baseRef.current = newConfig
    pideGuardadoConfig(sessionId, newConfig, (cfg, b) => escribeConfigSesion(sessionId, userId, cfg, b), base)
    supabase.from('user_chart_config').upsert(
      { user_id: userId, config: newConfig, updated_at: new Date().toISOString() },
      { onConflict: 'user_id' }
    ).then(avisaSiError('la configuración del gráfico')).catch(()=>avisa('No se ha podido guardar la configuración del gráfico. Comprueba tu conexión.'))
  }

  return { config, saveConfig, loaded }
}

async function escribeConfigSesion(sid, uid, cfgLocal, base) {
  const falla = () => { avisa('No se ha podido guardar la configuración del gráfico. Comprueba tu conexión.'); return false }
  const lee = () => supabase.from('session_chart_config').select('config,updated_at').eq('session_id', sid).maybeSingle()
  try {
    // lo que la pagina cambio respecto de SU base, sobre la version conocida (lo que otra pestaña guardo no se pisa)
    const v0 = versionConfig(sid)
    let cfg = base !== undefined && v0?.existe && JSON.stringify(v0.config) !== JSON.stringify(base) ? fusionaConfig(base, cfgLocal, v0.config) : cfgLocal
    for (let intento = 0; intento < 8; intento++) {
      const v = versionConfig(sid), ahora = new Date().toISOString()
      if (!v) {
        const { data: fila, error } = await lee()
        if (error) return falla()
        if (fila) { cfg = fusionaConfig(null, cfg, fila.config); confirmaConfig(sid, fila.config, fila.updated_at) } else ausenteConfig(sid)
        continue
      }
      if (v.existe) {   // la fila existe: UPDATE con el updated_at esperado (o is null si la fila no lo tiene)
        const r = await escribeFirmada(sid, () => { const q = supabase.from('session_chart_config')
          .update({ user_id: uid, config: cfg, updated_at: ahora }).eq('session_id', sid)
          return (v.updated_at ? q.eq('updated_at', v.updated_at) : q.is('updated_at', null)).select('session_id,updated_at') })
        if (r?.error) return falla()
        if (r?.data?.length) { confirmaConfig(sid, cfg, r.data[0].updated_at ?? ahora); return true }
      } else {
        const r = await escribeFirmada(sid, () => supabase.from('session_chart_config')
          .insert({ session_id: sid, user_id: uid, config: cfg, updated_at: ahora }).select('session_id,updated_at'))
        if (!r?.error) { const f = Array.isArray(r.data) ? r.data[0] : r.data; confirmaConfig(sid, cfg, f?.updated_at ?? ahora); return true }
        if (r.error.code !== '23505') return falla()
      }
      const { data: fila, error } = await lee()
      if (error) return falla()
      if (!fila) { ausenteConfig(sid); continue }
      cfg = fusionaConfig(v.config, cfg, fila.config)
      confirmaConfig(sid, fila.config, fila.updated_at)
    }
    return falla()
  } catch { return falla() }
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
