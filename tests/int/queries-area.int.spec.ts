import { getPayload, type Payload } from 'payload'
import config from '@/payload.config'
import { factory, seedAdmin } from '../helpers/factory'
import { publishedWork, resetPublic } from '../helpers/public'
import { loadArea } from '@/server/queries/area'
import type { Viewer } from '@/server/queries/shared'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'

let payload: Payload
let f: ReturnType<typeof factory>
let mediaId: number
let editor: Viewer

describe('loadArea', () => {
  beforeAll(async () => {
    payload = await getPayload({ config: await config })
    f = factory(payload)
    editor = {
      kind: 'editor',
      user: (await seedAdmin(payload)) as unknown as Record<string, unknown>,
    }
  })
  afterAll(async () => {
    await resetPublic(payload)
    await payload?.destroy()
  })
  beforeEach(async () => {
    await resetPublic(payload)
    mediaId = (await f.media()).id
  })

  it('AC-area-01 R-16: disabled and archived areas are null for visitors, visible to the editor', async () => {
    const off = await f.area('Off', 'disabled')
    const old = await f.area('Old', 'archived')
    for (const a of [off, old]) {
      const r = await loadArea(payload, { slug: a.slug as string })
      expect(r.data).toBeNull()
      expect(r.tags).toEqual(['areas'])
      const e = await loadArea(payload, { slug: a.slug as string }, editor)
      expect(e.data?.status).toBe(a.status)
    }
    expect((await loadArea(payload, { slug: 'no-existe' })).data).toBeNull()
  })

  it('AC-area-02 R-16: a draft work shelf and a draft series shelf are not drawn', async () => {
    const a = await f.area('Sala')
    const draft = await f.work('Borrador', a.id)
    await f.workShelf(a.id, draft.id, { x: 0, y: 0, w: 6, h: 4 })
    const ok = await publishedWork(f, mediaId, 'Visible', a.id)
    await f.workShelf(a.id, ok.id, { x: 6, y: 0, w: 6, h: 4 })
    const w = await publishedWork(f, mediaId, 'En serie', a.id)
    const s = await f.series('Serie borrador', { works: [w.id] })
    await f.seriesShelf(a.id, s.id, { x: 12, y: 0, w: 6, h: 4 })

    const r = await loadArea(payload, { slug: a.slug as string })
    expect(r.data?.shelves.map((x) => x.kind === 'work' && x.work.title)).toEqual(['Visible'])
    // Se etiqueta lo leído aunque no se vea: publicar la serie solo emite series:{id}
    expect(r.tags).toContain(`series:${s.id}`)
    expect(r.tags).toContain(`work:${draft.id}`)

    const e = await loadArea(payload, { slug: a.slug as string }, editor)
    expect(e.data?.shelves).toHaveLength(3)
    const ed = e.data?.shelves.find((x) => x.kind === 'work' && x.work.title === 'Borrador')
    expect(ed?.kind === 'work' && ed.work.status).toBe('draft')
  })

  it('AC-area-03 R-12: an archived work is hidden in a series shelf and the rest keep their order', async () => {
    const a = await f.area('Sala')
    const w1 = await publishedWork(f, mediaId, 'Uno', a.id)
    const w2 = await publishedWork(f, mediaId, 'Dos', a.id)
    const w3 = await publishedWork(f, mediaId, 'Tres', a.id)
    const s = await f.series('S', { status: 'published', works: [w1.id, w2.id, w3.id] })
    await f.seriesShelf(a.id, s.id)
    await payload.update({ collection: 'works', id: w2.id, data: { status: 'archived' } })

    const r = await loadArea(payload, { slug: a.slug as string })
    const shelf = r.data?.shelves[0]
    expect(shelf?.kind).toBe('series')
    if (shelf?.kind !== 'series') return
    expect(shelf.works.map((w) => w.title)).toEqual(['Uno', 'Tres'])
    expect(shelf.total).toBe(2)
    // membresía intacta
    const stored = await payload.findByID({ collection: 'series', id: s.id, depth: 0 })
    expect(stored.works).toEqual([w1.id, w2.id, w3.id])
  })

  it('AC-area-04 R-17: a work of a disabled area inside a published series is returned with its slug', async () => {
    const a = await f.area('Sala')
    const off = await f.area('Apagada', 'disabled')
    const mine = await publishedWork(f, mediaId, 'Mía', a.id)
    const foreign = await publishedWork(f, mediaId, 'Ajena', off.id)
    const s = await f.series('Cruzada', { status: 'published', works: [mine.id, foreign.id] })
    await f.seriesShelf(a.id, s.id)

    const r = await loadArea(payload, { slug: a.slug as string })
    const shelf = r.data?.shelves[0]
    if (shelf?.kind !== 'series') throw new Error('expected series shelf')
    expect(shelf.works.map((w) => [w.title, w.slug])).toEqual([
      ['Mía', mine.slug],
      ['Ajena', foreign.slug],
    ])
    // cross-área: la sala etiqueta work:{id} de la obra ajena
    expect(r.tags).toContain(`work:${foreign.id}`)
    expect(r.tags).toContain(`series:${s.id}`)
  })

  it('AC-area-05 D-14 A-11: maxVisible cuts the visible works; scale/offset come from items', async () => {
    const a = await f.area('Sala')
    const works = []
    for (let i = 1; i <= 5; i++) works.push(await publishedWork(f, mediaId, `O${i}`, a.id))
    const s = await f.series('Cinco', { status: 'published', works: works.map((w) => w.id) })
    const shelf = await f.seriesShelf(a.id, s.id)
    await payload.update({
      collection: 'shelves',
      id: shelf.id,
      data: {
        maxVisible: 3,
        items: [
          { work: works[1]!.id, scale: 1.5, offsetX: 4, offsetY: -2 },
          // item ajeno: se ignora
          { work: 9999, scale: 3 },
        ],
      },
    })
    const r = await loadArea(payload, { slug: a.slug as string })
    const view = r.data?.shelves[0]
    if (view?.kind !== 'series') throw new Error('expected series shelf')
    // AC-dom-13: el orden es el del estante (O2 estaba en items); las demás, al final en orden de serie
    expect(view.works.map((w) => w.title)).toEqual(['O2', 'O1', 'O3'])
    expect(view.total).toBe(5)
    expect(view.hasMore).toBe(true)
    expect(view.works[0]).toMatchObject({ scale: 1.5, offsetX: 4, offsetY: -2 })
    expect(view.works[1]).toMatchObject({ scale: 1, offsetX: 0, offsetY: 0 })
  })

  it('AC-area-07 D-03: shelves come in reading order; tags include area, list, works, visuals and media', async () => {
    const a = await f.area('Sala')
    const w1 = await publishedWork(f, mediaId, 'Derecha', a.id)
    const w2 = await publishedWork(f, mediaId, 'Izquierda', a.id, {
      shortDescription: 'corta',
    })
    await f.workShelf(a.id, w1.id, { x: 12, y: 0, w: 6, h: 4 })
    await f.workShelf(a.id, w2.id, { x: 0, y: 0, w: 6, h: 4 })
    const r = await loadArea(payload, { slug: a.slug as string })
    const titles = r.data?.shelves.map((s) => s.kind === 'work' && s.work.title)
    expect(titles).toEqual(['Izquierda', 'Derecha'])
    const first = r.data?.shelves[0]
    // texto auto = descripción corta; sin ella, sin cartela
    expect(first?.text?.shortDescription).toBe('corta')
    expect(r.data?.shelves[1]?.text).toBeNull()
    expect(first?.kind === 'work' && first.work.image?.media.id).toBe(mediaId)
    expect(r.tags).toEqual(
      expect.arrayContaining([
        `area:${a.id}`,
        'areas',
        `work:${w1.id}`,
        `work:${w2.id}`,
        `media:${mediaId}`,
      ]),
    )
    expect(r.tags.length).toBeLessThanOrEqual(128)
  })

  it('AC-area-07: area background and default shelf type are resolved and tagged', async () => {
    const bgMedia = await f.media('bg.png')
    const bg = await f.create('visual-objects', {
      name: 'Fondo',
      category: 'background',
      states: [{ name: 'idle', media: bgMedia.id }],
    })
    const type = await f.create('visual-objects', {
      name: 'Estante',
      category: 'shelf',
      states: [{ name: 'idle', media: bgMedia.id }],
    })
    const a = await f.create('areas', {
      name: 'Con fondo',
      status: 'active',
      background: bg.id,
      defaultShelfType: type.id,
    })
    const w = await publishedWork(f, mediaId, 'O', a.id as number)
    await f.workShelf(a.id as number, w.id)
    const r = await loadArea(payload, { slug: a.slug as string })
    expect(r.data?.background?.id).toBe(bg.id)
    expect(r.data?.shelves[0]?.shelfType?.id).toBe(type.id)
    expect(r.tags).toEqual(
      expect.arrayContaining([`visual:${bg.id}`, `visual:${type.id}`, `media:${bgMedia.id}`]),
    )
  })
})
