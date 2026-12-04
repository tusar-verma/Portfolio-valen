/** Consulta del depósito `/deposito` (spec `page-storage.md`). */

import type { Payload } from 'payload'

import { sortStorageWorks } from '@/domain/storage'
import { storageDisabledTags, storagePageTags } from '@/lib/page-tags'
import type { Work } from '@/payload-types'

import {
  fetchMedia,
  rows,
  toGallery,
  workMediaIds,
  type GalleryImage,
  type LoadResult,
  type Viewer,
} from './shared'

/** Lo único que el depósito muestra de una obra archivada: nunca `slug` ni `description`. */
export interface StorageWork {
  id: number
  title: string
  year: number | null
  technique: string | null
  image: GalleryImage | null
}

export interface StorageData {
  works: StorageWork[]
}

/**
 * R-12 / R-16: obras archivadas con `showInStorage`, leídas con `overrideAccess: true` (el acceso de
 * visitante no deja leer archivadas) y un `select` CERRADO: lo que no está acá no sale de la base.
 * `storage.enabled = false` → `null` (404). Orden: año descendente, después título.
 */
export async function loadStorage(
  payload: Payload,
  _args: object = {},
  _viewer?: Viewer,
): Promise<LoadResult<StorageData>> {
  const storage = await payload.findGlobal({
    slug: 'storage',
    depth: 0,
    select: { enabled: true },
    overrideAccess: false,
  })
  if (storage.enabled !== true) return { data: null, tags: storageDisabledTags() }

  const docs = rows<Work>(
    await payload.find({
      collection: 'works',
      where: {
        and: [{ status: { equals: 'archived' } }, { showInStorage: { equals: true } }],
      },
      depth: 0,
      pagination: false,
      // select CERRADO (spec): sin slug, description ni status
      select: { title: true, date: true, technique: true, images: true },
      overrideAccess: true,
    }),
  )
  const media = await fetchMedia(payload, workMediaIds(docs))
  const works = sortStorageWorks(
    docs.map<StorageWork>((w) => ({
      id: w.id,
      title: w.title ?? '',
      year: w.date?.year ?? null,
      technique: w.technique ?? null,
      image: toGallery(w.images, media)[0] ?? null,
    })),
  )
  return {
    data: { works },
    tags: storagePageTags(works.flatMap((w) => (w.image ? [w.image.media.id] : []))),
  }
}
