/** Hook `beforeChange` de `shelves`: deja `items` en línea con las obras del estante (A-11). */

import type { CollectionBeforeChangeHook } from 'payload'

import { reconcileItems } from '@/domain/series'
import type { Id, ShelfItem } from '@/domain/types'
import { relId } from '../relId'

type RawItem = {
  work?: unknown
  scale?: number | null
  offsetX?: number | null
  offsetY?: number | null
}

/** Los items del formulario pueden traer `null` en los números; se normalizan a los valores por defecto. */
const toItem = (raw: RawItem): ShelfItem | null => {
  const work = relId(raw.work)
  if (work === null) return null
  return { work, scale: raw.scale ?? 1, offsetX: raw.offsetX ?? 0, offsetY: raw.offsetY ?? 0 }
}

/**
 * A-11: `items` solo guarda el ajuste visual. Qué obras hay lo dicen `work` (estante de obra:
 * a lo sumo un item) o `series.works` (estante de serie: un item por miembro, en el **orden del
 * estante**; los miembros nuevos van al final, D-14 / AC-dom-16). Conserva escala/offset, agrega
 * los que faltan con valores por defecto y descarta los que ya no corresponden. Corre después de validar, así que `work`/`series` ya son coherentes.
 * La consulta de la serie lleva `req`: misma transacción.
 */
export const reconcileShelfItems: CollectionBeforeChangeHook = async ({
  data,
  originalDoc,
  req,
}) => {
  const merged = { ...(originalDoc as Record<string, unknown> | undefined), ...data }
  const kind = merged.kind
  let members: Id[] = []
  if (kind === 'work') {
    const work = relId(merged.work)
    members = work === null ? [] : [work]
  } else if (kind === 'series') {
    const series = relId(merged.series)
    if (series !== null) {
      const doc = await req.payload.findByID({
        collection: 'series',
        id: series,
        depth: 0,
        select: { works: true },
        req,
        overrideAccess: true,
      })
      members = ((doc.works ?? []) as unknown[]).map(relId).filter((id): id is Id => id !== null)
    }
  } else {
    return data
  }
  const current = ((merged.items ?? []) as RawItem[])
    .map(toItem)
    .filter((i): i is ShelfItem => i !== null)
  data.items = reconcileItems(members, current)
  return data
}
