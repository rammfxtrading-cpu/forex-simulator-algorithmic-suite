import dynamic from 'next/dynamic'
const OrderModal = dynamic(() => import('./OrderModal'), { ssr: false })
/**
 * pages/session/[id].js
 * Forex Simulator — Algorithmic Suite — R.A.M.M.FX TRADING™
 * Diseño unificado con Dashboard — red animada + cristal
 */

import { useEffect, useRef, useState, useCallback } from 'react'
import { useRouter } from 'next/router'
import { supabase } from '../lib/supabase'
import { clearCurrentTime, getSeriesData, getRealLen } from '../lib/sessionData'
import { parConOperaciones } from '../lib/sim/quitarPar'
import { initVisibleRange, scrollToTail, markUserScrollIfReal } from '../lib/chartViewport'
import { isJpy, pipMult, calcPnl } from '../lib/trading/pricing'
import { nextSessionOpen } from '../lib/killzonesDomain'
import DrawingToolbarV2, { DrawingConfigPill, DrawingContextMenu, GroupActionBar } from './DrawingToolbarV2'
import LongShortModal from './LongShortModal'
import { useDrawingTools } from './useDrawingTools'
import ChartConfigPanel, { useChartConfig, applyChartConfig } from './ChartConfigPanel'
import RulerOverlay from './RulerOverlay'
import SelectionBoxOverlay from './SelectionBoxOverlay'
import KillzonesOverlay from './KillzonesOverlay'
import useCustomDrawings, { DRAWING_TYPES } from './useCustomDrawings'
import CustomDrawingsOverlay from './CustomDrawingsOverlay'
import { fromScreenCoords, toScreenCoords } from '../lib/chartCoords'
import { useAuth } from '../lib/useAuth'
import NoAccess from './NoAccess'
import ErrorCarga from './ErrorCarga'
import AvisoCobertura from './AvisoCobertura'
import { porColumnas } from '../lib/paginado'
import { tradesDeSesion } from '../lib/tradesEstables'
import ChallengePassedPhaseModal from './ChallengePassedPhaseModal'
import ChallengePassedAllModal from './ChallengePassedAllModal'
import ChallengeFailedModal from './ChallengeFailedModal'
import { TF_LIST, SPEED_OPTS, ALL_PAIRS, normPair, chartOpts, fmtPx, fmtPnl, pnlColor, fmtTs, computePhantomsNeeded } from '../lib/sessionUi'
import TfInputModal from './TfInputModal'
import { s, css } from './sessionStyles'
import Spin from './Spin'
import AntimatterLoader from './AntimatterLoader'
import AvisoServicio from './AvisoServicio'
import { useServicio } from '../lib/sim/servicio'
import { fijaSaldoConfirmado } from '../lib/sim/cierre'
import { alTick } from '../lib/sim/vela'
import { useCola } from '../lib/sim/cola'
import { saltaA, creaFrontera, pasoConFrontera, antesDeReanudar } from '../lib/sim/salto'
import { avisa, avisaSiError } from '../lib/sim/avisos'
import { esLegado, ETIQUETA_LEGADO, paraSiLegado } from '../lib/sim/legado'
import { v0CerradaParaV1, TEXTO_SESION_V1_CERRADA } from '../lib/sim/v1/bandera'
import { anotaSesion, sesionDe, resuelveSesion, escribeFirmada } from '../lib/sim/v1/firma-sesion'
import { fijaSesionMontada, esDeLaSesionMontada } from '../lib/sim/sesion-montada'
import { creaPantallaDibujos } from '../lib/sim/cola-dibujos'
import { eligeMarco, marcaMarco, marcoAlCargar, apuntaPublicado, marcoDelPar as marcoDelParSesion, aseguraMarco } from '../lib/sim/marco-sesion'
import { COLUMNAS_SESION } from '../lib/sim/columnas'
import CloseModal from './CloseModal'
import PositionOverlay from './PositionOverlay'
import SessionTopBar from './SessionTopBar'
import ReplayPill from './ReplayPill'
import SessionBottomBar from './SessionBottomBar'
import SessionPanels from './SessionPanels'
import useChallengeFlow from './useChallengeFlow'
import usePairData from './usePairData'
import useTradingActions from './useTradingActions'
import useSesionV1 from './useSesionV1'
import { comandoAbrir, comandoTirador } from '../lib/sim/v1/ordenes'
import { loteDelPlay } from '../lib/sim/v1/avance'
import Estrellas from './Estrellas'

// Segundos por barra de cada timeframe. Usado por el cálculo de phantoms y por
// el offset temporal de Cmd+D (duplicar dibujo). Const única de módulo: no
// duplicar este mapa en otros sitios.
const TF_SECS = {M1:60, M3:180, M5:300, M15:900, M30:1800, H1:3600, H4:14400, D1:86400}

export default function SessionPage({ idDeLaPagina }){
  const router=useRouter()
  // ORDEN 1-199: el id de ESTA pagina, fijo (pages/session/[id].js la monta con key=id); router.query solo si no llega
  const id=idDeLaPagina??router.query.id
  // orden 1-204 (PSIMM11-02): la generacion de ESTE montaje y como leer su marco (el progreso de una pagina vieja de esta sesion
  // lo usa, lib/sim/sesion-montada.js)
  const generacionRef=useRef(null); if(!generacionRef.current) generacionRef.current={}
  // orden 1-226 (r4m, PSIMM12b-02): ya no se publica «como leer su marco» (devolvia un H1 provisional antes de cargar): el progreso
  // ya no escribe el marco
  useEffect(()=>{ fijaSesionMontada(id,{gen:generacionRef.current}) },[id])

  // Auth + check de acceso al Simulador
  const { user: authUser, profile, loading: authLoading, hasAccess, error: authError } = useAuth('simulador_activo')

  const bgCanvasRef   = useRef(null)
  const pairState     = useRef({})
  const chartMap      = useRef({})
  if(typeof window!=="undefined") window.__chartMap=chartMap
  const sessionRef    = useRef(null)
  const userIdRef     = useRef(null)
  const speedRef      = useRef(1)
  const activePairRef = useRef(null)
  const mountPairRef  = useRef(null)
  const pairTfRef     = useRef({})

  const [session,     setSession]     = useState(null)
  const [loading,     setLoading]     = useState(true)
  const [activePairs, setActivePairs] = useState([])
  const [activePair,  setActivePair]  = useState(null)
  const [addingPair,  setAddingPair]  = useState(false)
  const [gotoOpen,    setGotoOpen]    = useState(false)
  const [gotoMiss,    setGotoMiss]    = useState(false)
  const [gotoDir,     setGotoDir]     = useState('up')
  const [pairTf,      setPairTf]      = useState({})
  const [isPlaying,   setIsPlaying]   = useState(false)
  const [speed,       setSpeed]       = useState(1)
  const [progress,    setProgress]    = useState(0)
  const [currentTime, setCurrentTime] = useState(null)
  const [currentPrice,setCurrentPrice]= useState(null)
  const [dataReady,   setDataReady]   = useState(false)
  const [errorSesion, setErrorSesion] = useState('')   // C04: la sesion no existe o no se pudo leer
  const everReadyRef = useRef(false) // mini-corte H: true tras el primer dataReady; decide orbe vs mini-overlay
  const [balance,     setBalance]     = useState(10000)
  const [lots,        setLots]        = useState(0.01)
  const [slPips,      setSlPips]      = useState(20)
  const [rr,          setRr]          = useState(2)
  const [showPos,     setShowPos]     = useState(false)
  const [showTrades,  setShowTrades]  = useState(false)
  const [showOrders,  setShowOrders]  = useState(false)
  const [lastTrade,   setLastTrade]   = useState(null)
  const [tick,        setTick]        = useState(0)
  // Pending order preview (before confirm)
  const [preview,     setPreview]     = useState(null)  // {pair,side,entry,sl,tp,lots,slPips,tpPips}
  const [ctxMenu,     setCtxMenu]     = useState(null)  // {x,y,price,pair}
  const [pillPos,     setPillPos]     = useState({x:null,y:null})  // draggable pill
  const pillDragRef   = useRef(null)
  const [closeModal,  setCloseModal]  = useState(null)  // {posId,pair,pos}
  const draggingRef      = useRef(null)  // {posId,pair,type:'sl'|'tp',pos}
  const closePositionRef    = useRef(null)
  const checkSLTPRef        = useRef(null)
  const checkLimitOrdersRef = useRef(null)
  const checkChallengeBreachRef = useRef(null)
  const balanceRef          = useRef(10000)
  const v1Ref               = useRef(null)  // pieza 6: la pantalla v1 (components/useSesionV1.js) o null
  // Etapa 1 (diseño sim-004, d2, o.5–o.7): sesion legado = solo lectura; estado
  // del servicio leido al montar y cada 30 s
  const soloLecturaRef      = useRef(false)
  const servicio            = useServicio()
  const cola                = useCola(id)   // ronda 2 (E1-02): posiciones con un cierre en curso → su ✕, deshabilitado
  // Order modal
  const [orderModal,  setOrderModal]  = useState(null)  // {side,entry,pair,isLimit}
  const [activeTool,    setActiveTool]    = useState('cursor')
  const activeToolRef = useRef('cursor')
  const [drawingCount,  setDrawingCount]  = useState(0)
  const [groupSel, setGroupSel] = useState(null) // { box:{x1,y1,x2,y2}, count, ids } | null
  const groupSelRef = useRef(null) // s76: espejo de groupSel para leer ids fiables en deleteSelectedGroup
  const [selectedTool,  setSelectedTool]  = useState(null)
  const [selectedToolCfg, setSelectedToolCfg] = useState(null)
  // Deriva el cfg de la pill desde las options REALES de un dibujo de LÍNEA.
  // Solo líneas (line.*); otros tipos devuelven null y la pill cae a toolConfigs.
  const LINE_TYPES = ['TrendLine','HorizontalRay','Path']
  const deriveLineCfg = (toolType, options) => {
    try{
      if(toolType === 'Rectangle'){
        const rc = options?.rectangle || {}
        const bd = rc.border || {}
        const bg = rc.background || {}
        return {
          color: bd.color ?? '#787878',
          width: bd.width ?? 1,
          style: bd.style ?? 0,
          fillColor: bg.color ?? 'rgba(41,98,255,0.15)',
          label: options?.text?.value ?? '',
        }
      }
      if(!LINE_TYPES.includes(toolType)) return null
      const ln = options?.line || {}
      return {
        color: ln.color ?? '#ffffff',
        width: ln.width ?? 1,
        style: ln.style ?? 0,
        label: options?.text?.value ?? '',
      }
    }catch{ return null }
  }
  const [templates,     setTemplates]     = useState([])
  const [drawingTfMap,  setDrawingTfMap]  = useState({}) // {toolId: string[]}
  const drawingTfMapRef = useRef({})
  const sceneMirrorRef = useRef({})  // Fase C: { id: [{timestamp, price}, ...] } — foto del último estado estable, para detectar move/reshape
  const [drawingCtxMenu, setDrawingCtxMenu] = useState(null)  // {x,y}
  const [longShortModal, setLongShortModal] = useState(null)  // {toolId, tool}
  const [activeToolKey,  setActiveToolKey]  = useState(null)
  const selectedToolRef  = useRef(null)
  const activeToolKeyRef = useRef(null)
  const [chartConfigOpen, setChartConfigOpen] = useState(false)
  const [rulerActive, setRulerActive] = useState(false)
  const [tfKey, setTfKey] = useState(0)
  /**
   * chartTick — contrato formal de invalidación de cache derivado del dataset.
   *
   * Señal monotónica (entero que solo crece con setChartTick(t => t+1))
   * que un overlay con cache derivado del dataset DEBE incluir como dep
   * de su useEffect de cache.
   *
   * Productores en este archivo:
   *   - L~891 (dentro de subscribeVisibleLogicalRangeChange): cambio
   *     de visible logical range (zoom/pan/scroll del usuario).
   *   - L~1221 (dentro de scrollToTailAndNotify, helper R6 post-5c):
   *     cambio de TF que reemplaza el dataset vía applyForcedSetData.
   *
   * Consumidores objetivo:
   *   - KillzonesOverlay (sub-fase 5d.2)
   *   - RulerOverlay (sub-fase 5d.3)
   *   - CustomDrawingsOverlay (sub-fase 5d.5, sesión 22)
   *   - PositionOverlay (sub-fase 5d.6, sesión 22)
   *
   * Distinto de `tick` (L207), que es señal de propósito general bumpeada
   * por trades, balance, order modal — NO refleja cambios de dataset.
   *
   * Contrato introducido en sub-fase 5d.1.
   */
  const [chartTick, setChartTick] = useState(0)
  const [hoverCandle, setHoverCandle] = useState(null) // {o,h,l,c,t}
  const [textInput, setTextInput] = useState(null) // {x,y,onConfirm}
  const [tfInput, setTfInput] = useState('')  // TF keyboard modal
  const [selectedDrawing, setSelectedDrawing] = useState(null) // {id, x, y}
  const selectedDrawingRef = useRef(null)

  // Challenge: estado, lockout, breach y handlers de modales viven en useChallengeFlow
  // (Fase 7, Corte D). API devuelta con los mismos nombres: ningún call-site cambia.
  // ORDEN 1-229 (r4n, contrato del marco v0 R8): la barrera del paso de fase guarda antes el marco (aseguraMarco, mas abajo)
  const aseguraMarcoRef = useRef(null)
  const {
    challengeStatus, challengeLocked, challengeModal, setChallengeModal,
    challengeAdvancing, refreshChallengeStatus, checkChallengeBreach,
    handleChallengePass, handleChallengeFail, handleCtaRealChallenge,
    handleGoToDashboard, handleGoToNewChallenge,
  } = useChallengeFlow({ id, router, session, setSession, sessionRef, currentTime, pairState, balanceRef, closePositionRef, setIsPlaying, v1Ref, aseguraMarcoRef })
  // Pieza 6 (orden 1-125): con NEXT_PUBLIC_SIM_V1_PANTALLA=encendido y una sesion v1, v1Ref es la pantalla v1 (comandos y
  // estado confirmado del servidor); si no, null y la pagina es la de hoy
  const refrescaRetoRef=useRef(null); refrescaRetoRef.current=refreshChallengeStatus
  useSesionV1({ id, session, pairState, balanceRef, setBalance, setTick, v1Ref, refrescaRetoRef, chartMap, activePairRef })
  // orden 1-136 (la regla de la 1-135): con la bandera v1, pulsar Buy o Sell pausa el Play YA (no al confirmar) y el modal
  // enseña el ask (Buy) o el bid (Sell) confirmados, el precio al que de verdad se abre. Sin la bandera, como hoy
  // orden 1-137 (1-136 (2)): las limit del menu y del dibujo tambien pausan al ABRIR su modal; su precio es el suyo (el del
  // menu o el del dibujo), no el ask/bid
  const abreOrden=async m=>{ if(v1Ref.current&&m){ const pv=v1Ref.current,pr=v1Ref.current.preparaOrden(m.side,m.pair),p=await pr; setIsPlaying(false); if(pv.bloqueada?.(pr)) return; setOrderModal(m.isLimit?m:{...m,entry:p??m.entry}); return } setOrderModal(m) }
  const v1AvanceRef=useRef(null)
  const avanceV1=()=>{
    const p=v1Ref.current; if(!p) return null
    if(v1AvanceRef.current?.de!==p){
      // el ritmo del Play: speed velas por segundo, como el motor de hoy (una espera cada ~16 ms de velas)
      let acc=0
      const espera=()=>{ acc+=1000/Math.max(1,speedRef.current||1); if(acc<16) return; const ms=acc; acc=0; return new Promise(r=>setTimeout(r,ms)) }
      v1AvanceRef.current={de:p,av:p.avance({engine:()=>pairState.current[activePairRef.current]?.engine,espera,par:()=>activePairRef.current})}
    }
    return v1AvanceRef.current.av
  }

  useEffect(()=>{selectedDrawingRef.current=selectedDrawing},[selectedDrawing])
  const textPillDragRef = useRef(null)
  const onTextPillMouseDown = (e) => {
    if(e.target.tagName==='BUTTON'||e.target.closest('button')||e.target.tagName==='INPUT') return
    const r = e.currentTarget.getBoundingClientRect()
    textPillDragRef.current = {ox: e.clientX - r.left, oy: e.clientY - r.top}
    const mv = (ev) => setSelectedDrawing(prev => prev ? {...prev, x: ev.clientX - textPillDragRef.current.ox, y: ev.clientY - textPillDragRef.current.oy} : prev)
    const up = () => { textPillDragRef.current=null; window.removeEventListener('mousemove',mv); window.removeEventListener('mouseup',up) }
    window.addEventListener('mousemove',mv); window.addEventListener('mouseup',up); e.preventDefault()
  }
  const { drawings, drawingsRef, addDrawing, updateDrawing, removeDrawing, removeAll: removeAllCustom, toJSON: customDrawingsToJSON, fromJSON: customDrawingsFromJSON } = useCustomDrawings()

  // Ref de handlers de dibujo (fix s68): el plugin se suscribe UNA vez (initPlugin) y
  // los wrappers leen este ref para invocar siempre el closure mas reciente.
  const drawingHandlersRef = useRef({})
  const { pluginRef, pluginReady, toolConfigs, updateToolConfig, applyToTool, setToolVisible, addTool, selectTool, removeSelected, removeToolById, removeAll, deselectAll, exportTools, importTools, onAfterEdit, offAfterEdit, onDoubleClick, offDoubleClick, getSelected } = useDrawingTools({
    chartMap,
    activePair,
    dataReady,
    userId: userIdRef.current,
    handlersRef: drawingHandlersRef,
  })

  // ── Undo/redo (paso 2): historial por par, en memoria ──────────────────────
  // { [pairKey]: { undo: [], redo: [] } }. Entradas vendor:
  //   { sys:'vendor', op:'create', id, snapshot:null }  (snapshot se rellena al deshacer)
  //   { sys:'vendor', op:'delete', id, snapshot:{toolType,points,options} }
  const historyRef = useRef({})
  const histFor = (pair) => { if(!historyRef.current[pair]) historyRef.current[pair] = { undo: [], redo: [] }; return historyRef.current[pair] }
  // Nueva acción invalida el rehacer del par.
  const pushHistory = (entry) => { const h = histFor(activePairRef.current); h.undo.push(entry); h.redo = [] }
  // Borra TODA la multi-selección por recuadro (vendor) como un solo paso de historial.
  // Devuelve true si había grupo (>1) y lo borró; false si no había grupo (deja que el
  // llamador maneje el borrado individual). Reutilizada por teclado y por la barra de grupo.
  const deleteSelectedGroup = () => {
    // s76 fix: borrar por la lista de IDs capturada en groupSel (fiable en el momento
    // del recuadro). El flag isSelected del plugin puede perderse tras el re-import del
    // save (es aditivo y recrea los tools sin selección), por eso NO dependemos de
    // getSelectedLineTools() aquí. Fallback al plugin si groupSel no tiene ids.
    let _ids = (groupSelRef.current && Array.isArray(groupSelRef.current.ids)) ? groupSelRef.current.ids.slice() : null
    if(!_ids){
      try{ _ids = JSON.parse(pluginRef.current?.getSelectedLineTools() || '[]').map(t=>t.id) }catch{ _ids = [] }
    }
    if(_ids.length > 1){
      const _gid = 'del-'+Date.now()
      for(const _id of _ids){
        try{ const full = JSON.parse(pluginRef.current?.getLineToolByID(_id))?.[0]
          if(full) pushHistory({ sys:'vendor', op:'delete', id:_id, groupId:_gid, snapshot:{ toolType:full.toolType, points:full.points, options:full.options } })
        }catch{}
      }
      // Borrado explícito por ID (no por selección del plugin).
      // removeLineToolsById espera un array de strings directamente.
      // Se difiere al siguiente tick: si el borrado se hace en el mismo tick que
      // el mouseup del drag, el plugin aún tiene _draggedTool apuntando a un tool
      // que destruimos y lanza "Series not attached". Un tick después, el manager
      // ya terminó su mouseup y limpió su estado de drag.
      const _toDelete = _ids.slice()
      setSelectedTool(null)
      setSelectedToolCfg(null)
      setGroupSel(null)
      setTimeout(()=>{
        try{ pluginRef.current?.removeLineToolsById(_toDelete) }catch{}
        try{ drawingHandlersRef.current.alQuitar?.(_toDelete) }catch{}
        if(saveDrawingsRef.current) saveDrawingsRef.current()
      }, 0)
      return true
    }
    return false
  }
  // Aplica la INVERSA de la última acción del par activo. try/catch defensivo:
  // un throw no puede romper el teclado global.
  const doUndo = () => {
    try{
      const h = histFor(activePairRef.current); const e = h.undo.pop(); if(!e) return
      setGroupSel(null)
      // Borrado múltiple: si este entry pertenece a un grupo, tras procesarlo
      // seguiremos deshaciendo los hermanos del mismo groupId en este mismo tic
      // (un solo ⌘Z revierte todo el grupo, como TradingView). Marcamos aquí y
      // ejecutamos el bucle al final de la función.
      const _grp = e.groupId || null
      if(e.sys==='vendor'){
        if(e.op==='create'){
          // Inversa de crear = borrar. Captura el snapshot AHORA para poder rehacer.
          try{ const t = JSON.parse(pluginRef.current?.getLineToolByID(e.id))?.[0]; if(t) e.snapshot = { toolType:t.toolType, points:t.points, options:t.options } }catch{}
          removeToolById(e.id)
          if(selectedToolRef.current?.id===e.id) setSelectedTool(null)
        } else if(e.op==='delete'){
          // Inversa de borrar = recrear con su id original.
          if(e.snapshot) pluginRef.current?.createOrUpdateLineTool(e.snapshot.toolType, e.snapshot.points, e.snapshot.options, e.id)
        } else if(e.op==='update'){
          // Inversa de editar estilo = reaplicar el estado anterior.
          try{ if(e.before) pluginRef.current?.createOrUpdateLineTool(e.before.toolType, e.before.points, e.before.options, e.id) }catch{}
        }
      } else if(e.sys==='custom'){
        if(e.op==='create'){
          // Inversa de crear = borrar. Captura snapshot AHORA para poder rehacer.
          const d = drawingsRef.current.find(d=>d.id===e.id); if(d) e.snapshot = { type:d.type, points:d.points, metadata:d.metadata }
          removeDrawing(e.id)
          if(selectedDrawingRef.current?.id===e.id) setSelectedDrawing(null)
        } else if(e.op==='delete'){
          // Inversa de borrar = recrear con su id original.
          if(e.snapshot) addDrawing(e.snapshot.type, e.snapshot.points, e.snapshot.metadata, e.id)
        }
      } else if(e.sys==='clearAll'){
        // Inversa de "borrar todo" = restaurar la escena entera capturada en el snapshot.
        // El fork NO limpia antes de importar (es aditivo), así que borramos primero y luego reimportamos.
        try{ pluginRef.current?.removeAllLineTools() }catch{}
        try{ if(e.snapshot?.v) pluginRef.current?.importLineTools(e.snapshot.v) }catch{}
        try{ if(e.snapshot?.c) customDrawingsFromJSON(e.snapshot.c) }catch{}
        try{ if(e.snapshot?.tf){ drawingTfMapRef.current = {...e.snapshot.tf}; setDrawingTfMap({...e.snapshot.tf}) } }catch{}
        // Contador real (acumulador-flag): nº de tools vendor + custom restaurados.
        try{ const _vn=JSON.parse(pluginRef.current?.exportLineTools()||'[]').length; setDrawingCount(_vn + drawingsRef.current.length) }catch{}
      }
      h.redo.push(e)
      // Si era de un grupo, deshacemos los hermanos restantes (mismo groupId)
      // de forma recursiva inmediata, para que cuenten como un solo paso.
      if(_grp){
        while(h.undo.length && h.undo[h.undo.length-1]?.groupId===_grp){
          doUndo()
        }
      }
      setTimeout(()=>{ if(saveDrawingsRef.current) saveDrawingsRef.current() }, 100)
    }catch{}
  }
  // Re-aplica la acción ORIGINAL deshecha del par activo.
  const doRedo = () => {
    try{
      const h = histFor(activePairRef.current); const e = h.redo.pop(); if(!e) return
      setGroupSel(null)
      const _grp = e.groupId || null
      if(e.sys==='vendor'){
        if(e.op==='create'){
          // Re-crear desde el snapshot que doUndo dejó relleno.
          if(e.snapshot) pluginRef.current?.createOrUpdateLineTool(e.snapshot.toolType, e.snapshot.points, e.snapshot.options, e.id)
        } else if(e.op==='delete'){
          removeToolById(e.id)
          if(selectedToolRef.current?.id===e.id) setSelectedTool(null)
        } else if(e.op==='update'){
          // Re-aplica el estilo nuevo.
          try{ if(e.after) pluginRef.current?.createOrUpdateLineTool(e.after.toolType, e.after.points, e.after.options, e.id) }catch{}
        }
      } else if(e.sys==='custom'){
        if(e.op==='create'){
          // Re-crear desde el snapshot que doUndo dejó relleno.
          if(e.snapshot) addDrawing(e.snapshot.type, e.snapshot.points, e.snapshot.metadata, e.id)
        } else if(e.op==='delete'){
          removeDrawing(e.id)
          if(selectedDrawingRef.current?.id===e.id) setSelectedDrawing(null)
        }
      } else if(e.sys==='clearAll'){
        // Re-hacer "borrar todo" = volver a vaciar vendor + custom y resetear contador/tfMap.
        try{ pluginRef.current?.removeAllLineTools() }catch{}
        try{ removeAllCustom() }catch{}
        try{ drawingTfMapRef.current = {}; setDrawingTfMap({}) }catch{}
        setSelectedTool(null); setSelectedDrawing(null)
        setDrawingCount(0)
      }
      h.undo.push(e)
      if(_grp){
        while(h.redo.length && h.redo[h.redo.length-1]?.groupId===_grp){
          doRedo()
        }
      }
      setTimeout(()=>{ if(saveDrawingsRef.current) saveDrawingsRef.current() }, 100)
    }catch{}
  }


  // orden 1-132: el id de la ruta, no el final de la URL del navegador. Durante un router.push la URL ya es /dashboard
  // mientras esta pagina aun se repinta: se pedia session_chart_config con session_id=dashboard (400, no es un uuid)
  const sessionId = typeof id === 'string' ? id : null
  const { config: chartConfig, saveConfig: saveChartConfig, loaded: chartConfigLoaded } = useChartConfig({
    sessionId,
    userId: userIdRef.current,
    soloLectura: () => soloLecturaRef.current,
  })

  // Apply config whenever chart is ready or config loads
  useEffect(() => {
    if (!chartConfigLoaded || !activePair) return
    applyChartConfig(chartMap, activePair, chartConfig)
  }, [chartConfigLoaded, chartConfig, activePair])
  // ORDEN 1-329 (FR-04): la configuracion ya cargada, para el grafico que se monta DESPUES (el montaje espera al import de
  // lightweight-charts): antes, si la configuracion llegaba primero, el efecto de arriba no encontraba grafico y las velas se
  // quedaban en el azul y blanco del montaje hasta el siguiente cambio
  const chartConfigRef=useRef(null)
  chartConfigRef.current=chartConfigLoaded?chartConfig:null


  // Save session drawings to Supabase
  const saveDrawingsRef = useRef(null)
  // ORDEN 1-226 (r4m, PSIMM12b-01/03/04): LA PANTALLA DE DIBUJOS de esta pagina (lib/sim/cola-dibujos.js): la revision del
  // servidor (sim-010), el estado de carga por par (nada escribe una escena sin cargar: ni los guardados, ni la salida, ni el
  // cambio de par) y la fusion a tres vias. Aqui solo se le dice como leer y como pintar la pantalla de cada par: los dibujos del
  // plugin son del grafico de ESE par; los propios (texto, regla) y la visibilidad por marco son de la pagina
  const pantallaDibujosRef = useRef(null)
  const pantallaDibujos = () => {
    if (!pantallaDibujosRef.current) pantallaDibujosRef.current = creaPantallaDibujos({
      sid: id, uid: () => userIdRef.current, supabase, escribeFirmada, sesionDe, avisa,
      // orden 1-233 (D-14): con una sesion del Simulador anterior no se escribe ninguna escena (tampoco al dejar el par o salir)
      soloLectura: () => soloLecturaRef.current,
      vista: (pair) => {
        const cr = chartMap.current[parDeGrafico(pair)]
        if (!cr || cr.dispuesto) return null   // sin grafico (quitado, destruido o aun no creado) no se sabe que hay: nada
        // REV-R1 (revisor interno, 1-226): los dibujos propios y la visibilidad son de la PAGINA (del par que se ve): de otro par no
        // se sabe que enseñaria, asi que de un par que no es el activo no hay vista (no se guarda nada suyo)
        if (normPair(activePairRef.current) !== pair) return null
        // sin el plugin de ese par (aun no creado) tampoco se sabe que dibujos tiene
        if (!cr.plugin) return null
        let v = '[]'
        try { v = cr.plugin.exportLineTools() || '[]' } catch { return null }
        return { v, c: customDrawingsToJSON() || '[]', tfMap: drawingTfMapRef.current || {} }
      },
      aplica: (pair, escena, { plugin }) => {
        const cr = chartMap.current[parDeGrafico(pair)]
        if (plugin && escena.v && escena.v !== '[]') { try { cr?.plugin?.importLineTools(escena.v) } catch (e) { console.error(e) } }
        try { customDrawingsFromJSON(escena.c || '[]') } catch {}
        const tf = escena.tfMap || {}
        drawingTfMapRef.current = tf; setDrawingTfMap(tf)
        try {
          const sc0 = JSON.parse(cr?.plugin?.exportLineTools() || '[]'), m0 = {}
          for (const tool of sc0) m0[tool.id] = JSON.parse(JSON.stringify(tool.points))
          sceneMirrorRef.current = m0
        } catch {}
        // la visibilidad por marco, cuando el plugin termine de importar
        setTimeout(() => {
          if (normPair(activePairRef.current) !== pair) return
          const tfa = pairTfRef.current[activePairRef.current] || 'H1'
          Object.entries(tf).forEach(([toolId, entry]) => {
            const tfs = Array.isArray(entry) ? entry : (entry.tfs || ['M1','M5','M15','M30','H1','H4','D1'])
            setToolVisible(toolId, tfs.includes(tfa))
          })
        }, 300)
      },
      // REV-R2 (revisor interno, 1-226): la carga solo vale si el par sigue activo Y su plugin existe (al cambiar de par, el efecto de
      // carga puede correr con el pluginReady del par anterior); si no, el par sigue SIN CARGAR y se carga cuando su plugin este listo
      esVigente: (pair) => normPair(activePairRef.current) === pair && !!chartMap.current[parDeGrafico(pair)]?.plugin && !chartMap.current[parDeGrafico(pair)]?.dispuesto,
    })
    return pantallaDibujosRef.current
  }
  // los graficos van por el nombre del par activo ('EUR/USD'); la fila, por el normalizado ('EURUSD'): la pantalla usa el
  // normalizado y aqui se traduce al grafico
  const parDeGrafico = (pairNorm) => Object.keys(chartMap.current).find(p => normPair(p) === pairNorm) ?? pairNorm
  const saveSessionDrawings = useCallback(async () => {
    // orden 1-199 (PSIMM9-02): el id de ESTA pagina, no el de router.query (el callback guardaba el router de su creacion)
    const sid = id
    // Fuente per-par: par ACTIVO (no el principal de sesion), normalizado sin barra.
    const pair = normPair(activePairRef.current || sessionRef.current?.pair)
    if(!userIdRef.current || !sid) return
    if(!esDeLaSesionMontada(sid, 'los dibujos')) return
    // orden 1-233 (D-14): una sesion del Simulador anterior no guarda dibujos; el alumno lo ve dicho
    if(paraSiLegado(soloLecturaRef,avisa)) return
    try { return pantallaDibujos().guarda(pair) } catch(e) {}
  }, [exportTools, customDrawingsToJSON, id])
  useEffect(() => { saveDrawingsRef.current = saveSessionDrawings }, [saveSessionDrawings])

  // el par pasa a verse (activa) y deja de verse (deja: con carga, su ultimo cambio se guarda; sin carga, nada se escribe)
  useEffect(() => {
    if (!id || !activePair) return
    const pair = normPair(activePair)
    pantallaDibujos().activa(pair)
    return () => { try { if (esDeLaSesionMontada(id, 'los dibujos')) pantallaDibujos().deja(pair) } catch {} }
  }, [id, activePair])

  // Load session drawings — wait for plugin to be fully ready (async init). Una sola carga por par y pagina (la pantalla la
  // recuerda): al volver a un par ya cargado no se relee (no pisar ediciones recientes). Si se cambia de par durante la lectura,
  // ese par sigue SIN CARGAR (se lee al volver)
  useEffect(() => {
    if(!pluginReady || !id || !userIdRef.current || !activePair) return
    // REV-R2: con el plugin de ESTE par (pluginReady puede ser aun el del par anterior). REV2-R2d: y sin depender de que
    // pluginReady cambie (React puede juntar el false del cambio de par y el true del plugin nuevo en un solo render): se espera
    // al plugin de este par mientras este efecto siga vivo
    let vivo = true, intentos = 0
    const intenta = () => {
      if (!vivo) return
      if (chartMap.current[activePair]?.plugin) { pantallaDibujos().carga(normPair(activePair)); return }
      if (++intentos < 600) setTimeout(intenta, 100)
    }
    intenta()
    return () => { vivo = false }
  }, [pluginReady, id, activePair])

  // Drawing tools events (fix s68): el plugin se suscribe UNA vez al crearse
  // (useDrawingTools.initPlugin). Aqui solo refrescamos los handlers en el ref en
  // cada render para que los wrappers del plugin invoquen el closure mas reciente.
  // (Reemplaza el antiguo effect que (de)suscribia por [pluginReady].)
  useEffect(()=>{
    drawingHandlersRef.current.afterEdit=(event)=>{
      setDrawingCount(c=>c+1)
      try{
        const sel=getSelected()
        if(sel&&sel.length>0){
          const t=sel[0]
          setSelectedTool({id:t.id,toolType:t.toolType})
          if(t.toolType) setActiveToolKey(t.toolType)
          try{ setSelectedToolCfg(deriveLineCfg(t.toolType, t.options)) }catch{}
          if(t.toolType==='Callout' && event?.stage==='lineToolFinished'){
            setTextInput({
              x: window.innerWidth/2 - 120,
              y: window.innerHeight/2 - 60,
              onConfirm:(text)=>{
                if(!text.trim()) return
                try{ applyToTool(t.id,{label:text}) }catch{}
                if(saveDrawingsRef.current) saveDrawingsRef.current()
              }
            })
          }
          // Undo: capturar creación de un dibujo nuevo terminado (vendor).
          // Una copia (Cmd+D) NO pasa por aquí (no dispara afterEdit) — se captura aparte.
          if(event?.stage==='lineToolFinished' || event?.stage==='pathFinished'){
            if(t?.id) pushHistory({ sys:'vendor', op:'create', id:t.id, snapshot:null })
          }
          // Fase C: capturar MOVE/RESHAPE (todos los vendor EXCEPTO LongShort). El evento
          // lineToolEdited llega SIN toolId; identificamos el tool comparando la escena
          // actual contra el espejo (sceneMirrorRef) y vemos cuál cambió sus points.
          if(event?.stage==='lineToolEdited'){
            try{
              const scene = JSON.parse(pluginRef.current?.exportLineTools() || '[]')
              const samePts = (a,b)=>{
                if(!a||!b||a.length!==b.length) return false
                for(let i=0;i<a.length;i++){
                  if(a[i].timestamp!==b[i].timestamp || a[i].price!==b[i].price) return false
                }
                return true
              }
              // s76: primero detectamos qué tools cambiaron de sitio. Si son varios
              // (move en grupo), comparten un groupId para que un ⌘Z los revierta juntos.
              const _moved = []
              for(const tool of scene){
                if(tool.toolType==='LongShortPosition') continue  // LongShort excluido: su reshape acopla los 3 points y corrompe el historial — pendiente de tratamiento propio
                const before = sceneMirrorRef.current[tool.id]
                if(before && !samePts(before, tool.points)){
                  _moved.push({ tool, before })
                }
              }
              const _mvGid = _moved.length > 1 ? ('mv-'+Date.now()) : null
              for(const _m of _moved){
                const tool = _m.tool, before = _m.before
                // Leer toolType+options reales del tool (no cambian en un move).
                const full = JSON.parse(pluginRef.current?.getLineToolByID(tool.id))?.[0]
                if(full){
                  pushHistory({
                    sys:'vendor', op:'update', id:tool.id, groupId:_mvGid,
                    before:{ toolType:full.toolType, points:JSON.parse(JSON.stringify(before)), options:full.options },
                    after: { toolType:full.toolType, points:JSON.parse(JSON.stringify(tool.points)), options:full.options },
                  })
                }
              }
            }catch(e){ console.error('Fase C move capture:', e) }
          }
          // Fase C: refrescar el espejo SIEMPRE tras procesar (deja el "último estado bueno").
          try{
            const sc = JSON.parse(pluginRef.current?.exportLineTools() || '[]')
            const m = {}
            for(const tool of sc){ m[tool.id] = JSON.parse(JSON.stringify(tool.points)) }
            sceneMirrorRef.current = m
          }catch{}
        }
      }catch{}
      if(saveDrawingsRef.current) saveDrawingsRef.current()
    }
    drawingHandlersRef.current.dblClick=(event)=>{
      try{setSelectedTool({id:event?.toolId,toolType:event?.toolType});if(event?.toolType)setActiveToolKey(event.toolType)}catch{}
      try{ const _a = JSON.parse(pluginRef.current?.getLineToolByID(event?.toolId)||'[]'); setSelectedToolCfg(deriveLineCfg(event?.toolType, _a?.[0]?.options)) }catch{}
    }
  })
  useEffect(()=>{activePairRef.current=activePair},[activePair])
  useEffect(()=>{selectedToolRef.current=selectedTool},[selectedTool])
  useEffect(()=>{groupSelRef.current=groupSel},[groupSel])

  // Sync selectedTool on click — reactivo vía subscribeClick LWC oficial (reemplaza polling 300ms s40 5f.2)
  useEffect(()=>{
    if(!dataReady) return
    everReadyRef.current = true // mini-corte H
    const cr=chartMap.current[activePair]
    if(!cr?.chart) return
    const handler=()=>{
      // Small delay to let plugin process click first
      setTimeout(()=>{
        try{
          const sel=getSelected()
          if(!sel||sel.length===0){
            setSelectedTool(null)
            setSelectedToolCfg(null)
            setGroupSel(null)
          }else{
            const t=sel[0]
            if(t?.id){
              setSelectedTool(prev=>prev?.id===t.id?prev:{id:t.id,toolType:t.toolType})
              if(t.toolType) setActiveToolKey(t.toolType)
              try{ setSelectedToolCfg(deriveLineCfg(t.toolType, t.options)) }catch{}
            }
          }
        }catch{}
      },50)
    }
    cr.chart.subscribeClick(handler)
    return()=>{ try{cr.chart.unsubscribeClick(handler)}catch{} }
  },[dataReady,activePair])
  useEffect(()=>{activeToolKeyRef.current=activeToolKey},[activeToolKey])
  useEffect(()=>{activeToolRef.current=activeTool},[activeTool])
  useEffect(()=>{pairTfRef.current=pairTf},[pairTf])
  const tfMapSaveTimerRef = useRef(null)
  useEffect(()=>{
    drawingTfMapRef.current=drawingTfMap
    if(Object.keys(drawingTfMap).length>0){
      // Debounce — if user clicks multiple TFs quickly, only save once
      if(tfMapSaveTimerRef.current) clearTimeout(tfMapSaveTimerRef.current)
      tfMapSaveTimerRef.current=setTimeout(()=>{ if(saveDrawingsRef.current) saveDrawingsRef.current() },400)
    }
  },[drawingTfMap])

  // Apply TF visibility when timeframe changes
  useEffect(()=>{
    const tf=pairTf[activePair]||'H1'
    Object.entries(drawingTfMap).forEach(([toolId,entry])=>{
      const tfs=Array.isArray(entry)?entry:(entry.tfs||['M1','M5','M15','M30','H1','H4','D1'])
      setToolVisible(toolId, tfs.includes(tf))
    })
  },[pairTf,activePair,drawingTfMap,setToolVisible])

  // ── Background constellation animation ──────────────────────────────────────
  useEffect(()=>{
    const canvas=bgCanvasRef.current; if(!canvas) return
    const ctx=canvas.getContext('2d')
    const resize=()=>{canvas.width=window.innerWidth;canvas.height=window.innerHeight}
    resize()
    const nodes=[]
    for(let i=0;i<55;i++) nodes.push({x:Math.random()*canvas.width,y:Math.random()*canvas.height,vx:(Math.random()-.5)*.3,vy:(Math.random()-.5)*.3,r:Math.random()*1.4+.7})
    let raf
    let lastFrame = 0
    function draw(ts){
      raf=requestAnimationFrame(draw)
      if(document.hidden) return           // pause when tab not visible
      if(ts - lastFrame < 33) return       // cap at ~30fps
      lastFrame = ts
      ctx.clearRect(0,0,canvas.width,canvas.height)
      for(let i=0;i<nodes.length;i++) for(let j=i+1;j<nodes.length;j++){
        const dx=nodes[i].x-nodes[j].x,dy=nodes[i].y-nodes[j].y,d=Math.sqrt(dx*dx+dy*dy)
        if(d<160){ctx.strokeStyle=`rgba(30,144,255,${(1-d/160)*.4})`;ctx.lineWidth=.6;ctx.beginPath();ctx.moveTo(nodes[i].x,nodes[i].y);ctx.lineTo(nodes[j].x,nodes[j].y);ctx.stroke()}
      }
      nodes.forEach(n=>{
        ctx.beginPath();ctx.arc(n.x,n.y,n.r*1.8,0,Math.PI*2);ctx.fillStyle='rgba(30,144,255,0.9)';ctx.fill()
        n.x+=n.vx;n.y+=n.vy
        if(n.x<0||n.x>canvas.width)n.vx*=-1
        if(n.y<0||n.y>canvas.height)n.vy*=-1
      })
    }
    draw(0)
    window.addEventListener('resize',resize)
    return()=>{cancelAnimationFrame(raf);window.removeEventListener('resize',resize)}
  },[])

  // ── Auth ─────────────────────────────────────────────────────────────────────
  // La sesión y el check de acceso los gestiona useAuth() (arriba).
  // Aquí solo propagamos el userId a userIdRef y cargamos los templates del usuario.
  useEffect(()=>{
    if(!authUser || !hasAccess) return
    userIdRef.current=authUser.id
    supabase.from('sim_drawing_templates').select('*').eq('user_id',authUser.id).then(({data:tpls})=>{
      if(tpls)setTemplates(tpls)
    })
  },[authUser, hasAccess])

  // ── TF keyboard input — TradingView style ─────────────────────────────────────
  // Atajos:
  //   - Números solos + Enter → minutos: 1, 3, 5, 15, 30  (no hace falta "m")
  //   - Con sufijo h/d + Enter → 1h, 4h, 1d
  // Esto cubre los TFs disponibles: M1, M3, M5, M15, M30, H1, H4, D1.
  useEffect(()=>{
    const VALID={
      // minutos (sin sufijo)
      '1':'M1','3':'M3','5':'M5','15':'M15','30':'M30',
      // alias con 'm' (compat hacia atrás)
      '1m':'M1','3m':'M3','5m':'M5','15m':'M15','30m':'M30',
      // horas y días (con sufijo obligatorio)
      '1h':'H1','4h':'H4','1d':'D1',
    }
    const onKey=(e)=>{
      const tag=e.target?.tagName
      if(tag==='INPUT'||tag==='TEXTAREA'||e.target?.contentEditable==='true') return
      if(e.ctrlKey||e.metaKey||e.altKey) return
      if(e.key==='Escape'){setTfInput(''); return}
      if(e.key==='Enter'){
        setTfInput(prev=>{
          const tf=VALID[prev.toLowerCase().trim()]
          if(tf&&activePairRef.current){
            const n={...pairTfRef.current,[activePairRef.current]:tf}
            pairTfRef.current=n;setPairTf(n)
            if(id&&esDeLaSesionMontada(id,'el marco temporal')) guardaMarco(tf)
          }
          return ''
        })
        return
      }
      if(e.key==='Backspace'){setTfInput(prev=>prev.slice(0,-1));return}
      if(e.key.length===1&&/[0-9a-zA-Z]/.test(e.key)){setTfInput(prev=>(prev+e.key).slice(0,4))}
    }
    window.addEventListener('keydown',onKey)
    return()=>window.removeEventListener('keydown',onKey)
    // orden 1-199 (PSIMM9-01): atado al id de ESTA pagina (antes [], con el id de la primera carga)
  },[id])

  // ORDEN 1-226 (r4m, PSIMM12b-02): el marco tiene UN escritor, el selector (botones y atajo), por la cola de la sesion
  // (lib/sim/marco-sesion.js); el progreso ya no lo escribe
  // orden 1-233 (D-14): con una sesion del Simulador anterior el marco que se elige se ve, pero no se guarda
  const escribeMarco=async t=>{if(soloLecturaRef.current)return {data:null,error:null};try{const r=await escribeFirmada(id,()=>supabase.from("sim_sessions").update({timeframe:t}).eq("id",id));avisaSiError('el marco temporal')(r);return r}catch(e){avisa('No se ha podido guardar el marco temporal. Comprueba tu conexión.');return {error:e}}}
  const guardaMarco=(tf)=>eligeMarco(id,tf,escribeMarco)
  aseguraMarcoRef.current=()=>aseguraMarco(id,escribeMarco)
  // ORDEN 1-229 (r4n, PSIMM13-01): TODO cambio explicito de par del alumno (la pestaña, el alta o seleccion desde el menu, el par
  // que queda al cerrar el activo) publica, por el mismo escritor (guardaMarco → eligeMarco), el marco del par que pasa a verse.
  // Solo si es otro que el ultimo publicado en esta pagina (el leido al cargar o el ultimo elegido): nada de un H1 provisional
  // desde un efecto de montaje, y el progreso sigue sin escribir el marco
  const marcoDelPar=(pair,tfMap=pairTfRef.current)=>{ if(!id||!pair) return; if(!esDeLaSesionMontada(id,'el marco temporal')) return; marcoDelParSesion(id,tfMap[pair]||'H1',escribeMarco) }
  const seleccionaPar=(pair)=>{ setActivePair(pair); marcoDelPar(pair) }
  // ── Session load ──────────────────────────────────────────────────────────────
  useEffect(()=>{
    if(!id) return
    // ── FIX: limpiar masterTime global al cambiar de sesión ─────────────────────
    // el masterTime persiste entre navegaciones SPA (Next.js no
    // recarga la window al hacer router.push). Si NO lo limpiamos, una sesión
    // nueva de challenge arranca el replay en la fecha donde quedó el challenge
    // anterior, porque resumeReal lo prioriza sobre date_from.
    clearCurrentTime()
    const marcaLectura=marcaMarco()
    // ORDEN 1-230 (r4n, D2 del contrato del marco de Astra, CM33): la lectura es de ESTA sesion y de ESTE montaje. Si se sale (otra
    // sesion por SPA, o la pagina se desmonta) antes de que conteste, lo que traiga no pinta ni apunta nada (ni la sesion, ni el saldo,
    // ni el marco, ni los pares, ni las operaciones). Con key={id} (r4j) el montaje viejo ya se desmonta; esto no depende de ello
    let vigente=true
    supabase.from('sim_sessions').select(COLUMNAS_SESION).eq('id',id).maybeSingle().then(async ({data, error})=>{
      if(!vigente) return
      // C04 (4-oct-2026): antes, sin datos se quitaba el cargador y la pagina se
      // quedaba esperando velas para siempre. Ahora se dice que pasa.
      if(error){setErrorSesion('No se ha podido cargar la sesión. Comprueba tu conexión y vuelve a intentarlo.');setLoading(false);return}
      if(!data){setErrorSesion('Esta sesión no existe o no es tuya.');setLoading(false);return}
      // orden 1-193 (P7): una sesion v1 con la pantalla v1 apagada no se abre aqui (cerrada a escritura hasta volver a encender)
      if(v0CerradaParaV1(data)){setErrorSesion(TEXTO_SESION_V1_CERRADA);setLoading(false);return}
      sessionRef.current=data
      anotaSesion(data)   // orden 1-197: la version de ESTA sesion, por su id (lib/sim/v1/firma-sesion.js)
      setSession(data)
      soloLecturaRef.current = esLegado(data)
      // el saldo que la base tiene: base de lo que mandan los cierres (lib/sim/cierre.js)
      if(Number.isFinite(Number(data.balance))) fijaSaldoConfirmado(id, Number(data.balance))
      // Use persisted balance (updated after each trade); fallback to capital or default
      const savedBalance = parseFloat(data.balance) || parseFloat(data.capital) || 10000
      setBalance(savedBalance)
      balanceRef.current = savedBalance
      // orden 1-226: el marco leido, salvo una eleccion de esta pestaña mas nueva que la lectura (lib/sim/marco-sesion.js)
      const p=data.pair||'EUR/USD', tf=marcoAlCargar(id,data.timeframe,marcaLectura)||'H1'
      apuntaPublicado(id,data.timeframe??null,marcaLectura)   // lo publicado: lo que la fila TIENE (una eleccion aun en la cola la cubre su estado pendiente: REV-R3 de r4n). La carga no escribe
      let _savedPairs=[p]
      try{ const _sp=JSON.parse(localStorage.getItem('simPairs:'+id)||'[]'); if(Array.isArray(_sp)&&_sp.length){ _savedPairs=Array.from(new Set([p,..._sp])) } }catch{}
      setActivePairs(_savedPairs); setActivePair(p)
      try{ const _tf={}; _savedPairs.forEach(pp=>{ _tf[pp]=(pp===p?tf:'H1') }); setPairTf(_tf); pairTfRef.current=_tf }catch{}
      // Load previous trades for this session to show in journal
      // todas, paginadas y con el total comprobado (C04)
      // bloque G, punto 1 (Astra BD-04): en UNA sentencia (sql/sim-002); el orden de cierre, despues
      const { data: prevTrades, error: prevErr } = await tradesDeSesion(supabase, id, { ordena: porColumnas([['closed_at','asc'],['id','asc']]) })
      if(!vigente) return
      if(prevErr){setErrorSesion('No se han podido cargar las operaciones de esta sesión. Comprueba tu conexión y vuelve a intentarlo.');setLoading(false);return}
      if(prevTrades?.length){
        // Put them in pairState so allTrades shows them
        if(!pairState.current[p]) pairState.current[p]={engine:null,ready:false,positions:[],trades:[],orders:[]}
        pairState.current[p].trades=[...prevTrades.map(t=>({
          id:t.id, pair:t.pair, side:t.side, entry:t.entry_price, exit:t.exit_price,
          lots:t.lots, sl:t.sl_price, tp:t.tp_price,
          rr:t.rr, rrReal:t.rr, pnl:t.pnl, result:t.result, reason:'—',
          openTime:t.opened_at?Math.floor(new Date(t.opened_at).getTime()/1000):null,
          closeTime:t.closed_at?Math.floor(new Date(t.closed_at).getTime()/1000):null,
        }))]
      }
      setLoading(false)
    })
    return ()=>{ vigente=false }
  },[id])

  // Datos y chart del par: saveProgress, loadPair y updateChart viven en usePairData
  // (Fase 7, Corte E). API devuelta con los mismos nombres: ningún call-site cambia.
  const { saveProgress, loadPair, updateChart, ponAlDia } = usePairData({
    generacion: generacionRef.current,
    id, session, activePair,
    pairState, chartMap, sessionRef, activePairRef, pairTfRef, speedRef,
    checkSLTPRef, checkLimitOrdersRef, checkChallengeBreachRef,
    setIsPlaying, setCurrentTime, setProgress, setCurrentPrice, setDataReady, setTick,
    exportTools, refrescaReto: refreshChallengeStatus, v1Ref,
  })

  // ── Mount chart ───────────────────────────────────────────────────────────────
  mountPairRef.current=async(pair,el)=>{
    if(!el||chartMap.current[pair]) return
    const lc=await import('lightweight-charts')
    if(chartMap.current[pair]) return
    const chart=lc.createChart(el,chartOpts(el.clientWidth,el.clientHeight))
    const series=chart.addSeries(lc.CandlestickSeries,{
      upColor:'#2962FF',downColor:'#ffffff',
      borderUpColor:'#2962FF',borderDownColor:'#ffffff',
      wickUpColor:'#2962FF',wickDownColor:'#ffffff',
      borderVisible:false,
      priceFormat:{type:'price',precision:5,minMove:0.00001},
      autoscaleInfoProvider: (originalFn) => {
        // CRÍTICO: lightweight-charts pasa una FUNCIÓN al provider, no un objeto.
        // Llamarla devuelve el priceRange por defecto que LWC habría calculado.
        // Si retornamos `originalFn` directamente, LWC lee `.priceRange` de una
        // función (undefined) → crashea al hacer `undefined.minValue` durante
        // el autoscale del eje Y. Reproducible al BAJAR de TF: el realLen aún
        // no está actualizado en el primer render, caemos en el `return original`
        // y el chart muere con `Cannot read properties of undefined (reading 'minValue')`.
        const computeOriginal = () => {
          try { return originalFn() } catch { return null }
        }
        try {
          const data = getSeriesData()
          const realLen = getRealLen()
          if(!data||!realLen) return computeOriginal()
          // Get visible range from chart (stored on chartMap)
          const cr = window.__chartMap?.current?.[pair]
          if(!cr) return computeOriginal()
          const range = cr.chart.timeScale().getVisibleLogicalRange()
          if(!range) return computeOriginal()
          const from = Math.max(0, Math.floor(range.from))
          const to = Math.min(realLen-1, Math.ceil(range.to))
          const visible = data.slice(from, to+1)
          if(!visible.length) return computeOriginal()
          let min=Infinity,max=-Infinity
          for(const c of visible){ if(c.low<min)min=c.low; if(c.high>max)max=c.high }
          if(!isFinite(min)||!isFinite(max)) return computeOriginal()
          const margin=(max-min)*0.05
          return { priceRange:{ minValue:min-margin, maxValue:max+margin } }
        } catch(e){ return computeOriginal() }
      }
    })
    const ro=new ResizeObserver(entries=>{
      const{width,height}=entries[0].contentRect
      try{if(chartMap.current[pair]) chart.resize(width,height)}catch{}
    })
    ro.observe(el)
    chartMap.current[pair]={chart,series,prevCount:0,ro}
    // ORDEN 1-329 (FR-04): con la configuracion ya cargada, sus colores desde el primer pintado
    if(chartConfigRef.current) applyChartConfig(chartMap, pair, chartConfigRef.current)

    chart.timeScale().subscribeVisibleLogicalRangeChange(()=>{
      const _cr=chartMap.current[pair]
      markUserScrollIfReal(_cr)
      setChartTick(t=>t+1)
    })

    chart.subscribeCrosshairMove((param)=>{
      if(pair!==activePairRef.current) return
      if(!param?.time||!param?.seriesData) return
      try{
        const bar=param.seriesData.get(series)
        if(bar){ setHoverCandle({o:bar.open,h:bar.high,l:bar.low,c:bar.close,t:param.time}) }
        else setHoverCandle(null)
      }catch{ setHoverCandle(null) }
    })

    chart.subscribeClick((param)=>{
      // Hit test text drawings in cursor mode
      if(activeToolRef.current === 'cursor' && param?.point){
        const cr=chartMap.current[pair]; if(!cr) return
        const allDrawings = drawingsRef.current
        for(const d of allDrawings){
          if(d.type !== 'text') continue
          const coords = d.points[0]
          if(!coords) continue
          const sc = toScreenCoords(cr, coords.time, coords.price)
          if(!sc) continue
          const dx = param.point.x - sc.x
          const dy = param.point.y - sc.y
          if(Math.abs(dx) < 80 && Math.abs(dy) < 24){
            const clientX = param.sourceEvent?.clientX || sc.x
            const clientY = param.sourceEvent?.clientY || sc.y
            setSelectedDrawing({id: d.id, x: clientX, y: clientY - 80}); setPillPos({x:null,y:null})
            return
          }
        }
        setSelectedDrawing(null)
        return
      }
      if(activeToolRef.current !== 'text') return
      const cr=chartMap.current[pair]; if(!cr) return
      if(!param?.point) return
      const coords = fromScreenCoords(cr, param.point.x, param.point.y)
      if(!coords) return
      setTextInput({
        x: (param.sourceEvent?.clientX || window.innerWidth/2),
        y: (param.sourceEvent?.clientY || window.innerHeight/2) - 60,
        onConfirm: (text) => {
          if(!text.trim()) return
          const _newD = addDrawing(DRAWING_TYPES.TEXT, [{ time: coords.time, price: coords.price }], { text, fontSize: 12, color: '#ffffff' })
          // Undo: alta de texto interactivo = create custom.
          if(_newD?.id) pushHistory({ sys:'custom', op:'create', id:_newD.id, snapshot:null })
          setActiveTool('cursor')
          activeToolRef.current = 'cursor'
          // Save immediately — text drawings are not vendor tools so onAfterEdit never fires
          setTimeout(()=>{ if(saveDrawingsRef.current) saveDrawingsRef.current() }, 100)
        }
      })
    })

    el.addEventListener('contextmenu', e=>{
      e.preventDefault()
      const cr=chartMap.current[pair]; if(!cr) return
      const rect=el.getBoundingClientRect()
      let price=null
      try{ price=cr.series.coordinateToPrice(e.clientY-rect.top) }catch{}
      if(price==null||isNaN(price)) return
      setCtxMenu({x:e.clientX, y:e.clientY, price:parseFloat(price.toFixed(5)), pair})
      setPreview(null)
    })

    // ── Drag SL/TP ──────────────────────────────────────────────────────────────
    // Use capture phase on canvas to intercept LWC events.
    //
    // Bug previo: en algunos casos las líneas SL/TP "saltaban" a la posición de
    // un click cualquiera del usuario (incluso al hacer click para navegar el
    // chart). Causas:
    //   1) Los listeners de mousemove/mouseup se añadían a window SIN cleanup,
    //      por lo que en re-mounts del par se acumulaban.
    //   2) onMouseUp hacía early return sin limpiar draggingRef cuando había un
    //      mismatch de pair (closure stale), dejando un drag "zombi" activo.
    //   3) Cualquier mousedown+mouseup contaba como drag aunque no hubiera un
    //      arrastre real (movimiento del ratón mayor a un threshold).
    //
    // Fix: registramos los listeners scoped al pair de este mount, los
    // limpiamos cuando el par se desmonta (guardándolos en `cr.dragCleanup`),
    // marcamos un flag `moved` que sólo se activa con movimiento real >3px,
    // y el mouseup siempre resetea draggingRef sin importar el path.
    const getCanvas=()=>el.querySelector('canvas')||el

    const onMouseDown=e=>{
      if(e.button!==0) return
      const cr=chartMap.current[pair]; if(!cr) return
      const rect=el.getBoundingClientRect()
      const clickY = e.clientY - rect.top
      let clickPrice=null
      try{ clickPrice=cr.series.coordinateToPrice(clickY) }catch{}
      if(clickPrice==null||isNaN(clickPrice)) return
      const ps=pairState.current[pair]; if(!ps?.positions?.length) return
      // orden 1-131: si debajo hay un tirador de un dibujo, el clic es del dibujo. La posicion abierta desde el dibujo de
      // posicion tiene su SL y su TP en los MISMOS precios que el: sin esto se arrastraba la posicion y el dibujo no se estiraba
      try{ const im=cr.plugin?._interactionManager; const h=im&&im._hitTest({x:e.clientX-rect.left,y:clickY}); if(h&&h.pointIndex!=null) return }catch{}
      // Threshold en PÍXELES, no en pips. Así el área activa es siempre 8px
      // verticales sin importar el zoom del eje Y, y un click de navegación
      // 100 pips abajo nunca puede confundirse con la línea.
      const PIXEL_THRESHOLD = 8
      for(const pos of ps.positions){
        let slY=null, tpY=null
        try{ slY = cr.series.priceToCoordinate(pos.sl) }catch{}
        try{ tpY = cr.series.priceToCoordinate(pos.tp) }catch{}
        if(slY!=null && Math.abs(clickY - slY) <= PIXEL_THRESHOLD){
          draggingRef.current={posId:pos.id,pair,type:'sl',pos:{...pos},startX:e.clientX,startY:e.clientY,moved:false}
          e.stopPropagation(); e.preventDefault(); return
        }
        if(tpY!=null && Math.abs(clickY - tpY) <= PIXEL_THRESHOLD){
          draggingRef.current={posId:pos.id,pair,type:'tp',pos:{...pos},startX:e.clientX,startY:e.clientY,moved:false}
          e.stopPropagation(); e.preventDefault(); return
        }
      }
    }
    el.addEventListener('mousedown', onMouseDown, {capture:true})

    const onMouseMove=e=>{
      const drag=draggingRef.current
      if(!drag||drag.pair!==pair) return
      // Sólo consideramos arrastre real si el ratón se ha movido >3px desde el
      // mousedown. Esto evita que un simple click (sin movimiento) actualice
      // la línea por error.
      if(!drag.moved){
        const dx=Math.abs(e.clientX-drag.startX), dy=Math.abs(e.clientY-drag.startY)
        if(dx<3&&dy<3) return
        drag.moved=true
      }
      const cr=chartMap.current[pair]; if(!cr) return
      const rect=el.getBoundingClientRect()
      let newPrice=null
      try{ newPrice=cr.series.coordinateToPrice(e.clientY-rect.top) }catch{}
      if(newPrice==null||isNaN(newPrice)) return
      updatePositionLine(drag.posId,pair,drag.type,newPrice,drag.pos)
    }

    const onMouseUp=e=>{
      const drag=draggingRef.current
      // Reset SIEMPRE al final, sin importar si llegamos al return temprano
      // o no. Esto blinda contra el "drag zombi" que dejaba la línea siguiendo
      // al ratón en futuros clicks.
      try{
        if(!drag||drag.pair!==pair) return
        // Si nunca hubo movimiento real, no actualizamos nada (era sólo un click).
        if(!drag.moved) return
        const cr=chartMap.current[pair]; if(!cr) return
        const rect=el.getBoundingClientRect()
        let newPrice=null
        try{ newPrice=cr.series.coordinateToPrice(e.clientY-rect.top) }catch{}
        if(newPrice==null||isNaN(newPrice)) return
        const{posId,pair:p,type}=drag
        const ps=pairState.current[p]
        if(!ps?.positions) return
        const pos=ps.positions.find(x=>x.id===posId)
        if(!pos) return
        // modo v1 (orden 1-127, optimista): la linea se queda donde se solto (al tick) y el tirador manda modificar; al
        // resolverse, la linea va a lo confirmado (si el servidor lo rechaza, vuelve)
        if(v1Ref.current){
          const sl=alTick(newPrice,p)
          updatePositionLine(posId,p,type,sl,pos)
          setTick(t=>t+1)
          v1Ref.current.envia(comandoTirador({id:posId,type,price:newPrice,pair:p})).then(()=>{
            const c=pairState.current[p]?.positions?.find(x=>x.id===posId); if(c) updatePositionLine(posId,p,type,c[type],c)
            setTick(t=>t+1)
          })
          return
        }
        const pips=Math.abs((newPrice-pos.entry)*pipMult(p))
        if(type==='sl'){pos.sl=newPrice;pos.slPips=parseFloat(pips.toFixed(1))}
        else{pos.tp=newPrice;pos.tpPips=parseFloat(pips.toFixed(1))}
        updatePositionLine(posId,p,type,newPrice,pos)
        ps.positions=[...ps.positions]
        setTick(t=>t+1)
      } finally {
        // Reset incondicional: aunque hubiera early return o exception, siempre
        // limpiamos para que el siguiente click no herede estado de drag.
        if(drag&&drag.pair===pair) draggingRef.current=null
      }
    }
    window.addEventListener('mousemove', onMouseMove)
    window.addEventListener('mouseup', onMouseUp)

    // Cleanup: guardamos la función para que se llame cuando este par se
    // desmonte (cambio de par, recarga). Sin esto, los listeners se acumulan
    // y en algún momento uno con closure stale dispara comportamiento errático.
    const cr0=chartMap.current[pair]
    if(cr0){
      cr0.dragCleanup=()=>{
        try{ el.removeEventListener('mousedown', onMouseDown, {capture:true}) }catch{}
        window.removeEventListener('mousemove', onMouseMove)
        window.removeEventListener('mouseup', onMouseUp)
      }
    }

    loadPair(pair)
  }
  const mountPair=useCallback((pair,el)=>{mountPairRef.current(pair,el)},[])

  // ── TF change: re-render chart sin tocar timestamps de drawings ─────────────
  // Cuando el alumno cambia de TF, los drawings cuyo punto cae a la DERECHA del
  // último precio real (sobre las "phantom candles") se desanclan si en el
  // TF nuevo no generamos suficientes phantoms para cubrir ese timestamp.
  // El plugin LWC ya sabe interpolar timestamps a posiciones sub-bucket via
  // interpolateLogicalIndexFromTime — solo necesita que el array de velas
  // sea suficientemente largo para que logicalToCoordinate no devuelva 0.
  //
  // Solución: NO tocamos los timestamps. Calculamos cuál es el timestamp más
  // a la derecha entre todos los drawings, y generamos suficientes phantoms
  // en el TF nuevo para que ese timestamp caiga dentro del array.
  const prevTfRef = useRef(null)
  useEffect(()=>{
    setGroupSel(null)
    // ─── sub-fase 5c — TF transition orchestrator ──────────────────────
    // Las 6 responsabilidades del cambio de TF, extraídas a funciones
    // nombradas locales con orden de ejecución explícito:
    //
    //   1. resolveCtx               → { ps, cr, newTf } | null
    //   2. deselectActiveDrawings   → limpia selección pre-setData
    //   3. computeTfPhantomsCount   → phantoms necesarias en TF nuevo
    //   4. applyForcedSetData       → siembra phantoms + fuerza updateChart
    //   5. bumpTfKey                → re-render hooks dependientes
    //   6. scrollToTailAndNotify    → scroll a tail + chartTick a overlays
    //
    // Cero cambios de comportamiento respecto al handler pre-5c. Si se
    // detecta regresión empírica (Killzones descolocadas, drawings
    // desanclados, etc.), revertir 5c entera.
    // ───────────────────────────────────────────────────────────────────

    // R1: contexto de la transición. Devuelve null si no hay par activo
    //     o si engine/cr aún no están listos.
    const resolveCtx = () => {
      if(!activePair) return null
      const ps=pairState.current[activePair], cr=chartMap.current[activePair]
      if(!ps?.engine || !cr) return null
      const newTf = pairTf[activePair] || 'H1'
      return { ps, cr, newTf }
    }

    // R2: deselect drawings antes del re-render. Mantiene UX limpia y
    //     previene el contraerse del LongShortPosition durante el setData.
    const deselectActiveDrawings = () => {
      try{ deselectAll() }catch{}
    }

    // R3: cuántas phantoms necesitamos en el TF nuevo para que TODOS los
    //     drawings se rendericen correctamente (sus timestamps deben caer
    //     dentro del array de velas, sea sobre vela real o phantom).
    const computeTfPhantomsCount = (ps, newTf) => {
      let phantomsNeeded = 10  // mínimo por defecto
      try {
        const newSecs = TF_SECS[newTf] || 3600
        const newAgg = ps.engine.getAggregated(newTf)
        const newLastReal = newAgg.length ? newAgg[newAgg.length-1].time : null
        if (newLastReal) {
          const tools = JSON.parse(exportTools() || '[]')
          phantomsNeeded = computePhantomsNeeded(tools, newLastReal, newSecs)
        }
      } catch(e){ /* swallow — fallback al default 10 */ }
      return phantomsNeeded
    }

    // R4: forzar setData con las phantoms calculadas. Pasamos
    //     phantomsNeeded a updateChart vía un ref (cr._phantomsNeeded).
    //     prevCount=0 fuerza recreación completa del array de velas.
    const applyForcedSetData = (cr, phantomsNeeded, ps) => {
      cr._phantomsNeeded = phantomsNeeded
      cr.prevCount = 0
      updateChart(activePair, ps.engine, true)
    }

    // R5: bump tfKey para re-render de hooks dependientes (overlays, etc.).
    const bumpTfKey = () => setTfKey(k => k+1)

    // R6: scroll a la posición actual tras el cambio de TF y notifica
    //     a los overlays vía chartTick (KillzonesOverlay, RulerOverlay, etc.)
    //
    //     Sub-fase 5d.7 (deuda 5.1): el offset incluye phantomsNeeded para
    //     que el viewport se ancle al ÚLTIMO REAL + 8 barras, ignorando los
    //     phantoms sembrados por drawings extendidos a la derecha. Sin esto,
    //     scrollToPosition mide desde el final del array (que incluye phantoms)
    //     y el viewport arrastra el endpoint del drawing — comportamiento
    //     reportado por Ramón desde sesión 20 (espacio negro + pérdida de
    //     posición visible al cambiar TF). Estilo TradingView.
    const scrollToTailAndNotify = (cr, phantomsNeeded) => {
      const offset = 8 - (phantomsNeeded || 0)
      scrollToTail(cr, offset, () => setChartTick(t => t+1))
    }

    // ─── orquestador ───────────────────────────────────────────────────
    const ctx = resolveCtx()
    if (!ctx) return
    const { ps, cr, newTf } = ctx
    const oldTf = prevTfRef.current  // preservado para trazabilidad — candidato limpieza sub-fase 5f

    deselectActiveDrawings()
    const phantomsNeeded = computeTfPhantomsCount(ps, newTf)
    applyForcedSetData(cr, phantomsNeeded, ps)
    bumpTfKey()
    scrollToTailAndNotify(cr, phantomsNeeded)

    prevTfRef.current = newTf
  },[pairTf,activePair,updateChart,deselectAll,exportTools])

  // ── Replay ────────────────────────────────────────────────────────────────────
  const eng=()=>pairState.current[activePair]?.engine
  const handlePlayPause=useCallback(async()=>{
    // orden 1-233 (D-14): una sesion del Simulador anterior no avanza
    if(paraSiLegado(soloLecturaRef,avisa)) return
    // durante el salto del Go to (o su espera inicial: engine.ocupado, SGR6-02) ni Play ni Step: el salto termina o para solo
    // modo v1 (orden 1-334, bloque 3; FR-07): el Play LOCAL (lib/sim/v1/pantalla.js avance: el bucle de v0 sobre las velas que
    // ya hay); el servidor confirma por detras. El boton sigue al motor: un clic con el Play en marcha lo para YA y uno
    // parado lo arranca; nada se encola ni se espera (defecto C del informe FR-07: antes, la promesa de un Play ya pausado
    // ponia el boton en «Play» con otro Play sonando). El fin de datos lo dice engine.onEnd (usePairData)
    if(v1Ref.current){
      const av=avanceV1(),e=eng(); if(!av||!e) return
      if(av.reproduciendo){ av.pausa(); setIsPlaying(false); const e2=eng(); if(e2&&activePairRef.current===activePair){setCurrentTime(e2.currentTime);setProgress(Math.round(e2.progress*100))}; return }
      try{ deselectAll() }catch{}
      // orden 1-136: el lote ≈ velocidad × 0,2 s solo lo mira la autopausa de las ordenes (lib/sim/v1/avance.js loteDelPlay)
      const r=av.play({lote:loteDelPlay(speedRef.current)})
      // PSIMM1-01: desincronizado, play reconcilia primero (una promesa): el boton sigue al motor al resolverse
      if(r?.then){setIsPlaying(false);r.then(()=>setIsPlaying(!!eng()?.isPlaying),()=>{});return}
      setIsPlaying(r?.conclusion==='reproduciendo')
      return
    }
    const e=eng();if(!e||e.ocupado)return
    if(e.isPlaying){
      e.pause();setIsPlaying(false)
      // Etapa 1 (CTO 13-oct, Astra E1-01): la pausa solo guarda last_timestamp y
      // timeframe (saveProgress). NO escribe el saldo: lo persiste el cierre
      // atomico (lib/sim/cierre.js), y un saldo capturado aqui podia llegar a la
      // base DESPUES de un cierre confirmado y deshacerlo.
      saveProgress(e.currentTime)
    }else{
      // Al pulsar PLAY: deseleccionar cualquier drawing activo. Si un
      // LongShortPosition queda seleccionado durante el replay, sus puntos
      // azules de edición hacen que el plugin re-calcule la geometría en
      // cada tick y el rectángulo se "contrae" al ancho de una sola vela.
      // Deseleccionar al play no afecta el dibujo en sí (sigue ahí), solo
      // quita los handles de edición.
      try{ deselectAll() }catch{}
      // SGR6-01: si una pausa corto la puesta al dia del par, primero al dia; si no se puede (otra pausa), no arranca
      // orden 1-117: tras un plazo vencido, primero se relee del servidor lo pendiente; si no consta, no arranca
      if(!(await antesDeReanudar(id))||activePairRef.current!==activePair||e.ocupado||e.isPlaying)return
      if(!(await ponAlDia(activePair))||activePairRef.current!==activePair||e.ocupado||e.isPlaying)return
      // la frontera economica del Play (SIMGOTO2-01, orden 1-087). Ordenes 1-153 y 1-157: la confirmacion de un cierre y la
      // relectura del reto van en segundo plano, como en produccion; solo se esperan con algo abierto (lib/sim/salto.js, play)
      e.frontera=creaFrontera({engine:e,sid:id,pairState,esReto:!!sessionRef.current?.challenge_type,refresca:refreshChallengeStatus,play:true})
      e.play();setIsPlaying(true)
    }
  },[activePair,saveProgress,deselectAll,ponAlDia])
  // Step: una vela con la frontera economica del salto (SIMGOTO2-01, orden 1-087): no se pasa a la siguiente
  // hasta aplicar los cierres y releer el reto; mientras espera, otro Step no hace nada (e.saltando)
  const handleStep=useCallback(async()=>{if(paraSiLegado(soloLecturaRef,avisa))return;if(v1Ref.current){/* orden 1-334 (bloque 3): el Step local, una vela (pantalla.js avance.paso); el servidor confirma por detras */const av=avanceV1(),e=eng();if(!av||!e||av.reproduciendo)return;const r=await av.paso();if(r?.conclusion==='incierto')avisa('No se ha podido confirmar el avance.');if(activePairRef.current!==activePair)return;setCurrentTime(e.currentTime);setProgress(Math.round(e.progress*100));return}const e=eng();if(!e||e.isPlaying||e.ocupado)return;if(!(await antesDeReanudar(id))||activePairRef.current!==activePair||e.ocupado||e.isPlaying)return;if(!(await ponAlDia(activePair))||activePairRef.current!==activePair||e.ocupado||e.isPlaying)return;await pasoConFrontera({engine:e,sid:id,pairState,esReto:!!sessionRef.current?.challenge_type,refresca:refreshChallengeStatus});if(activePairRef.current!==activePair||!chartMap.current[activePair])return;const cr=chartMap.current[activePair];if(cr)cr.prevCount=0;updateChart(activePair,e,true);setCurrentTime(e.currentTime);setProgress(Math.round(e.progress*100));saveProgress(e.currentTime)},[activePair,updateChart,saveProgress,id,refreshChallengeStatus,ponAlDia])
  const handleSpeed=useCallback((v)=>{speedRef.current=v;setSpeed(v);Object.values(pairState.current).forEach(ps=>ps?.engine?.setSpeed(v))},[])
  const handleGoTo=useCallback(async(sessKey)=>{
    setGotoOpen(false)
    // orden 1-233 (D-14): una sesion del Simulador anterior no avanza
    if(paraSiLegado(soloLecturaRef,avisa)) return
    // modo v1: el Go to es avanzar con motivo goto, en tramos del servidor (no para en los eventos)
    if(v1Ref.current){
      const av=avanceV1(),e=eng(); if(!av||!e) return
      if(av.reproduciendo){ av.pausa(); setIsPlaying(false) }
      const target=nextSessionOpen(e.candles,e.currentIndex,sessKey)
      if(!target){setGotoMiss(true);setTimeout(()=>setGotoMiss(false),1500);return}
      const r=await av.irA(target.time)
      if(r?.conclusion==='incierto') avisa('No se ha podido confirmar el avance.')
      if(activePairRef.current!==activePair) return
      setCurrentTime(e.currentTime);setProgress(Math.round(e.progress*100))
      return
    }
    const e=eng();if(!e||e.ocupado)return
    if(e.isPlaying){e.pause();setIsPlaying(false)}
    // orden 1-117: tras un plazo vencido, primero se relee del servidor lo pendiente
    if(!(await antesDeReanudar(id))||activePairRef.current!==activePair||e.ocupado)return
    // SGR6-01: si una pausa corto la puesta al dia del par, primero al dia (el Go to se calcula desde el maestro)
    if(!(await ponAlDia(activePair))||activePairRef.current!==activePair||e.ocupado)return
    const target=nextSessionOpen(e.candles,e.currentIndex,sessKey)
    if(!target){setGotoMiss(true);setTimeout(()=>setGotoMiss(false),1500);return}
    // Orden 1-080: el salto recorre TODAS las velas M1 del tramo como el replay (lib/sim/salto.js);
    // para antes si el reto se quema o se alcanza el objetivo, o si lo economico se bloquea
    const llego=await saltaA({engine:e,hasta:target.time,sid:id,pairState,esReto:!!sessionRef.current?.challenge_type,refresca:refreshChallengeStatus})
    // si durante el salto se cambio de par o se salio de la pagina, nada de pintar ni guardar; al
    // cambiar de par el salto se corta (orden 1-084, CTO): se avisa, y el alumno repite el Go to
    if(activePairRef.current!==activePair||!chartMap.current[activePair]){
      if(!llego&&chartMap.current[activePair]) avisa('El salto se ha detenido al cambiar de par.')
      return
    }
    setCurrentTime(e.currentTime);setProgress(Math.round(e.progress*100))
    const cr=chartMap.current[activePair];if(cr)cr.prevCount=0
    updateChart(activePair,e,true)
    // orden 1-153 (fallo 01): las killzones se recalculan con las velas YA pintadas. El salto es asincrono (1-080): si su
    // ultima vela espera a la red (una limit llenada en un reto), React pinta antes con la hora nueva y las velas viejas, y
    // la hora ya no cambia aqui; sin este tick, nada las recalculaba hasta el primer avance. En f5b713b el Go to es sincrono
    setTick(t=>t+1)
    saveProgress(e.currentTime)
  },[activePair,updateChart,saveProgress,id,refreshChallengeStatus,ponAlDia])

  // Etapa 1 (o.5–o.7): con lo economico bloqueado el replay se para; si no, el
  // motor volveria a cerrar en la vela siguiente lo que se acaba de revertir.
  const pausaPorBloqueo=useCallback(()=>{
    Object.values(pairState.current).forEach(ps=>{try{ps?.engine?.pause()}catch{}})
    setIsPlaying(false)
  },[])
  useEffect(()=>{ if(servicio.motivo && servicio.motivo!=='sin_estado') pausaPorBloqueo() },[servicio.motivo])
  const hayAbiertas=()=>Object.values(pairState.current).some(ps=>(ps?.positions?.length||0)+(ps?.orders?.length||0)>0)

  // ── Trading ───────────────────────────────────────────────────────────────────────────────
  // Acciones de trading (closePosition, preview y órdenes límite, drag SL/TP,
  // checkSLTP/checkLimitOrders) viven en useTradingActions (Fase 7, Corte F).
  // API con los mismos nombres: ningún call-site cambia. openPosition y tpPips
  // eran código muerto (cero call-sites) y se eliminan en este corte.
  const {
    closePosition, closePartial, createPositionLines,
    previewOrder, confirmLimitOrder, cancelPreview, handlePositionDragEnd,
    cancelLimitOrder, updatePreviewSl, updatePreviewTp,
    checkSLTP, checkLimitOrders, cancelaOrdenesDeDibujos,
  } = useTradingActions({
    id, activePair, currentPrice, currentTime, lots, preview,
    pairState, chartMap, sessionRef, balanceRef, userIdRef, closePositionRef, checkSLTPRef,
    setBalance, setTick, setPreview, setCtxMenu, refreshChallengeStatus,
    soloLecturaRef, alBloqueo: pausaPorBloqueo, v1Ref,
  })
  // orden 1-136: borrar un dibujo de posicion cancela la orden pendiente que nacio de el (useDrawingTools avisa con los ids)
  drawingHandlersRef.current.alQuitar=cancelaOrdenesDeDibujos

  // Keep refs always pointing to latest values/functions
  balanceRef.current = balance
  useEffect(()=>{
    closePositionRef.current    = closePosition
    checkSLTPRef.current        = checkSLTP
    checkLimitOrdersRef.current = checkLimitOrders
    checkChallengeBreachRef.current = checkChallengeBreach
  })

  // B1: Reset de pairState al cambiar de sesión.
  // useRef sobrevive al cambio de URL /session/[id] (Next.js reutiliza el componente),
  // y el loader de la sesión reutiliza el slot del par si ya existe — heredando
  // positions/orders/engine vivos de la sesión anterior. Esto era el mecanismo del
  // bug B1 lado cliente: tras router.push a la fase hija, el chart de la hija
  // mostraba el flotante de la madre. Reset explícito al cambiar id soluciona.
  useEffect(() => {
    pairState.current = {}
  }, [id])

  // ── Position price lines (entry, SL, TP) ────────────────────────────────────

  function updatePositionLine(posId,pair,type,newPrice,pos){
    // Lines are rendered by HTML overlay — nothing to update in LWC
  }

  // ── Multi-pair ────────────────────────────────────────────────────────────────
  // Bloque D, punto 5: reintentar la carga de un par que fallo (sin recargar la pagina)
  const reintentaPar=useCallback((pair)=>{
    const st=pairState.current[pair]
    if(st) delete st.error
    setTick(t=>t+1)
    loadPair(pair)
  },[loadPair])

  const addPair=useCallback((pair)=>{
    setAddingPair(false)
    if(activePairs.includes(pair)){seleccionaPar(pair);return}
    const nxt={...pairTfRef.current,[pair]:'H1'};pairTfRef.current=nxt;setPairTf(nxt)
    const _next=[...activePairs,pair]
    setActivePairs(_next);setActivePair(pair);marcoDelPar(pair,nxt)
    try{ localStorage.setItem('simPairs:'+id, JSON.stringify(_next)) }catch{}
  },[activePairs,id])

  const removePair=useCallback((pair)=>{
    if(activePairs.length===1) return
    // GOTOG1-03 (orden 1-089): quitar un par borraba sus posiciones y ordenes sin cerrarlas ni cancelarlas. Orden 1-097:
    // la ✕ no se muestra mientras las tenga (SessionTopBar.js) y, por si acaso, aqui no se quita; sin texto que obligue a
    // nada. GOTODESP1-01 (orden 1-099): tampoco con un cierre en vuelo o incierto (lib/sim/quitarPar.js)
    if(parConOperaciones(id,pairState.current[pair]))return
    // orden 1-226 (r4m): antes de destruir su grafico, lo ultimo del par se guarda (si estaba cargado) y el par vuelve a SIN CARGAR:
    // si se vuelve a añadir, su grafico nuevo (vacio) se carga de la base, no se compara con la escena del viejo
    // REV-R1: si el par que se quita NO es el activo, su ultimo cambio ya se guardo al dejar de verse (deja): solo se olvida
    try { if (normPair(activePairRef.current) === normPair(pair) && esDeLaSesionMontada(id, 'los dibujos')) pantallaDibujos().quita(normPair(pair)); else pantallaDibujos().olvida(normPair(pair)) } catch {}
    const cr=chartMap.current[pair];if(cr){cr.dispuesto=true;try{cr.ro?.disconnect()}catch{};try{cr.chart.remove()}catch{};delete chartMap.current[pair]}
    delete pairState.current[pair]
    const next=activePairs.filter(p=>p!==pair);setActivePairs(next)
    try{ localStorage.setItem('simPairs:'+id, JSON.stringify(next)) }catch{}
    if(activePair===pair)seleccionaPar(next[0])
  },[activePairs,activePair,id])

  // ── Shift+Click → activate ruler ─────────────────────────────────────────────
  useEffect(()=>{
    const onMouseDown=(e)=>{
      if(e.button!==0||!e.shiftKey) return
      // Only trigger inside the chart area
      const chartEl=document.querySelector('[data-chart-wrap]')
      if(chartEl&&!chartEl.contains(e.target)) return
      setRulerActive(true)
      setActiveTool('ruler')
    }
    window.addEventListener('mousedown',onMouseDown)
    return()=>window.removeEventListener('mousedown',onMouseDown)
  },[])
  useEffect(()=>{
    const onKey=e=>{
      if(e.target.tagName==='INPUT'||e.target.tagName==='TEXTAREA') return
      // Si la sesión está terminada, bloqueamos atajos de replay para evitar
      // que el alumno avance velas con el teclado y "vea el futuro" del precio.
      if(e.code==='Space'){
        if(challengeLocked) return
        e.preventDefault();handlePlayPause()
      }
      if(e.code==='ArrowRight'){
        if(challengeLocked) return
        handleStep()
      }
      if(e.code==='Escape'){ setActiveTool('cursor'); setRulerActive(false) }
      if(e.code==='Delete'||e.code==='Backspace'){
        let deleted = false
        // Delete custom drawing (text)
        if(selectedDrawingRef.current){
          // Undo: capturar snapshot del drawing custom ANTES de borrarlo.
          const _cid = selectedDrawingRef.current.id
          const _d = drawingsRef.current.find(d=>d.id===_cid)
          if(_d) pushHistory({ sys:'custom', op:'delete', id:_cid, snapshot:{ type:_d.type, points:_d.points, metadata:_d.metadata } })
          removeDrawing(_cid)
          setSelectedDrawing(null)
          deleted = true
        }
        // Delete vendor drawing(s). Si hay VARIOS seleccionados (multi-selección
        // por recuadro ⌘/Ctrl), los borramos todos como un solo paso de historial
        // (groupId común → un ⌘Z los recupera todos). getSelectedLineTools itera
        // por isSelected(), así que devuelve el conjunto real marcado.
        if(deleteSelectedGroup()){
          deleted = true
        } else if(selectedToolRef.current){
          // Borrado individual (un solo dibujo), como hasta ahora.
          const _id = selectedToolRef.current.id
          try{ const t = JSON.parse(pluginRef.current?.getLineToolByID(_id))?.[0]
            if(t) pushHistory({ sys:'vendor', op:'delete', id:_id, snapshot:{ toolType:t.toolType, points:t.points, options:t.options } })
          }catch{}
          removeSelected()
          setSelectedTool(null)
          setSelectedToolCfg(null)
          deleted = true
        }
        // Persist immediately so deletion survives reload
        if(deleted) setTimeout(()=>{ if(saveDrawingsRef.current) saveDrawingsRef.current() }, 100)
      }
      // Cmd/Ctrl+D → duplicar el dibujo seleccionado con offset (estilo TradingView).
      // SIEMPRE preventDefault: bloquea el bookmark del navegador en Mac y Windows.
      // Sin guard de challengeLocked (duplicar no es avanzar replay). Cada rama va
      // en su try/catch: un throw aquí no puede romper el teclado global.
      if((e.metaKey||e.ctrlKey) && e.code==='KeyD'){
        e.preventDefault()
        const tf = pairTfRef.current[activePairRef.current] || 'H1'
        const dt = 3 * (TF_SECS[tf] || 3600)  // +3 barras (afinable en smoke)
        // Rama custom (texto/ruler): selectedDrawingRef.
        if(selectedDrawingRef.current?.id){
          try{
            const orig = drawingsRef.current.find(d=>d.id===selectedDrawingRef.current.id)
            if(orig && orig.points?.length){
              const dPrice = orig.points[0].price * -0.002  // -0.2% del ancla
              const offsetPoints = orig.points.map(p=>({ time: p.time + dt, price: p.price + dPrice }))
              const newD = addDrawing(orig.type, offsetPoints, { ...orig.metadata })
              // v2: la copia nace seleccionada. Estado React puro (sin internos).
              // Coords de pantalla para el pill desde el ancla offseteada de la copia.
              const cr = chartMap.current[activePairRef.current]
              const sc = (cr && newD?.points?.[0]) ? toScreenCoords(cr, newD.points[0].time, newD.points[0].price) : null
              if(newD?.id && sc) setSelectedDrawing({ id:newD.id, x:sc.x, y:sc.y })
              // Undo: una copia es un "create"; deshacerla = borrarla.
              if(newD?.id) pushHistory({ sys:'custom', op:'create', id:newD.id, snapshot:null })
              setTimeout(()=>{ if(saveDrawingsRef.current) saveDrawingsRef.current() }, 100)
            }
          }catch{}
        }
        // Rama vendor (TrendLine, Rectangle, Fib, Path, HorizontalRay): selectedToolRef.
        if(selectedToolRef.current?.id){
          try{
            const t = JSON.parse(pluginRef.current?.getLineToolByID(selectedToolRef.current.id))?.[0]
            // undefined / sin puntos / LongShortPosition (posición de trade) → no-op silencioso.
            if(t && t.points?.length && t.toolType!=='LongShortPosition'){
              const dPrice = t.points[0].price * -0.002  // -0.2% del ancla
              const offsetPoints = t.points.map(p=>({ timestamp: p.timestamp + dt, price: p.price + dPrice }))
              const newId = pluginRef.current.addLineTool(t.toolType, offsetPoints, t.options)
              // Clonar la entrada de drawingTfMap del original para que la copia
              // aparezca en los mismos TFs. Dos formas posibles: array de tfs, u
              // objeto {tfs,cfg,toolKey}. Copia profunda del array de tfs (no
              // compartir referencia con el original).
              if(newId){
                const origEntry = drawingTfMapRef.current[selectedToolRef.current.id]
                if(origEntry){
                  const clone = Array.isArray(origEntry)
                    ? [...origEntry]
                    : { ...origEntry, tfs: Array.isArray(origEntry.tfs) ? [...origEntry.tfs] : origEntry.tfs }
                  setDrawingTfMap(prev=>({ ...prev, [newId]: clone }))
                }
              }
              // v2: la copia nace seleccionada (replica la secuencia interna del plugin).
              // Sincroniza el estado React SOLO si selectTool tuvo éxito; si los internos
              // del fork faltaran (false) la copia queda no-seleccionada sin pill mintiendo.
              if(newId){
                const ok = selectTool(newId)
                if(ok){ setSelectedTool({ id:newId, toolType:t.toolType }); setActiveToolKey(t.toolType) }
              }
              // Undo: una copia es un "create"; deshacerla = borrarla.
              if(newId) pushHistory({ sys:'vendor', op:'create', id:newId, snapshot:null })
              setTimeout(()=>{ if(saveDrawingsRef.current) saveDrawingsRef.current() }, 100)
            }
          }catch{}
        }
      }
      // Cmd/Ctrl+Z → deshacer; Cmd+Shift+Z (Mac) / Ctrl+Y (Win) → rehacer.
      // preventDefault siempre. Sin guard de challengeLocked (no es avanzar replay).
      if((e.metaKey||e.ctrlKey) && e.code==='KeyZ' && !e.shiftKey){
        e.preventDefault(); doUndo()
      }
      if( ((e.metaKey||e.ctrlKey) && e.code==='KeyY') || ((e.metaKey||e.ctrlKey) && e.shiftKey && e.code==='KeyZ') ){
        e.preventDefault(); doRedo()
      }
      // Alt+R (Win/Linux) / Option+R (Mac) → reset viewport TradingView-style.
      // Restaura ventana TF-default custom del simulador (initVisibleRange) +
      // autoScale eje Y. Convención TradingView ratificada empíricamente.
      if(e.altKey && e.code === 'KeyR'){
        e.preventDefault()
        const pair = activePairRef.current
        const cr = chartMap.current[parDeGrafico(pair)]
        if(!cr?.chart) return
        const tf = pairTfRef.current[pair] || 'H1'
        const aggLength = getRealLen()
        if(!aggLength) return
        initVisibleRange(cr, tf, aggLength)
        try { cr.chart.priceScale('right').applyOptions({ autoScale: true }) } catch {}
      }
    }
    window.addEventListener('keydown',onKey)
    return()=>window.removeEventListener('keydown',onKey)
  },[handlePlayPause,handleStep,challengeLocked])

  // Autosave: persistir avance cada 5s si ha cambiado (play, scrubber, etc)
  useEffect(()=>{
    let last=0
    const iv=setInterval(()=>{const e=pairState.current[activePairRef.current]?.engine;if(e?.currentTime&&e.currentTime!==last){last=e.currentTime;saveProgress(e.currentTime)}},5000)
    return()=>clearInterval(iv)
  },[saveProgress])
  useEffect(()=>()=>{
    // Save drawings before unmount (orden 1-226: solo si el par esta cargado; y la pagina queda cerrada: una lectura que llegue
    // despues ya no pinta ni escribe)
    try { if (esDeLaSesionMontada(id, 'los dibujos')) pantallaDibujosRef.current?.sale(normPair(activePairRef.current || sessionRef.current?.pair)); else pantallaDibujosRef.current?.pagina.cierra() } catch {}
    // Etapa 1 (diseño sim-004, o.10): aqui habia un UPDATE de sim_sessions
    // (last_timestamp, balance, timeframe) SIN await ni .then desde b3a1a52
    // (12-abr-2026). El builder de supabase-js solo manda la peticion al hacer
    // then(): esa escritura NUNCA salia. Se borra: la salida no escribe, como de
    // hecho no escribia. El avance lo guarda el autoguardado cada 5 s
    // (usePairData) y el saldo, cada cierre.
    Object.values(pairState.current).forEach(ps=>ps?.engine?.pause())
    // orden 1-130: marcado ANTES de destruirlo; las limpiezas que lleguen despues (p. ej. la primitiva de killzones, que
    // React desmonta tras la pagina) y los rAF pendientes lo miran y no tocan un grafico destruido («Object is disposed»)
    Object.values(chartMap.current).forEach(cr=>{cr.dispuesto=true;try{cr.ro?.disconnect()}catch{};try{cr.chart.remove()}catch{}})
    // sin graficos: un Go to que estuviera esperando (orden 1-080) ve que se salio y no pinta ni guarda
    chartMap.current={}
  },[])

  // ── Computed ──────────────────────────────────────────────────────────────────
  const activePs      = pairState.current[activePair]
  const pendingOrders = activePs?.orders??[]
  const openPositions = activePs?.positions??[]
  const allTrades     = Object.values(pairState.current).flatMap(ps=>ps?.trades??[])
  const unrealized    = openPositions.reduce((s,p)=>s+calcPnl(p.side,p.entry,currentPrice??p.entry,p.lots,activePair),0)
  // Realized = current balance - initial capital (persists across sessions)
  const initialCapital = session ? parseFloat(session.capital||session.balance||10000) : 10000
  const realized      = parseFloat((balance - initialCapital).toFixed(2))
  const activeTf      = pairTf[activePair]||'H1'

  // Si el usuario está autenticado pero no tiene acceso al Simulador, bloqueamos.
  // C04: un fallo al leer el perfil no es «sin acceso»
  if(!authLoading && authError) return <ErrorCarga mensaje={authError} />
  if(!authLoading && !hasAccess) return <NoAccess profile={profile} producto="Simulador" />
  if(errorSesion) return <ErrorCarga mensaje={errorSesion} enlace={{href:'/dashboard',texto:'Volver al dashboard'}} />
  // (bloque D, punto 5: un fallo de velas ya no tapa la sesion: va al par, abajo)

  if(loading) return <AntimatterLoader/>

  return (
    <div style={s.root}>

      {/* Constellation background */}
      <canvas ref={bgCanvasRef} style={s.bgCanvas}/>
      {/* Las estrellas del hub, justo despues del cielo de esta pagina */}
      <Estrellas />

      {/* Etapa 1 (o.5–o.7): mantenimiento, version, estado y avisos */}
      <AvisoServicio estado={servicio} hayAbiertas={hayAbiertas}/>
      {session?.legado===true&&(
        <div data-aviso="legado" style={{position:'fixed',top:12,right:16,zIndex:9999,padding:'6px 12px',borderRadius:6,background:'#1b2440',color:'#9fb4e8',border:'1px solid #34446e',fontSize:12}}>
          {ETIQUETA_LEGADO} · solo lectura
        </div>
      )}

      {/* Bloque D, punto 4: el aviso de cobertura del par activo, 10 s al cargar */}
      <AvisoCobertura estadoPar={pairState.current[activePair]}/>

      {/* Bloque D, punto 5: el fallo de velas del par activo, en su grafico, con reintento */}
      {pairState.current[activePair]?.error ? (
        <div role="alert" style={{position:'absolute',top:'40%',left:'50%',transform:'translate(-50%,-50%)',zIndex:40,
          background:'rgba(4,10,24,0.92)',border:'1px solid rgba(255,90,90,0.5)',borderRadius:8,padding:'14px 18px',
          color:'#ffd6d6',fontSize:13,fontFamily:"'Montserrat',sans-serif",maxWidth:'min(520px, calc(100% - 32px))',textAlign:'center'}}>
          <div style={{marginBottom:10}}>{pairState.current[activePair].error}</div>
          <div style={{fontSize:12,color:'#cfe0ff',marginBottom:10}}>Los demas pares y sus posiciones siguen aqui, en pausa.</div>
          <button onClick={()=>reintentaPar(activePair)} style={{background:'#2d7ef7',color:'#fff',border:'none',borderRadius:6,padding:'6px 14px',cursor:'pointer',fontFamily:'inherit'}}>Reintentar</button>
        </div>
      ) : null}

      {/* CHART — full screen */}
      <div style={s.chartWrap} data-chart-wrap="1">
        {activePairs.map(pair=>(
          <div key={pair}
            ref={el=>{if(el&&!chartMap.current[pair])mountPair(pair,el)}}
            style={{...s.chart,display:pair===activePair?'block':'none'}}
          />
        ))}
        {drawings.filter(d=>d.type==='text').map(d=>{
          const cr=chartMap.current?.[activePair]
          if(!cr) return null
          const sc=toScreenCoords(cr,d.points[0].time,d.points[0].price)
          if(!sc) return null
          const isSelected=selectedDrawing?.id===d.id
          return <div key={d.id}
            style={{position:'absolute',left:sc.x,top:sc.y,transform:'translate(-4px,-100%)',
              zIndex:20,cursor:'grab',userSelect:'none',
              background:'rgba(4,10,24,0.85)',border:`1px solid ${isSelected?'rgba(30,144,255,0.8)':'rgba(30,144,255,0.3)'}`,
              borderRadius:4,padding:'3px 7px',
              color:d.metadata?.color||'#ffffff',
              fontSize:d.metadata?.fontSize||12,
              fontFamily:"'Montserrat',sans-serif",
              whiteSpace:'nowrap'}}
            onMouseDown={e=>{
              if(e.button!==0) return
              e.stopPropagation()
              const startX=e.clientX,startY=e.clientY
              const origTime=d.points[0].time,origPrice=d.points[0].price
              const el=e.currentTarget.parentElement
              const rect=el.getBoundingClientRect()
              const origSc=toScreenCoords(cr,origTime,origPrice)
              let moved=false
              const mv=(ev)=>{
                moved=true
                const dx=ev.clientX-startX,dy=ev.clientY-startY
                if(!origSc) return
                const newCoords=fromScreenCoords(cr,origSc.x+dx,origSc.y+dy)
                if(newCoords) updateDrawing(d.id,{points:[{time:newCoords.time,price:newCoords.price}]})
              }
              const up=(ev)=>{
                window.removeEventListener('mousemove',mv)
                window.removeEventListener('mouseup',up)
                if(moved){setTimeout(()=>{ if(saveDrawingsRef.current) saveDrawingsRef.current() },100)}
                if(!moved){
                  setSelectedDrawing(prev=>prev?.id===d.id?null:{id:d.id,x:ev.clientX,y:ev.clientY-80})
                }
              }
              window.addEventListener('mousemove',mv)
              window.addEventListener('mouseup',up)
              e.preventDefault()
            }}
          >{d.metadata?.text||''}</div>
        })}
        <KillzonesOverlay chartMap={chartMap} activePair={activePair} tick={tick} tfKey={tfKey} dataReady={dataReady} currentTf={pairTf[activePair]||'H1'} currentTime={currentTime}/>
        <RulerOverlay active={rulerActive} onDeactivate={()=>{setRulerActive(false);setActiveTool('cursor')}} chartMap={chartMap} activePair={activePair} chartTick={chartTick} />
        <SelectionBoxOverlay chartMap={chartMap} activePair={activePair} onSelectArea={(box)=>{
          let _ids = []
          try{ _ids = JSON.parse(pluginRef.current?.getSelectedLineTools() || '[]').map(t=>t.id) }catch{}
          const n = _ids.length
          setGroupSel(n > 1 ? { box, count:n, ids:_ids } : null)
        }} />
        <CustomDrawingsOverlay drawings={drawings} chartMap={chartMap} activePair={activePair} tfKey={tfKey} chartTick={chartTick} />
        {!dataReady&&everReadyRef.current&&(
          <div style={s.overlay}><Spin/><span style={s.overlayTxt}>Cargando {activePair}…</span></div>
        )}
        <PositionOverlay
          positions={openPositions}
          pendingOrders={pendingOrders}
          chartMap={chartMap}
          activePair={activePair}
          dataReady={dataReady}
          chartTick={chartTick}
          ocupadas={cola.ocupadas}
          onClosePos={(posId)=>{ const p=openPositions.find(x=>x.id===posId); if(p&&!cola.ocupadas.has(posId)) setCloseModal({posId,pair:activePair,pos:p}) }}
          onCancelOrder={(ordId)=>cancelLimitOrder(ordId,activePair)}
          onDragEnd={handlePositionDragEnd}
        />

      </div>

      {/* DrawingToolbarV2 + DrawingConfigPill ocultos en sesiones terminadas:
          el alumno solo puede ver lo que hizo, no dibujar nuevo. */}
      {!challengeLocked && (<>
      <DrawingToolbarV2
        activeTool={activeTool}
        onToolChange={(id)=>{
          setActiveTool(id)
          setActiveToolKey((id==='cursor'||id==='text'||id==='ruler')?null:id)
          setRulerActive(id==='ruler')
          if(id==='cursor'){setSelectedTool(null);setSelectedToolCfg(null)}
        }}
        onAddTool={(toolKey)=>addTool(toolKey)}
        onRemoveSelected={removeSelected}
        onRemoveAll={()=>{
          // Snapshot de la escena ENTERA antes de borrar (vendor + custom + tfMap), para un ⌘Z deshacible.
          try{
            const _v = exportTools()
            const _c = customDrawingsToJSON()
            const _tf = {...drawingTfMapRef.current}
            const _hasVendor = (()=>{ try{ return JSON.parse(_v||'[]').length>0 }catch{ return false } })()
            const _hasCustom = drawingsRef.current.length>0
            if(_hasVendor || _hasCustom){
              pushHistory({ sys:'clearAll', snapshot:{ v:_v, c:_c, tf:_tf } })
            }
          }catch{}
          removeAll()
          removeAllCustom()
          setDrawingCount(0)
          setSelectedTool(null)
          setSelectedToolCfg(null)
          setSelectedDrawing(null)
          setTimeout(()=>{ if(saveDrawingsRef.current) saveDrawingsRef.current() },100)
        }}
        drawingCount={drawingCount}
        templates={templates}
        onSaveTemplate={async(name)=>{
          const json=exportTools();if(!json||!userIdRef.current)return
          const{data,error}=await supabase.from('sim_drawing_templates').insert({user_id:userIdRef.current,name,data:json}).select().single()
          if(error) avisa('No se ha podido guardar la plantilla. Comprueba tu conexión.')
          if(data)setTemplates(prev=>[...prev,data])
        }}
        onLoadTemplate={(t)=>{if(!t?.data)return;removeAll();importTools(t.data)}}
      />
      <DrawingConfigPill
        selectedTool={groupSel ? null : selectedTool}
        selectedLabel={selectedTool?.id?(()=>{try{const a=JSON.parse(pluginRef.current?.getLineToolByID(selectedTool.id)||'[]');return a?.[0]?.options?.text?.value??''}catch{return ''}})():''}
        toolKey={activeToolKey}
        toolConfig={selectedToolCfg || (activeToolKey?toolConfigs[activeToolKey]:null)}
        onUpdate={(newCfg)=>{
          const tk=activeToolKeyRef.current
          const st=selectedToolRef.current
          if(tk){
            // Etiqueta estilo TradingView: el texto pertenece al DIBUJO, no al tipo.
            // Retocar estilo conserva el texto propio del dibujo seleccionado y no
            // estampa etiquetas viejas del tipo. Solo la edicion explicita de texto
            // (__labelEdit) cambia la etiqueta. El tipo nunca persiste label.
            const {__labelEdit,...rest}=newCfg
            let cfgForTool=rest
            if(st?.id && !__labelEdit){
              try{
                const arr=JSON.parse(pluginRef.current?.getLineToolByID(st.id)||'[]')
                cfgForTool={...rest,label:arr?.[0]?.options?.text?.value??''}
              }catch{}
            }
            updateToolConfig(tk,{...rest,label:''})
            if(st?.id){
              let _before=null
              try{ _before = JSON.parse(pluginRef.current?.getLineToolByID(st.id))?.[0] }catch{}
              if(LINE_TYPES.includes(st.toolType)){
                // Líneas: tocar solo el sub-campo en options reales, preservando la normalización del fork.
                try{
                  const _cur = JSON.parse(pluginRef.current?.getLineToolByID(st.id))?.[0]
                  if(_cur && _cur.options){
                    const nextOpts = JSON.parse(JSON.stringify(_cur.options))
                    nextOpts.line = nextOpts.line || {}
                    if('color' in rest) nextOpts.line.color = rest.color
                    if('width' in rest) nextOpts.line.width = rest.width
                    if('style' in rest) nextOpts.line.style = rest.style
                    if(__labelEdit && 'label' in rest){ nextOpts.text = nextOpts.text || {}; nextOpts.text.value = rest.label }
                    pluginRef.current?.createOrUpdateLineTool(_cur.toolType, _cur.points, nextOpts, st.id)
                  }
                }catch{}
                // refrescar la pill con el nuevo estado real
                try{ const _a2 = JSON.parse(pluginRef.current?.getLineToolByID(st.id))?.[0]; setSelectedToolCfg(deriveLineCfg(_a2?.toolType, _a2?.options)) }catch{}
              } else if(st.toolType === 'Rectangle'){
                // Rectangle: tocar solo el sub-campo en options reales (border.* y background.color),
                // preservando la normalización del fork. Mismo patrón que líneas.
                try{
                  const _cur = JSON.parse(pluginRef.current?.getLineToolByID(st.id))?.[0]
                  if(_cur && _cur.options){
                    const nextOpts = JSON.parse(JSON.stringify(_cur.options))
                    nextOpts.rectangle = nextOpts.rectangle || {}
                    nextOpts.rectangle.border = nextOpts.rectangle.border || {}
                    nextOpts.rectangle.background = nextOpts.rectangle.background || {}
                    if('color' in rest) nextOpts.rectangle.border.color = rest.color
                    if('width' in rest) nextOpts.rectangle.border.width = rest.width
                    if('style' in rest) nextOpts.rectangle.border.style = rest.style
                    if('fillColor' in rest) nextOpts.rectangle.background.color = rest.fillColor
                    if(__labelEdit && 'label' in rest){ nextOpts.text = nextOpts.text || {}; nextOpts.text.value = rest.label }
                    pluginRef.current?.createOrUpdateLineTool(_cur.toolType, _cur.points, nextOpts, st.id)
                  }
                }catch{}
                // refrescar la pill con el nuevo estado real
                try{ const _a2 = JSON.parse(pluginRef.current?.getLineToolByID(st.id))?.[0]; setSelectedToolCfg(deriveLineCfg(_a2?.toolType, _a2?.options)) }catch{}
              } else {
                applyToTool(st.id,tk,cfgForTool)
              }
              try{
                const _after = JSON.parse(pluginRef.current?.getLineToolByID(st.id))?.[0]
                if(_before && _after && JSON.stringify(_before.options)!==JSON.stringify(_after.options)){
                  pushHistory({ sys:'vendor', op:'update', id:st.id,
                    before:{ toolType:_before.toolType, points:_before.points, options:_before.options },
                    after:{ toolType:_after.toolType, points:_after.points, options:_after.options } })
                }
              }catch{}
            }
            // Persist so changes survive reload
            setTimeout(()=>{ if(saveDrawingsRef.current) saveDrawingsRef.current() },150)
          }
        }}
        onOpenConfig={()=>{
          if(activeToolKeyRef.current==='LongShortPosition'&&selectedToolRef.current?.id){
            try{const json=pluginRef.current?.getLineToolByID(selectedToolRef.current.id);const arr=JSON.parse(json);setLongShortModal({toolId:selectedToolRef.current.id,tool:arr?.[0]});}catch{}
          }
        }}
        onDelete={()=>{
          try{ const _id = selectedToolRef.current?.id; if(_id){ const t = JSON.parse(pluginRef.current?.getLineToolByID(_id))?.[0]; if(t) pushHistory({ sys:'vendor', op:'delete', id:_id, snapshot:{ toolType:t.toolType, points:t.points, options:t.options } }) } }catch{}
          removeSelected()
          setSelectedTool(null)
          setSelectedToolCfg(null)
          setTimeout(()=>{ if(saveDrawingsRef.current) saveDrawingsRef.current() },100)
        }}
        visibleTf={selectedTool?.id?(()=>{const e=drawingTfMap[selectedTool.id];return e?Array.isArray(e)?e:e.tfs||['M1','M5','M15','M30','H1','H4','D1']:['M1','M5','M15','M30','H1','H4','D1']})():['M1','M5','M15','M30','H1','H4','D1']}
        onVisibilityChange={(tfs)=>{
          if(!selectedTool?.id||!activeToolKey) return
          try{
            const json=pluginRef.current?.getLineToolByID(selectedTool.id)
            const arr=json?JSON.parse(json):null
            const origCfg=arr?.[0]?.options||toolConfigs[activeToolKey]||{}
            setDrawingTfMap(prev=>({...prev,[selectedTool.id]:{tfs,cfg:origCfg,toolKey:activeToolKey}}))
          }catch{
            setDrawingTfMap(prev=>({...prev,[selectedTool.id]:{tfs,cfg:toolConfigs[activeToolKey]||{},toolKey:activeToolKey}}))
          }
        }}
        onDeselect={()=>{setSelectedTool(null);setSelectedToolCfg(null)}}
        templates={templates}
        onSaveTemplate={async(name)=>{
          const cfg=activeToolKey?toolConfigs[activeToolKey]:{}
          // La plantilla es una FOTO COMPLETA: captura tambien el texto actual
          // del dibujo seleccionado (el tipo ya no persiste label).
          let ownLabel=''
          try{const a=JSON.parse(pluginRef.current?.getLineToolByID(selectedTool?.id)||'[]');ownLabel=a?.[0]?.options?.text?.value??''}catch{}
          const entry=selectedTool?.id?drawingTfMap[selectedTool.id]:null
          const tfsToSave=entry?(Array.isArray(entry)?entry:entry.tfs||null):null
          const cfgWithTf={...cfg,label:ownLabel,...(tfsToSave?{visibleTf:tfsToSave}:{})}
          if(!userIdRef.current) return
          const insRes=await supabase.from('sim_drawing_templates').insert({user_id:userIdRef.current,name,tool_key:activeToolKey,config:JSON.stringify(cfgWithTf),data:'{}'}).select().single()
          if(insRes.error) avisa('No se ha podido guardar la plantilla. Comprueba tu conexión.')
          if(insRes.data)setTemplates(prev=>[...prev,insRes.data])
        }}
        onDeleteTemplate={async(id)=>{
          const{error}=await supabase.from('sim_drawing_templates').delete().eq('id',id)
          if(error){ avisa('No se ha podido borrar la plantilla. Comprueba tu conexión.'); return }
          setTemplates(prev=>prev.filter(t=>t.id!==id))
        }}
        onLoadTemplate={(t)=>{
          if(!t?.config||!activeToolKey) return
          try{
            const cfg=JSON.parse(t.config)
            const {visibleTf:tfs,...cfgWithoutTf}=cfg
            // La plantilla replica TODO lo guardado (texto incluido). El tipo
            // sigue sin persistir label: los dibujos nuevos nacen limpios.
            updateToolConfig(activeToolKey,{...cfgWithoutTf,label:''})
            if(selectedTool?.id){
              applyToTool(selectedTool.id,activeToolKey,{...cfgWithoutTf,label:cfgWithoutTf.label??''})
              if(tfs&&Array.isArray(tfs)){
                const json=pluginRef.current?.getLineToolByID(selectedTool.id)
                const arr=json?JSON.parse(json):null
                const origCfg=arr?.[0]?.options||cfgWithoutTf
                setDrawingTfMap(prev=>({...prev,[selectedTool.id]:{tfs,cfg:origCfg,toolKey:activeToolKey}}))
                const tf=pairTf[activePair]||'H1'
                setToolVisible(selectedTool.id,tfs.includes(tf))
              }
            }
          }catch{}
        }}
      />
      <GroupActionBar sel={groupSel} onDelete={()=>{ deleteSelectedGroup(); setGroupSel(null) }} />
      </>)}
      {longShortModal&&(
        <LongShortModal
          tool={longShortModal.tool}
          toolId={longShortModal.toolId}
          activePair={activePair}
          balance={balance}
          initialBalance={initialCapital}
          isChallenge={!!session?.challenge_type}
          onClose={()=>setLongShortModal(null)}
          onStyleUpdate={(styleOpts)=>{
            const tk='LongShortPosition'
            const cfg={...toolConfigs[tk]}
            if(styleOpts.profitColor) cfg.profitColor=styleOpts.profitColor
            if(styleOpts.stopColor)   cfg.stopColor=styleOpts.stopColor
            if(styleOpts.textColor)   cfg.textColor=styleOpts.textColor
            if(styleOpts.borderWidth) cfg.borderWidth=styleOpts.borderWidth
            updateToolConfig(tk,cfg)
            // Quirúrgico (patrón Rectangle): en vez de applyToTool→buildOptions (que
            // reconstruye y pierde entryPtText/entryStopLossText/cursores/labels),
            // clonamos las options REALES y tocamos SOLO los sub-campos cambiados.
            if(longShortModal.toolId){
              try{
                const _a=JSON.parse(pluginRef.current?.getLineToolByID(longShortModal.toolId))?.[0]
                if(_a?.options&&_a?.points?.length){
                  const o=JSON.parse(JSON.stringify(_a.options))
                  if(styleOpts.profitColor){
                    o.entryPtRectangle.background.color=styleOpts.profitColor
                    o.entryPtRectangle.border.color=styleOpts.profitColor
                  }
                  if(styleOpts.stopColor){
                    o.entryStopLossRectangle.background.color=styleOpts.stopColor
                    o.entryStopLossRectangle.border.color=styleOpts.stopColor
                  }
                  if(styleOpts.textColor) o.textColor=styleOpts.textColor
                  if(styleOpts.borderWidth){
                    o.entryPtRectangle.border.width=styleOpts.borderWidth
                    o.entryStopLossRectangle.border.width=styleOpts.borderWidth
                  }
                  pluginRef.current?.createOrUpdateLineTool('LongShortPosition',_a.points,o,longShortModal.toolId)
                  setSelectedToolCfg(deriveLineCfg(_a.toolType,o))
                }
              }catch(e){console.error('LongShort onStyleUpdate quirúrgico:',e)}
            }
          }}
          onConfirm={(posData)=>{
            setLongShortModal(null)
            // Challenge lockout: no permitir crear orden desde dibujo si terminó
            if(challengeLocked) return
            abreOrden({side:posData.side,entry:posData.entry,pair:activePair,isLimit:true,...posData,dibujo:longShortModal.toolId})
          }}
        />
      )}
      <DrawingContextMenu
        x={drawingCtxMenu?.x}
        y={drawingCtxMenu?.y}
        onOpenConfig={()=>{
          if(activeToolKeyRef.current==='LongShortPosition'&&selectedToolRef.current?.id){
            try{const json=pluginRef.current?.getLineToolByID(selectedToolRef.current.id);const arr=JSON.parse(json);setLongShortModal({toolId:selectedToolRef.current.id,tool:arr?.[0]});}catch{}
          }
        }}
        onDelete={()=>{removeSelected();setSelectedTool(null);setTimeout(()=>{ if(saveDrawingsRef.current) saveDrawingsRef.current() },100)}}
        onClose={()=>setDrawingCtxMenu(null)}
      />

      {/* TOP BAR — extraído a SessionTopBar (Fase 7, Corte C) */}
      <SessionTopBar
        session={session} activePairs={activePairs} activePair={activePair} setActivePair={seleccionaPar}
        pairState={pairState} removePair={removePair} addPair={addPair}
        addingPair={addingPair} setAddingPair={setAddingPair}
      />

      {/* TF BAR */}
      <div className="vidrio" style={s.tfBar}>
        {TF_LIST.map(tf=>(
          <button key={tf} style={{...s.tfBtn,...(activeTf===tf?s.tfActive:{})}}
            onClick={()=>{const n={...pairTfRef.current,[activePair]:tf};pairTfRef.current=n;setPairTf(n);if(id&&esDeLaSesionMontada(id,'el marco temporal'))guardaMarco(tf)}}
          >{tf}</button>
        ))}
        <div style={{flex:1}}/>
        {/* OHLCV hover display */}
        {hoverCandle&&dataReady&&(()=>{
          const isUp=hoverCandle.c>=hoverCandle.o
          const col=isUp?'#2962FF':'#ffffff'
          const fmt=p=>fmtPx(p,activePair)
          return(
            <div style={{display:'flex',gap:10,alignItems:'center',fontSize:10,fontWeight:600,fontFamily:"'Montserrat',sans-serif",marginRight:8}}>
              <span style={{color:'rgba(255,255,255,0.35)'}}>O</span><span style={{color:col}}>{fmt(hoverCandle.o)}</span>
              <span style={{color:'rgba(255,255,255,0.35)'}}>H</span><span style={{color:col}}>{fmt(hoverCandle.h)}</span>
              <span style={{color:'rgba(255,255,255,0.35)'}}>L</span><span style={{color:col}}>{fmt(hoverCandle.l)}</span>
              <span style={{color:'rgba(255,255,255,0.35)'}}>C</span><span style={{color:col}}>{fmt(hoverCandle.c)}</span>
            </div>
          )
        })()}
        {currentTime&&<span style={s.tsBadge}>{fmtTs(currentTime)}</span>}
        {currentPrice&&<span style={s.pxBadge}>{fmtPx(currentPrice,activePair)}</span>}
      </div>

      {/* REPLAY PILL — extraído a ReplayPill (Fase 7, Corte C) */}
      <ReplayPill
        pillPos={pillPos} setPillPos={setPillPos} pillDragRef={pillDragRef}
        isPlaying={isPlaying} challengeLocked={challengeLocked} dataReady={dataReady}
        handlePlayPause={handlePlayPause} handleStep={handleStep} progress={progress}
        speed={speed} handleSpeed={handleSpeed}
        gotoMiss={gotoMiss} gotoOpen={gotoOpen} setGotoOpen={setGotoOpen} gotoDir={gotoDir} setGotoDir={setGotoDir} handleGoTo={handleGoTo}
        guardando={v1Ref.current?.guardando??null}
      />

      {/* BOTTOM BAR — extraído a SessionBottomBar (Fase 7, Corte C) */}
      <SessionBottomBar
        lastTrade={lastTrade} challengeLocked={challengeLocked} setOrderModal={abreOrden}
        currentPrice={currentPrice} activePair={activePair} dataReady={dataReady}
        balance={balance} realized={realized} unrealized={unrealized}
        allTrades={allTrades} challengeStatus={challengeStatus}
        openPositions={openPositions} pendingOrders={pendingOrders}
        showPos={showPos} setShowPos={setShowPos} showOrders={showOrders} setShowOrders={setShowOrders} showTrades={showTrades} setShowTrades={setShowTrades}
      />

      {/* PANELES POS/LIMIT/JOURNAL — extraídos a SessionPanels (Fase 7, Corte C) */}
      <SessionPanels
        showPos={showPos} setShowPos={setShowPos} openPositions={openPositions} closePosition={closePosition}
        currentPrice={currentPrice} activePair={activePair} setCloseModal={setCloseModal} ocupadas={cola.ocupadas}
        showOrders={showOrders} setShowOrders={setShowOrders} pendingOrders={pendingOrders} cancelLimitOrder={cancelLimitOrder}
        showTrades={showTrades} setShowTrades={setShowTrades} allTrades={allTrades} conComision={!!v1Ref.current}
      />

      {/* CONTEXT MENU */}
      {ctxMenu&&(
        <>
          <div style={{position:'fixed',inset:0,zIndex:998}} onClick={()=>setCtxMenu(null)}/>
          <div style={{position:'fixed',left:ctxMenu.x,top:ctxMenu.y,background:'rgba(4,10,24,0.92)',border:'1px solid rgba(30,144,255,0.35)',borderRadius:12,zIndex:999,minWidth:160,overflow:'hidden',boxShadow:'0 8px 40px rgba(0,0,0,0.6)',backdropFilter:'blur(40px)',WebkitBackdropFilter:'blur(40px)',fontFamily:"'Montserrat',sans-serif"}}>
            <div style={{padding:'8px 14px 6px',fontSize:10,fontWeight:700,color:'rgba(255,255,255,0.92)',borderBottom:'1px solid rgba(255,255,255,0.06)'}}>{ctxMenu.price.toFixed(5)}</div>
            {ctxMenu.price<(currentPrice||0)&&!challengeLocked&&(
              <button style={s.ctxItem} onClick={()=>{setCtxMenu(null);abreOrden({side:'BUY',entry:ctxMenu.price,pair:ctxMenu.pair,isLimit:true})}}>
                <span style={{color:'#4da6ff'}}>▲ Buy Limit</span>
                <span style={{color:'#ffffff',fontSize:9}}>{ctxMenu.price.toFixed(5)}</span>
              </button>
            )}
            {ctxMenu.price>(currentPrice||0)&&!challengeLocked&&(
              <button style={s.ctxItem} onClick={()=>{setCtxMenu(null);abreOrden({side:'SELL',entry:ctxMenu.price,pair:ctxMenu.pair,isLimit:true})}}>
                <span style={{color:'#ff6b6b'}}>▼ Sell Limit</span>
                <span style={{color:'#ffffff',fontSize:9}}>{ctxMenu.price.toFixed(5)}</span>
              </button>
            )}
            <button style={{...s.ctxItem,borderTop:'1px solid rgba(255,255,255,0.06)'}} onClick={()=>{setCtxMenu(null);setChartConfigOpen(true)}}>
              <span style={{color:'rgba(255,255,255,0.7)'}}>⚙ Configuración</span>
            </button>
            <button style={{...s.ctxItem,borderTop:'1px solid rgba(255,255,255,0.06)'}} onClick={()=>setCtxMenu(null)}>
              <span style={{color:'#ffffff'}}>Cerrar</span>
            </button>
          </div>
        </>
      )}

      {selectedDrawing&&(()=>{
        const d = drawings.find(x=>x.id===selectedDrawing.id)
        if(!d) return null
        const SPILL={display:'flex',alignItems:'center',gap:4,background:'rgba(255,255,255,0.10)',border:'1px solid rgba(255,255,255,0.22)',borderRadius:12,padding:'6px 10px',backdropFilter:'blur(40px) saturate(220%) brightness(1.1)',WebkitBackdropFilter:'blur(40px) saturate(220%) brightness(1.1)',boxShadow:'0 8px 32px rgba(0,0,0,0.4),inset 0 1px 0 rgba(255,255,255,0.3)',userSelect:'none',fontFamily:"'Montserrat',sans-serif"}
        const SDIV={width:1,height:16,background:'rgba(255,255,255,0.12)',margin:'0 4px',flexShrink:0}
        const sbtn=(active,danger)=>({background:danger?'rgba(239,83,80,0.10)':active?'rgba(41,98,255,0.45)':'rgba(255,255,255,0.06)',border:danger?'1px solid rgba(239,83,80,0.35)':active?'1px solid rgba(41,98,255,0.7)':'1px solid rgba(255,255,255,0.1)',borderRadius:7,color:danger?'#ef5350':'#fff',width:28,height:28,cursor:'pointer',display:'flex',alignItems:'center',justifyContent:'center',padding:0,flexShrink:0,fontFamily:"'Montserrat',sans-serif"})
        const FONT_SIZES=[9,10,11,12,14,16,18,20,24]
        return <>
          <div style={{position:'fixed',inset:0,zIndex:1998}} onClick={()=>setSelectedDrawing(null)}/>
          <div style={{...SPILL,position:'fixed',left:pillPos.x??selectedDrawing.x,top:pillPos.y??selectedDrawing.y,zIndex:1999,cursor:'grab'}} onMouseDown={onTextPillMouseDown}>
            {/* Color */}
            <div style={{display:'flex',flexDirection:'column',alignItems:'center',gap:2}}>
              <span style={{fontSize:7,color:'rgba(255,255,255,0.45)',letterSpacing:0.5}}>COLOR</span>
              <label style={{width:22,height:22,borderRadius:4,cursor:'pointer',border:'1px solid rgba(255,255,255,0.2)',display:'block',background:d.metadata?.color||'#ffffff',overflow:'hidden'}}>
                <input type="color" value={d.metadata?.color||'#ffffff'} onChange={e=>{updateDrawing(d.id,{metadata:{...d.metadata,color:e.target.value}});setTimeout(()=>{ if(saveDrawingsRef.current) saveDrawingsRef.current() },200)}} style={{opacity:0,width:'100%',height:'100%',cursor:'pointer'}}/>
              </label>
            </div>
            <div style={SDIV}/>
            {/* Tamaño */}
            <div style={{display:'flex',flexDirection:'column',alignItems:'center',gap:2}}>
              <span style={{fontSize:7,color:'rgba(255,255,255,0.45)',letterSpacing:0.5}}>TAMAÑO</span>
              <div style={{display:'flex',gap:2}}>
                {FONT_SIZES.map(s=><button key={s} onClick={()=>{updateDrawing(d.id,{metadata:{...d.metadata,fontSize:s}});setTimeout(()=>{ if(saveDrawingsRef.current) saveDrawingsRef.current() },100)}} style={{...sbtn(d.metadata?.fontSize===s),width:'auto',minWidth:20,height:20,fontSize:9,padding:'0 3px'}}>{s}</button>)}
              </div>
            </div>
            <div style={SDIV}/>
            {/* Borrar */}
            <button title="Borrar" style={sbtn(false,true)} onClick={()=>{
              try{ const _d = drawingsRef.current.find(x=>x.id===d.id); if(_d) pushHistory({ sys:'custom', op:'delete', id:d.id, snapshot:{ type:_d.type, points:_d.points, metadata:_d.metadata } }) }catch{}
              removeDrawing(d.id)
              setSelectedDrawing(null)
              setTimeout(()=>{ if(saveDrawingsRef.current) saveDrawingsRef.current() },100)
            }}>
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14H6L5 6"/><path d="M10 11v6M14 11v6"/><path d="M9 6V4h6v2"/></svg>
            </button>
            {/* Cerrar */}
            <button title="Cerrar" style={sbtn(false)} onClick={()=>setSelectedDrawing(null)}>
              <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
            </button>
          </div>
        </>
      })()}

      {textInput&&(
        <>
          <div style={{position:'fixed',inset:0,zIndex:2000}} onClick={()=>setTextInput(null)}/>
          <div style={{position:'fixed',left:textInput.x,top:textInput.y,zIndex:2001,background:'rgba(4,10,24,0.95)',border:'1px solid rgba(30,144,255,0.4)',borderRadius:12,padding:'12px 14px',boxShadow:'0 8px 40px rgba(0,0,0,0.7)',backdropFilter:'blur(40px)',WebkitBackdropFilter:'blur(40px)',fontFamily:"'Montserrat',sans-serif"}}>
            <div style={{fontSize:10,color:'rgba(255,255,255,0.5)',marginBottom:8,fontWeight:600}}>TEXTO</div>
            <input
              autoFocus
              style={{background:'rgba(255,255,255,0.07)',border:'1px solid rgba(30,144,255,0.3)',borderRadius:7,color:'#fff',fontSize:12,padding:'6px 10px',outline:'none',fontFamily:"'Montserrat',sans-serif",width:200}}
              placeholder="Escribe aquí..."
              onKeyDown={e=>{
                if(e.key==='Enter'){textInput.onConfirm(e.target.value);setTextInput(null)}
                if(e.key==='Escape') setTextInput(null)
              }}
            />
            <div style={{fontSize:9,color:'rgba(255,255,255,0.3)',marginTop:6}}>Enter para confirmar · Esc para cancelar</div>
          </div>
        </>
      )}
      <ChartConfigPanel
        open={chartConfigOpen}
        onClose={()=>setChartConfigOpen(false)}
        config={chartConfig}
        onSave={(newConfig)=>{
          saveChartConfig(newConfig)
          applyChartConfig(chartMap, activePair, newConfig)
        }}
      />

      {/* ORDER MODAL */}
      {orderModal&&(
        <OrderModal modal={orderModal} balance={balance}
          initialBalance={initialCapital}
          isChallenge={!!session?.challenge_type}
          currentPrice={currentPrice}
          onClose={()=>setOrderModal(null)}
          onConfirm={(posDatos)=>{
            if(soloLecturaRef.current){ avisa('Esta sesión es del Simulador anterior: solo lectura.'); setOrderModal(null); return }
            // orden 1-119: la entrada, el SL y el TP se ajustan al tick del par (el dibujo da cualquier decimal)
            const posData={...posDatos, sl:alTick(posDatos.sl,orderModal.pair), tp:alTick(posDatos.tp,orderModal.pair)}
            const entradaTick=alTick(orderModal.entry,orderModal.pair)
            if(servicio.motivo && (servicio.motivo!=='sin_estado' || servicio.falloLectura)){ avisa('Las operaciones están en pausa: el simulador no acepta operaciones ahora.'); setOrderModal(null); return }
            // modo v1: abrir es un comando; la posicion o la pendiente se pintan ya (optimista, orden 1-127) con la entrada
            // que enseña el modal y la hora de la pagina, y quedan las del servidor al confirmar (o nada si lo rechaza)
            if(v1Ref.current){
              const m=orderModal
              v1Ref.current.envia(comandoAbrir({pair:m.pair,side:m.isLimit?(m.side==='BUY'?'BUY_LIMIT':'SELL_LIMIT'):m.side,entry:entradaTick,lots:posData.lots,sl:posData.sl,tp:posData.tp,cursor:v1Ref.current.cursor()}),{entry:entradaTick,openTime:currentTime,dibujo:m.dibujo??null})
              if(!m.isLimit){setLastTrade(m.side);setTimeout(()=>setLastTrade(null),700)}
              setOrderModal(null);setTick(t=>t+1)
              return
            }
            if(orderModal.isLimit){
              const ps=pairState.current[orderModal.pair]||{engine:null,ready:false,positions:[],trades:[],orders:[]}
              pairState.current[orderModal.pair]=ps
              if(!ps.orders) ps.orders=[]
              const order={...posData,id:`L${Date.now()}`,pair:orderModal.pair,side:orderModal.side==='BUY'?'BUY_LIMIT':'SELL_LIMIT',entry:entradaTick,createdTime:currentTime,dibujo:orderModal.dibujo??null}
              ps.orders=[...ps.orders,order]
            } else {
              const ps=pairState.current[orderModal.pair]; if(!ps) return
              const posId=`${Date.now()}`
              const newPos={id:posId,pair:orderModal.pair,side:orderModal.side,entry:entradaTick,...posData,openTime:currentTime,initialSlPips:posData.slPips}
              ps.positions=[...ps.positions,newPos]
              createPositionLines(posId,orderModal.pair,newPos)
              setLastTrade(orderModal.side);setTimeout(()=>setLastTrade(null),700)
            }
            setOrderModal(null);setTick(t=>t+1)
          }}
        />
      )}

      {/* CLOSE MODAL */}
      {closeModal&&(
        <CloseModal modal={closeModal} currentPrice={currentPrice}
          onClose={()=>setCloseModal(null)}
          onConfirm={(lotsToClose,note)=>{
            const ps=pairState.current[closeModal.pair]
            const pos=ps?.positions?.find(p=>p.id===closeModal.posId)
            if(!pos||!currentPrice) return
            if(lotsToClose>=pos.lots){
              closePosition(pos.id,'MANUAL',closeModal.pair,currentPrice,note)
            } else {
              // el parcial vive en useTradingActions (closePartial, etapa 1)
              closePartial(pos.id,closeModal.pair,lotsToClose,note)
            }
            // Si es un challenge, refrescar HUD tras cerrar (parcial o total)
            if(sessionRef.current?.challenge_type) refreshChallengeStatus()
            setCloseModal(null)
          }}
        />
      )}

      {tfInput&&<TfInputModal tfInput={tfInput} activeTf={pairTf[activePair]||'H1'}/>}

      {/* CHALLENGE MODALS — pass / fail / passed-all */}
      {challengeModal === 'passed_phase' && challengeStatus && (
        <ChallengePassedPhaseModal
          status={challengeStatus}
          advancing={challengeAdvancing}
          soloLectura={session?.legado===true}
          onAdvance={session?.legado===true?null:async () => { await handleChallengePass() }}
          onClose={() => { setChallengeModal(null); handleGoToDashboard() }}
          onReview={() => { setChallengeModal(null) }}
        />
      )}
      {challengeModal === 'passed_all' && challengeStatus && (
        <ChallengePassedAllModal
          status={challengeStatus}
          advancing={challengeAdvancing}
          onAdvance={session?.legado===true?null:async () => { await handleChallengePass() }}
          onCtaReal={handleCtaRealChallenge}
          onClose={() => { setChallengeModal(null); handleGoToDashboard() }}
          onReview={() => { setChallengeModal(null) }}
        />
      )}
      {challengeModal === 'failed' && challengeStatus && (
        <ChallengeFailedModal
          status={challengeStatus}
          advancing={challengeAdvancing}
          onAdvance={async () => { await handleChallengeFail() }}
          onNewChallenge={handleGoToNewChallenge}
          onClose={() => { setChallengeModal(null) }}
        />
      )}

      {/* Orden 1-179 (b): el cargador «Cargando sesion» tapa la pagina hasta el primer par listo; si el par activo ya tiene su
          error (un año de la sesion que no llego, o su plazo), se quita: debajo estaba el error con «Reintentar» y la pagina se
          quedaba cargando sin final (medido en Chrome: pruebas/navegador/cv03) */}
      {!dataReady&&!everReadyRef.current&&!pairState.current[activePair]?.error&&<AntimatterLoader/>}

      <style>{css}</style>
    </div>
  )
}
