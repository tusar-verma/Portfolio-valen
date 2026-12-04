/** Hook `beforeDelete` de `media`: un medio en uso no se borra (AC-dom-52, MEDIA_IN_USE). */

import type { CollectionBeforeDeleteHook } from 'payload'

import { assertMediaRemovable } from '@/domain/usage'
import { mediaUsages } from '@/server/queries/usages'
import { withDomainErrors } from '../toPayloadError'

/** AC-dom-52: un medio usado por una obra, serie u objeto visual no se borra. */
export const guardMediaDelete: CollectionBeforeDeleteHook = async ({ id, req }) => {
  const usages = await mediaUsages(req.payload, Number(id), req)
  await withDomainErrors(() => assertMediaRemovable(Number(id), usages))
}
