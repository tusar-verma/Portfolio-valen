/**
 * El "mundo" de los e2e públicos: los dibujos provisorios (`seedPlaceholders`) más casos de
 * visibilidad (R-16, R-17, R-12), una galería con varios roles (D-13), una serie sin portada y el
 * depósito. Idempotente. Solo contra una base `*_test`. Las escrituras no revalidan (no hay Next):
 * por eso se carga antes del build, y los cambios en vivo van por la API autenticada.
 */

import type { CollectionSlug, Payload } from 'payload'

import { seedPlaceholders } from '../../scripts/seed/seed-placeholders-lib'
import { findOne, writeOpts } from '../../scripts/seed/seed-lib'
import { WORLD } from './world-slugs'

export function assertTestDatabase(): void {
  const url = process.env.DATABASE_URL ?? ''
  if (!/\/[^/?]*_test(\?|$)/.test(url)) {
    throw new Error('e2e world: DATABASE_URL no apunta a una base de pruebas (*_test). Se cancela.')
  }
}

async function ensure(
  payload: Payload,
  collection: CollectionSlug,
  slug: string,
  data: Record<string, unknown>,
): Promise<number> {
  const found = await findOne(payload, collection, 'slug', slug)
  if (found) return found.id
  const doc = await payload.create({ collection, data, ...writeOpts() } as never)
  return (doc as { id: number }).id
}

export async function seedWorld(payload: Payload): Promise<void> {
  assertTestDatabase()
  await seedPlaceholders(payload)

  const media = async (file: string) => {
    const m = await findOne(payload, 'media', 'credit', `Provisorio V-09 · ${file}`)
    if (!m) throw new Error(`world: falta el medio ${file}`)
    return m.id
  }
  const [art1, art2, art3, art4] = await Promise.all([
    media('artwork-1.webp'),
    media('artwork-2.webp'),
    media('artwork-3.webp'),
    media('artwork-4.webp'),
  ])

  // Sitio, depósito habilitado
  await payload.updateGlobal({
    slug: 'site',
    data: {
      title: WORLD.siteTitle,
      seo: { description: WORLD.siteDescription },
    },
    ...writeOpts(),
  } as never)
  await payload.updateGlobal({ slug: 'storage', data: { enabled: true }, ...writeOpts() } as never)

  const pintura = (await findOne(payload, 'areas', 'slug', WORLD.areas.pintura))!.id
  const colors = (await findOne(payload, 'series', 'slug', WORLD.series.colors))!.id

  // D-05 / AC-pub-18: un objeto animado en la entrada (con poster para movimiento reducido)
  const peek = await media('mascot-peek.webp')
  const animated =
    (await findOne(payload, 'visual-objects', 'name', WORLD.animatedVisual))?.id ??
    (
      await payload.create({
        collection: 'visual-objects',
        data: {
          name: WORLD.animatedVisual,
          category: 'decoration',
          status: 'active',
          states: [{ name: 'idle', media: peek, loop: true }],
        },
        ...writeOpts(),
      })
    ).id
  const facade = (await findOne(payload, 'visual-objects', 'name', 'Fachada provisoria'))!.id
  const door = (await findOne(payload, 'visual-objects', 'name', 'Puerta provisoria'))!.id
  await payload.updateGlobal({
    slug: 'entrance',
    data: {
      scene: {
        aspect: '16/9',
        layers: [
          // ADR 0004: `y` es la base (como el seed); así la escena es válida para el editor (ES-02)
          { depth: 0, objects: [{ visual: facade, x: 0, y: 100, width: 100, z: 0 }] },
          { depth: 1, objects: [{ visual: door, x: 42, y: 90, width: 16, z: 1, link: '/museo' }] },
          { depth: 2, objects: [{ visual: animated, x: 6, y: 60, width: 10, z: 1 }] },
        ],
      },
    },
    ...writeOpts(),
  } as never)

  // mascot.md: el bichito se asoma enseguida y siempre (mascot.e2e). Un solo escondite en la
  // entrada, lejos de la puerta para no tapar su clic en los demás specs.
  await payload.updateGlobal({
    slug: 'entrance',
    data: { mascotSpots: [{ x: 88, y: 92, side: 'right' }], mascotEnabled: true },
    ...writeOpts(),
  } as never)
  await payload.updateGlobal({
    slug: 'mascot',
    data: {
      enabled: true,
      minDelay: 0.5,
      maxDelay: 1,
      chance: 1,
      phrases: [{ text: WORLD.mascotPhrase }],
    },
    ...writeOpts(),
  } as never)

  // D-14: la serie de la sala "Pintura" muestra 2 de sus 3 obras → "ver toda la serie (3)"
  const seriesShelf = await payload.find({
    collection: 'shelves',
    where: { and: [{ area: { equals: pintura } }, { series: { equals: colors } }] },
    limit: 1,
    depth: 0,
    overrideAccess: true,
  })
  if (seriesShelf.docs[0]) {
    await payload.update({
      collection: 'shelves',
      id: seriesShelf.docs[0].id,
      data: { maxVisible: 2 },
      ...writeOpts(),
    })
  }

  // R-14 / R-17: un área deshabilitada con obras
  const closed = await ensure(payload, 'areas', WORLD.areas.closed, {
    name: 'Sala cerrada',
    status: 'disabled',
  })
  const closedInSeries = await ensure(payload, 'works', WORLD.works.closedInSeries, {
    title: 'Obra de sala cerrada',
    area: closed,
    status: 'published',
    images: [{ media: art1, role: 'principal' }],
    shortDescription: 'Vive en una sala cerrada pero se ve desde una serie.',
  })
  await ensure(payload, 'works', WORLD.works.orphan, {
    title: 'Obra huérfana',
    area: closed,
    status: 'published',
    images: [{ media: art2, role: 'principal' }],
  })
  const paisaje = (await findOne(payload, 'works', 'slug', WORLD.works.paisaje))!.id
  await ensure(payload, 'series', WORLD.series.withClosed, {
    title: 'Serie con obra de sala cerrada',
    status: 'published',
    works: [closedInSeries, paisaje],
    shortDescription: 'Mezcla una obra de una sala cerrada con una de Pintura.',
  })

  // D-13: galería con varios roles, cargados en desorden; con epígrafes y crédito
  await ensure(payload, 'works', WORLD.works.gallery, {
    title: WORLD.titles.gallery,
    area: pintura,
    status: 'published',
    images: [
      { media: art2, role: 'proceso', caption: 'Boceto del proceso' },
      { media: art1, role: 'principal', caption: 'Vista general' },
      { media: art3, role: 'detalle', caption: 'Detalle de la esquina' },
    ],
    date: { year: 2022, month: 5 },
    technique: 'Mixta',
    materials: 'Tela y papel',
    dimensions: '80 × 60 cm',
    shortDescription: 'Una obra con varias imágenes.',
  })

  // Serie sin portada
  const boceto = (await findOne(payload, 'works', 'slug', WORLD.works.boceto))!.id
  await ensure(payload, 'series', WORLD.series.noCover, {
    title: 'Serie sin portada',
    status: 'published',
    works: [boceto],
  })

  // R-16: borradores
  await ensure(payload, 'works', WORLD.works.draft, {
    title: 'Obra borrador',
    area: pintura,
    status: 'draft',
  })
  await ensure(payload, 'series', WORLD.series.draft, {
    title: 'Serie borrador',
    status: 'draft',
    works: [],
  })

  // R-12 / R-16: archivadas, una con "mostrar en el depósito"
  await ensure(payload, 'works', WORLD.works.archivedShown, {
    title: WORLD.titles.archivedShown,
    area: pintura,
    status: 'archived',
    showInStorage: true,
    images: [{ media: art4, role: 'principal' }],
    date: { year: 2019 },
    technique: 'Grabado',
    description: textOf('Descripción privada que el depósito no muestra.'),
  })
  await ensure(payload, 'works', WORLD.works.archivedHidden, {
    title: WORLD.titles.archivedHidden,
    area: pintura,
    status: 'archived',
    showInStorage: false,
    images: [{ media: art3, role: 'principal' }],
  })

  // Cuenta del admin para los e2e que cambian datos por la API
  await payload.delete({
    collection: 'users',
    where: { email: { equals: WORLD.admin.email } },
  })
  await payload.create({
    collection: 'users',
    data: { email: WORLD.admin.email, password: WORLD.admin.password },
  })
}

function textOf(text: string) {
  return {
    root: {
      type: 'root',
      format: '' as const,
      indent: 0,
      version: 1,
      direction: 'ltr' as const,
      children: [
        {
          type: 'paragraph',
          format: '' as const,
          indent: 0,
          version: 1,
          direction: 'ltr' as const,
          textFormat: 0,
          children: [
            { type: 'text', text, format: 0, detail: 0, mode: 'normal', style: '', version: 1 },
          ],
        },
      ],
    },
  }
}
