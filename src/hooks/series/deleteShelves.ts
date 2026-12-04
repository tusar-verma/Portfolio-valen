import type { CollectionBeforeDeleteHook } from 'payload'

/**
 * Borrar una serie borra sus estantes (las obras no se tocan). Hace falta porque las FK son
 * ON DELETE SET NULL y el CHECK `shelves_kind_check` rechazaría un estante de serie sin serie.
 */
export const deleteSeriesShelves: CollectionBeforeDeleteHook = async ({ id, req }) => {
  const res = await req.payload.delete({
    collection: 'shelves',
    where: { and: [{ kind: { equals: 'series' } }, { series: { equals: id } }] },
    req,
    overrideAccess: true,
  })
  console.info(`[deleteSeriesShelves] series=${id} deleted=${res.docs.length}`)
}
