import { getPayload, type Payload } from 'payload'
import config from '@/payload.config'
import { findUnplacedWorks } from '@/server/queries/unplaced'
import { factory } from '../helpers/factory'
import { resetContent } from '../helpers/reset'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

let payload: Payload
let f: ReturnType<typeof factory>

describe('works hooks', () => {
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
  afterEach(() => {
    vi.restoreAllMocks()
  })

  const published = async (title: string, area: number) => {
    const media = await f.media(`${title}.png`)
    return f.work(title, area, {
      status: 'published',
      images: [{ media: media.id, role: 'principal' }],
    })
  }
  const shelvesOf = async (work: number) =>
    (
      await payload.find({
        collection: 'shelves',
        where: { work: { equals: work } },
        depth: 0,
        pagination: false,
      })
    ).docs

  it('AC-dom-20: publishing a work without images is rejected', async () => {
    const a = await f.area()
    await expect(f.work('Sin fotos', a.id, { status: 'published' })).rejects.toMatchObject({
      status: 400,
      data: { code: 'WORK_PUBLISH_NO_IMAGES' },
    })
    const draft = await f.work('Borrador', a.id)
    await expect(
      payload.update({ collection: 'works', id: draft.id, data: { status: 'published' } }),
    ).rejects.toMatchObject({ data: { code: 'WORK_PUBLISH_NO_IMAGES' } })
    const media = await f.media()
    const ok = await payload.update({
      collection: 'works',
      id: draft.id,
      data: { status: 'published', images: [{ media: media.id, role: 'principal' }] },
    })
    expect(ok.status).toBe('published')
  })

  it('AC-dom-20: the rejection message is readable Spanish, not a 500', async () => {
    const a = await f.area()
    await expect(f.work('X', a.id, { status: 'published' })).rejects.toThrow(
      'No se puede publicar una obra sin imágenes.',
    )
  })

  it('AC-dom-21: R-09 a work published only inside a series, with no shelf, is valid', async () => {
    const a = await f.area()
    const w = await published('Solo en serie', a.id)
    const s = await f.series('S', { works: [w.id], status: 'published' })
    expect(w.status).toBe('published')
    expect(s.status).toBe('published')
    expect(await shelvesOf(w.id)).toHaveLength(0)
  })

  it('AC-dom-23: R-12 archiving deletes the own shelf and keeps series membership', async () => {
    const a = await f.area()
    const w = await published('O', a.id)
    const s = await f.series('S', { works: [w.id] })
    await f.workShelf(a.id, w.id)
    const seriesShelf = await f.seriesShelf(a.id, s.id, { x: 8, y: 0, w: 4, h: 4 })
    await payload.update({ collection: 'works', id: w.id, data: { status: 'archived' } })
    expect(await shelvesOf(w.id)).toHaveLength(0)
    const series = await payload.findByID({ collection: 'series', id: s.id, depth: 0 })
    expect(series.works).toEqual([w.id])
    expect((await payload.findByID({ collection: 'shelves', id: seriesShelf.id })).id).toBe(
      seriesShelf.id,
    )
  })

  it('AC-dom-24: R-12 restoring leaves the work published, without a shelf', async () => {
    const a = await f.area()
    const w = await published('O', a.id)
    await f.workShelf(a.id, w.id)
    await payload.update({ collection: 'works', id: w.id, data: { status: 'archived' } })
    const restored = await payload.update({
      collection: 'works',
      id: w.id,
      data: { status: 'published' },
    })
    expect(restored.status).toBe('published')
    expect(await shelvesOf(w.id)).toHaveLength(0)
    expect(await findUnplacedWorks(payload)).toEqual([w.id])
  })

  it('AC-dom-25: A-14 changing the area deletes the own shelf', async () => {
    const a1 = await f.area('A1')
    const a2 = await f.area('A2')
    const w = await published('O', a1.id)
    await f.workShelf(a1.id, w.id)
    await payload.update({ collection: 'works', id: w.id, data: { title: 'Renombrada' } })
    expect(await shelvesOf(w.id)).toHaveLength(1)
    await payload.update({ collection: 'works', id: w.id, data: { area: a2.id } })
    expect(await shelvesOf(w.id)).toHaveLength(0)
  })

  it('AC-dom-30: if a later hook step fails, nothing is saved (transaction rollback)', async () => {
    const a = await f.area()
    const w = await published('O', a.id)
    await f.workShelf(a.id, w.id)
    // El borrado del estante dentro de afterChange falla: el cambio de estado debe deshacerse.
    const spy = vi.spyOn(payload, 'delete').mockRejectedValueOnce(new Error('boom'))
    await expect(
      payload.update({ collection: 'works', id: w.id, data: { status: 'archived' } }),
    ).rejects.toThrow('boom')
    expect(spy).toHaveBeenCalled()
    vi.restoreAllMocks()
    const after = await payload.findByID({ collection: 'works', id: w.id, depth: 0 })
    expect(after.status).toBe('published')
    expect(await shelvesOf(w.id)).toHaveLength(1)
  })
})
