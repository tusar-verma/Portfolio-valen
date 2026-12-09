/**
 * pnpm seed:demo
 *
 * Datos de prueba del editor y el carrusel (Fase 3) para la base de desarrollo. Requiere antes
 * `pnpm seed:placeholders` (usa sus dibujos, puerta, pared y estante). Crea el área "Pruebas" con:
 *  - serie "Carrusel de prueba" (8 obras) en un estante angosto → carrusel (D-17)
 *  - serie "Serie con obra grande" (8 obras, una a escala 2) → carrusel + obra encimada (D-18)
 *  - obra con resumen (showAbstract) y obra con la casilla marcada pero sin descripción corta (D-16)
 * Idempotente: busca por slug y no repite.
 */
import dotenv from 'dotenv'
import { getPayload, type Payload } from 'payload'

import { HALL_STRIP_Y } from '../src/domain/hall'
import { slugify } from '../src/domain/slug'
import { findOne, writeOpts } from './seed-lib'

dotenv.config()

async function idOf(
  payload: Payload,
  collection: 'media' | 'visual-objects',
  field: string,
  value: string,
) {
  const doc = await findOne(payload, collection, field, value)
  if (!doc) throw new Error(`falta ${collection} ${value}: correr antes pnpm seed:placeholders`)
  return doc.id
}

async function ensure(
  payload: Payload,
  collection: 'areas' | 'works' | 'series',
  slug: string,
  data: Record<string, unknown>,
): Promise<number> {
  const found = await findOne(payload, collection, 'slug', slug)
  if (found) {
    console.log(`[demo] ya existe ${collection}:${slug}`)
    return found.id
  }
  const doc = await payload.create({ collection, data, ...writeOpts() } as never)
  console.log(`[demo] creado ${collection}:${slug}`)
  return (doc as { id: number }).id
}

const paragraph = (text: string) => ({
  root: {
    type: 'root',
    format: '',
    indent: 0,
    version: 1,
    direction: 'ltr',
    children: [
      {
        type: 'paragraph',
        format: '',
        indent: 0,
        version: 1,
        direction: 'ltr',
        textFormat: 0,
        children: [
          { type: 'text', text, format: 0, style: '', mode: 'normal', detail: 0, version: 1 },
        ],
      },
    ],
  },
})

async function main() {
  const { default: config } = await import('../src/payload.config')
  const payload = await getPayload({ config })
  try {
    const mark = (f: string) => `Provisorio V-09 · ${f}`
    const art = await Promise.all(
      ['artwork-1.webp', 'artwork-2.webp', 'artwork-3.webp', 'artwork-4.webp'].map((f) =>
        idOf(payload, 'media', 'credit', mark(f)),
      ),
    )
    const door = await idOf(payload, 'visual-objects', 'name', 'Puerta provisoria')
    const wall = await idOf(payload, 'visual-objects', 'name', 'Pared provisoria')
    const shelfType = await idOf(payload, 'visual-objects', 'name', 'Estante provisorio')

    const area = await ensure(payload, 'areas', 'pruebas', {
      name: 'Pruebas',
      status: 'active',
      door,
      background: wall,
      defaultShelfType: shelfType,
      hallPlacement: { x: 37, y: HALL_STRIP_Y, width: 12, z: 1, layer: 0 },
    })

    // 8 obras para el carrusel (alternando las 4 imágenes provisorias)
    const works: number[] = []
    for (let i = 1; i <= 8; i++) {
      const title = `Prueba ${i}`
      works.push(
        await ensure(payload, 'works', slugify(title), {
          title,
          area,
          status: 'published',
          images: [{ media: art[(i - 1) % 4], role: 'principal' }],
          date: { year: 2026 },
          technique: 'Técnica mixta',
          shortDescription: `Obra de prueba número ${i}.`,
        }),
      )
    }

    const carrusel = await ensure(payload, 'series', 'carrusel-de-prueba', {
      title: 'Carrusel de prueba',
      status: 'published',
      works,
      shortDescription: 'Ocho obras en un estante angosto: no entran y aparece el carrusel.',
      cover: art[0],
    })
    const grande = await ensure(payload, 'series', 'serie-con-obra-grande', {
      title: 'Serie con obra grande',
      status: 'published',
      works,
      shortDescription: 'La tercera obra está a escala 2 y sobresale por arriba del estante.',
      cover: art[1],
    })

    const abstractWork = await ensure(payload, 'works', 'obra-con-resumen', {
      title: 'Obra con resumen',
      area,
      status: 'published',
      images: [{ media: art[2], role: 'principal' }],
      date: { year: 2026, month: 12 },
      technique: 'Óleo sobre tela',
      shortDescription: 'Este descriptor corto se ve en la cartela y, como resumen, en la ficha.',
      showAbstract: true,
      description: paragraph(
        'Esta es la descripción completa de la obra. Con la casilla de resumen marcada, el descriptor corto aparece arriba de este texto.',
      ),
    })
    const emptyAbstract = await ensure(payload, 'works', 'obra-sin-descriptor', {
      title: 'Obra sin descriptor',
      area,
      status: 'published',
      images: [{ media: art[3], role: 'principal' }],
      showAbstract: true,
      description: paragraph(
        'La casilla de resumen está marcada pero la descripción corta está vacía: no aparece ningún resumen.',
      ),
    })

    const existing = await payload.find({
      collection: 'shelves',
      where: { area: { equals: area } },
      limit: 0,
      pagination: false,
      depth: 0,
      overrideAccess: true,
    })
    if (existing.docs.length > 0) {
      console.log(`[demo] el área ya tiene ${existing.docs.length} estantes: no se crean`)
      return
    }
    const items = (big = -1) =>
      works.map((work, i) => ({ work, scale: i === big ? 2 : 1, offsetX: 0, offsetY: 0 }))
    const shelf = (data: Record<string, unknown>) =>
      payload.create({ collection: 'shelves', data: { area, ...data }, ...writeOpts() } as never)

    await shelf({
      kind: 'series',
      series: carrusel,
      grid: { x: 0, y: 0, w: 12, h: 4 },
      items: items(),
    })
    await shelf({ kind: 'work', work: abstractWork, grid: { x: 14, y: 0, w: 5, h: 4 } })
    await shelf({ kind: 'work', work: emptyAbstract, grid: { x: 19, y: 0, w: 5, h: 4 } })
    await shelf({
      kind: 'series',
      series: grande,
      grid: { x: 0, y: 9, w: 16, h: 4 },
      items: items(2),
    })
    console.log('[demo] estantes creados (4)')
  } finally {
    await payload.destroy()
  }
}

main().then(
  () => process.exit(0),
  (err) => {
    console.error(err)
    process.exit(1)
  },
)
