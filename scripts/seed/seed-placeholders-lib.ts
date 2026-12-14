/**
 * Lógica de `pnpm seed:placeholders` (V-09, A-24). Idempotente: cada pieza se busca por una clave
 * estable (marca en `media.credit`, nombre del objeto visual, slug) y, si existe, no se toca.
 * Los globals solo se completan donde están vacíos: no pisa lo que ya editó el artista.
 */
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import type { CollectionSlug, Payload } from 'payload'

import { HALL_STRIP_Y } from '../../src/domain/hall'
import { slugify } from '../../src/domain/slug'
import { writeOpts, findOne, newReport, type Report } from './seed-lib'
import { repairLegacyLayout } from './seed-placeholders-repair'

export const PLACEHOLDERS_DIR = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  'assets',
  'placeholders',
)

/** Debe coincidir con `SHELF_SUPPORT_LINE_Y` de scripts/seed/generate-placeholders.ts. */
const SUPPORT_LINE_Y = 40

const mediaMark = (file: string) => `Provisorio V-09 · ${file}`

type Ctx = { payload: Payload; dir: string; report: Report }

async function ensure(
  ctx: Ctx,
  collection: CollectionSlug,
  field: string,
  value: string,
  label: string,
  build: () => Promise<Record<string, unknown>>,
): Promise<number> {
  const found = await findOne(ctx.payload, collection, field, value)
  if (found) {
    ctx.report.skipped.push(label)
    return found.id
  }
  const doc = await ctx.payload.create({
    collection,
    data: await build(),
    ...writeOpts(),
  } as never)
  ctx.report.created.push(label)
  return (doc as { id: number }).id
}

/** Sube un archivo del directorio de placeholders como Media (la subida necesita `filePath`). */
async function uploadMedia(ctx: Ctx, file: string, alt: string): Promise<number> {
  const found = await findOne(ctx.payload, 'media', 'credit', mediaMark(file))
  if (found) {
    ctx.report.skipped.push(`media:${file}`)
    return found.id
  }
  const doc = await ctx.payload.create({
    collection: 'media',
    data: { alt, credit: mediaMark(file) },
    filePath: path.join(ctx.dir, file),
    ...writeOpts(),
  })
  ctx.report.created.push(`media:${file}`)
  return doc.id
}

const visual = (ctx: Ctx, name: string, data: Record<string, unknown>) =>
  ensure(ctx, 'visual-objects', 'name', name, `visual-object:${name}`, async () => ({
    name,
    status: 'active',
    ...data,
  }))

export interface SeedOptions {
  /** Carpeta con los WebP (por defecto scripts/seed/assets/placeholders). */
  dir?: string
}

export async function seedPlaceholders(payload: Payload, opts: SeedOptions = {}): Promise<Report> {
  const ctx: Ctx = { payload, dir: opts.dir ?? PLACEHOLDERS_DIR, report: newReport() }
  const up = (file: string, alt: string) => uploadMedia(ctx, file, alt)

  // --- medios -----------------------------------------------------------------
  const m = {
    doorIdle: await up('door-rect-idle.webp', 'Puerta provisoria'),
    doorHover: await up('door-rect-hover.webp', 'Puerta provisoria (resaltada)'),
    shelfLeft: await up('shelf-left.webp', 'Estante provisorio, punta izquierda'),
    shelfMiddle: await up('shelf-middle.webp', 'Estante provisorio, tramo central'),
    shelfRight: await up('shelf-right.webp', 'Estante provisorio, punta derecha'),
    wall: await up('background-wall.webp', 'Pared provisoria'),
    hall: await up('hall-background.webp', 'Fondo provisorio de la sala principal'),
    facade: await up('entrance-facade-rect.webp', 'Fachada provisoria del museo'),
    mascotIdle: await up('mascot-idle.webp', 'Bichito quieto'),
    mascotPeek: await up('mascot-peek.webp', 'Bichito asomándose'),
    mascotFlee: await up('mascot-flee.webp', 'Bichito escapando'),
    art1: await up('artwork-1.webp', 'Composición abstracta vertical'),
    art2: await up('artwork-2.webp', 'Composición abstracta horizontal'),
    art3: await up('artwork-3.webp', 'Composición abstracta cuadrada'),
    art4: await up('artwork-4.webp', 'Composición abstracta panorámica'),
  }

  // --- objetos visuales -------------------------------------------------------
  const door = await visual(ctx, 'Puerta provisoria', {
    category: 'door',
    states: [
      { name: 'idle', media: m.doorIdle, loop: false },
      { name: 'hover', media: m.doorHover, loop: false },
    ],
  })
  const shelf = await visual(ctx, 'Estante provisorio', {
    category: 'shelf',
    shelfParts: {
      left: m.shelfLeft,
      middle: m.shelfMiddle,
      right: m.shelfRight,
      supportLineY: SUPPORT_LINE_Y,
    },
  })
  const wall = await visual(ctx, 'Pared provisoria', {
    category: 'background',
    backgroundMode: 'repeat-y',
    states: [{ name: 'idle', media: m.wall, loop: false }],
  })
  const hallBg = await visual(ctx, 'Fondo de sala provisorio', {
    category: 'background',
    backgroundMode: 'cover',
    states: [{ name: 'idle', media: m.hall, loop: false }],
  })
  const facade = await visual(ctx, 'Fachada provisoria', {
    category: 'decoration',
    states: [{ name: 'idle', media: m.facade, loop: false }],
  })
  const mascot = await visual(ctx, 'Bichito provisorio', {
    category: 'mascot',
    states: [
      { name: 'idle', media: m.mascotIdle, loop: false },
      { name: 'peek', media: m.mascotPeek, loop: true },
      { name: 'flee', media: m.mascotFlee, loop: false },
    ],
  })

  // --- globals (solo donde están vacíos) --------------------------------------
  const fillGlobal = async (
    slug: 'hall' | 'entrance' | 'mascot' | 'storage',
    isEmpty: (g: Record<string, unknown>) => boolean,
    data: Record<string, unknown>,
  ) => {
    const current = (await payload.findGlobal({
      slug,
      depth: 0,
      overrideAccess: true,
    })) as unknown as Record<string, unknown>
    if (!isEmpty(current)) {
      ctx.report.skipped.push(`global:${slug}`)
      return
    }
    await payload.updateGlobal({ slug, data, ...writeOpts() } as never)
    ctx.report.created.push(`global:${slug}`)
  }
  await fillGlobal('hall', (g) => !g.background, {
    background: hallBg,
    scene: { aspect: '16/9', layers: [] },
  })
  // Coordenadas en semántica "base" (ADR 0004): `y` es donde apoya el objeto, `x` su borde izquierdo.
  // Fachada: base en el borde de abajo (y = 100). Puerta del museo: de pie sobre el suelo de la
  // fachada (~90 % del alto, el arco del dibujo termina ahí).
  // La fachada sola no tiene a dónde ir: se le suma la puerta del museo (link a /museo, D-01).
  // Se completa si está vacía o si solo tiene la fachada provisoria sin links (no pisa lo que editó el artista).
  const entranceScene = {
    aspect: '16/9',
    layers: [
      { depth: 0, objects: [{ visual: facade, x: 0, y: 100, width: 100, z: 0 }] },
      { depth: 1, objects: [{ visual: door, x: 42, y: 90, width: 16, z: 1, link: '/museo' }] },
    ],
  }
  const onlyProvisionalFacade = (g: Record<string, unknown>) => {
    const layers = (
      g.scene as { layers?: Array<{ objects?: Array<Record<string, unknown>> }> } | undefined
    )?.layers
    const objects = (layers ?? []).flatMap((l) => l.objects ?? [])
    return objects.length === 1 && objects[0].visual === facade && !objects[0].link
  }
  await fillGlobal(
    'entrance',
    (g) =>
      !(g.scene as { layers?: unknown[] } | undefined)?.layers?.length || onlyProvisionalFacade(g),
    { scene: entranceScene },
  )
  // mascot.md: dos escondites de ejemplo en la fachada (al costado de la puerta y abajo)
  await fillGlobal('entrance', (g) => !(g.mascotSpots as unknown[] | undefined)?.length, {
    mascotSpots: [
      { x: 58, y: 70, side: 'left' },
      { x: 20, y: 100, side: 'bottom' },
    ],
  })
  await fillGlobal('mascot', (g) => !g.visual, {
    visual: mascot,
    phrases: [
      { text: '¡¡clickeameee!!' },
      { text: '¿Me viste?' },
      { text: 'Psst… mirá esa obra.' },
    ],
  })
  await fillGlobal('storage', (g) => !g.door, {
    door,
    // misma base y mismo ancho que las puertas de las áreas: todas paradas sobre el piso
    hallPlacement: { x: 84, y: HALL_STRIP_Y, width: 12, z: 1, layer: 0 },
  })

  // --- áreas ------------------------------------------------------------------
  const area = (name: string, x: number) =>
    ensure(ctx, 'areas', 'slug', slugify(name), `area:${name}`, async () => ({
      name,
      status: 'active',
      door,
      background: wall,
      defaultShelfType: shelf,
      hallPlacement: { x, y: HALL_STRIP_Y, width: 12, z: 1, layer: 0 },
    }))
  const pintura = await area('Pintura', 18)
  const dibujo = await area('Dibujo', 56)

  // --- obras ------------------------------------------------------------------
  const work = (title: string, areaId: number, img: number, extra: Record<string, unknown>) =>
    ensure(ctx, 'works', 'slug', slugify(title), `work:${title}`, async () => ({
      title,
      area: areaId,
      status: 'published',
      images: [{ media: img, role: 'principal' }],
      ...extra,
    }))
  const w1 = await work('Paisaje en calma', pintura, m.art2, {
    date: { year: 2024, month: 3 },
    technique: 'Óleo sobre tela',
    dimensions: '60 × 45 cm',
    shortDescription: 'Formas suaves sobre un cielo gris azulado.',
  })
  const w2 = await work('Retrato abstracto', pintura, m.art1, {
    date: { year: 2023, circa: true },
    technique: 'Acrílico sobre tela',
    shortDescription: 'Un retrato hecho de círculos y triángulos.',
  })
  const w3 = await work('Estudio de formas', dibujo, m.art3, {
    date: { year: 2025 },
    technique: 'Tinta y acuarela',
    shortDescription: 'Ejercicio de equilibrio entre figuras simples.',
  })
  const w4 = await work('Boceto panorámico', dibujo, m.art4, {
    date: { year: 2025, month: 8 },
    technique: 'Lápiz y acuarela',
    shortDescription: 'Un horizonte largo en tonos apagados.',
  })

  // --- serie que mezcla las dos áreas ----------------------------------------
  const series = await ensure(
    ctx,
    'series',
    'slug',
    slugify('Estudios de color'),
    'series:Estudios de color',
    async () => ({
      title: 'Estudios de color',
      status: 'published',
      works: [w1, w3, w2],
      shortDescription: 'Una serie que cruza pintura y dibujo.',
      cover: m.art3,
    }),
  )

  // --- estantes (grilla de 24 columnas, sin superposición) --------------------
  const shelfFor = async (
    areaId: number,
    kind: 'work' | 'series',
    refId: number,
    label: string,
    grid: { x: number; y: number; w: number; h: number },
    extra: Record<string, unknown> = {},
  ) => {
    const found = await payload.find({
      collection: 'shelves',
      where:
        kind === 'work'
          ? { work: { equals: refId } }
          : { and: [{ area: { equals: areaId } }, { series: { equals: refId } }] },
      limit: 1,
      pagination: false,
      depth: 0,
      overrideAccess: true,
    })
    if (found.docs.length > 0) {
      ctx.report.skipped.push(`shelf:${label}`)
      return
    }
    await payload.create({
      collection: 'shelves',
      data: { area: areaId, kind, [kind]: refId, grid, ...extra },
      ...writeOpts(),
    } as never)
    ctx.report.created.push(`shelf:${label}`)
  }
  const seriesItems = [w1, w3, w2].map((id) => ({ work: id, scale: 1, offsetX: 0, offsetY: 0 }))
  await shelfFor(pintura, 'work', w1, 'Paisaje en calma', { x: 0, y: 0, w: 12, h: 4 })
  await shelfFor(pintura, 'work', w2, 'Retrato abstracto', { x: 12, y: 0, w: 12, h: 4 })
  await shelfFor(
    pintura,
    'series',
    series,
    'Estudios de color (Pintura)',
    { x: 0, y: 6, w: 24, h: 4 },
    { items: seriesItems },
  )
  await shelfFor(dibujo, 'work', w3, 'Estudio de formas', { x: 0, y: 0, w: 12, h: 4 })
  await shelfFor(dibujo, 'work', w4, 'Boceto panorámico', { x: 12, y: 0, w: 12, h: 4 })
  await shelfFor(
    dibujo,
    'series',
    series,
    'Estudios de color (Dibujo)',
    { x: 0, y: 6, w: 24, h: 4 },
    { items: seriesItems },
  )

  // --- repara lo que escribió una versión vieja del seed (solo valores idénticos a los viejos) ---
  await repairLegacyLayout(
    payload,
    { facade, door, series, doorIdle: m.doorIdle, doorHover: m.doorHover, facadeMedia: m.facade },
    ctx.report,
  )

  return ctx.report
}
