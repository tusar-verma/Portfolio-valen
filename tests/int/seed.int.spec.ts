import path from 'node:path'
import { getPayload, type Payload } from 'payload'
import config from '@/payload.config'
import { seedDemo } from '../../scripts/seed/seed-demo-lib'
import { seedPlaceholders } from '../../scripts/seed/seed-placeholders-lib'
import { OLD, OLD_DOOR_FILES, OLD_FACADE_FILE } from '../../scripts/seed/seed-placeholders-repair'
import { writeOpts } from '../../scripts/seed/seed-lib'
import { resetContent } from '../helpers/reset'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

let payload: Payload

const COLLECTIONS = ['media', 'visual-objects', 'areas', 'works', 'series', 'shelves'] as const
const counts = async () =>
  Object.fromEntries(
    await Promise.all(
      COLLECTIONS.map(async (c) => [c, (await payload.count({ collection: c })).totalDocs]),
    ),
  )

describe('seed', () => {
  beforeAll(async () => {
    payload = await getPayload({ config: await config })
    await resetContent(payload)
  })
  afterAll(async () => {
    await resetContent(payload)
    await payload?.destroy()
  })

  it('AC-cm-09: running the seed twice creates nothing new', async () => {
    const first = await seedPlaceholders(payload)
    expect(first.created.length).toBeGreaterThan(0)
    const after1 = await counts()
    expect(after1).toMatchObject({ areas: 2, works: 4, series: 1, shelves: 6, media: 15 })

    const second = await seedPlaceholders(payload)
    expect(second.created).toEqual([])
    expect(second.skipped.length).toBeGreaterThan(0)
    expect(await counts()).toEqual(after1)
  })

  it('AC-cm-09: the demo room is added after the placeholders and is idempotent too', async () => {
    await seedPlaceholders(payload)
    const base = await counts()
    const first = await seedDemo(payload)
    expect(first.created).toContain('areas:pruebas')
    expect(await counts()).toMatchObject({
      areas: base.areas + 1,
      works: base.works + 10,
      series: base.series + 2,
      shelves: base.shelves + 4,
      media: base.media,
    })
    const after = await counts()
    const second = await seedDemo(payload)
    expect(second.created).toEqual([])
    expect(await counts()).toEqual(after)
    // los tests siguientes miden solo lo de seedPlaceholders
    await resetContent(payload)
    await seedPlaceholders(payload)
  })

  it('wires globals, areas and a series that mixes both areas', async () => {
    const mascot = await payload.findGlobal({ slug: 'mascot', depth: 0 })
    expect(mascot.visual).toBeTruthy()
    expect(mascot.phrases).toHaveLength(3)
    const hall = await payload.findGlobal({ slug: 'hall', depth: 0 })
    expect(hall.background).toBeTruthy()
    const storage = await payload.findGlobal({ slug: 'storage', depth: 0 })
    expect(storage.door).toBeTruthy()

    const areas = await payload.find({ collection: 'areas', depth: 0, pagination: false })
    expect(areas.docs.map((a) => a.status)).toEqual(['active', 'active'])
    for (const a of areas.docs) {
      expect(a.door && a.background && a.defaultShelfType).toBeTruthy()
      expect(a.hallPlacement?.x).toBeTypeOf('number')
    }
    const series = await payload.find({ collection: 'series', depth: 1, pagination: false })
    const worksAreas = (series.docs[0]!.works as { area: unknown }[]).map((w) => w.area)
    expect(new Set(worksAreas).size).toBe(2)
  })

  // ---- ajuste 2026-12-05 (ADR 0004): `y` es la base --------------------------------------
  type Scene = { layers?: Array<{ objects?: Array<Record<string, unknown>> }> }
  /** Vacía contenido Y globals: `resetContent` no toca los globals y el seed solo completa los vacíos. */
  const cleanSlate = async () => {
    await resetContent(payload)
    await payload.updateGlobal({
      slug: 'entrance',
      data: { scene: { layers: [] } },
      ...writeOpts(),
    } as never)
    await payload.updateGlobal({
      slug: 'storage',
      data: { door: null },
      ...writeOpts(),
    } as never)
    await payload.updateGlobal({
      slug: 'hall',
      data: { background: null },
      ...writeOpts(),
    } as never)
    await payload.updateGlobal({ slug: 'mascot', data: { visual: null }, ...writeOpts() } as never)
  }
  const entranceObjects = async () => {
    const g = (await payload.findGlobal({ slug: 'entrance', depth: 0 })) as { scene?: Scene }
    return (g.scene?.layers ?? []).flatMap((l) => l.objects ?? [])
  }
  const areaBySlug = async (slug: string) =>
    (
      await payload.find({
        collection: 'areas',
        where: { slug: { equals: slug } },
        depth: 0,
        limit: 1,
      })
    ).docs[0]!
  const seriesShelfOf = async (areaSlug: string) =>
    (
      await payload.find({
        collection: 'shelves',
        where: { and: [{ kind: { equals: 'series' } }, { 'area.slug': { equals: areaSlug } }] },
        depth: 0,
        limit: 1,
      })
    ).docs[0]!

  it('AC-entrance-11 AC-hall-12: the seed writes base-anchored coordinates', async () => {
    await cleanSlate()
    const report = await seedPlaceholders(payload)
    expect(report.repaired).toEqual([])
    const objs = await entranceObjects()
    expect(objs.find((o) => !o.link)).toMatchObject({ x: 0, y: 100, width: 100 })
    expect(objs.find((o) => o.link === '/museo')).toMatchObject({ x: 42, y: 90, width: 16 })
    const areas = await payload.find({ collection: 'areas', depth: 0, pagination: false })
    for (const a of areas.docs) expect(a.hallPlacement).toMatchObject({ y: 90, width: 12 })
    const storage = await payload.findGlobal({ slug: 'storage', depth: 0 })
    expect(storage.hallPlacement).toMatchObject({ x: 84, y: 90, width: 12 })
    expect((await seriesShelfOf('pintura')).grid).toMatchObject({ x: 0, y: 6, w: 24, h: 4 })
  })

  it('AC-entrance-11 AC-hall-12: repairs exactly the layouts the previous seed wrote, once', async () => {
    await cleanSlate()
    await seedPlaceholders(payload)
    // vuelve a dejar todo como lo escribía la versión vieja del seed
    const objs = await entranceObjects()
    const layers = [
      { depth: 0, objects: [{ ...objs.find((o) => !o.link)!, y: OLD.facade.y }] },
      { depth: 1, objects: [{ ...objs.find((o) => o.link)!, y: OLD.entranceDoor.y }] },
    ]
    await payload.updateGlobal({
      slug: 'entrance',
      data: { scene: { aspect: '16/9', layers } },
      ...writeOpts(),
    } as never)
    for (const [slug, x] of [
      ['pintura', 18],
      ['dibujo', 56],
    ] as const) {
      const a = await areaBySlug(slug)
      await payload.update({
        collection: 'areas',
        id: a.id,
        data: { hallPlacement: { x, y: 52, width: 12, z: 1, layer: 0 } },
        ...writeOpts(),
      } as never)
    }
    await payload.updateGlobal({
      slug: 'storage',
      data: { hallPlacement: OLD.storage },
      ...writeOpts(),
    } as never)
    const shelf = await seriesShelfOf('pintura')
    await payload.update({
      collection: 'shelves',
      id: shelf.id,
      data: { grid: OLD.seriesGrid },
      // el estado viejo pisaba la cartela de las obras: se fuerza saltando el chequeo de solape
      context: { layoutValidated: true, disableRevalidate: true },
      overrideAccess: true,
    } as never)

    const report = await seedPlaceholders(payload)
    expect(report.created).toEqual([])
    expect(report.repaired).toEqual([
      'entrance:facade y 0 -> 100',
      'entrance:door y 38 -> 90',
      'area:Pintura hallPlacement y 52 -> 90',
      'area:Dibujo hallPlacement y 52 -> 90',
      'storage hallPlacement y 52 -> 90, width 10 -> 12',
      'shelf:Estudios de color (pintura) y 4 -> 6',
    ])
    const fixed = await entranceObjects()
    expect(fixed.find((o) => !o.link)).toMatchObject({ y: 100 })
    expect(fixed.find((o) => o.link)).toMatchObject({ y: 90 })
    expect((await areaBySlug('pintura')).hallPlacement).toMatchObject({ x: 18, y: 90, width: 12 })
    expect((await seriesShelfOf('pintura')).grid).toMatchObject({ y: 6 })

    // idempotente: la segunda vez ya no hay nada que reparar
    expect((await seedPlaceholders(payload)).repaired).toEqual([])
  })

  it('AC-entrance-11 AC-hall-12: never touches what the owner edited', async () => {
    await cleanSlate()
    await seedPlaceholders(payload)
    // el dueño movió la puerta de Pintura (x distinto) y la del museo (y con decimal)
    const pintura = await areaBySlug('pintura')
    await payload.update({
      collection: 'areas',
      id: pintura.id,
      data: { hallPlacement: { x: 19, y: 52, width: 12, z: 1, layer: 0 } },
      ...writeOpts(),
    } as never)
    const objs = await entranceObjects()
    await payload.updateGlobal({
      slug: 'entrance',
      data: {
        scene: {
          aspect: '16/9',
          layers: [
            { depth: 0, objects: [objs.find((o) => !o.link)!] },
            { depth: 1, objects: [{ ...objs.find((o) => o.link)!, y: 38.5 }] },
          ],
        },
      },
      ...writeOpts(),
    } as never)
    const report = await seedPlaceholders(payload)
    expect(report.repaired).toEqual([])
    expect((await areaBySlug('pintura')).hallPlacement).toMatchObject({ x: 19, y: 52 })
    expect((await entranceObjects()).find((o) => o.link)).toMatchObject({ y: 38.5 })
  })

  // ---- puerta rectangular: el arte nuevo llega a las bases que tenían la cápsula vieja ----
  const doorVisual = async () =>
    (
      await payload.find({
        collection: 'visual-objects',
        where: { name: { equals: 'Puerta provisoria' } },
        depth: 0,
        limit: 1,
      })
    ).docs[0]!
  const facadeVisual = async () =>
    (
      await payload.find({
        collection: 'visual-objects',
        where: { name: { equals: 'Fachada provisoria' } },
        depth: 0,
        limit: 1,
      })
    ).docs[0]!
  const stateMedia = (v: { states?: unknown }) =>
    Object.fromEntries(
      ((v.states ?? []) as Array<{ name: string; media: number }>).map((st) => [st.name, st.media]),
    )
  const mediaByMark = async (file: string) =>
    (
      await payload.find({
        collection: 'media',
        where: { credit: { equals: `Provisorio V-09 · ${file}` } },
        depth: 0,
        limit: 1,
      })
    ).docs[0]!
  /** Crea el medio "viejo" (la marca es lo que identifica al provisorio; el archivo da igual). */
  const oldMedia = (file: string) =>
    payload.create({
      collection: 'media',
      data: { alt: 'Puerta vieja', credit: `Provisorio V-09 · ${file}` },
      filePath: path.join(process.cwd(), 'scripts/seed/assets/placeholders/door-rect-idle.webp'),
      ...writeOpts(),
    } as never) as unknown as Promise<{ id: number }>

  it('AC-hall-15: repoints the placeholder door from the old rounded media to the rectangular ones, once', async () => {
    await cleanSlate()
    await seedPlaceholders(payload)
    const v = await doorVisual()
    const rectIdle = (await mediaByMark('door-rect-idle.webp')).id
    const rectHover = (await mediaByMark('door-rect-hover.webp')).id
    expect(stateMedia(v)).toEqual({ idle: rectIdle, hover: rectHover })
    // una base vieja: los dos estados apuntan a los provisorios de la cápsula
    const oi = await oldMedia(OLD_DOOR_FILES.idle)
    const oh = await oldMedia(OLD_DOOR_FILES.hover)
    const of = await oldMedia(OLD_FACADE_FILE)
    const rectFacade = (await mediaByMark('entrance-facade-rect.webp')).id
    await payload.update({
      collection: 'visual-objects',
      id: (await facadeVisual()).id,
      data: { states: [{ name: 'idle', media: of.id, loop: false }] },
      ...writeOpts(),
    } as never)
    await payload.update({
      collection: 'visual-objects',
      id: v.id,
      data: {
        states: [
          { name: 'idle', media: oi.id, loop: false },
          { name: 'hover', media: oh.id, loop: false },
        ],
      },
      ...writeOpts(),
    } as never)

    const report = await seedPlaceholders(payload)
    expect(report.created).toEqual([])
    expect(report.repaired).toEqual([
      'visual:Puerta provisoria idle door-idle.webp -> door-rect-idle.webp',
      'visual:Puerta provisoria hover door-hover.webp -> door-rect-hover.webp',
      'visual:Fachada provisoria idle entrance-facade.webp -> entrance-facade-rect.webp',
    ])
    expect(stateMedia(await facadeVisual())).toEqual({ idle: rectFacade })
    expect(stateMedia(await doorVisual())).toEqual({ idle: rectIdle, hover: rectHover })
    // idempotente
    expect((await seedPlaceholders(payload)).repaired).toEqual([])
  })

  it('AC-hall-15: never repoints a door state the owner replaced with their own media', async () => {
    await cleanSlate()
    await seedPlaceholders(payload)
    const v = await doorVisual()
    const oi = await oldMedia(OLD_DOOR_FILES.idle)
    const own = (await mediaByMark('artwork-1.webp')).id // el dueño puso otro dibujo en hover
    await payload.update({
      collection: 'visual-objects',
      id: v.id,
      data: {
        states: [
          { name: 'idle', media: oi.id, loop: false },
          { name: 'hover', media: own, loop: false },
        ],
      },
      ...writeOpts(),
    } as never)
    const report = await seedPlaceholders(payload)
    expect(report.repaired).toEqual([
      'visual:Puerta provisoria idle door-idle.webp -> door-rect-idle.webp',
    ])
    expect(stateMedia(await doorVisual()).hover).toBe(own)
  })
})
