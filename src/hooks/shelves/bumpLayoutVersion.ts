/**
 * Hooks `afterChange`/`afterDelete` de `shelves`: toda escritura del layout FUERA de
 * `saveAreaLayout` sube `layoutVersion` de su área (spec `layout-save.md`, "Toda escritura de
 * estantes mueve la versión"; A-44', AC-save-15, decisión tomada 2).
 *
 * Sin esto el compare-and-swap no vería un estante creado o movido en el admin mientras el editor
 * está abierto, y el guardado lo pisaría o lo borraría sin aviso.
 *
 * - No sube con `context.layoutSave` (las escrituras de la acción: el CAS ya la subió una vez).
 * - No sube si solo cambió `label` (`refreshShelfLabels` al cambiar un título): evita conflictos
 *   falsos.
 * - SQL directo sobre la conexión de la transacción (`req`): no dispara los hooks de `areas` y se
 *   deshace junto con la escritura.
 */

import type { CollectionAfterChangeHook, CollectionAfterDeleteHook } from 'payload'

import { bumpAreaVersion, hookDb } from '@/server/layout/session-db'
import { relId } from '../relId'

type Doc = Record<string, unknown>

const num = (v: unknown) => (typeof v === 'number' ? v : null)

/** Solo los números cargados de un grupo de grilla (Payload devuelve `null` en lo vacío). */
function rect(raw: unknown) {
  const g = (raw ?? {}) as Record<string, unknown>
  return { x: num(g.x), y: num(g.y), w: num(g.w), h: num(g.h) }
}

/**
 * Lo que dibuja la sala de un estante (sin `label`, sin ids de filas de `items`). Las relaciones
 * pueden venir pobladas: se comparan por id.
 */
export function layoutOf(doc: Doc | null | undefined) {
  if (!doc) return null
  const text = (doc.text ?? {}) as Record<string, unknown>
  const items = (Array.isArray(doc.items) ? doc.items : []) as Doc[]
  return {
    area: relId(doc.area),
    kind: doc.kind ?? null,
    work: relId(doc.work),
    series: relId(doc.series),
    grid: rect(doc.grid),
    text: {
      anchor: text.anchor ?? null,
      span: num(text.span),
      freeGrid: rect(text.freeGrid),
    },
    items: items.map((i) => ({
      work: relId(i.work),
      scale: num(i.scale),
      offsetX: num(i.offsetX),
      offsetY: num(i.offsetY),
    })),
    maxVisible: num(doc.maxVisible),
    shelfType: relId(doc.shelfType),
  }
}

/** Áreas cuyo layout cambió: la del estante y, si se mudó, la anterior. */
function touchedAreas(doc: Doc | null, previousDoc: Doc | null): number[] {
  const before = layoutOf(previousDoc)
  const after = layoutOf(doc)
  if (before && after && JSON.stringify(before) === JSON.stringify(after)) return []
  const out = new Set<number>()
  for (const area of [after?.area, before?.area]) if (typeof area === 'number') out.add(area)
  return [...out]
}

/** AC-save-15: crear o cambiar el layout de un estante sube la versión de su área (y la anterior). */
export const bumpLayoutVersionAfterChange: CollectionAfterChangeHook = async ({
  doc,
  previousDoc,
  operation,
  req,
  context,
}) => {
  if (context.layoutSave === true) return doc
  const areas = touchedAreas(doc as Doc, operation === 'create' ? null : (previousDoc as Doc))
  if (areas.length === 0) return doc
  const db = await hookDb(req.payload, req)
  for (const area of areas) await bumpAreaVersion(db, area)
  console.info(`[bumpLayoutVersion] shelf=${doc.id} areas=${areas.join(',')} op=${operation}`)
  return doc
}

/** AC-save-15: borrar un estante (admin, archivar una obra, cambiarla de área) sube su área. */
export const bumpLayoutVersionAfterDelete: CollectionAfterDeleteHook = async ({
  doc,
  req,
  context,
}) => {
  if (context.layoutSave === true) return doc
  const area = relId((doc as Doc).area)
  if (typeof area !== 'number') return doc
  await bumpAreaVersion(await hookDb(req.payload, req), area)
  console.info(`[bumpLayoutVersion] shelf=${doc.id} areas=${area} op=delete`)
  return doc
}
