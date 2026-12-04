import { getPayload, type CollectionSlug, type GlobalSlug, type Payload } from 'payload'
import config from '@/payload.config'
import { factory, seedAdmin } from '../helpers/factory'
import { resetContent } from '../helpers/reset'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'

let payload: Payload
let f: ReturnType<typeof factory>
let admin: Awaited<ReturnType<typeof seedAdmin>>

const visitorFind = (collection: CollectionSlug) =>
  payload.find({ collection, overrideAccess: false, pagination: false, depth: 0 })
const visitorIds = async (collection: CollectionSlug) =>
  (await visitorFind(collection)).docs.map((d) => d.id).sort()
const adminFind = (collection: CollectionSlug) =>
  payload.find({
    collection,
    overrideAccess: false,
    user: admin as never,
    pagination: false,
    depth: 0,
  })

describe('visitor access', () => {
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
    admin = await seedAdmin(payload)
  })

  /** Publica una obra (con imagen) o la deja en el estado pedido. */
  async function work(title: string, area: number, status: 'draft' | 'published' | 'archived') {
    const media = await f.media(`${title}.png`)
    return f.work(title, area, { status, images: [{ media: media.id, role: 'principal' }] })
  }

  it('AC-dom-40: R-16 draft and archived works are not readable', async () => {
    const area = await f.area('Activa', 'active')
    const draft = await work('Borrador', area.id, 'draft')
    const archived = await work('Archivada', area.id, 'archived')
    const published = await work('Publicada', area.id, 'published')
    expect(await visitorIds('works')).toEqual([published.id])
    await expect(
      payload.findByID({ collection: 'works', id: draft.id, overrideAccess: false }),
    ).rejects.toThrow()
    await expect(
      payload.findByID({ collection: 'works', id: archived.id, overrideAccess: false }),
    ).rejects.toThrow()
  })

  it('AC-dom-41: R-16 published work in a non-active area, in no published series, is hidden', async () => {
    const disabled = await f.area('Off', 'disabled')
    const archivedArea = await f.area('Arch', 'archived')
    await work('En off', disabled.id, 'published')
    await work('En arch', archivedArea.id, 'published')
    const draftSeries = await f.series('Borrador')
    const w = await work('En serie borrador', disabled.id, 'published')
    await payload.update({ collection: 'series', id: draftSeries.id, data: { works: [w.id] } })
    expect(await visitorIds('works')).toEqual([])
  })

  it('AC-dom-42: R-17 the same work is readable if it is in a published series', async () => {
    const disabled = await f.area('Off', 'disabled')
    const w = await work('En serie', disabled.id, 'published')
    const other = await work('Suelta', disabled.id, 'published')
    const series = await f.series('Pública', { works: [w.id] })
    await payload.update({ collection: 'series', id: series.id, data: { status: 'published' } })
    expect(await visitorIds('works')).toEqual([w.id])
    expect(other.id).not.toBe(w.id)
    // y una obra publicada de un área activa se ve sin necesidad de serie
    const active = await f.area('On', 'active')
    const visible = await work('Visible', active.id, 'published')
    expect(await visitorIds('works')).toEqual([w.id, visible.id].sort())
  })

  it('AC-dom-43: R-16 non-active areas and non-published series are not readable', async () => {
    const on = await f.area('On', 'active')
    await f.area('Off', 'disabled')
    await f.area('Arch', 'archived')
    expect(await visitorIds('areas')).toEqual([on.id])

    const w = await work('Obra', on.id, 'published')
    await f.series('Borrador', { works: [w.id] })
    const pub = await f.series('Pub', { works: [w.id] })
    await payload.update({ collection: 'series', id: pub.id, data: { status: 'published' } })
    await f.series('Archivada', { works: [w.id], status: 'archived' })
    expect(await visitorIds('series')).toEqual([pub.id])
  })

  it('AC-dom-43: visitors read shelves only of active areas', async () => {
    const on = await f.area('On', 'active')
    const off = await f.area('Off', 'disabled')
    const s1 = await f.series('S1')
    const s2 = await f.series('S2')
    const a = await f.seriesShelf(on.id, s1.id)
    await f.seriesShelf(off.id, s2.id)
    expect(await visitorIds('shelves')).toEqual([a.id])
  })

  it('AC-dom-40: tags, visual objects and media are public', async () => {
    await f.create('tags', { name: 'Óleo' })
    await f.visual('Puerta', 'door')
    await f.media()
    for (const c of ['tags', 'visual-objects', 'media'] as const) {
      expect((await visitorFind(c)).docs).toHaveLength(1)
    }
  })

  it('AC-dom-45: an admin reads everything', async () => {
    const off = await f.area('Off', 'disabled')
    await work('Borrador', off.id, 'draft')
    await work('Archivada', off.id, 'archived')
    await f.series('Borrador')
    const s = await f.series('Otra')
    await f.seriesShelf(off.id, s.id)
    expect((await adminFind('areas')).docs).toHaveLength(1)
    expect((await adminFind('works')).docs).toHaveLength(2)
    expect((await adminFind('series')).docs).toHaveLength(2)
    expect((await adminFind('shelves')).docs).toHaveLength(1)
  })

  it('AC-dom-46: visitors cannot create, update or delete in any collection', async () => {
    const area = await f.area()
    const w = await work('Obra', area.id, 'draft')
    const series = await f.series('S')
    const visual = await f.visual('V', 'door')
    const tag = await f.create('tags', { name: 'T' })
    const media = await f.media()
    const shelf = await f.seriesShelf(area.id, series.id)
    const targets: [CollectionSlug, number, Record<string, unknown>][] = [
      ['areas', area.id, { name: 'X' }],
      ['works', w.id, { title: 'X', area: area.id }],
      ['series', series.id, { title: 'X' }],
      ['shelves', shelf.id, { area: area.id, kind: 'series', series: series.id }],
      ['visual-objects', visual.id, { name: 'X', category: 'door' }],
      ['tags', tag.id, { name: 'X' }],
      ['media', media.id, { alt: 'X' }],
    ]
    for (const [collection, id, data] of targets) {
      await expect(
        payload.create({ collection, data, overrideAccess: false } as never),
        `create ${collection}`,
      ).rejects.toThrow()
      await expect(
        payload.update({ collection, id, data, overrideAccess: false } as never),
        `update ${collection}`,
      ).rejects.toThrow()
      await expect(
        payload.delete({ collection, id, overrideAccess: false }),
        `delete ${collection}`,
      ).rejects.toThrow()
    }
  })

  it('AC-dom-46: visitors cannot update any global, but can read them', async () => {
    for (const slug of ['site', 'entrance', 'hall', 'mascot', 'storage'] as GlobalSlug[]) {
      await expect(payload.findGlobal({ slug, overrideAccess: false })).resolves.toBeDefined()
      await expect(
        payload.updateGlobal({ slug, data: {}, overrideAccess: false } as never),
        `update ${slug}`,
      ).rejects.toThrow()
    }
  })
})
