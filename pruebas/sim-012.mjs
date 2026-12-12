/**
 * SIM-012 · LA CONFIRMACION EN SEGUNDO PLANO DEL PLAY LOCAL: el motivo «segundo_plano» (orden 1-335 del CTO, O2). La familia
 * de pruebas de sim-006: los topes, que el motivo nuevo no sirve para saltarse los otros, idempotente, a medias y vuelta atras.
 * PostgreSQL 17 desechable (montaje-v1 + sim-004b + sim-006 sin sus bloques, como la herramienta en la rama) y la sim-012
 * ENTERA con la canonica v15 y la huella del montaje. Las rafagas, en UNA llamada a psql (cada sim_comando en su transaccion).
 * Datos inventados. Nada toca Supabase.
 *   A · los .sql son los generados (pruebas/genera-sim-012.mjs); el cuerpo nuevo es el de sim-006 con SOLO sus cuatro cambios
 *       (al caracter: deshacerlos da el de sim-006); ROJO PREVIO: sin la 012, segundo_plano es un avance mas (5 s, sin tope);
 *       tal cual, S012-HUECO; con otra huella, S012-CC; aplicada: FIN y la base EXACTA en el destino
 *   B · segundo_plano: 2.400 minutos declarados pasan; 2.401 o sin declarar, 422 «sim-012: …» sin efectos; dos en el mismo
 *       segundo: el 2.º 429 demasiados_segundo_plano (reintentar_en_ms) sin efectos; tras 1 s pasa; por alumno; un reintento
 *       con la misma clave da su recibo dentro de la barrera; al confirmar marca segundo_plano_desde y los 5 s
 *   C · no sirve para saltarse nada: goto y checkpoint tras un segundo_plano, 429 demasiados_avances (los 5 s); segundo_plano
 *       no cuenta en la ventana de pasos ni la reinicia (10 pasos + un segundo_plano + el 11.º paso: 429); play sigue con 100
 *       minutos y paso con 1 vela; el servidor (Node) calcula segundo_plano hasta 2.400 minutos y lo declara
 *   D · idempotente; a medias (la columna sin el cuerpo), para sin tocar nada (S012-01, entera y sin bloques; V012-01 la vuelta)
 *   E · la vuelta atras: el catalogo EXACTO de antes, idempotente, y segundo_plano vuelve a ser un avance mas
 *   F · el tope, parametrizado (addenda 18:35): public.sim_tope_segundo_plano() con su ACL; Node = la 012; subirlo a 5.000
 *       con sql/sim-012-tope-N.sql sin tocar sim_comando (4.000 pasan, 5.001 no; idempotente; sin la 012, T012-01; con el
 *       hueco, T012-HUECO); la vuelta atras de la 012 con el tope subido; y bajarlo a 2.400 deja el catalogo de la 012
 */
import { anclados } from './mercado-ancla.mjs'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { titulo, ver, oraculo, fin, importa, REPO, espera } from './lib.mjs'
import { hayPostgres } from './pg-ensayo.mjs'
import { montajeV1, L, conUidDelMontaje } from './montaje-v1.mjs'
import { cerrojoEnMemoria } from './cerrojo-falso.mjs'
import * as G from './genera-sim-012.mjs'
import * as CCv from './contexto-v15.mjs'

const lee = p => readFileSync(path.join(REPO, p), 'utf8')
const sha = t => createHash('sha256').update(t ?? '', 'utf8').digest('hex')
const tx = x => JSON.stringify(x)
titulo('A · los .sql generados y el cuerpo')
for (const [f, t] of [[G.FICHEROS.migracion, G.migracion], [G.FICHEROS.vuelta, G.vuelta]])
  oraculo('SIM012', `A · ${f}: identico al generado`, (() => { try { return lee(f) === t } catch { return false } })())
{
  const c = CCv.CC.comprueba(G.migracion), v = CCv.CC.comprueba(G.vuelta), t = CCv.CC.comprueba(G.subeTope(5000))
  oraculo('SIM012', 'A · dos bloques v15 tal cual y ORIGEN antes de cada escritura (4, 3 y, en el del tope, 1); los tres ⟦HUECO s-contexto v15⟧', c.ok && c.n === 2 && c.origenes === 4 && v.ok && v.n === 2 && v.origenes === 3 && t.ok && t.n === 2 && t.origenes === 1 && CCv.conHuecos(G.migracion) && CCv.conHuecos(G.vuelta) && CCv.conHuecos(G.subeTope(5000)), tx({ c, v, t }))
  // al caracter: el de sim-006 (el aplicado; lo acredita pruebas/sim-006.mjs, sha 1bc4f560…) y, deshaciendo los cuatro cambios, el mismo
  let atras = G.CUERPO_012
  for (const [a, b] of [...G.CAMBIOS].reverse()) atras = atras.split(b).length === 2 ? atras.replace(b, a) : null
  oraculo('SIM012', 'A · el cuerpo nuevo es el de sim-006 (sha 1bc4f560…, el aplicado) con SOLO cuatro cambios: deshacerlos da el de sim-006 al caracter',
    G.SHA.c006.startsWith('1bc4f5605ec58d44') && atras === G.CUERPO_006 && G.CAMBIOS.length === 4 && G.migracion.includes(`$c$${G.CUERPO_012}$c$`) && G.vuelta.includes(`$c$${G.CUERPO_006}$c$`), G.SHA.c006.slice(0, 16))
}
if (!hayPostgres()) { ver('PostgreSQL 17 local: NO hay', false); fin() }

const S4B = conUidDelMontaje(lee('sql/sim-004b-contrato-v1.sql'))
const S006 = CCv.sinBloques(lee('sql/sim-006-tope-de-pasos.sql'))
const APLICA0 = G.migracion, VUELTA0 = G.vuelta
const P = await importa('lib/mercado/publicador-v1.mjs'), PV = await importa('lib/mercado/publica-v1.mjs')
const { minutoCerrado } = await importa('lib/mercado/calidad.mjs')
const CR = await importa('lib/servidor/crear.mjs'), TO = await importa('lib/servidor/tomar.mjs'), SO = await importa('lib/servidor/sobre.mjs')
const CO = await importa('lib/servidor/comando.mjs')
const u = k => `00000000-0000-4000-8000-${String(k).padStart(12, '0')}`
const U = iso => Date.parse(iso) / 1000
const M0 = U('2025-01-06T00:00:00Z'), m = k => M0 + 60 * k
const PX = { AUDCAD: 0.9, AUDUSD: 0.65, EURUSD: 1.1, GBPJPY: 190.5, GBPUSD: 1.3, NZDUSD: 0.6, USDCAD: 1.37, USDCHF: 0.88, USDJPY: 150.2 }
function velas(par) { const o = []; for (let t = M0; t < U('2025-01-10T00:00:00Z'); t += 60) if (!minutoCerrado(t)) o.push({ time: t, open: PX[par], high: PX[par], low: PX[par], close: PX[par], volume: 1 }); return o }
function almacen() { const o = new Map(); return { o, async lee(r) { return o.has(r) ? Buffer.from(o.get(r)) : null }, async sube(r, b, { upsert = false } = {}) { if (!upsert && o.has(r)) return 'existe'; o.set(r, Buffer.from(b)); return 'ok' }, async borra(r) { o.delete(r); return 'ok' }, async lista() { return [...o.keys()] } } }
const mercado = almacen()
await PV.publica({ cerrojo: cerrojoEnMemoria(), almacen: mercado, planes: anclados(SO.PARES.map(par => P.planificaPar({ par, velas: velas(par), texto: '', anterior: null, diasAceptados: new Map() })), '2025-12-31'), dueno: 'mercado-v1-publica', ahora: '2026-10-14T09:00:00.000Z' })

const FIRMA = G.FIRMA
const FOTO = `select pg_catalog.concat_ws(' | ',
  (select encode(sha256(convert_to(p.prosrc, 'UTF8')), 'hex') || ' acl=' || coalesce(p.proacl::text, '-') || ' dueno=' || p.proowner::regrole || ' cfg=' || coalesce(array_to_string(p.proconfig, ','), '-')
          || ' def=' || p.prosecdef || ' vol=' || p.provolatile::text || ' leng=' || (select l.lanname from pg_language l where l.oid = p.prolang) || ' ret=' || p.prorettype::regtype
     from pg_proc p where p.oid = '${FIRMA}'::regprocedure),
  (select string_agg(a.attname || ':' || format_type(a.atttypid, a.atttypmod) || ':' || a.attnotnull || ':' || coalesce(pg_get_expr(d.adbin, d.adrelid), '-') || ':' || coalesce(a.attacl::text, '-'), ',' order by a.attnum)
     from pg_attribute a left join pg_attrdef d on d.adrelid = a.attrelid and d.adnum = a.attnum where a.attrelid = 'public.sim_alumnos'::regclass and a.attnum > 0 and not a.attisdropped),
  (select coalesce(c.relacl::text, '-') || ' rls=' || c.relrowsecurity || '/' || c.relforcerowsecurity || ' dueno=' || c.relowner::regrole from pg_class c where c.oid = 'public.sim_alumnos'::regclass),
  (select string_agg(p.oid::regprocedure::text || '=' || encode(sha256(convert_to(p.prosrc, 'UTF8')), 'hex'), ',' order by p.oid::regprocedure::text) from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname like 'sim\\_%' and p.oid <> '${FIRMA}'::regprocedure))`
const shaCuerpo = `select encode(sha256(convert_to(prosrc, 'UTF8')), 'hex') from pg_proc where oid = '${FIRMA}'::regprocedure`

const AL = u(1), OT = u(2)
let nCmd = 120000
const pg = montajeV1()
try {
  pg.arranca()
  const leeSesion = d => async id => { const t = pg.uno(d, `select row_to_json(s)::text from public.sim_sessions s where id = ${L(id)}`); return t ? JSON.parse(t) : null }
  async function monta(d) {
    pg.base(d)
    pg.uno(d, 'grant select on auth.users to pgx; grant usage on schema storage to pgx; grant select on all tables in schema storage to pgx')
    const a = pg.comoEjecutor(d, S4B), b6 = pg.comoEjecutor(d, S006)
    ver(`control (${d}): sim-004b y sim-006 (sin bloques, como en la rama) aplicadas`, a.ok && b6.ok, (a.err + b6.err).slice(0, 300))
    pg.alumno(d, AL); pg.alumno(d, OT)
    const puertos = { almacen: mercado, rpc: pg.rpc(d), parDeId: pg.parDeId(d), leeSesion: leeSesion(d), ahora: () => Date.parse('2026-10-14T10:00:00Z') }
    const ses = {}
    for (const [actor, sid] of [[AL, u(1201)], [OT, u(1202)]]) {
      const c = await CR.ordenCrear({ actor, cuerpo: { session_id: sid, command_id: u(++nCmd), epoca: 1, name: 'S', pair: 'EUR/USD', timeframe: 'H1', date_from: '2025-01-06', date_to: '2025-12-31', capital: '100000', challenge_type: null }, puertos })
      const t = await TO.ordenTomar({ actor, cuerpo: { session_id: sid, command_id: u(++nCmd), epoca: 1, cliente_id: 'pestana-1', forzar: true }, puertos })
      ver(`control (${d}): sesion de ${actor.slice(-1)} creada y tomada`, c.http === 201 && typeof t.cuerpo?.testigo === 'string')
      ses[actor] = { sid, testigo: t.cuerpo.testigo }
    }
    const version = actor => Number(pg.uno(d, `select version from public.sim_sessions where id = ${L(ses[actor].sid)}`))
    const cmd = (actor, o) => ({ session_id: ses[actor].sid, command_id: u(++nCmd), epoca: 1, cliente_id: 'pestana-1', testigo: ses[actor].testigo, version_esperada: version(actor), ...o })
    const ordena = (actor, o) => CO.ordenComando({ actor, cuerpo: cmd(actor, o), puertos })
    const sinTasa = () => pg.uno(d, 'update public.sim_alumnos set siguiente_avance_desde = null, pasos_ventana_desde = null, pasos_en_ventana = 0' + (pg.uno(d, "select count(*) from pg_attribute where attrelid = 'public.sim_alumnos'::regclass and attname = 'segundo_plano_desde' and not attisdropped") === '1' ? ', segundo_plano_desde = null' : ''))
    // los argumentos de sim_comando de un avance quieto (hasta = el cursor): la misma version y resultado valen para una rafaga
    async function argsQuieto(actor, motivo, tipo = 'avanzar') {
      const fila = await puertos.leeSesion(ses[actor].sid)
      const c = cmd(actor, tipo === 'avanzar' ? { tipo, hasta: fila.estado.reloj.cursor, motivo } : { tipo })
      const v = CO.validaComando(c)
      const resultado = await CO.calcula({ fila, intencion: v.intencion, puertos })
      return k => ({ p_actor: actor, p_session_id: c.session_id, p_command_id: u(800000 + k), p_tipo: tipo, p_sobre: CO.sobreComando(v.intencion), p_epoca: 1,
        p_version_esperada: c.version_esperada, p_cliente_id: 'pestana-1', p_testigo: c.testigo, p_resultado: resultado })
    }
    function rafaga(lista) {
      const s = lista.map(a => `begin; set local role service_role;\nselect public.sim_comando(${Object.entries(a).map(([k, v]) => `${k} => ${L(v)}`).join(', ')})::text;\ncommit;`).join('\n')
      const r = pg.pg.psql(s, d)
      if (!r.ok) throw new Error(r.err)
      return r.out.split('\n').filter(l => l.startsWith('{')).map(l => JSON.parse(l))
    }
    return { d, puertos, ses, ordena, sinTasa, argsQuieto, rafaga, version, uno: q => pg.uno(d, q), foto: () => pg.uno(d, FOTO) }
  }
  const mideT = (q, db) => { const r = pg.comoEjecutor(db, 'set search_path = pg_catalog, pg_temp;\n' + q); if (!r.ok) throw new Error('medir la huella: ' + r.err.slice(0, 300)); return r.out }
  const huella = db => CCv.huella(mideT, db)
  const H = {}
  let REF = null
  const mideH = db => { const partida = huella(db); H[db] = { partida, destino: CCv.trasladaDestino(partida, REF) }; return H[db] }
  function referencia(db) {
    const c = `${db}_ref`, r = pg.pg.psql(`create database ${c} template ${db}`, 'postgres')
    if (!r.ok) throw new Error(`copia ${c}: ${r.err}`)
    const partida = huella(c), s = pg.comoEjecutor(c, CCv.sinBloques(APLICA0))
    if (!s.ok) throw new Error('sim-012 sin bloques en la copia: ' + s.err.slice(0, 300))
    return { partida, destino: huella(c) }
  }
  const aplica = (d, t) => pg.comoEjecutor(d, t ?? CCv.rellena(APLICA0, H[d]))
  const deshaz = (d, t) => pg.comoEjecutor(d, t ?? CCv.rellena(VUELTA0, CCv.cruzada(H[d])))
  const finDe = r => r.out.split('\n').at(-1)
  const errDe = r => (r.err.split('\n').find(l => /ERROR/.test(l)) ?? r.err).replace(/^.*ERROR:\s*/, '')
  const fx = x => x && `${x.http} ${x.motivo ?? ''} ${x.tope ?? ''} ${x.unidad ?? ''} ${x.minutos ?? ''}`.trim()
  const conRes = (f, extra) => k => { const a = f(k); return { ...a, p_resultado: { ...a.p_resultado, resumen: { ...a.p_resultado.resumen, ...extra } } } }
  const sinCampo = (f, campo) => k => { const a = f(k); const r = { ...a.p_resultado.resumen }; delete r[campo]; return { ...a, p_resultado: { ...a.p_resultado, resumen: r } } }

  titulo('A · el rojo de hoy, la guarda y la aplicacion')
  const b = await monta('t12a')
  REF = referencia(b.d); mideH(b.d)
  const copiaDe = db => { const r = pg.pg.psql(`create database ${db} template ${b.d}`, 'postgres'); if (!r.ok) throw new Error(`copia ${db}: ${r.err}`); mideH(db); return { d: db, uno: q => pg.uno(db, q), foto: () => pg.uno(db, FOTO) } }
  const m1 = copiaDe('t12m')
  const cambia = CCv.cambiaEntre(REF.partida, REF.destino)
  console.log(`  cambia (montaje): ${JSON.stringify(cambia)}`)
  oraculo('SIM012', 'A · en el montaje, la sim-012 cambia SOLO sim_comando, sim_alumnos y crea sim_tope_segundo_plano()', cambia.length > 0 && cambia.every(k => /sim_comando|sim_alumnos|sim_tope_segundo_plano|^dependencias$/.test(k)) && cambia.some(k => /fn:public\.sim_comando/.test(k)) && cambia.some(k => /sim_alumnos/.test(k)) && cambia.some(k => /sim_tope_segundo_plano/.test(k)), tx(cambia))
  b.sinTasa()
  ver('control: un goto real para tener cursor (con sim-006)', (await b.ordena(AL, { tipo: 'avanzar', hasta: m(5), motivo: 'goto' })).http === 200)
  b.sinTasa()
  ver('control: el otro alumno tambien', (await b.ordena(OT, { tipo: 'avanzar', hasta: m(5), motivo: 'goto' })).http === 200)
  const antes = b.foto()
  oraculo('SIM012', 'A · en la base, el cuerpo de partida es el de sim-006 (1bc4f560…)', b.uno(shaCuerpo) === G.SHA.c006, b.uno(shaCuerpo).slice(0, 16))
  b.sinTasa()
  const s0 = await b.argsQuieto(AL, 'segundo_plano')
  const r0 = b.rafaga([conRes(s0, { minutos: 5000 })(1), s0(2)])
  oraculo('SIM012', 'A · ROJO PREVIO (sin la 012): segundo_plano es un avance mas: sin tope (5.000 minutos pasan) y el 2.º seguido, 429 demasiados_avances (los 5 s)',
    r0[0]?.http === 200 && r0[1]?.http === 429 && r0[1].motivo === 'demasiados_avances', tx(r0.map(fx)))
  const despuesRojo = b.foto()
  const h = aplica(b.d, APLICA0)
  oraculo('SIM012', 'A · tal cual (con el ⟦HUECO s-contexto v15⟧): para con «S012-HUECO: …» y no toca nada', !h.ok && /^S012-HUECO: /.test(errDe(h)) && b.foto() === despuesRojo, errDe(h).slice(0, 160))
  {
    const mala = { partida: { ...H[b.d].partida, 'rel:public.no_existe': '0'.repeat(32) }, destino: { ...H[b.d].destino, 'rel:public.no_existe': '0'.repeat(32) } }
    const hm = aplica(b.d, CCv.rellena(APLICA0, mala))
    oraculo('SIM012', 'A · con una huella que no es la de la base: «S012-CC: … OTRA en: rel:public.no_existe» y nada', !hm.ok && /^S012-CC: .*OTRA en: rel:public\.no_existe/.test(errDe(hm)) && b.foto() === despuesRojo, errDe(hm).slice(0, 160))
  }
  const a1 = aplica(b.d)
  oraculo('SIM012', 'A · aplicada entera (v15, con la huella del montaje): el informe acaba en FIN | sim-012 aplicada', a1.ok && finDe(a1) === 'FIN|sim-012 aplicada (segundo_plano: 2.400 min y 1 s)', a1.ok ? a1.out.split('\n').slice(-3).join(' / ') : errDe(a1).slice(0, 200))
  oraculo('SIM012', `A · la base queda EXACTAMENTE en la huella de destino, con el cuerpo nuevo (${G.SHA.c012.slice(0, 8)}…) y la columna`, CCv.cambiaEntre(huella(b.d), H[b.d].destino).length === 0 && b.uno(shaCuerpo) === G.SHA.c012 && b.foto().split(' | ')[1] === G.COLS_012.split(',').map(c => c + ':-').join(','),
    CCv.cambiaEntre(huella(b.d), H[b.d].destino).join(', ') + ' · ' + b.foto().split(' | ')[1])
  const despues = b.foto()
  {
    const fq = `select p.prosrc || ' vol=' || p.provolatile::text || ' def=' || p.prosecdef || ' cfg=' || coalesce(array_to_string(p.proconfig, ','), '-') || ' ret=' || p.prorettype::regtype
      || ' dueno=' || (p.proowner = (select proowner from pg_proc where oid = '${FIRMA}'::regprocedure)) || ' anon=' || has_function_privilege('anon', p.oid, 'EXECUTE')
      || ' auth=' || has_function_privilege('authenticated', p.oid, 'EXECUTE') || ' public=' || exists (select from aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a where a.grantee = 0)
      from pg_proc p where p.oid = to_regprocedure('${G.FN_TOPE}')`
    const f = b.uno(fq)
    oraculo('SIM012', 'A · sim_tope_segundo_plano(): «SELECT 2400::integer», STABLE, INVOKER, search_path vacio, integer, del dueño de sim_comando, sin EXECUTE de anon, authenticated ni PUBLIC',
      f === 'SELECT 2400::integer vol=s def=false cfg=search_path="" ret=integer dueno=true anon=false auth=false public=false', f)
    const TO = await importa('lib/sim/v1/topes.mjs')
    oraculo('SIM012', 'A · el tope de Node (TOPE_AVANCE.segundo_plano) es el de la 012 (2.400)', TO.TOPE_AVANCE?.segundo_plano === G.TOPE_MINUTOS && G.TOPE_MINUTOS === 2400, String(TO.TOPE_AVANCE?.segundo_plano))
  }

  titulo('B · segundo_plano: 2.400 minutos y 1 s')
  await espera(1100)
  b.sinTasa()
  const s = await b.argsQuieto(AL, 'segundo_plano')
  const rT = b.rafaga([conRes(s, { minutos: 2401 })(101), sinCampo(s, 'minutos')(102), conRes(s, { minutos: 2400 })(103)])
  oraculo('SIM012', 'B · 2.401 minutos o sin declararlos: 422 avance_demasiado_grande «sim-012: …» con tope 2400 minutos; 2.400: pasa',
    rT[0]?.http === 422 && rT[0].motivo === 'avance_demasiado_grande' && /^sim-012: /.test(rT[0].mensaje ?? '') && rT[0].tope === 2400 && rT[0].unidad === 'minutos' && rT[0].minutos === 2401
    && rT[1]?.http === 422 && rT[1].motivo === 'avance_demasiado_grande' && rT[2]?.http === 200, tx(rT.map(fx)))
  oraculo('SIM012', 'B · los dos rechazos no dejan efectos (sin recibo con sus claves)', Number(b.uno(`select count(*) from public.sim_recibos where command_id in (${L(u(800101))}, ${L(u(800102))})`)) === 0)
  const marca = b.uno(`select (segundo_plano_desde is not null) || ' ' || (siguiente_avance_desde - segundo_plano_desde = interval '5 seconds') from public.sim_alumnos where user_id = ${L(AL)}`)
  oraculo('SIM012', 'B · al confirmarse marca segundo_plano_desde y los 5 s de cualquier avance (siguiente_avance_desde = + 5 s)', marca === 'true true', marca)
  await espera(1100)
  b.sinTasa()
  const s2 = await b.argsQuieto(AL, 'segundo_plano')
  const rB = b.rafaga([s2(111), s2(112)])
  oraculo('SIM012', 'B · dos en el mismo segundo: el 1.º pasa; el 2.º 429 demasiados_segundo_plano «sim-012: …», tope 1, ventana 1000 ms, reintentar_en_ms en (0, 1000]',
    rB[0]?.http === 200 && rB[1]?.http === 429 && rB[1].motivo === 'demasiados_segundo_plano' && /^sim-012: /.test(rB[1].mensaje ?? '') && rB[1].tope === 1 && rB[1].ventana_ms === 1000 && rB[1].reintentar_en_ms > 0 && rB[1].reintentar_en_ms <= 1000, tx(rB.map(x => fx(x) + ' ' + (x.reintentar_en_ms ?? ''))))
  oraculo('SIM012', 'B · el 2.º no deja efectos (sin recibo)', Number(b.uno(`select count(*) from public.sim_recibos where command_id = ${L(u(800112))}`)) === 0)
  const rRep = b.rafaga([s2(111)])[0]
  oraculo('SIM012', 'B · dentro de la barrera, el reintento del 1.º con la MISMA clave da su recibo repetido, no 429', rRep?.http === 200 && rRep.repetido === true, tx({ http: rRep?.http, repetido: rRep?.repetido, motivo: rRep?.motivo }))
  const rOt = b.rafaga([(await b.argsQuieto(OT, 'segundo_plano'))(121)])[0]
  oraculo('SIM012', 'B · por alumno: con la barrera de AL puesta, el segundo_plano del otro alumno pasa', rOt?.http === 200, tx(fx(rOt)))
  await espera(1100)
  const rB2 = b.rafaga([(await b.argsQuieto(AL, 'segundo_plano'))(131)])[0]
  oraculo('SIM012', 'B · tras 1 s vuelve a pasar (sin esperar los 5 s de siguiente_avance_desde)', rB2?.http === 200, tx(fx(rB2)))

  titulo('C · el motivo nuevo no sirve para saltarse los demas')
  await espera(1100)
  b.sinTasa()
  const sC = await b.argsQuieto(AL, 'segundo_plano'), gC = await b.argsQuieto(AL, 'goto'), ckC = await b.argsQuieto(AL, null, 'checkpoint')
  const rC = b.rafaga([sC(201), gC(202), ckC(203)])
  oraculo('SIM012', 'C · goto y checkpoint justo despues de un segundo_plano: 429 demasiados_avances (sus 5 s, como tras cualquier avance)',
    rC[0]?.http === 200 && rC[1]?.http === 429 && rC[1].motivo === 'demasiados_avances' && rC[2]?.http === 429 && rC[2].motivo === 'demasiados_avances', tx(rC.map(fx)))
  await espera(1100)
  b.sinTasa()
  const qP = await b.argsQuieto(AL, 'paso'), sP = await b.argsQuieto(AL, 'segundo_plano')
  const rP = b.rafaga([...[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(k => qP(300 + k)), sP(311), qP(312)])
  oraculo('SIM012', 'C · 10 pasos, un segundo_plano y el 11.º paso en el mismo segundo: los 10 pasan, el segundo_plano pasa (no es un paso) y el 11.º es 429 demasiados_pasos (no reinicia la ventana)',
    rP.length === 12 && rP.slice(0, 10).every(x => x.http === 200) && rP[10]?.http === 200 && rP[11]?.http === 429 && rP[11].motivo === 'demasiados_pasos', tx(rP.map(x => x.http)))
  oraculo('SIM012', 'C · y la ventana de pasos cuenta 10 (el segundo_plano no cuenta)', b.uno(`select pasos_en_ventana from public.sim_alumnos where user_id = ${L(AL)}`) === '10')
  await espera(1100)
  b.sinTasa()
  const pY = await b.argsQuieto(AL, 'play'), pS = await b.argsQuieto(AL, 'paso')
  const rY = b.rafaga([conRes(pY, { minutos: 101 })(401), conRes(pS, { velas: 2 })(402)])
  oraculo('SIM012', 'C · los topes de sim-006, intactos: un play de 101 minutos y un paso de 2 velas, 422 «sim-006: …»',
    rY[0]?.http === 422 && /^sim-006: /.test(rY[0].mensaje ?? '') && rY[0].tope === 100 && rY[1]?.http === 422 && /^sim-006: /.test(rY[1].mensaje ?? '') && rY[1].tope === 1, tx(rY.map(fx)))
  // el servidor (Node): segundo_plano se calcula hasta LIMITES.minutos (2.400) y lo declara; mas lejos, cortado en 2.400
  const fila = await b.puertos.leeSesion(b.ses[AL].sid), base = fila.estado.reloj.cursor
  const v = CO.validaComando({ session_id: b.ses[AL].sid, command_id: u(++nCmd), epoca: 1, cliente_id: 'pestana-1', testigo: b.ses[AL].testigo, version_esperada: Number(fila.version), tipo: 'avanzar', hasta: base + 60 * 4000, motivo: 'segundo_plano' })
  const rS = v.ok ? await CO.calcula({ fila, intencion: v.intencion, puertos: { ...b.puertos, reloj: () => 0 } }) : null
  oraculo('SIM012', 'C · lib/servidor/comando.mjs acepta segundo_plano y lo calcula hasta 2.400 minutos de mercado (cortado y declarado)',
    v.ok && rS?.resumen?.minutos === 2400 && rS.resumen.cortado === true, tx({ v: v.ok ? 'ok' : v.en, minutos: rS?.resumen?.minutos, cortado: rS?.resumen?.cortado }))
  await espera(1100)
  b.sinTasa()
  const real = await b.ordena(AL, { tipo: 'avanzar', hasta: base + 60 * 4000, motivo: 'segundo_plano' })
  oraculo('SIM012', 'C · y la base lo confirma de verdad (200, 2.400 minutos, cortado): lo que hara la pantalla cada 2 s', real.http === 200 && real.cuerpo?.cortado === true, tx({ http: real.http, motivo: real.cuerpo?.motivo, cortado: real.cuerpo?.cortado }))

  titulo('D · idempotente; a medias, para')
  const a2 = aplica(b.d)
  oraculo('SIM012', 'D · aplicarla otra vez: «ya aplicada», el mismo informe y el mismo catalogo', a2.ok && a2.out === a1.out && b.foto() === despues, a2.ok ? 'igual' : errDe(a2).slice(0, 200))
  m1.uno('alter table public.sim_alumnos add column segundo_plano_desde timestamptz')
  const fm = m1.foto()
  const am = aplica(m1.d)
  // como la sim-011 (generada con el mismo molde): el estado (partida/destino) se mira ANTES que el contexto completo; a medias
  // no es ninguno de los dos y para ahi (S012-01), antes de tocar nada
  oraculo('SIM012', 'D · a medias (la columna sin el cuerpo nuevo), entera: para con «S012-01: ni partida ni destino …» sin tocar nada', !am.ok && /^S012-01: ni partida ni destino/.test(errDe(am)) && m1.foto() === fm, errDe(am).slice(0, 160))
  const am0 = aplica(m1.d, CCv.sinBloques(APLICA0))
  oraculo('SIM012', 'D · y sin bloques (la logica de siempre): «S012-01: ni partida ni destino …» sin tocar nada', !am0.ok && /^S012-01: ni partida ni destino/.test(errDe(am0)) && m1.foto() === fm, errDe(am0).slice(0, 160))
  const vm0 = deshaz(m1.d, CCv.sinBloques(VUELTA0))
  oraculo('SIM012', 'D · la vuelta atras sobre esa base tambien para («V012-01») sin tocar nada', !vm0.ok && /^V012-01: /.test(errDe(vm0)) && m1.foto() === fm, errDe(vm0).slice(0, 160))

  titulo('F · el tope, parametrizado: subirlo sin rehacer la 012')
  {
    const refTope = (db, n, sufijo) => {
      const c = `${db}_${sufijo}`, r = pg.pg.psql(`create database ${c} template ${db}`, 'postgres')
      if (!r.ok) throw new Error(`copia ${c}: ${r.err}`)
      const partida = huella(c), x = pg.comoEjecutor(c, CCv.sinBloques(G.subeTope(n)))
      if (!x.ok) throw new Error('tope sin bloques en la copia: ' + x.err.slice(0, 300))
      return { partida, destino: huella(c) }
    }
    const T5 = G.subeTope(5000)
    const fTope = () => b.uno(`select prosrc || ' ' || coalesce(proacl::text, '-') || ' ' || proowner::regrole from pg_proc where oid = to_regprocedure('${G.FN_TOPE}')`)
    const antesT = fTope()
    const th = pg.comoEjecutor(b.d, T5)
    oraculo('SIM012', 'F · sql/sim-012-tope-N.sql tal cual (con el ⟦HUECO s-contexto v15⟧): «T012-HUECO: …» y nada', !th.ok && /^T012-HUECO: /.test(errDe(th)) && b.foto() === despues, errDe(th).slice(0, 160))
    const sinDoce = pg.comoEjecutor(m1.d, CCv.sinBloques(T5))
    oraculo('SIM012', 'F · sobre una base sin la 012 (la de a medias): «T012-01: la sim-012 no esta aplicada …» y nada', !sinDoce.ok && /^T012-01: /.test(errDe(sinDoce)) && m1.foto() === fm, errDe(sinDoce).slice(0, 160))
    const H5 = refTope(b.d, 5000, 't5')
    const t1 = pg.comoEjecutor(b.d, CCv.rellena(T5, H5))
    const fd = b.foto()
    oraculo('SIM012', 'F · subido a 5.000 (v15, con la huella): FIN, sim_comando con el MISMO cuerpo de la 012, y la funcion con el nuevo cuerpo y la MISMA ACL y dueño',
      t1.ok && finDe(t1) === 'FIN|tope de segundo_plano: 5000 minutos' && b.uno(shaCuerpo) === G.SHA.c012 && fTope() === antesT.replace('SELECT 2400::integer', 'SELECT 5000::integer')
      && CCv.cambiaEntre(huella(b.d), H5.destino).length === 0 && CCv.cambiaEntre(H5.partida, H5.destino).every(k => /sim_tope_segundo_plano|^dependencias$/.test(k)),
      t1.ok ? `${finDe(t1)} · ${fTope()} · cambia ${JSON.stringify(CCv.cambiaEntre(H5.partida, H5.destino))}` : errDe(t1).slice(0, 200))
    await espera(1100)
    b.sinTasa()
    const sF = await b.argsQuieto(AL, 'segundo_plano')
    const rF = b.rafaga([conRes(sF, { minutos: 5001 })(701), conRes(sF, { minutos: 4000 })(702)])
    oraculo('SIM012', 'F · con el tope a 5.000: 5.001 declarados, 422 «sim-012: … 5000 minutos» con tope 5000; 4.000 pasan (con 2.400 no pasaban)',
      rF[0]?.http === 422 && rF[0].tope === 5000 && /como mucho a 5000 minutos/.test(rF[0].mensaje ?? '') && rF[1]?.http === 200, tx(rF.map(x => fx(x) + ' ' + (x.mensaje ?? ''))))
    const t2 = pg.comoEjecutor(b.d, CCv.rellena(T5, { partida: H5.destino, destino: H5.destino }))
    oraculo('SIM012', 'F · idempotente: otra vez, «ya tiene ese tope», el mismo FIN y el mismo catalogo', t2.ok && finDe(t2) === finDe(t1) && b.foto() === fd, t2.ok ? 'igual' : errDe(t2).slice(0, 200))
    // la vuelta atras de la 012 con el tope subido (en una copia): el catalogo de antes de la 012
    const cv = `${b.d}_vt`, rc = pg.pg.psql(`create database ${cv} template ${b.d}`, 'postgres')
    if (!rc.ok) throw new Error(`copia ${cv}: ${rc.err}`)
    const vt = pg.comoEjecutor(cv, CCv.sinBloques(VUELTA0))
    oraculo('SIM012', 'F · la vuelta atras de la 012 con el tope a 5.000: FIN y el catalogo EXACTO de antes de la 012 (sin la funcion)',
      vt.ok && finDe(vt) === 'FIN|sim-012 deshecha (sim_comando de sim-006; sin segundo_plano_desde ni su tope)' && pg.uno(cv, FOTO) === antes && pg.uno(cv, `select to_regprocedure('${G.FN_TOPE}') is null`) === 't',
      vt.ok ? finDe(vt) : errDe(vt).slice(0, 200))
    // y bajarlo a 2.400: el catalogo y la huella de la 012 recien aplicada
    const H2 = refTope(b.d, 2400, 't2')
    const t3 = pg.comoEjecutor(b.d, CCv.rellena(G.subeTope(2400), H2))
    oraculo('SIM012', 'F · bajarlo a 2.400 (el mismo fichero con el tope de antes): el catalogo EXACTO de la 012 recien aplicada',
      t3.ok && b.foto() === despues && fTope() === antesT && CCv.cambiaEntre(huella(b.d), H[b.d].destino).length === 0, t3.ok ? CCv.cambiaEntre(huella(b.d), H[b.d].destino).join(', ') : errDe(t3).slice(0, 200))
    oraculo('SIM012', 'F · el generador rechaza un tope que no es entero positivo', [0, -1, 2.5, NaN, 100001].every(n => { try { G.subeTope(n); return false } catch { return true } }))
  }

  titulo('E · la vuelta atras')
  const vh = deshaz(b.d, VUELTA0)
  oraculo('SIM012', 'E · tal cual (con el ⟦HUECO s-contexto v15⟧): para con «V012-HUECO: …» y no toca nada', !vh.ok && /^V012-HUECO: /.test(errDe(vh)) && b.foto() === despues, errDe(vh).slice(0, 160))
  const v1 = deshaz(b.d)
  oraculo('SIM012', 'E · deshecha: FIN | sim-012 deshecha', v1.ok && finDe(v1) === 'FIN|sim-012 deshecha (sim_comando de sim-006; sin segundo_plano_desde ni su tope)', v1.ok ? v1.out.split('\n').slice(-3).join(' / ') : errDe(v1).slice(0, 200))
  oraculo('SIM012', 'E · el catalogo EXACTO de antes (cuerpo de sim-006, ACL, dueño, atributos, columnas, ACL y RLS de la tabla, las demas sim_*) y la huella de partida',
    b.foto() === antes && CCv.cambiaEntre(huella(b.d), H[b.d].partida).length === 0, CCv.cambiaEntre(huella(b.d), H[b.d].partida).join(', '))
  const v2 = deshaz(b.d)
  oraculo('SIM012', 'E · dos veces: el mismo informe y el mismo catalogo', v2.ok && v2.out === v1.out && b.foto() === antes, v2.ok ? 'igual' : errDe(v2).slice(0, 200))
  await espera(1100)
  b.sinTasa()
  const sv = await b.argsQuieto(AL, 'segundo_plano')
  const rv = b.rafaga([sv(501), sv(502)])
  oraculo('SIM012', 'E · segundo_plano vuelve a ser un avance mas: el 2.º seguido, 429 demasiados_avances', rv[0]?.http === 200 && rv[1]?.http === 429 && rv[1].motivo === 'demasiados_avances', tx(rv.map(fx)))
  const a3 = aplica(b.d)
  await espera(1100)
  b.sinTasa()
  const s3 = await b.argsQuieto(AL, 'segundo_plano')
  const r3 = b.rafaga([s3(601), s3(602)])
  oraculo('SIM012', 'E · aplicarla de nuevo tras la vuelta atras: el mismo catalogo que la primera vez y la barrera de 1 s otra vez',
    a3.ok && b.foto() === despues && r3[0]?.http === 200 && r3[1]?.motivo === 'demasiados_segundo_plano', tx(r3.map(fx)))
} finally { pg.cierra() }
fin()
