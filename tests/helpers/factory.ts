/** Atajos para crear contenido en los tests de integración (`factory(payload)`) y `seedAdmin`. */

import type { CollectionSlug, DataFromCollectionSlug, Payload } from 'payload'

/** Un PNG de 1x1 para subir medios en los tests (disco local: S3_* vacías en test.env). */
export const TINY_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64',
)

/** Atajos para crear contenido; los campos con default salen requeridos en los tipos de create. */
export function factory(payload: Payload) {
  const create = <S extends CollectionSlug>(collection: S, data: Record<string, unknown>) =>
    payload.create({ collection, data } as never) as Promise<DataFromCollectionSlug<S>>

  return {
    create,
    area: (name = 'Sala', status: 'active' | 'disabled' | 'archived' = 'active') =>
      create('areas', { name, status }),
    work: (title: string, area: number, extra: Record<string, unknown> = {}) =>
      create('works', { title, area, ...extra }),
    series: (title: string, extra: Record<string, unknown> = {}) =>
      create('series', { title, ...extra }),
    visual: (name: string, category: 'door' | 'background' | 'shelf' | 'mascot' | 'decoration') =>
      create('visual-objects', { name, category }),
    media: (name = 'pic.png') =>
      payload.create({
        collection: 'media',
        data: { alt: name },
        file: { data: TINY_PNG, mimetype: 'image/png', name, size: TINY_PNG.length },
      }),
    workShelf: (area: number, work: number, grid = { x: 0, y: 0, w: 6, h: 4 }) =>
      create('shelves', { area, kind: 'work', work, grid }),
    seriesShelf: (area: number, series: number, grid = { x: 0, y: 0, w: 6, h: 4 }) =>
      create('shelves', { area, kind: 'series', series, grid }),
  }
}

export async function seedAdmin(payload: Payload) {
  await payload.delete({ collection: 'users', where: { email: { equals: 'admin@test.dev' } } })
  const admin = await payload.create({
    collection: 'users',
    data: { email: 'admin@test.dev', password: 'secret-123' },
  })
  return { ...admin, collection: 'users' as const }
}
