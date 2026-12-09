/**
 * Helper de los e2e del modo edición: una sala PROPIA de cada spec, deshabilitada (el visitante no
 * la ve, R-16), con un estante de obra en borrador, uno de obra publicada y uno de serie publicada
 * con una obra en borrador adentro. Se carga con la Local API: en modo edición nada se cachea, así
 * que no hace falta revalidar. Solo contra una base `*_test`.
 */

import { getPayload } from 'payload'

import config from '../../src/payload.config.js'
import { writeOpts } from '../../scripts/seed-lib'
import { assertTestDatabase } from './world'

export interface EditRoom {
  areaId: number
  slug: string
  name: string
  /** Estantes por nombre (ids). */
  shelves: { draftWork: number; work: number; series: number }
  titles: { draftWork: string; work: string; series: string; draftInSeries: string }
}

/** Crea la sala `slug` (borra antes una que haya quedado de otra corrida). */
export async function seedEditRoom(slug: string, name: string): Promise<EditRoom> {
  assertTestDatabase()
  await cleanupEditRoom(slug)
  const payload = await getPayload({ config })
  const opts = writeOpts()
  const media = await payload.find({
    collection: 'media',
    where: { credit: { equals: 'Provisorio V-09 · artwork-1.webp' } },
    limit: 1,
    depth: 0,
  })
  const image = media.docs[0]?.id
  if (!image)
    throw new Error('edit-room: falta el medio artwork-1.webp (¿corrió el seed del mundo?)')

  const area = await payload.create({
    collection: 'areas',
    data: { name, slug, status: 'disabled' },
    ...opts,
  })
  const titles = {
    draftWork: `${name} · obra borrador`,
    work: `${name} · obra publicada`,
    series: `${name} · serie`,
    draftInSeries: `${name} · borrador en serie`,
  }
  const work = (title: string, status: 'draft' | 'published') =>
    payload.create({
      collection: 'works',
      data: {
        title,
        area: area.id,
        status,
        images: [{ media: image, role: 'principal' }],
      },
      ...opts,
    })
  const draftWork = await work(titles.draftWork, 'draft')
  const published = await work(titles.work, 'published')
  const inSeries = await work(`${name} · publicada en serie`, 'published')
  const draftInSeries = await work(titles.draftInSeries, 'draft')
  const series = await payload.create({
    collection: 'series',
    data: { title: titles.series, status: 'published', works: [inSeries.id, draftInSeries.id] },
    ...opts,
  })
  const shelf = (data: Record<string, unknown>) =>
    payload.create({ collection: 'shelves', data: { area: area.id, ...data }, ...opts } as never)
  const s1 = (await shelf({
    kind: 'work',
    work: draftWork.id,
    grid: { x: 0, y: 0, w: 6, h: 4 },
  })) as { id: number }
  const s2 = (await shelf({
    kind: 'work',
    work: published.id,
    grid: { x: 12, y: 0, w: 6, h: 4 },
  })) as { id: number }
  const s3 = (await shelf({
    kind: 'series',
    series: series.id,
    grid: { x: 0, y: 8, w: 12, h: 4 },
  })) as { id: number }
  return {
    areaId: area.id,
    slug,
    name,
    shelves: { draftWork: s1.id, work: s2.id, series: s3.id },
    titles,
  }
}

/** Borra la sala con sus estantes, obras y series (nada de esto existe fuera del spec). */
export async function cleanupEditRoom(slug: string): Promise<void> {
  assertTestDatabase()
  const payload = await getPayload({ config })
  const opts = writeOpts()
  const found = await payload.find({
    collection: 'areas',
    where: { slug: { equals: slug } },
    limit: 1,
    depth: 0,
  })
  const area = found.docs[0]
  if (!area) return
  const works = await payload.find({
    collection: 'works',
    where: { area: { equals: area.id } },
    pagination: false,
    depth: 0,
  })
  const ids = works.docs.map((w) => w.id)
  await payload.delete({ collection: 'shelves', where: { area: { equals: area.id } }, ...opts })
  if (ids.length > 0) {
    await payload.delete({ collection: 'series', where: { works: { in: ids } }, ...opts })
    await payload.delete({ collection: 'works', where: { id: { in: ids } }, ...opts })
  }
  await payload.delete({ collection: 'areas', id: area.id, ...opts })
}
