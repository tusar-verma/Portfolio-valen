import { getPayload, type Payload } from 'payload'
import config from '@/payload.config'
import { factory } from '../helpers/factory'
import { resetContent } from '../helpers/reset'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'

let payload: Payload
let f: ReturnType<typeof factory>

describe('series hooks', () => {
  beforeAll(async () => {
    payload = await getPayload({ config: await config })
    f = factory(payload)
  })
  afterAll(async () => {
    await resetContent(payload)
    await payload?.destroy()
  })
  beforeEach(async () => {
    await resetContent(payload)
  })

  it('AC-dom-15: publishing a series without works is rejected', async () => {
    await expect(f.series('Vacía', { status: 'published' })).rejects.toMatchObject({
      status: 400,
      data: { code: 'SERIES_PUBLISH_EMPTY' },
    })
    const s = await f.series('Borrador')
    await expect(
      payload.update({ collection: 'series', id: s.id, data: { status: 'published' } }),
    ).rejects.toMatchObject({ data: { code: 'SERIES_PUBLISH_EMPTY' } })
    const a = await f.area()
    const w = await f.work('O', a.id)
    const ok = await payload.update({
      collection: 'series',
      id: s.id,
      data: { status: 'published', works: [w.id] },
    })
    expect(ok.status).toBe('published')
    // y no se puede vaciar una serie publicada
    await expect(
      payload.update({ collection: 'series', id: s.id, data: { works: [] } }),
    ).rejects.toMatchObject({ data: { code: 'SERIES_PUBLISH_EMPTY' } })
  })

  it('AC-dom-11: R-08 a series accepts works from different areas', async () => {
    const a1 = await f.area('A1')
    const a2 = await f.area('A2')
    const w1 = await f.work('O1', a1.id)
    const w2 = await f.work('O2', a2.id)
    const s = await f.series('S', { works: [w1.id, w2.id] })
    const found = await payload.findByID({ collection: 'series', id: s.id, depth: 0 })
    expect(found.works).toEqual([w1.id, w2.id])
  })

  it('AC-dom-12: R-10 removing a work from a series leaves the work and its other shelves alone', async () => {
    const a = await f.area()
    const media = await f.media()
    const w = await f.work('O', a.id, {
      status: 'published',
      images: [{ media: media.id, role: 'principal' }],
    })
    const s = await f.series('S', { works: [w.id] })
    const own = await f.workShelf(a.id, w.id)
    await payload.update({ collection: 'series', id: s.id, data: { works: [] } })
    const found = await payload.findByID({ collection: 'works', id: w.id, depth: 0 })
    expect(found.status).toBe('published')
    expect((await payload.findByID({ collection: 'shelves', id: own.id })).id).toBe(own.id)
  })

  it('AC-dom-12: deleting a series deletes its shelves but not its works nor other shelves', async () => {
    const a1 = await f.area('A1')
    const a2 = await f.area('A2')
    const w = await f.work('O', a1.id)
    const s = await f.series('S', { works: [w.id] })
    const other = await f.series('Otra')
    const own = await f.workShelf(a1.id, w.id, { x: 12, y: 0, w: 4, h: 4 })
    const keep = await f.seriesShelf(a1.id, other.id, { x: 0, y: 0, w: 4, h: 4 })
    await f.seriesShelf(a1.id, s.id, { x: 4, y: 0, w: 4, h: 4 })
    await f.seriesShelf(a2.id, s.id)
    await payload.delete({ collection: 'series', id: s.id })
    const shelves = await payload.find({ collection: 'shelves', pagination: false, depth: 0 })
    expect(shelves.docs.map((d) => d.id).sort()).toEqual([own.id, keep.id].sort())
    const work = await payload.findByID({ collection: 'works', id: w.id, depth: 0 })
    expect(work.id).toBe(w.id)
  })

  it('AC-dom-18: A-11 D-14 changing series.works re-reconciles the items of its shelves (new ones at the end)', async () => {
    const a = await f.area()
    const [w1, w2, w3] = [
      await f.work('O1', a.id),
      await f.work('O2', a.id),
      await f.work('O3', a.id),
    ]
    const s = await f.series('S', { works: [w1.id, w2.id] })
    const shelf = await f.seriesShelf(a.id, s.id)
    await payload.update({
      collection: 'shelves',
      id: shelf.id,
      data: {
        items: [
          { work: w1.id, scale: 2 },
          { work: w2.id, scale: 0.5 },
        ],
      },
    })
    // agregar w3 (al principio de la serie) y quitar w1: w3 entra al FINAL del estante
    await payload.update({ collection: 'series', id: s.id, data: { works: [w3.id, w2.id] } })
    const after = await payload.findByID({ collection: 'shelves', id: shelf.id, depth: 0 })
    expect(after.items?.map((i) => [i.work, i.scale])).toEqual([
      [w2.id, 0.5],
      [w3.id, 1],
    ])
  })

  it('AC-dom-18: D-14 reordering the series does not change the order of its shelves', async () => {
    const a = await f.area()
    const [w1, w2] = [await f.work('O1', a.id), await f.work('O2', a.id)]
    const s = await f.series('S', { works: [w1.id, w2.id] })
    const shelf = await f.seriesShelf(a.id, s.id)
    await payload.update({
      collection: 'shelves',
      id: shelf.id,
      data: { items: [{ work: w2.id }, { work: w1.id }] },
    })
    await payload.update({
      collection: 'series',
      id: s.id,
      data: { works: [w1.id, w2.id].reverse() },
    })
    await payload.update({ collection: 'series', id: s.id, data: { works: [w1.id, w2.id] } })
    const after = await payload.findByID({ collection: 'shelves', id: shelf.id, depth: 0 })
    expect(after.items?.map((i) => i.work)).toEqual([w2.id, w1.id])
  })
})
