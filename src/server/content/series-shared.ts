/**
 * Obras de una serie desde un formulario (F-02, F-04): `{ id }` de obras existentes y `{ new }` de
 * obras nuevas (R-08: cada una con su área; R-09: sin estante propio). Dentro de la transacción.
 */

import type { Payload } from 'payload'

import { ActionError } from '@/server/errors'

import { assertAreasOpen, assertImages, createWork, findWorks } from './helpers'
import type { SeriesWorkInput } from './input'
import type { TxContext } from './room-tx'

export interface ResolvedSeriesWorks {
  /** Ids en el orden de la serie (R-07). */
  ids: number[]
  createdWorkIds: number[]
  /** Áreas de las obras nuevas (sus salas: etiquetas de caché). */
  createdAreas: number[]
}

/**
 * Valida las obras elegidas (existen; no archivadas, salvo las de `keepArchived`: decisión 8) y las
 * obras nuevas (fotos y área) ANTES de escribir, y después crea las nuevas en orden.
 */
export async function resolveSeriesWorks(
  payload: Payload,
  tx: TxContext,
  works: SeriesWorkInput[],
  keepArchived: ReadonlySet<number> = new Set(),
): Promise<ResolvedSeriesWorks> {
  const chosen = works.flatMap((w) => ('id' in w ? [w.id] : []))
  const found = await findWorks(payload, tx.req, chosen)
  const bad = chosen.filter((id) => {
    const work = found.get(id)
    return !work || (work.status === 'archived' && !keepArchived.has(id))
  })
  if (bad.length > 0) {
    throw new ActionError(
      'INVALID_INPUT',
      'Hay obras elegidas que ya no existen o están archivadas. Quitalas de la lista.',
      { works: bad },
    )
  }

  const fresh = works.flatMap((w) => ('new' in w ? [w.new] : []))
  await assertImages(
    payload,
    tx.req,
    fresh.flatMap((w) => w.images),
  )
  await assertAreasOpen(
    payload,
    tx.req,
    fresh.map((w) => w.areaId),
  )

  const ids: number[] = []
  const createdWorkIds: number[] = []
  for (const w of works) {
    if ('id' in w) {
      ids.push(w.id)
      continue
    }
    // R-09: sin estante propio; se ubica después (F-03)
    const { areaId, ...work } = w.new
    const created = await createWork(payload, tx, work, areaId)
    ids.push(created.id)
    createdWorkIds.push(created.id)
  }
  return { ids, createdWorkIds, createdAreas: [...new Set(fresh.map((w) => w.areaId))] }
}
