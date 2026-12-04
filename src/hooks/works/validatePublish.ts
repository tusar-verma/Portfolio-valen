/** Hook `beforeChange` de `works`: publicar exige al menos una imagen (AC-dom-20). */

import type { CollectionBeforeChangeHook } from 'payload'

import { assertCanPublishWork } from '@/domain/lifecycle'
import type { WorkImage } from '@/domain/types'
import { relId } from '../relId'
import { withDomainErrors } from '../toPayloadError'

type RawImage = { media?: unknown; role?: WorkImage['role'] }

/** Publicar una obra exige al menos una imagen (AC-dom-20). */
export const validateWorkPublish: CollectionBeforeChangeHook = async ({ data, originalDoc }) => {
  const status = data.status ?? originalDoc?.status
  if (status !== 'published') return data
  const raw = (data.images ?? originalDoc?.images ?? []) as RawImage[]
  const images = raw
    .filter((i) => relId(i.media) !== null)
    .map((i) => ({ media: relId(i.media) as number, role: i.role ?? 'principal' }))
  await withDomainErrors(() => assertCanPublishWork({ images }))
  return data
}
