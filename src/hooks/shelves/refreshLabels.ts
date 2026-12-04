/** Hooks `afterChange` de `works`/`series`: refrescan el `label` (A-11: y los `items`) de sus estantes. */

import type { CollectionAfterChangeHook, PayloadRequest } from 'payload'

import { relId } from '../relId'

/** Vuelve a guardar los estantes de una obra o serie (con `req`: misma transacción). */
async function resaveShelves(
  field: 'work' | 'series',
  id: number | string,
  req: PayloadRequest,
): Promise<number> {
  const shelves = await req.payload.find({
    collection: 'shelves',
    where: { [field]: { equals: id } },
    depth: 0,
    pagination: false,
    select: { label: true },
    req,
    overrideAccess: true,
  })
  for (const shelf of shelves.docs) {
    await req.payload.update({
      collection: 'shelves',
      id: shelf.id,
      data: {},
      req,
      overrideAccess: true,
    })
  }
  return shelves.docs.length
}

/**
 * Si cambia el título de una obra o serie, refresca el `label` de sus estantes.
 * El `beforeChange` de `shelves` recalcula el label; con `data: {}` no cambia nada más y el
 * dominio no revalida (los campos validados no cambian), así que no hay bucles.
 * Todo con `req`: misma transacción.
 */
export const refreshShelfLabels =
  (field: 'work' | 'series'): CollectionAfterChangeHook =>
  async ({ doc, previousDoc, operation, req }) => {
    if (operation !== 'update' || previousDoc?.title === doc.title) return doc
    const count = await resaveShelves(field, doc.id, req)
    console.info(`[refreshShelfLabels] ${field}=${doc.id} shelves=${count}`)
    return doc
  }

/**
 * A-11: si cambian las obras de una serie (o su orden), vuelve a guardar sus estantes:
 * el `beforeChange` de `shelves` reconcilia `items` con `series.works`.
 */
export const reconcileSeriesShelves: CollectionAfterChangeHook = async ({
  doc,
  previousDoc,
  operation,
  req,
}) => {
  if (operation !== 'update') return doc
  const ids = (works: unknown) => ((works ?? []) as unknown[]).map(relId).join(',')
  if (ids(previousDoc?.works) === ids(doc.works)) return doc
  const count = await resaveShelves('series', doc.id, req)
  console.info(`[reconcileSeriesShelves] series=${doc.id} shelves=${count}`)
  return doc
}
