/**
 * sim-010 · LA REVISION DEL SERVIDOR EN session_drawings Y session_chart_config · orden 1-226 (PSIMM12b-01..04)
 * PostgreSQL 17 desechable (pruebas/pg-ensayo.mjs, como la sim-009): montaje-v1 + sim-004b (lo de produccion) + sim-005 → 009
 * (sin sus bloques, el orden del corte) y la sim-010 ENTERA con la canonica v15 y la huella del montaje. Datos inventados.
 * El cliente escribe como PostgREST: un rol de LOGIN que no es el dueño (apiprueba) con SET ROLE authenticated y el sub del JWT.
 *   0 tal cual: S010-HUECO; con otra huella, S010-CC
 *   1 ROJO PREVIO: sin sim-010, el cliente pone el updated_at que quiere (repetido o atrasado) y no hay rev
 *   2 aplicar: FIN; huella exacta; la ficha (columnas rev bigint not null default 0, funcion INVOKER sin EXECUTE para el cliente,
 *     disparadores BEFORE INSERT OR UPDATE FOR EACH ROW); las filas de antes, rev 0
 *   3 la semantica, como el cliente (authenticated, RLS): alta → rev 1 aunque mande otra; UPDATE con la rev esperada → +1 y la
 *     devuelve (RETURNING rev); con una rev vieja → 0 filas y nada cambia; el cliente no puede fijar ni la rev ni el updated_at;
 *     otra alumna no la toca; service_role tambien sube la rev; 23505 en el alta repetida
 *   4 dos UPDATE a la vez con la misma rev esperada (dos conexiones): uno escribe y el otro ve 0 filas (no se pierde nada)
 *   5 mutantes (en copias): sin el disparador, el cliente fija la rev (el oraculo 3 lo ve); con «rev = OLD.rev» (sin +1), las dos
 *     escrituras con la misma rev casan (el oraculo 4 lo ve)
 *   6 reejecutar; otra definicion (S010-01); vuelta atras (huella de partida, sin columnas ni disparadores, las filas intactas),
 *     reejecutarla y volver a aplicar
 */
import { readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { spawn, spawnSync } from 'node:child_process'
import { titulo, ver, oraculo, fin, REPO } from './lib.mjs'
import { hayPostgres, BIN } from './pg-ensayo.mjs'
import { montajeV1, L, conUidDelMontaje, deEnsayoV15 } from './montaje-v1.mjs'
import { migracion, vuelta, CUERPO, FIRMA, FICHEROS, TABLAS } from './genera-sim-010.mjs'
import * as CCv from './contexto-v15.mjs'
const CC = CCv.CC
titulo('los .sql son los que genera pruebas/genera-sim-010.mjs; la canonica v15')
for (const [f, t] of [[FICHEROS.migracion, migracion], [FICHEROS.vuelta, vuelta]])
  oraculo('S10', `${f}: identico al generado`, (() => { try { return readFileSync(path.join(REPO, f), 'utf8') === t } catch { return false } })())
{
  const c = CC.comprueba(migracion), v = CC.comprueba(vuelta)
  oraculo('S10', 'dos bloques v15 tal cual y ORIGEN antes de cada escritura (6 y 5); los tres ⟦HUECO s-contexto v15⟧', c.ok && c.n === 2 && c.origenes === 6 && v.ok && v.n === 2 && v.origenes === 5 && CCv.conHuecos(migracion) && CCv.conHuecos(vuelta), JSON.stringify([c, v]))
}
if (!hayPostgres()) { ver('PostgreSQL 17 local: NO hay', false); fin() }
const lee = f => { try { return readFileSync(path.join(REPO, f), 'utf8') } catch { return null } }
const S10 = lee(FICHEROS.migracion), V10 = lee(FICHEROS.vuelta)
if (!oraculo('S10', 'la sim-010 y su vuelta estan en sql/', S10 != null && V10 != null)) fin()
const S4B = conUidDelMontaje(readFileSync(path.join(REPO, 'sql/sim-004b-contrato-v1.sql'), 'utf8'))
const ANTES = ['sql/sim-005-progreso-monotono.sql', 'sql/sim-006-tope-de-pasos.sql', 'sql/sim-007-cierre-v0-sin-v1.sql', 'sql/sim-008-v1-cerradas-y-mantenimiento.sql', 'sql/sim-009-avanzar-fase-v0.sql']
const u = k => `00000000-0000-4000-8000-${String(k).padStart(12, '0')}`
const A = u(1), B = u(2), SA = u(201), SB = u(202), SC = u(203)
const m = montajeV1()
const err1 = r => (r.err || '').split('\n').find(l => /ERROR/.test(l)) ?? r.err
const SP = 'set search_path = pg_catalog, pg_temp;\n'
const mideT = (q, db) => { const r = m.comoEjecutor(db, SP + q); if (!r.ok) throw new Error('medir la huella: ' + r.err.slice(0, 300)); return r.out }
const huella = d => CCv.huella(mideT, d)
const copia = (de, db) => { const r = m.pg.psql(`create database ${db} template ${de}`, 'postgres'); if (!r.ok) throw new Error(`copia ${db}: ${r.err}`); return db }
// como PostgREST: el rol de LOGIN apiprueba (no dueño), SET ROLE <rol> y el sub del JWT; una transaccion por peticion
const ARGS_PSQL = db => ['-h', m.pg.dir, '-p', m.pg.puerto, '-U', 'apiprueba', '-X', '-q', '-tA', '-v', 'ON_ERROR_STOP=1', '-d', db]
const ENV = { PATH: process.env.PATH, LC_ALL: 'en_US.UTF-8', LANG: 'en_US.UTF-8' }
let nf = 0
const fichero = (rol, sub, q) => { const f = path.join(m.pg.dir, `c${++nf}.sql`); writeFileSync(f, `begin; set local role ${rol}; select set_config('request.jwt.claim.sub', ${L(sub ?? '')}, true) \\g /dev/null\n${q}\ncommit;`); return f }
const cliente = (db, q, { rol = 'authenticated', sub = A } = {}) => {
  const r = spawnSync(path.join(BIN, 'psql'), [...ARGS_PSQL(db), '-f', fichero(rol, sub, q)], { encoding: 'utf8', env: ENV })
  return { ok: r.status === 0, out: (r.stdout || '').trim(), err: (r.stderr || '').trim() }
}
const clienteAsync = (db, q, o = {}) => new Promise(res => {
  const h = spawn(path.join(BIN, 'psql'), [...ARGS_PSQL(db), '-f', fichero(o.rol ?? 'authenticated', o.sub ?? A, q)], { env: ENV })
  let out = '', err = ''; h.stdout.on('data', d => { out += d }); h.stderr.on('data', d => { err += d })
  h.on('exit', c => res({ ok: c === 0, out: out.trim(), err: err.trim(), fin: Date.now() }))
})
const fila = (d, t, sid, pair) => m.uno(d, `select coalesce((select rev::text || ' ' || ${t === 'session_drawings' ? 'data' : 'config::text'} || ' ' || (updated_at > now() - interval '1 hour')::text from public.${t} where session_id = ${L(sid)}${pair ? ` and pair = ${L(pair)}` : ''}), '-')`)
const instalaCuerpo = (d, cuerpo) => m.comoEjecutor(d, `create or replace function public.sim_rev_servidor() returns trigger language plpgsql volatile security invoker set search_path = '' as $mut$${cuerpo}$mut$;`)
try {
  m.arranca()
  const P0 = 'p10o'
  m.base(P0)
  m.uno(P0, `grant select on auth.users to pgx; grant usage on schema storage to pgx; grant select on all tables in schema storage to pgx;
    do $r$ begin if not exists (select 1 from pg_roles where rolname = 'apiprueba') then create role apiprueba login noinherit; end if; end $r$; grant authenticated, anon, service_role to apiprueba`)
  const a4 = m.comoEjecutor(P0, S4B)
  ver('control: sim-004b aplicada en el montaje', a4.ok, err1(a4))
  for (const f of ANTES) {
    const r = m.comoEjecutor(P0, deEnsayoV15(readFileSync(path.join(REPO, f), 'utf8')))
    ver(`control: ${path.basename(f)} aplicada (sin bloques; el orden del corte 005 → 009)`, r.ok, err1(r))
  }
  m.alumno(P0, A); m.alumno(P0, B)
  for (const [s, al] of [[SA, A], [SB, A], [SC, B]]) m.uno(P0, `insert into public.sim_sessions (id, user_id, name, pair, timeframe, date_from, date_to, capital, balance, status) values (${L(s)}, ${L(al)}, 'Practica', 'EURUSD', 'H1', '2026-01-01', '2026-02-01', 10000, 10000, 'active')`)
  // una fila de dibujos y una de configuracion de ANTES de la sim-010 (como las de produccion)
  m.uno(P0, `insert into public.session_drawings (session_id, user_id, pair, data, updated_at) values (${L(SA)}, ${L(A)}, 'EURUSD', '{"v":"[]","c":"[]"}', '2026-01-01T00:00:00Z');
    insert into public.session_chart_config (session_id, user_id, config, updated_at) values (${L(SA)}, ${L(A)}, '{"bgColor":"#000000"}', '2026-01-01T00:00:00Z')`)
  ver('control: las sesiones y las filas de antes, en el montaje', m.uno(P0, `select count(*) from public.session_drawings`) === '1' && m.uno(P0, `select count(*) from public.session_chart_config`) === '1')
  const d = copia(P0, 'p10'), dd = copia(P0, 'p10d'), dc = copia(P0, 'p10c'), dr = copia(P0, 'p10r'), dm1 = copia(P0, 'p10m1'), dm2 = copia(P0, 'p10m2')
  const partidaRef = huella(dd)
  const rd = m.comoEjecutor(dd, CCv.sinBloques(S10))
  if (!rd.ok) throw new Error('destino sin bloques: ' + err1(rd))
  const REF = { partida: partidaRef, destino: huella(dd) }
  const H = {}
  for (const db of [d, dc, dm1, dm2]) { const p = huella(db); H[db] = { partida: p, destino: CCv.trasladaDestino(p, REF) } }
  const cambia = CCv.cambiaEntre(REF.partida, REF.destino)
  console.log(`  cambia (montaje): ${JSON.stringify(cambia)}`)
  const propias = k => k === 'dependencias' || k === `fn:${FIRMA}` || TABLAS.some(t => k.includes(`public.${t}`))
  oraculo('S10', 'en el montaje, la sim-010 cambia SOLO las dos tablas (columna y disparador), su funcion y, si el catalogo lo cuenta, «dependencias»',
    cambia.includes(`fn:${FIRMA}`) && TABLAS.every(t => cambia.some(k => k.includes(`public.${t}`))) && cambia.every(propias), JSON.stringify(cambia))

  titulo('0 · tal cual y con otra huella: PARA')
  const r0 = m.comoEjecutor(d, S10)
  oraculo('S10', 'tal cual: ERROR S010-HUECO', !r0.ok && /S010-HUECO: /.test(r0.err), err1(r0))
  const mala = { partida: { ...H[d].partida, 'rel:public.no_existe': '0'.repeat(32) }, destino: { ...H[d].destino, 'rel:public.no_existe': '0'.repeat(32) } }
  const rc = m.comoEjecutor(d, CCv.rellena(S10, mala))
  ver('control: con una huella que no es la de la base, S010-CC', !rc.ok && /S010-CC: .*OTRA en: rel:public\.no_existe/.test(rc.err), err1(rc))

  titulo('1 · ROJO PREVIO: sin sim-010 la version la pone el cliente')
  const p1 = cliente(dr, `update public.session_drawings set data = 'x', updated_at = '2026-01-01T00:00:00Z' where session_id = ${L(SA)} and pair = 'EURUSD' and updated_at = '2026-01-01T00:00:00Z' returning updated_at;
    update public.session_drawings set data = 'y', updated_at = '2026-01-01T00:00:00Z' where session_id = ${L(SA)} and pair = 'EURUSD' and updated_at = '2026-01-01T00:00:00Z' returning updated_at;`)
  ver('ROJO PREVIO: sin sim-010, dos escrituras con el MISMO updated_at del cliente casan las dos (el CAS por reloj no ordena)', p1.ok && p1.out.split('\n').filter(Boolean).length === 2, p1.ok ? p1.out : err1(p1))
  const p1b = cliente(dr, `select rev from public.session_drawings limit 1;`)
  ver('ROJO PREVIO: sin sim-010 no hay columna rev', !p1b.ok && /column "rev" does not exist/.test(p1b.err), err1(p1b))

  titulo('2 · aplicar')
  const r2 = m.comoEjecutor(d, CCv.rellena(S10, H[d]))
  oraculo('S10', 'se aplica: «FIN | sim-010 aplicada…»', r2.ok && /FIN\|sim-010 aplicada/.test(r2.out.split('\n').at(-1).replace(/ \| /, '|')), r2.ok ? r2.out.split('\n').join(' / ') : err1(r2))
  oraculo('S10', 'la base queda EXACTAMENTE en la huella de destino', CCv.cambiaEntre(huella(d), H[d].destino).length === 0, CCv.cambiaEntre(huella(d), H[d].destino).join(', '))
  const ficha = m.uno(d, `select string_agg(x, ' | ' order by x) from (
      select a.attrelid::regclass::text || '.rev ' || format_type(a.atttypid, a.atttypmod) || ' nn=' || a.attnotnull || ' def=' || pg_get_expr(df.adbin, df.adrelid) x
        from pg_attribute a join pg_attrdef df on df.adrelid = a.attrelid and df.adnum = a.attnum where a.attname = 'rev' and a.attrelid in ('public.session_drawings'::regclass, 'public.session_chart_config'::regclass)
      union all select 'fn ' || p.prosecdef || ' ' || p.provolatile::text || ' ' || array_to_string(p.proconfig, ',') || ' ' || (p.prosrc = ${L(CUERPO)}) || ' auth=' || has_function_privilege('authenticated', p.oid, 'EXECUTE') || ' anon=' || has_function_privilege('anon', p.oid, 'EXECUTE')
        from pg_proc p where p.oid = ${L(FIRMA)}::regprocedure
      union all select 'trg ' || tgrelid::regclass || ' ' || tgtype::text || ' ' || tgenabled::text from pg_trigger where tgname = 'sim_rev_servidor') z`)
  oraculo('S10', 'la ficha: rev bigint NOT NULL DEFAULT 0 en las dos; la funcion INVOKER, VOLATILE, search_path vacio, su cuerpo, sin EXECUTE para authenticated ni anon; un disparador BEFORE INSERT OR UPDATE ROW activo en cada tabla',
    ficha === 'fn false v search_path="" true auth=false anon=false | session_chart_config.rev bigint nn=true def=0 | session_drawings.rev bigint nn=true def=0 | trg session_chart_config 23 O | trg session_drawings 23 O', ficha)
  oraculo('S10', 'las filas de antes quedan con rev 0 (y sus datos, igual)', fila(d, 'session_drawings', SA, 'EURUSD').startsWith('0 {"v":"[]","c":"[]"}') && fila(d, 'session_chart_config', SA).startsWith('0 {"bgColor": "#000000"}'), fila(d, 'session_drawings', SA, 'EURUSD') + ' · ' + fila(d, 'session_chart_config', SA))

  titulo('3 · la semantica, como el cliente (authenticated)')
  for (const t of TABLAS) {
    const dib = t === 'session_drawings'
    const col = dib ? 'data' : 'config', val = x => dib ? L(x) : L(JSON.stringify({ k: x })) + '::jsonb'
    const donde = s => `session_id = ${L(s)}${dib ? ` and pair = 'EURUSD'` : ''}`
    const filaDe = s => fila(d, t, s, dib ? 'EURUSD' : null)
    // alta en SB, mandando una rev y un updated_at inventados
    const a1 = cliente(d, `insert into public.${t} (session_id, user_id, ${dib ? 'pair, ' : ''}${col}, rev, updated_at) values (${L(SB)}, ${L(A)}, ${dib ? `'EURUSD', ` : ''}${val('alta')}, 999, '2000-01-01T00:00:00Z') returning rev;`)
    oraculo('S10', `${t} · el alta da rev 1 aunque el cliente mande 999, y el updated_at es el del servidor (no el 2000-01-01 del cliente)`, a1.ok && a1.out === '1' && / true$/.test(filaDe(SB)), a1.ok ? `${a1.out} · ${filaDe(SB)}` : err1(a1))
    const a2 = cliente(d, `insert into public.${t} (session_id, user_id, ${dib ? 'pair, ' : ''}${col}) values (${L(SB)}, ${L(A)}, ${dib ? `'EURUSD', ` : ''}${val('otra alta')}) returning rev;`)
    oraculo('S10', `${t} · un alta repetida: 23505 y la fila no cambia`, !a2.ok && /duplicate key value/.test(a2.err) && filaDe(SB).startsWith('1 '), err1(a2))
    const u1 = cliente(d, `update public.${t} set ${col} = ${val('dos')}, rev = 77, updated_at = '2000-01-01T00:00:00Z' where ${donde(SB)} and rev = 1 returning rev;`)
    oraculo('S10', `${t} · UPDATE … AND rev = 1 RETURNING rev: escribe y devuelve 2 (el 77 y el updated_at del cliente no cuentan)`, u1.ok && u1.out === '2' && / true$/.test(filaDe(SB)) && filaDe(SB).includes('dos'), u1.ok ? `${u1.out} · ${filaDe(SB)}` : err1(u1))
    const f3 = filaDe(SB)
    const u2 = cliente(d, `update public.${t} set ${col} = ${val('vieja')} where ${donde(SB)} and rev = 1 returning rev;`)
    oraculo('S10', `${t} · con la rev vieja (1): 0 filas y nada cambia`, u2.ok && u2.out === '' && filaDe(SB) === f3, u2.ok ? `«${u2.out}» · ${filaDe(SB)}` : err1(u2))
    const u3 = cliente(d, `update public.${t} set rev = 0 where ${donde(SB)} returning rev;`)
    oraculo('S10', `${t} · el cliente no puede fijar la rev (SET rev = 0 → queda 3)`, u3.ok && u3.out === '3' && filaDe(SB).startsWith('3 '), u3.ok ? u3.out : err1(u3))
    const u4 = cliente(d, `update public.${t} set ${col} = ${val('ajena')} where ${donde(SB)} returning rev;`, { sub: B })
    oraculo('S10', `${t} · otra alumna no la toca (RLS): 0 filas y la rev sigue en 3`, u4.ok && u4.out === '' && filaDe(SB).startsWith('3 '), u4.ok ? `«${u4.out}»` : err1(u4))
    const u5 = cliente(d, `update public.${t} set ${col} = ${val('servidor')} where ${donde(SB)} returning rev;`, { rol: 'service_role', sub: '' })
    oraculo('S10', `${t} · service_role tambien sube la rev (4)`, u5.ok && u5.out === '4', u5.ok ? u5.out : err1(u5))
    const u6 = cliente(d, `update public.${t} set ${col} = ${col} where ${donde(SA)} and rev = 0 returning rev;`)
    oraculo('S10', `${t} · la fila de antes (rev 0): el UPDATE con rev = 0 casa y la deja en 1`, u6.ok && u6.out === '1', u6.ok ? u6.out : err1(u6))
  }

  titulo('4 · dos UPDATE a la vez con la misma rev esperada (dos conexiones)')
  const carrera = async db => {
    const q = x => `update public.session_drawings set data = ${L(x)} where session_id = ${L(SB)} and pair = 'EURUSD' and rev = 4 returning rev;`
    const pa = clienteAsync(db, `${q('pestana-1')}\nselect pg_sleep(1.5) \\g /dev/null`)
    await new Promise(r => setTimeout(r, 400))
    const t1 = Date.now(), b = await clienteAsync(db, q('pestana-2')), a = await pa
    return { a, b, espera: b.fin - t1, fila: fila(db, 'session_drawings', SB, 'EURUSD') }
  }
  const x4 = await carrera(d)
  oraculo('S10', 'la segunda espera a la primera; la primera escribe (rev 5) y la segunda ve 0 filas: queda la de la primera (la segunda relee y fusiona)',
    x4.a.ok && x4.b.ok && x4.espera >= 800 && x4.a.out === '5' && x4.b.out === '' && x4.fila.startsWith('5 pestana-1'), `espera ${x4.espera} ms · «${x4.a.out}»/«${x4.b.out}» · ${x4.fila} ${err1(x4.a) || ''}${err1(x4.b) || ''}`)

  titulo('5 · mutantes (en copias): cada oraculo ve su fallo')
  for (const db of [dm1, dm2]) { const r = m.comoEjecutor(db, CCv.rellena(S10, H[db])); ver(`control: sim-010 aplicada en ${db}`, r.ok, err1(r)) }
  m.comoEjecutor(dm1, `drop trigger sim_rev_servidor on public.session_drawings`)
  const mu1 = cliente(dm1, `insert into public.session_drawings (session_id, user_id, pair, data, rev) values (${L(SB)}, ${L(A)}, 'EURUSD', 'x', 999) returning rev;`)
  ver('MUTANTE sin el disparador: el oraculo del alta lo ve (el cliente fija rev 999)', mu1.ok && mu1.out === '999', mu1.ok ? mu1.out : err1(mu1))
  const SIN_MAS = 'NEW.rev := OLD.rev OPERATOR(pg_catalog.+) 1;'
  ver('control: la linea que cambia el mutante esta en el cuerpo', CUERPO.includes(SIN_MAS))
  const i2 = instalaCuerpo(dm2, CUERPO.replace(SIN_MAS, 'NEW.rev := OLD.rev;'))
  m.uno(dm2, `insert into public.session_drawings (session_id, user_id, pair, data) values (${L(SB)}, ${L(A)}, 'EURUSD', 'x'); update public.session_drawings set data = 'x' where session_id = ${L(SB)}; update public.session_drawings set data = 'x' where session_id = ${L(SB)}; update public.session_drawings set data = 'x' where session_id = ${L(SB)}`)
  m.uno(dm2, `alter table public.session_drawings disable trigger sim_rev_servidor; update public.session_drawings set rev = 4 where session_id = ${L(SB)}; alter table public.session_drawings enable trigger sim_rev_servidor`)
  const x5 = await carrera(dm2)
  ver('MUTANTE con «rev = OLD.rev» (sin +1): el oraculo de la carrera lo ve (las dos casan y la primera se pierde)', i2.ok && x5.a.out === '4' && x5.b.out === '4' && x5.fila.startsWith('4 pestana-2'), `${i2.ok ? '' : err1(i2)} «${x5.a.out}»/«${x5.b.out}» · ${x5.fila}`)

  titulo('6 · reejecutar, otra definicion, vuelta atras')
  const r6 = m.comoEjecutor(d, CCv.rellena(S10, H[d]))
  oraculo('S10', 'reejecutar: el mismo informe y nada cambia', r6.ok && r6.out === r2.out && CCv.cambiaEntre(huella(d), H[d].destino).length === 0, err1(r6))
  m.comoEjecutor(dc, `alter table public.session_drawings add column rev bigint`)
  const r7 = m.comoEjecutor(dc, CCv.rellena(S10, H[dc]))
  oraculo('S10', 'una columna rev que no es la suya: ERROR S010-01 y no se toca', !r7.ok && /S010-01: ni partida ni destino/.test(r7.err) && m.uno(dc, `select count(*) from pg_trigger where tgname = 'sim_rev_servidor'`) === '0', err1(r7))
  const v0r = m.comoEjecutor(d, V10)
  oraculo('S10', 'la vuelta tal cual: V010-HUECO', !v0r.ok && /V010-HUECO: /.test(v0r.err), err1(v0r))
  const filas0 = m.uno(d, `select (select count(*) from public.session_drawings)::text || '/' || (select count(*) from public.session_chart_config)::text || ' ' || (select string_agg(data, ',' order by session_id) from public.session_drawings)`)
  const v1r = m.comoEjecutor(d, CCv.rellena(V10, CCv.cruzada(H[d])))
  oraculo('S10', 'vuelta atras: «FIN | sim-010 deshecha…», sin columnas rev ni disparadores ni funcion, la base EXACTAMENTE en la huella de partida; las filas, como estaban',
    v1r.ok && /sim-010 deshecha/.test(v1r.out) && m.uno(d, `select count(*) from pg_attribute where attname = 'rev' and attrelid in ('public.session_drawings'::regclass, 'public.session_chart_config'::regclass) and not attisdropped`) === '0'
    && m.uno(d, `select count(*) from pg_proc where proname = 'sim_rev_servidor'`) === '0' && CCv.cambiaEntre(huella(d), H[d].partida).length === 0
    && m.uno(d, `select (select count(*) from public.session_drawings)::text || '/' || (select count(*) from public.session_chart_config)::text || ' ' || (select string_agg(data, ',' order by session_id) from public.session_drawings)`) === filas0,
    v1r.ok ? CCv.cambiaEntre(huella(d), H[d].partida).join(', ') : err1(v1r))
  const v2r = m.comoEjecutor(d, CCv.rellena(V10, CCv.cruzada(H[d])))
  oraculo('S10', 'reejecutar la vuelta atras: no cambia nada', v2r.ok && CCv.cambiaEntre(huella(d), H[d].partida).length === 0, err1(v2r))
  const r8 = m.comoEjecutor(d, CCv.rellena(S10, H[d]))
  oraculo('S10', 'y volver a aplicarla tras la vuelta: el mismo informe salvo las revs (las filas vuelven a rev 0) y la huella de destino', r8.ok && /FIN\|sim-010 aplicada/.test(r8.out.split('\n').at(-1).replace(/ \| /, '|')) && CCv.cambiaEntre(huella(d), H[d].destino).length === 0 && m.uno(d, `select string_agg(rev::text, ',') from public.session_drawings`) === '0,0', err1(r8))
} finally { m.cierra() }
fin()
