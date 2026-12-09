/**
 * Datos de demostración del editor y el carrusel (Fase 3), parte de `pnpm seed`. Usa los dibujos,
 * la puerta, la pared y el estante provisorios de `seedPlaceholders`, así que corre después.
 * Crea el área "Pruebas" con:
 *  - serie "Carrusel de prueba" (8 obras) en un estante angosto → carrusel (D-17)
 *  - serie "Serie con obra grande" (8 obras, una a escala 2) → carrusel + obra encimada (D-18)
 *  - obra con resumen (showAbstract) y obra con la casilla marcada pero sin descripción corta (D-16)
 * Idempotente: busca por slug y no repite. Si el área ya tiene estantes, no crea ninguno (no pisa
 * lo que se acomodó en el editor).
 */
import type { Payload } from 'payload'

import { HALL_STRIP_Y } from '../../src/domain/hall'
import { slugify } from '../../src/domain/slug'
import { findOne, lexicalFromText, newReport, writeOpts, type Report } from './seed-lib'

const mediaMark = (file: string) => `Provisorio V-09 · ${file}`

async function idOf(
  payload: Payload,
  collection: 'media' | 'visual-objects',
  field: string,
  value: string,
): Promise<number> {
  const doc = await findOne(payload, collection, field, value)
  if (!doc) throw new Error(`[demo] falta ${collection} "${value}": corre antes seedPlaceholders`)
  return doc.id
}

export async function seedDemo(payload: Payload, report: Report = newReport()): Promise<Report> {
  const ensure = async (
    collection: 'areas' | 'works' | 'series',
    slug: string,
    data: Record<string, unknown>,
  ): Promise<number> => {
    const label = `${collection}:${slug}`
    const found = await findOne(payload, collection, 'slug', slug)
    if (found) {
      report.skipped.push(label)
      return found.id
    }
    const doc = await payload.create({ collection, data, ...writeOpts() } as never)
    report.created.push(label)
    return (doc as { id: number }).id
  }

  const art = await Promise.all(
    ['artwork-1.webp', 'artwork-2.webp', 'artwork-3.webp', 'artwork-4.webp'].map((f) =>
      idOf(payload, 'media', 'credit', mediaMark(f)),
    ),
  )
  const door = await idOf(payload, 'visual-objects', 'name', 'Puerta provisoria')
  const wall = await idOf(payload, 'visual-objects', 'name', 'Pared provisoria')
  const shelfType = await idOf(payload, 'visual-objects', 'name', 'Estante provisorio')

  const area = await ensure('areas', 'pruebas', {
    name: 'Pruebas',
    status: 'active',
    door,
    background: wall,
    defaultShelfType: shelfType,
    // entre Pintura (x 18) y Dibujo (x 56) de seedPlaceholders
    hallPlacement: { x: 37, y: HALL_STRIP_Y, width: 12, z: 1, layer: 0 },
  })

  // 8 obras para el carrusel (alternando las 4 imágenes provisorias)
  const works: number[] = []
  for (let i = 1; i <= 8; i++) {
    const title = `Prueba ${i}`
    works.push(
      await ensure('works', slugify(title), {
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

  const carrusel = await ensure('series', 'carrusel-de-prueba', {
    title: 'Carrusel de prueba',
    status: 'published',
    works,
    shortDescription: 'Ocho obras en un estante angosto: no entran y aparece el carrusel.',
    cover: art[0],
  })
  const grande = await ensure('series', 'serie-con-obra-grande', {
    title: 'Serie con obra grande',
    status: 'published',
    works,
    shortDescription: 'La tercera obra está a escala 2 y sobresale por arriba del estante.',
    cover: art[1],
  })

  const abstractWork = await ensure('works', 'obra-con-resumen', {
    title: 'Obra con resumen',
    area,
    status: 'published',
    images: [{ media: art[2], role: 'principal' }],
    date: { year: 2026, month: 12 },
    technique: 'Óleo sobre tela',
    shortDescription: 'Este descriptor corto se ve en la cartela y, como resumen, en la ficha.',
    showAbstract: true,
    description: lexicalFromText(
      'Esta es la descripción completa de la obra. Con la casilla de resumen marcada, el descriptor corto aparece arriba de este texto.',
    ),
  })
  const emptyAbstract = await ensure('works', 'obra-sin-descriptor', {
    title: 'Obra sin descriptor',
    area,
    status: 'published',
    images: [{ media: art[3], role: 'principal' }],
    showAbstract: true,
    description: lexicalFromText(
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
    report.skipped.push('shelves:pruebas')
    return report
  }
  const items = (big = -1) =>
    works.map((work, i) => ({ work, scale: i === big ? 2 : 1, offsetX: 0, offsetY: 0 }))
  const shelf = async (label: string, data: Record<string, unknown>) => {
    await payload.create({
      collection: 'shelves',
      data: { area, ...data },
      ...writeOpts(),
    } as never)
    report.created.push(`shelf:${label}`)
  }

  await shelf('Carrusel de prueba', {
    kind: 'series',
    series: carrusel,
    grid: { x: 0, y: 0, w: 12, h: 4 },
    items: items(),
  })
  await shelf('Obra con resumen', {
    kind: 'work',
    work: abstractWork,
    grid: { x: 14, y: 0, w: 5, h: 4 },
  })
  await shelf('Obra sin descriptor', {
    kind: 'work',
    work: emptyAbstract,
    grid: { x: 19, y: 0, w: 5, h: 4 },
  })
  await shelf('Serie con obra grande', {
    kind: 'series',
    series: grande,
    grid: { x: 0, y: 9, w: 16, h: 4 },
    items: items(2),
  })
  return report
}
