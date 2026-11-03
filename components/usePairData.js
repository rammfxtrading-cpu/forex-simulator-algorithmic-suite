/**
 * components/usePairData.js — núcleo de datos y chart del par (Fase 7, Corte E, s59).
 *
 * Extraído 1:1 de components/_SessionInner.js (baseline 1848, md5 d064177b): saveProgress
 * (persistencia de last_timestamp), loadPair (fetch de velas, ReplayEngine, onTick/onEnd,
 * resume por masterTime con doble protección), updateChart (render full / new-bar / tick
 * con phantoms) y los 2 efectos consumidores (sync al cambiar de par activo + carga inicial).
 * API devuelta con los MISMOS nombres que usaba SessionPage: ningún call-site cambia.
 * El montaje del chart (mountPairRef) y el efecto de cambio de TF se quedan en SessionPage:
 * están entrelazados con el dominio de dibujos/SL-TP y van a su propio corte (decisión s59).
 */

import { useEffect, useCallback, useRef } from 'react'
import { supabase } from '../lib/supabase'
import ReplayEngine from '../lib/replayEngine'
import { saltaA } from '../lib/sim/salto'
import { encola } from '../lib/sim/cola'
import { conPlazo, VENCIDO } from '../lib/sim/plazo'
import { progresoMonotono, siembraProgreso } from '../lib/sim/progreso'
import { puedeEscribir } from '../lib/sim/servicio'
import { avisa, avisaSiError } from '../lib/sim/avisos'
import { modoV1 } from '../lib/sim/v1/bandera'
import { sesionDe, resuelveSesion, escribeFirmada } from '../lib/sim/v1/firma-sesion'
import { esDeLaSesionMontada, instanciaMontada } from '../lib/sim/sesion-montada'
import { fetchSessionCandles, setSeriesData, setMasterTime, getMasterTime } from '../lib/sessionData'
import { fronteraContexto } from '../lib/fronteraContexto'
import { captureSavedRange, initVisibleRange, restoreSavedRange, restoreOnNewBar } from '../lib/chartViewport'
import { applyFullRender, applyTickUpdate, applyNewBarUpdate } from '../lib/chartRender'
import { computePhantomsNeeded } from '../lib/sessionUi'
import { fechaCorta, listaDiasCortos } from '../lib/mercado/calidad.mjs'

export default function usePairData({ generacion, id, session, activePair, pairState, chartMap, sessionRef, activePairRef, pairTfRef, speedRef, checkSLTPRef, checkLimitOrdersRef, checkChallengeBreachRef, setIsPlaying, setCurrentTime, setProgress, setCurrentPrice, setDataReady, setTick, exportTools, refrescaReto, v1Ref }){
  // el refresco del reto con hora (useChallengeFlow), para el salto al volver a un par (orden 1-081)
  const refrescaRetoRef=useRef(refrescaReto); refrescaRetoRef.current=refrescaReto
  const saveProgress=useCallback(async(ts)=>{
    if(!id||!ts) return
    // Etapa 1 (diseño sim-004, d2, o.5, o.7): una sesion legado no escribe; el
    // guardado es una escritura economica (last_timestamp): antes, el estado del
    // servicio; despues, el {error}, que solo avisa
    if(sessionRef.current?.legado===true) return
    // modo v1: el avance lo guarda el servidor (el cursor del estado confirmado); last_timestamp no se escribe. Orden 1-197
    // (PSIMM8-01): se decide por la sesion A LA QUE VA (id), no por la pantalla montada (v1Ref va por detras o por delante
    // al cambiar de sesion); si esa sesion aun no se conoce, como antes
    const sesDestino=sesionDe(id)
    if(sesDestino ? modoV1(sesDestino) : v1Ref?.current) return
    // GOTODESP1-02 (Astra; orden 1-099): el guardado va por la COLA de la sesion, como los cierres (lib/sim/cola.js): ninguna
    // escritura de last_timestamp sale hasta que termina la anterior, y su valor se calcula al salir (el mayor hasta
    // entonces). Asi una peticion antigua no llega despues de una nueva. Lo que no cubre (otra pestaña, otro navegador)
    // lo cierra la sim-005 en la base
    // orden 1-199 (PSIMM9-04): el marco de ESTE guardado, tomado al pedirlo (antes, al salir de la cola: el de la pantalla
    // de ese momento, que podia ser ya otra sesion); y solo para la sesion montada
    const marcoGuardado=pairTfRef.current[activePairRef.current]||"H1"
    // orden 1-203 (PSIMM10-02): al ENVIAR, si su sesion sigue montada, el marco de ese momento (un cambio de marco posterior en
    // la misma sesion no se revierte); si la pantalla ya es de otra sesion (o no se sabe), el tomado al pedirlo (PSIMM9-04)
    // orden 1-204 (PSIMM11-02): si la montada es la MISMA pagina (o no se sabe cual), su marco de ese momento; si es OTRA pagina de
    // esta misma sesion (se volvio A → B → A), el marco de la montada (sus refs, no las de esta pagina vieja)
    const marcoAlEnviar=()=>{const m=instanciaMontada();if(!m||m.id!==String(id))return marcoGuardado;if(m.gen===undefined||m.gen===generacion)return pairTfRef.current[activePairRef.current]||"H1";return m.marco?.()??marcoGuardado}
    if(!esDeLaSesionMontada(id,'el avance de la sesión')) return
    return encola(id, async()=>{
      try{
        // orden 1-117: con plazo; sin respuesta, la cola sigue (el progreso se vuelve a guardar en el siguiente)
        const p=await conPlazo(puedeEscribir())
        if(p===VENCIDO||!p.permitido) return
        // orden 1-197: si la sesion de este id no estaba anotada, se lee (por su id) y una v1 tampoco se escribe aqui
        const ses=sesDestino??await resuelveSesion(id)
        if(modoV1(ses)) return
        // nunca hacia atras (SIMGOTO2-02, lib/sim/progreso.js)
        const r=await conPlazo(escribeFirmada(id,()=>supabase.from('sim_sessions').update({last_timestamp:progresoMonotono(id,ts),timeframe:marcoAlEnviar()}).eq('id',id),ses))
        if(r===VENCIDO){ avisa('No se ha podido guardar el avance de la sesión. Comprueba tu conexión.'); return }
        avisaSiError('el avance de la sesión')(r)
      }catch(e){ avisa('No se ha podido guardar el avance de la sesión. Comprueba tu conexión.') }
    })
  },[id])

  // Bloque D, punto 5 (CTO, 5-oct; Astra, regresion de C04): el fallo de un par
  // se queda EN ESE PAR. Antes iba a setErrorDatos y la pagina entera se
  // sustituia por un error sin pausar el motor del otro par, que seguia
  // operando sin controles. Ahora: se pausan todos los motores, el par guarda
  // su error (lo que ya tuviera, p. ej. trades previos, se conserva) y
  // _SessionInner lo pinta en su grafico con un reintento.
  const falloPar=useCallback((pair,mensaje)=>{
    Object.values(pairState.current).forEach(st=>st?.engine?.pause?.())
    setIsPlaying(false)
    const previo=pairState.current[pair]||{engine:null,positions:[],trades:[],orders:[]}
    pairState.current[pair]={...previo,ready:false,error:mensaje}
    setTick(t=>t+1)
  },[])

  // ── Load pair data ────────────────────────────────────────────────────────────
  // Orden 1-179 (e): UNA sola carga por par en vuelo. Medido en Chrome (pruebas/navegador/cv01): al abrir una sesion, tres
  // disparadores (usePairData :299 y :303 y el montaje del grafico en _SessionInner) llamaban a loadPair antes de que el
  // par quedara «ready» y cada uno pedia todas sus velas (3 peticiones por año) y creaba su motor. Ahora el segundo y los
  // siguientes esperan a la carga en curso; al terminar (bien o con error) se puede volver a cargar (el «Reintentar»)
  const enVuelo=useRef({})
  const loadPair=useCallback((pair)=>{
    const ya=enVuelo.current[pair]; if(ya) return ya
    const p=cargaPar(pair).finally(()=>{ if(enVuelo.current[pair]===p) delete enVuelo.current[pair] })
    enVuelo.current[pair]=p
    return p
  },[])
  const cargaPar=async(pair)=>{
    const sess=sessionRef.current
    if(!sess||pairState.current[pair]?.ready) return
    try{
      // orden 1-179 (d): en modo v1, el grafico pinta del MISMO mercado v1 (manifiesto y version fijados) que valora el
      // motor (pv0.velas: velas.js de la pantalla v1, GET /api/sim/velas), nunca de /api/candles
      const pv0=v1Ref?.current
      const bruto = pv0 ? await pv0.velas({ pair, dateFrom: sess.date_from, dateTo: sess.date_to }) : await fetchSessionCandles({
        pair, dateFrom: sess.date_from, dateTo: sess.date_to
      })
      // orden 1-189 (PSIMM6-01): LA FRONTERA UNICA DEL CONTEXTO (lib/fronteraContexto.js). Nada usa lo cargado sin pasar por aqui:
      // velas canonicas y validas, y los calculos derivados (agregados de todos los timeframes, volumen, killzones) probados; un
      // contexto que falla en cualquier fase se descarta con el aviso del historico y la sesion sigue (cv07 lo vigila en el codigo)
      const result = fronteraContexto(bruto)
      // C04/D5: una respuesta sin velas no es silencio: error visible en el par
      if (!result) { falloPar(pair, `No hay velas de ${pair} para las fechas de esta sesion.`); return }
      // D03: sin velas validas no se crea el motor (no hay sesion «valida»)
      if (result.error) { console.error('[loadPair]', pair, result.error); falloPar(pair, result.error); return }
      const { candles: ordinalCandles, replayTs, toTs } = result

      const engine=new ReplayEngine()
      // If there's a master time (another pair already advanced), use that. Otherwise resume saved position.
      // Doble protección: además de limpiarla al cambiar id, validamos que
      // masterTime caiga dentro del rango temporal de ESTA sesión. Si está fuera
      // (por race condition entre montajes), la ignoramos y caemos al fallback.
      // modo v1: la grafica empieza en el cursor confirmado del servidor (el estado se lee antes)
      const pv=v1Ref?.current; if(pv) await pv.arranca()
      const cursorV1=pv?pv.cursor():null
      const rawMaster = cursorV1 ?? getMasterTime()
      const masterTime = (rawMaster && rawMaster >= replayTs && rawMaster <= toTs) ? rawMaster : null
      // Convert real masterTime/resumeTs to ordinal if needed
      const toOrdinal = (t) => t ?? null  // real timestamps — no conversion needed
      const isOrdinal = (t) => t && t < 1000000000
      const resumeReal = masterTime || (isOrdinal(sess.last_timestamp)?null:sess.last_timestamp) || replayTs
      // lo guardado es el suelo del progreso de esta sesion (SIMGOTO2-02)
      if(!isOrdinal(sess.last_timestamp)) siembraProgreso(id, Number(sess.last_timestamp))
      const resumeTs = toOrdinal(resumeReal) ?? 0
      engine.load(ordinalCandles); engine.seekToTime(resumeTs); engine.speed=speedRef.current
      engine.onTick=()=>{
        // en el salto del Go to (avanzaHasta) el grafico se pinta una vez, al llegar
        if(!engine.saltando) updateChart(pair,engine,false)
        // pieza 6 (SIMMOTOR1-01): en modo v1 el navegador no cierra, no llena ni quema: lo confirma el servidor
        if(!v1Ref?.current){
        checkSLTPRef.current?.(pair,engine)
        // M04 (orden 1-081): una pendiente llenada en esta vela mira su SL/TP en ella, con la regla
        // de la vela de checkSLTP (orden 1-085, lib/sim/vela.js), desde el punto de su entrada
        const llenadas=checkLimitOrdersRef.current?.(pair,engine)
        if(llenadas) checkSLTPRef.current?.(pair,engine,llenadas.desdeIdx,llenadas.ids)
        // Challenge breach intra-vela: si el floating PnL + cerrado supera
        // el cap diario o total, fuerza cierre de TODAS las posiciones al
        // precio exacto donde se cruzó el cap. Estilo FTMO real.
        checkChallengeBreachRef.current?.(pair,engine)
        }
        if(pair===activePairRef.current){
          // orden 1-153 (fallos 01 y 05): en el salto (Go to, Step, puesta al dia) la hora y el progreso se ponen al llegar,
          // como el grafico. El salto corre en microtareas DENTRO del evento del clic: cada setState de aqui salia con
          // prioridad de clic y React pintaba sincrono en cada vela (con las velas sin pintar: las killzones se calculaban con
          // las viejas y no se recalculaban al llegar) y el clic duraba todo el salto (INP). En f5b713b el Go to pinta una vez
          if(!engine.saltando){
          setCurrentTime(engine.currentTime)
          setProgress(Math.round(engine.progress*100))
          }
          // el reloj maestro nunca retrocede (SIMGOTO-03): un par cuyo historico acaba antes no lo baja
          const m=getMasterTime(); if(!m||engine.currentTime>m) setMasterTime(engine.currentTime)
        }
      }
      engine.onEnd=()=>{if(pair===activePairRef.current){setIsPlaying(false);saveProgress(Math.max(engine.currentTime,getMasterTime()||0))}}
      engine.onPausa=()=>{if(pair===activePairRef.current)setIsPlaying(false)}
      const ps={engine,ready:true,positions:[],trades:[],
        lastSLTPIdx: engine.currentIndex,   // start from current — don't re-check history
        lastLimitIdx: engine.currentIndex,
        // Bloque D, punto 4: la sesion llega al tramo actual y los datos acaban
        // antes. Se opera hasta ahi y _SessionInner lo enseña para el par activo.
        // Bloque G, punto 5: con COBERTURA_ESTRICTA apagado la sesion abre con
        // dias incompletos y el aviso los nombra.
        avisoDatos: [
          result.diasIncompletos?.length ? `${pair}: ${result.diasIncompletos.length===1?'dia incompleto':result.diasIncompletos.length+' dias incompletos'} en esta sesion: ${listaDiasCortos(result.diasIncompletos)}. Ahi faltan velas.` : '',
          // CTO 6-oct: sin prometer actualizacion ni fecha de arreglo
          result.tramoAbierto ? `${pair}: datos hasta ${fechaCorta(result.datosHasta)}; despues no hay velas.` : '',
          // orden 1-179 (b): un año que falta FUERA de la sesion (el contexto anterior) no bloquea: se avisa
          result.contextoIncompleto ? `${pair}: no se ha podido cargar el historico anterior a la sesion${result.contextoQueFalta?.length ? ' (' + result.contextoQueFalta.join(', ') + ')' : ''}; el grafico empieza mas tarde.` : '',
        ].filter(Boolean).join(' '),
      }
      pairState.current[pair]=ps
      // modo v1: las posiciones, pendientes y trades del par, los confirmados (el ps de arriba nace vacio)
      v1Ref?.current?.vuelca()
      updateChart(pair,engine,true)
      if(pair===activePairRef.current){
        setDataReady(true);setCurrentTime(engine.currentTime);setProgress(Math.round(engine.progress*100))
        const agg=engine.getAggregated(pairTfRef.current[pair]||'H1')
        setCurrentPrice(agg.slice(-1)[0]?.close??null)
      }
      setTick(t=>t+1)
    }catch(e){
      // C04/D5: fetch rechazado (red) o respuesta ilegible: visible en el par
      console.error('loadPair',pair,e)
      falloPar(pair,`No se han podido cargar las velas de ${pair} (${e?.message||e}). Comprueba tu conexion y reintenta.`)
    }
  }

  // ── Update chart ──────────────────────────────────────────────────────────────
  const updateChart=useCallback((pair,engine,full)=>{
    const cr=chartMap.current[pair]; if(!cr||!engine||cr.dispuesto) return
    const tf=pairTfRef.current[pair]||'H1'
    const agg=engine.getAggregated(tf); if(!agg.length) return
    const prev=cr.prevCount,curr=agg.length
    const _tfMap2={'M1':60,'M3':180,'M5':300,'M15':900,'M30':1800,'H1':3600,'H4':14400,'D1':86400}
    const _tfS2 = _tfMap2[tf]||3600
    const _lastT = agg[agg.length-1].time
    const _lastC = agg[agg.length-1].close
    // Phantoms = velas "futuras" sin movimiento que reservan espacio a la
    // derecha del último precio. CRÍTICO: deben tener OHLC definidos, no
    // sólo `time`. Si sólo tienen time, lightweight-charts intenta hacer
    // autoscale del eje Y leyendo minValue/maxValue de cada bucket y
    // crashea con `Cannot read properties of undefined (reading 'minValue')`.
    // Con OHLC = lastClose se ven como velas plana (línea horizontal) y el
    // autoscale las ignora correctamente.
    const _mkPhantom = (t) => ({ time: t, open: _lastC, high: _lastC, low: _lastC, close: _lastC })

    // Orden 1-141: el desplazamiento del encuadre que produccion (f5b713b) aplica al primer tick tras una vela no
    // consecutiva (abajo). Una vela nueva o un render completo antes de ese tick lo anulan: alli produccion restaura el rango
    const _findeN = cr._findeDesplaza || 0; cr._findeDesplaza = 0
if(full||(curr!==prev&&curr!==prev+1)){
      // Cantidad de phantoms: por defecto 10. Si hay drawings cuyos puntos
      // caen más allá, el effect de cambio de TF setea cr._phantomsNeeded para
      // que el array sea suficientemente largo para renderizarlos correctamente.
      const _phN = cr._phantomsNeeded || 10
      cr._phantomsNeeded = null  // consumir, vuelve a default en próxima llamada
      cr.phantom=Array.from({length:_phN},(_,i)=>_mkPhantom(_lastT+_tfS2*(i+1)))
      const _savedRange = captureSavedRange(cr)
      applyFullRender(cr, agg, cr.phantom)
      if(!cr.hasLoaded){
        initVisibleRange(cr, tf, agg.length)
      } else {
        restoreSavedRange(cr, _savedRange, {full})
      }
    } else if(curr===prev+1){
      // Una vela TF nueva se ha cerrado. Regeneramos las phantoms ANTES de
      // escribir __algSuiteSeriesData para evitar dos cosas críticas:
      //   1. Timestamps DUPLICADOS: si no se regenera, phantom[0].time
      //      coincide con agg[last].time (ambos = _oldLastT + _tfS2). Eso
      //      rompe la búsqueda binaria de interpolateLogicalIndexFromTime
      //      en el plugin de drawings → al arrastrar un rectángulo cerca
      //      de la vela actual, se "estira" hacia el infinito porque el
      //      logical index resuelve a posiciones ambiguas.
      //   2. OHLC desfasado: las phantoms quedarían ancladas al close de
      //      la vela TF anterior → cola plana visible a la derecha.
      // Orden 1-138 (fp01): la vela nueva no es la siguiente de la serie (fin de semana o hueco de
      // mercado: la primera fantasma vieja no cae en su hora). series.update la pondria DETRAS de
      // esas fantasmas, sin lanzar, y el eje enseñaria el sabado hasta la vela siguiente. Se rehace
      // entera en esta misma vela por el fallback de restoreOnNewBar, el mismo setData que ya hace
      // cada vela consecutiva (su update lanza «Cannot update oldest data» en LWC 5).
      const _noConsecutiva = !!cr.phantom?.length && cr.phantom[0].time !== _lastT
      // Orden 1-141 (fp01, encuadre tras pausar): en produccion la vela quedaba DETRAS de las fantasmas viejas y el
      // siguiente tick de esa vela (applyTickUpdate: su update lanza) rehacia la serie con setData sin restaurar el rango:
      // LWC conserva el desplazamiento a la derecha y el rango se movia hacia atras tantos puntos como fantasmas viejas
      // quitaba (M15: 10). Se apunta aqui y se aplica en ese mismo tick
      if (_noConsecutiva) cr._findeDesplaza = cr.phantom.length
      let _phN
      try {
        const tools = JSON.parse(exportTools() || '[]')
        _phN = computePhantomsNeeded(tools, _lastT, _tfS2)
      } catch {
        _phN = cr.phantom?.length || 10
      }
      cr.phantom = Array.from({length:_phN},(_,i)=>_mkPhantom(_lastT+_tfS2*(i+1)))
      setSeriesData([...agg, ...cr.phantom], agg.length)
      restoreOnNewBar(cr, () => {
        if (_noConsecutiva) throw new Error('vela no consecutiva: setData completo')
        applyNewBarUpdate(cr, agg, cr.phantom)
      }, {
        agg,
        mkPhantom: _mkPhantom,
        lastT: _lastT,
        tfS2: _tfS2,
      })
    } else {
      // Within-bucket: actualiza última vela + phantoms in-place (ver applyTickUpdate JSDoc).
      applyTickUpdate(cr, agg, cr.phantom, _lastC)
      if (_findeN) {
        let _r = null
        try { _r = cr.chart.timeScale().getVisibleLogicalRange() } catch {}
        if (_r) restoreSavedRange(cr, { from: _r.from - _findeN, to: _r.to - _findeN })
      }
    }
    cr.prevCount=curr
    if(pair===activePairRef.current) setCurrentPrice(agg[agg.length-1].close)
  },[])

  // Ponerse al dia con el reloj maestro (orden 1-081: un salto como el Go to, vela a vela, no un seekToTime de un solo
  // onTick, o una pendiente de este par no miraria su SL/TP: M04). Al cambiar de par y, SGR6-01 (revision adversarial
  // r6), ANTES de cada orden del alumno (Step, Go to, Play: _SessionInner.js): si una pausa (un cierre rechazado) corto
  // la puesta al dia, el par no avanza desde el pasado: primero se pone al dia. true si esta al dia (su siguiente vela
  // es posterior al maestro; un par con un hueco se queda en su ultima vela <= maestro)
  const ponAlDia=useCallback(async(par)=>{
    const e=pairState.current[par]?.engine; if(!e) return false
    const alDia=()=>{ const m=getMasterTime(), sig=e.candles[e.currentIndex+1]; return !m||!sig||sig.time>m }
    if(alDia()) return true
    await saltaA({engine:e,hasta:getMasterTime(),sid:id,pairState,esReto:!!sessionRef.current?.challenge_type,refresca:(ct)=>refrescaRetoRef.current?.(ct)})
    if(activePairRef.current!==par) return false
    const cr=chartMap.current[par]; if(cr) cr.prevCount=0
    updateChart(par,e,true)
    setIsPlaying(e.isPlaying);setCurrentTime(e.currentTime);setProgress(Math.round(e.progress*100))
    const agg=e.getAggregated(pairTfRef.current[par]||'H1')
    setCurrentPrice(agg.slice(-1)[0]?.close??null);setDataReady(true)
    const m=getMasterTime(); if(!m||e.currentTime>m) setMasterTime(e.currentTime)
    setTick(t=>t+1)
    return alDia()
  },[id,updateChart])

  useEffect(()=>{
    if(!activePair) return
    // SIMGOTO-01 (orden 1-083): un salto de otro par que siga en curso se corta en la vela en que
    // va (como si se hubiera avanzado hasta ahi y despues cambiado de par): nunca dos relojes a la vez
    Object.entries(pairState.current).forEach(([k,o])=>{ if(k!==activePair&&o?.engine?.ocupado) o.engine.pause() })
    const ps=pairState.current[activePair]
    if(ps?.engine){
      // Sync this pair's engine to the current master time (from whichever pair was active before)
      const masterTime = getMasterTime()
      const e=ps.engine, par=activePair
      const sincroniza=()=>{
        setIsPlaying(e.isPlaying);setCurrentTime(e.currentTime)
        setProgress(Math.round(e.progress*100))
        const agg=e.getAggregated(pairTfRef.current[par]||'H1')
        setCurrentPrice(agg.slice(-1)[0]?.close??null);setDataReady(true)
        // el reloj maestro nunca retrocede (SIMGOTO-03): si este par tiene un hueco, se queda en su
        // ultima vela <= maestro y el maestro sigue donde estaba
        const m=getMasterTime(); if(!m||e.currentTime>m) setMasterTime(e.currentTime)
      }
      // SIMGOTO-03 (orden 1-083): cualquier retraso, tambien de una sola vela (antes, > 60 s)
      if(masterTime && masterTime > e.currentTime) {
        ponAlDia(par)
      } else {
        // por delante del maestro (no deberia ocurrir: el par quieto siempre va por detras) NO se
        // rebobina: sus cierres ya ocurrieron; el maestro sube hasta el (SIMGOTO-03)
        sincroniza()
      }
    }else{setDataReady(false);if(sessionRef.current)loadPair(activePair)}
    setTick(t=>t+1)
  },[activePair,loadPair])

  useEffect(()=>{if(session&&activePair)loadPair(activePair)},[session,activePair,loadPair])

  return { saveProgress, loadPair, updateChart, ponAlDia }
}
