/** Hook `afterChange` de `works`: archivar (R-12) o cambiar de área (A-14) borra el estante propio, en la misma transacción. */

import type { CollectionAfterChangeHook } from 'payload'

import { planAreaChange, planWorkStatusChange } from '@/domain/lifecycle'
import type { WorkImage } from '@/domain/types'
import { relId } from '../relId'
import { withDomainErrors } from '../toPayloadError'

/**
 * R-12: archivar borra el estante propio de la obra. A-14: cambiar de área también.
 * Restaurar (archived -> published) no crea nada. Todo con `req`: si algo falla, rollback.
 */
export const syncWorkShelf: CollectionAfterChangeHook = async ({
  doc,
  previousDoc,
  operation,
  req,
}) => {
  if (operation !== 'update' || !previousDoc) return doc

  const images = ((doc.images ?? []) as { media?: unknown; role?: WorkImage['role'] }[]).map(
    (i) => ({ media: relId(i.media) as number, role: i.role ?? 'principal' }),
  )
  const statusPlan = await withDomainErrors(() =>
    planWorkStatusChange({ from: previousDoc.status, to: doc.status, images }),
  )

  const own = await req.payload.find({
    collection: 'shelves',
    where: { and: [{ kind: { equals: 'work' } }, { work: { equals: doc.id } }] },
    depth: 0,
    pagination: false,
    req,
    overrideAccess: true,
  })
  const areaPlan = await withDomainErrors(() =>
    planAreaChange({
      previousArea: relId(previousDoc.area) as number,
      nextArea: relId(doc.area) as number,
      hasOwnShelf: own.docs.length > 0,
    }),
  )

  if (own.docs.length > 0 && (statusPlan.deleteOwnShelf || areaPlan.deleteOwnShelf)) {
    await req.payload.delete({
      collection: 'shelves',
      where: { id: { in: own.docs.map((s) => s.id) } },
      req,
      overrideAccess: true,
    })
    // R-12 / A-14
    console.info(
      `[syncWorkShelf] work=${doc.id} deleted=${own.docs.length} reason=${statusPlan.deleteOwnShelf ? 'archived' : 'area-change'}`,
    )
  }
  return doc
}
