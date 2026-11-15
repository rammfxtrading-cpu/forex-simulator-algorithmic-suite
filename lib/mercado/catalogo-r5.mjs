// lib/mercado/catalogo-r5.mjs — LEE Y RECALCULA la salida de sql/mercado-r5-catalogo.sql para las PRUEBAS del SQL y para --comprueba (r5f, CORTESTOR5e-01) (corte-storage,
// ronda 4, § 1 y § 4 P7). La puerta (scripts/mercado-v1-puerta.mjs) no se fia de las filas de resumen del SQL: con las
// filas CRUDAS (tabla, rls, rol, arista, politica, disparador) vuelve a calcular el cierre de roles, la condicion
// «cero politicas aplicables + precondiciones de roles» y la huella, con las mismas reglas que el SQL.
import { createHash } from 'node:crypto'

export const CRUDAS = ['tabla', 'rls', 'rol', 'arista', 'politica', 'disparador']
export const ADMINISTRATIVOS = ['service_role', 'authenticator', 'supabase_storage_admin']
export const PRINCIPALES = ['authenticator', 'supabase_storage_admin']
export const CLIENTES = ['anon', 'authenticated']
export const FIN = ['FIN', 'mercado-r5-catalogo', 'solo lectura']

// CSV (RFC 4180, el «Download CSV» del editor de Supabase): comillas dobles, "" dentro, CRLF o LF. → filas de celdas
export function leeCsv(texto) {
  const t = String(texto).replace(/^﻿/, '')
  const filas = []
  let fila = [], celda = '', dentro = false, i = 0, tocada = false
  while (i < t.length) {
    const c = t[i]
    if (dentro) {
      if (c === '"') { if (t[i + 1] === '"') { celda += '"'; i += 2; continue } dentro = false; i++; continue }
      celda += c; i++; continue
    }
    if (c === '"') { if (celda !== '') throw new Error('CSV mal formado: comilla en medio de una celda'); dentro = true; tocada = true; i++; continue }
    if (c === ',') { fila.push(celda); celda = ''; tocada = true; i++; continue }
    if (c === '\r' && t[i + 1] === '\n') { i++; continue }
    if (c === '\n') { fila.push(celda); filas.push(fila); fila = []; celda = ''; tocada = false; i++; continue }
    celda += c; tocada = true; i++
  }
  if (dentro) throw new Error('CSV mal formado: comilla sin cerrar')
  if (tocada || celda !== '' || fila.length) { fila.push(celda); filas.push(fila) }
  return filas
}

// las filas del CSV → [{ seccion, objeto, detalle }]. Exige la cabecera exacta y 3 celdas por fila
export function filasDeCsv(texto) {
  const f = leeCsv(texto)
  if (!f.length || f[0].join(',') !== 'seccion,objeto,detalle') throw new Error('CSV: la cabecera no es «seccion,objeto,detalle»')
  return f.slice(1).map((c, k) => {
    if (c.length !== 3) throw new Error(`CSV: la fila ${k + 2} no tiene 3 celdas`)
    return { seccion: c[0], objeto: c[1], detalle: c[2] }
  })
}

// «a=1;b=x» → { a: '1', b: 'x' }, con las claves EXACTAS que se piden (ni una mas ni una menos)
function campos(detalle, claves, donde) {
  const o = {}
  for (const par of detalle.split(';')) {
    const k = par.indexOf('=')
    if (k <= 0) throw new Error(`${donde}: detalle mal formado`)
    o[par.slice(0, k)] = par.slice(k + 1)
  }
  const tiene = Object.keys(o).sort().join(','), pide = [...claves].sort().join(',')
  if (tiene !== pide) throw new Error(`${donde}: campos ${tiene}, se esperaban ${pide}`)
  return o
}
const oid = (x, donde) => { if (!/^\d+$/.test(x)) throw new Error(`${donde}: oid no numerico`); return x }
const bool = (x, donde) => { if (x !== 'true' && x !== 'false') throw new Error(`${donde}: booleano no valido`); return x === 'true' }
const oids = (x, donde) => { const m = /^\{(\d+(,\d+)*)?\}$/.exec(x); if (!m) throw new Error(`${donde}: lista de oids no valida`); return m[1] ? m[1].split(',') : [] }

// orden de bytes (el «collate "C"» del SQL), campo a campo
const cmpC = (a, b) => Buffer.compare(Buffer.from(a, 'utf8'), Buffer.from(b, 'utf8'))
export const huellaDe = crudas => createHash('md5').update(
  [...crudas].sort((x, y) => cmpC(x.seccion, y.seccion) || cmpC(x.objeto, y.objeto) || cmpC(x.detalle, y.detalle))
    .map(f => `${f.seccion}|${f.objeto}|${f.detalle}`).join('\n')).digest('hex')

// la evaluacion completa → { problemas: [...], huella, huellaDeclarada, hora, aplicables, cierre: [nombres], rls }
export function evalua(filas) {
  const problemas = []
  const de = s => filas.filter(f => f.seccion === s)
  const crudas = filas.filter(f => CRUDAS.includes(f.seccion))
  const conocidas = new Set([...CRUDAS, 'politicas-cliente', 'roles-cliente', 'cierre', 'hora', 'huella', 'FIN'])
  for (const f of filas) if (!conocidas.has(f.seccion)) problemas.push(`seccion desconocida «${f.seccion}»`)
  const ultima = filas.at(-1)
  if (!ultima || ultima.seccion !== FIN[0] || ultima.objeto !== FIN[1] || ultima.detalle !== FIN[2]) problemas.push('la ultima fila no es «FIN | mercado-r5-catalogo | solo lectura»')
  let roles = new Map(), aristas = [], tablas = new Map(), rls = new Map(), politicas = []
  for (const sec of ['tabla', 'rls', 'politica', 'disparador', 'rol']) {
    const vistos = new Set()
    for (const f of de(sec)) { if (vistos.has(f.objeto)) problemas.push(`${sec} ${f.objeto}: repetida`); vistos.add(f.objeto) }
  }
  try {
    for (const f of de('rol')) {
      const c = campos(f.detalle, ['oid', 'super', 'bypass'], `rol ${f.objeto}`)
      const o = oid(c.oid, `rol ${f.objeto}`)
      if (roles.has(o)) throw new Error(`rol ${f.objeto}: oid repetido`)
      roles.set(o, { nombre: f.objeto, super: bool(c.super, 'rol'), bypass: bool(c.bypass, 'rol') })
    }
    for (const f of de('arista')) { const c = campos(f.detalle, ['roleid', 'member'], `arista ${f.objeto}`); aristas.push({ roleid: oid(c.roleid, 'arista'), member: oid(c.member, 'arista') }) }
    for (const f of de('tabla')) { const c = campos(f.detalle, ['oid', 'force', 'dueno'], `tabla ${f.objeto}`); tablas.set(f.objeto, { oid: oid(c.oid, 'tabla'), force: bool(c.force, 'tabla'), dueno: oid(c.dueno, 'tabla') }) }
    for (const f of de('rls')) rls.set(f.objeto, bool(f.detalle, `rls ${f.objeto}`))
    for (const f of de('politica')) { const c = campos(f.detalle, ['cmd', 'permisiva', 'roles', 'using', 'check'], `politica ${f.objeto}`); politicas.push({ nombre: f.objeto, roles: oids(c.roles, `politica ${f.objeto}`) }) }
    for (const f of de('disparador')) campos(f.detalle, ['habilitado', 'tipo', 'funcion', 'nargs', 'args', 'prosrc'], `disparador ${f.objeto}`)
  } catch (e) { problemas.push(e.message); return { problemas, huella: null } }

  const porNombre = n => [...roles].find(([, r]) => r.nombre === n)?.[0]
  for (const n of [...CLIENTES, ...PRINCIPALES]) if (!porNombre(n)) problemas.push(`falta el rol ${n}`)
  for (const t of ['storage.objects', 'storage.buckets']) {
    if (!tablas.has(t)) problemas.push(`falta ${t}`)
    if (rls.get(t) !== true) problemas.push(`la RLS de ${t} no esta activada`)
  }
  const adm = new Set(ADMINISTRATIVOS.map(porNombre).filter(Boolean))
  const pri = new Set(PRINCIPALES.map(porNombre).filter(Boolean))
  const cierre = new Set(CLIENTES.map(porNombre).filter(Boolean))
  // las raices: todo lo ALCANZABLE desde los principales (por todas las aristas, tambien a traves de un administrativo), salvo los administrativos
  const alcanzable = new Set(pri)
  for (let cambia = true; cambia;) { cambia = false; for (const a of aristas) if (alcanzable.has(a.member) && !alcanzable.has(a.roleid)) { alcanzable.add(a.roleid); cambia = true } }
  for (const o of alcanzable) if (!adm.has(o)) cierre.add(o)
  for (let cambia = true; cambia;) { cambia = false; for (const a of aristas) if (cierre.has(a.member) && !cierre.has(a.roleid)) { cierre.add(a.roleid); cambia = true } }
  const aplicables = politicas.filter(p => p.roles.some(o => o === '0' || cierre.has(o) || !roles.has(o))).map(p => p.nombre)
  if (aplicables.length) problemas.push(`politicas aplicables a roles cliente: ${aplicables.join(', ')}`)
  for (const o of cierre) { const r = roles.get(o); if (r && (r.super || r.bypass)) problemas.push(`rol cliente que se salta la RLS: ${r.nombre}`) }
  for (const [t, x] of tablas) if (cierre.has(x.dueno)) problemas.push(`un rol cliente es dueño de ${t}`)

  const huella = huellaDe(crudas)
  const declarada = de('huella').filter(f => f.objeto === 'catalogo').map(f => f.detalle)
  if (declarada.length !== 1) problemas.push('no hay exactamente una fila «huella | catalogo»')
  else if (declarada[0] !== huella) problemas.push('la huella declarada no es la de sus filas crudas')
  const pc = de('politicas-cliente'), rc = de('roles-cliente')
  if (pc.length !== 1 || pc[0].detalle !== String(aplicables.length)) problemas.push('la fila «politicas-cliente» no cuadra con las filas crudas')
  if (rc.length !== 1 || rc[0].detalle !== 'ok') problemas.push('falta «roles-cliente | cierre | ok»')
  const horas = de('hora')
  const hora = horas.length === 1 && /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}(\.\d{1,6})?$/.test(horas[0].detalle) ? new Date(horas[0].detalle.replace(' ', 'T') + 'Z') : null
  if (!hora || isNaN(hora)) problemas.push('falta la fila «hora | transaccion» o no tiene la forma AAAA-MM-DD HH:MM:SS (UTC)')
  return { problemas, huella, huellaDeclarada: declarada[0] ?? null, hora, aplicables, cierre: [...cierre].map(o => roles.get(o)?.nombre ?? o).sort() }
}
