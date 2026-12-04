/** Hook `beforeChange` de `series`: publicar exige al menos una obra (AC-dom-15). */

import type { CollectionBeforeChangeHook } from 'payload'

import { assertCanPublishSeries } from '@/domain/series'
import { relId } from '../relId'
import { withDomainErrors } from '../toPayloadError'

/** Publicar una serie exige al menos una obra (AC-dom-15). */
export const validateSeriesPublish: CollectionBeforeChangeHook = async ({ data, originalDoc }) => {
  const status = data.status ?? originalDoc?.status
  if (status !== 'published') return data
  const raw = (data.works ?? originalDoc?.works ?? []) as unknown[]
  const works = raw.map(relId).filter((id): id is number => id !== null)
  await withDomainErrors(() => assertCanPublishSeries({ works }))
  return data
}
