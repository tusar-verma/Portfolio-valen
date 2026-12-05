/** Ayudas para los tests de integración de la capa de consultas públicas (`queries-*.int.spec.ts`). */

import type { Payload } from 'payload'

import { resetContent } from './reset'
import type { factory } from './factory'

/** Vacía el contenido y deja los globals que leen las consultas en blanco. */
export async function resetPublic(payload: Payload): Promise<void> {
  await resetContent(payload)
  await payload.updateGlobal({ slug: 'hall', data: { background: null, scene: { layers: [] } } })
  await payload.updateGlobal({ slug: 'entrance', data: { scene: { layers: [] } } })
  await payload.updateGlobal({
    slug: 'storage',
    data: { enabled: false, door: null, hallPlacement: {} },
  })
  await payload.updateGlobal({ slug: 'site', data: { title: 'Museo', seo: { image: null } } })
}

type Factory = ReturnType<typeof factory>

/** Obra publicada con una imagen (publicar exige al menos una). */
export async function publishedWork(
  f: Factory,
  mediaId: number,
  title: string,
  area: number,
  extra: Record<string, unknown> = {},
) {
  return f.work(title, area, {
    status: 'published',
    images: [{ media: mediaId, role: 'principal' }],
    ...extra,
  })
}
