/** Hook `afterChange` de `works`/`series`: si cambia el título, refresca el `label` de sus estantes. */

import type { CollectionAfterChangeHook } from 'payload'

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
    const shelves = await req.payload.find({
      collection: 'shelves',
      where: { [field]: { equals: doc.id } },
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
    console.info(`[refreshShelfLabels] ${field}=${doc.id} shelves=${shelves.docs.length}`)
    return doc
  }
