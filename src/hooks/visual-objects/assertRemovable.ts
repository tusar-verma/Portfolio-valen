/** Hooks de `visual-objects`: no se borra ni se archiva si está en uso (R-18, AC-dom-50/51). */

import type { CollectionBeforeChangeHook, CollectionBeforeDeleteHook } from 'payload'

import { assertVisualObjectRemovable } from '@/domain/usage'
import { visualObjectUsages } from '@/server/queries/usages'
import { withDomainErrors } from '../toPayloadError'

/** R-18: un objeto visual en uso no se borra (AC-dom-50). */
export const guardVisualObjectDelete: CollectionBeforeDeleteHook = async ({ id, req }) => {
  const usages = await visualObjectUsages(req.payload, Number(id), req)
  await withDomainErrors(() => assertVisualObjectRemovable(Number(id), usages))
}

/** R-18: tampoco se archiva si está en uso (AC-dom-51). */
export const guardVisualObjectArchive: CollectionBeforeChangeHook = async ({
  data,
  originalDoc,
  req,
}) => {
  if (!originalDoc || data.status !== 'archived' || originalDoc.status === 'archived') return data
  const usages = await visualObjectUsages(req.payload, originalDoc.id, req)
  await withDomainErrors(() => assertVisualObjectRemovable(originalDoc.id, usages))
  return data
}
