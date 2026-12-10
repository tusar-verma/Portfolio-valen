/**
 * Helper de los e2e del modo edición: una sala PROPIA de cada spec, deshabilitada (el visitante no
 * la ve, R-16), con un estante de obra en borrador, uno de obra publicada y uno de serie publicada
 * con una obra en borrador adentro. Se carga con la Local API: en modo edición nada se cachea, así
 * que no hace falta revalidar. Solo contra una base `*_test`.
 */

import { getPayload } from 'payload'

import { slugify } from '../../src/domain/slug'
import config from '../../src/payload.config.js'
import { writeOpts } from '../../scripts/seed/seed-lib'
import { assertTestDatabase } from './world'

export interface EditRoom {
  areaId: number
  slug: string
  name: string
  /** Estantes por nombre (ids). */
  shelves: { draftWork: number; work: number; series: number }
  titles: { draftWork: string; work: string; series: string; draftInSeries: string }
}

/** Descripción que no entra en una cartela angosta (prueba el recorte por renglones, D-16). */
export const LONG_DESCRIPTION =
  'Óleo sobre tela pintado durante un verano largo frente al mar, con capas finas de veladura que ' +
  'dejan ver el dibujo de abajo, una paleta de azules y ocres, y un horizonte que se corre a ' +
  'propósito para que la mirada se quede en la orilla y no en el cielo, como en los cuadernos.'

export interface EditRoomOptions {
  /**
   * La obra en borrador lleva descripción corta y su estante la cartela a la derecha (`span`
   * columnas): sirve para probar choques de cartela (AC-dom-09) y el panel (P3.T4).
   */
  textRight?: number
  /**
   * El estante de la obra publicada con otra grilla y otra escala de su obra (A-11, D-18): sirve
   * para arrastrar una obra chica por un estante ancho (área de las obras).
   */
  workShelf?: { grid: { x: number; y: number; w: number; h: number }; scale: number }
  /**
   * Estado de la sala (por defecto `disabled`: el visitante no la ve). `active` sirve para probar
   * que lo guardado llega a la sala pública (P3.T5, AC-edit-40).
   */
  status?: 'active' | 'disabled'
  /**
   * Obras publicadas de más en la serie (además de la publicada y la en borrador): sirven para que
   * las obras no entren a lo ancho del estante y se vea el carrusel (P3.T7, D-17).
   */
  seriesExtraWorks?: number
}

/** Crea la sala `slug` (borra antes una que haya quedado de otra corrida). */
export async function seedEditRoom(
  slug: string,
  name: string,
  options: EditRoomOptions = {},
): Promise<EditRoom> {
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
    data: { name, slug, status: options.status ?? 'disabled' },
    ...opts,
  })
  // Slugs propios de esta siembra (el título no cambia): la caché de Next vive en el servidor y
  // NO se entera de lo que este proceso escribe con la API local (sus `revalidateTag` corren acá).
  // Con un título fijo, cada reintento recreaba la obra con el MISMO slug y el servidor seguía
  // sirviendo una página vieja (en CI, un 404 en caché de `/obra/…`). Igual que `live.e2e`:
  // contenido nuevo, slugs nuevos.
  const run = Math.random().toString(36).slice(2, 8)
  const slugOf = (title: string) => `${slugify(title)}-${run}`
  const titles = {
    draftWork: `${name} · obra borrador`,
    work: `${name} · obra publicada`,
    series: `${name} · serie`,
    draftInSeries: `${name} · borrador en serie`,
  }
  const work = (title: string, status: 'draft' | 'published', shortDescription?: string) =>
    payload.create({
      collection: 'works',
      data: {
        title,
        slug: slugOf(title),
        area: area.id,
        status,
        shortDescription,
        images: [{ media: image, role: 'principal' }],
      },
      ...opts,
    })
  const draftWork = await work(
    titles.draftWork,
    'draft',
    // larga a propósito: en un estante angosto no entra y se corta con "…" (D-16)
    options.textRight ? LONG_DESCRIPTION : undefined,
  )
  const published = await work(titles.work, 'published')
  const inSeries = await work(`${name} · publicada en serie`, 'published')
  const draftInSeries = await work(titles.draftInSeries, 'draft')
  const extra: number[] = []
  for (let i = 1; i <= (options.seriesExtraWorks ?? 0); i++) {
    extra.push((await work(`${name} · extra ${i}`, 'published')).id)
  }
  const series = await payload.create({
    collection: 'series',
    data: {
      title: titles.series,
      slug: slugOf(titles.series),
      status: 'published',
      works: [inSeries.id, draftInSeries.id, ...extra],
    },
    ...opts,
  })
  const shelf = (data: Record<string, unknown>) =>
    payload.create({ collection: 'shelves', data: { area: area.id, ...data }, ...opts } as never)
  const s1 = (await shelf({
    kind: 'work',
    work: draftWork.id,
    grid: { x: 0, y: 0, w: 6, h: 4 },
    ...(options.textRight ? { text: { anchor: 'right', span: options.textRight } } : {}),
  })) as { id: number }
  const s2 = (await shelf({
    kind: 'work',
    work: published.id,
    grid: options.workShelf?.grid ?? { x: 12, y: 0, w: 6, h: 4 },
    ...(options.workShelf
      ? { items: [{ work: published.id, scale: options.workShelf.scale, offsetX: 0, offsetY: 0 }] }
      : {}),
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
