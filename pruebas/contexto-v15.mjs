/**
 * LA CANÓNICA v15 EN LAS PRUEBAS DE MIGRACIONES (orden 1-145 del CTO). La viva (revisiones-suite/guardas/contexto.mjs)
 * es la v15: el bloque compara la HUELLA ENTERA del catálogo ({clave: md5}) con CC_PARTIDA y CC_DESTINO, y CC_CAMBIA
 * dice qué claves cambian. En el repo, las migraciones llevan esas tres constantes a NULL con ⟦HUECO s-contexto v15⟧
 * (PARAN siempre: «<prefijo>-HUECO»): CC_PARTIDA se mide en producción EL MISMO DÍA en que se aplica.
 * Aquí, para EJECUTARLAS en un PostgreSQL desechable, se pone la huella del MONTAJE:
 *   · partida: mide.huellaMd5() en la base, tal cual
 *   · destino: mide.huellaMd5() en una copia (template) donde se ha ejecutado la misma migración SIN sus bloques de
 *     contexto (sinBloques); la prueba comprueba después que la migración entera, con esa huella, pasa y deja la base
 *     exactamente en ese destino
 *   · cambia: las claves que difieren
 * Nada de esto toca producción.
 */
import os from 'node:os'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

export const RS = process.env.REVISIONES_SUITE || path.join(os.homedir(), 'Desktop', 'revisiones-suite')
export const CC = await import(pathToFileURL(path.join(RS, 'guardas', 'contexto.mjs')).href)
if (CC.VERSION !== 'v15') throw new Error(`la canónica viva es ${CC.VERSION}, no la v15: estas pruebas son de la v15`)

// las tres líneas del hueco, tal cual las lleva cada migración
export const HUECOS = {
  partida: '  CC_PARTIDA constant pg_catalog.jsonb := NULL;  -- ⟦HUECO s-contexto v15: CC_PARTIDA⟧\n',
  destino: '  CC_DESTINO constant pg_catalog.jsonb := NULL;  -- ⟦HUECO s-contexto v15: CC_DESTINO⟧\n',
  cambia: '  CC_CAMBIA constant pg_catalog.text[] := NULL;  -- ⟦HUECO s-contexto v15: CC_CAMBIA⟧\n',
}
const LIT = s => `'${String(s).replace(/'/g, "''")}'`
// el texto lleva las tres líneas del hueco, una vez cada una
export const conHuecos = t => Object.values(HUECOS).every(h => t.split(h).length === 2)
// las claves que difieren entre dos huellas ({clave: md5}), ordenadas
export const cambiaEntre = (p, d) => [...new Set([...Object.keys(p), ...Object.keys(d)])].filter(k => p[k] !== d[k]).sort()
// el texto con la huella dada en lugar del hueco ({partida, destino} como objetos; cambia, array)
export function rellena(t, { partida, destino, cambia = cambiaEntre(partida, destino) }) {
  if (!conHuecos(t)) throw new Error('rellena: el texto no lleva las tres líneas del ⟦HUECO s-contexto v15⟧')
  return t.replace(HUECOS.partida, `  CC_PARTIDA constant pg_catalog.jsonb := ${LIT(JSON.stringify(partida))};\n`)
    .replace(HUECOS.destino, `  CC_DESTINO constant pg_catalog.jsonb := ${LIT(JSON.stringify(destino))};\n`)
    .replace(HUECOS.cambia, `  CC_CAMBIA constant pg_catalog.text[] := ${cambia.length ? `ARRAY[${cambia.map(LIT).join(', ')}]::pg_catalog.text[]` : "'{}'"};\n`)
}
// la migración sin sus bloques de contexto (y con huellas vacías que no paran): SOLO para medir su destino en una copia
export function sinBloques(t) {
  let s = t
  for (;;) {
    const i = s.indexOf(CC.BLOQUE); if (i < 0) break
    s = s.slice(0, i) + s.slice(i + CC.BLOQUE.length)
  }
  return rellena(s, { partida: { global: '' }, destino: { global: '' }, cambia: [] })
}
// la vuelta atrás: partida y destino, cruzados
export const cruzada = ({ partida, destino }) => ({ partida: destino, destino: partida })
// el destino de una base a partir de su partida y de lo que la migración cambia en la de referencia (las mismas claves,
// los mismos valores): para las bases de los mutantes, medidas ANTES de mutar
export function trasladaDestino(partida, ref) {
  const destino = { ...partida }
  for (const k of cambiaEntre(ref.partida, ref.destino)) { if (k in ref.destino) destino[k] = ref.destino[k]; else delete destino[k] }
  return destino
}
// mide la huella de una base: m(q, db) → texto de la salida
export const huella = (m, db) => JSON.parse(m(CC.mide.huellaMd5(), db) || 'null')
