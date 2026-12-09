import { getPayload, type Payload } from 'payload'
import config from '@/payload.config'
import { factory, seedAdmin } from '../helpers/factory'
import { publishedWork, resetPublic } from '../helpers/public'
import type { Viewer } from '@/server/queries/shared'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'

import { loadSeriesNav, loadWork } from '@/server/queries/work'

let payload: Payload
let f: ReturnType<typeof factory>
let mediaId: number
let editor: Viewer

describe('loadWork', () => {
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

  it('AC-work-01 R-16: draft, archived and published-in-disabled-area (no series) are null', async () => {
    const on = await f.area('On')
    const off = await f.area('Off', 'disabled')
    const draft = await f.work('Borrador', on.id)
    const archived = await publishedWork(f, mediaId, 'Archivada', on.id)
    await payload.update({ collection: 'works', id: archived.id, data: { status: 'archived' } })
    const hidden = await publishedWork(f, mediaId, 'En apagada', off.id)
    for (const w of [draft, archived, hidden]) {
      const r = await loadWork(payload, { slug: w.slug as string })
      expect(r.data).toBeNull()
      expect(r.tags).toEqual(['works', 'series-list', 'areas'])
    }
    expect((await loadWork(payload, { slug: 'nada' })).data).toBeNull()
    // el editor la ve con su status
    const e = await loadWork(payload, { slug: draft.slug as string }, editor)
    expect(e.data?.status).toBe('draft')
  })

  it('AC-work-02 R-17: the same work inside a published series is returned with linkToArea false', async () => {
    const off = await f.area('Off', 'disabled')
    const w = await publishedWork(f, mediaId, 'Cruzada', off.id)
    await f.series('Pública', { status: 'published', works: [w.id] })
    const r = await loadWork(payload, { slug: w.slug as string })
    expect(r.data?.linkToArea).toBe(false)
    expect(r.data?.area).toBeNull()
    expect(r.data?.series.map((s) => s.title)).toEqual(['Pública'])
  })

  it('AC-work-02: a visible work of an active area links to its room', async () => {
    const on = await f.area('Sala')
    const w = await publishedWork(f, mediaId, 'Normal', on.id, {
      date: { year: 2020, month: 5, circa: true },
      technique: 'Óleo',
    })
    const r = await loadWork(payload, { slug: w.slug as string })
    expect(r.data).toMatchObject({
      linkToArea: true,
      area: { id: on.id, slug: on.slug, status: 'active' },
      date: { year: 2020, month: 5, circa: true },
      technique: 'Óleo',
    })
    expect(r.tags).toEqual(
      expect.arrayContaining([
        `work:${w.id}`,
        'works',
        `area:${on.id}`,
        'series-list',
        `media:${mediaId}`,
      ]),
    )
  })

  it('AC-work-15 D-16: loadWork returns showAbstract (default false) with the work shortDescription', async () => {
    const on = await f.area('Sala')
    const plain = await publishedWork(f, mediaId, 'Sin resumen', on.id, {
      shortDescription: 'Corta',
    })
    const withAbs = await publishedWork(f, mediaId, 'Con resumen', on.id, {
      shortDescription: 'Corta',
      showAbstract: true,
    })
    const a = await loadWork(payload, { slug: plain.slug as string })
    expect(a.data).toMatchObject({ showAbstract: false, shortDescription: 'Corta' })
    const b = await loadWork(payload, { slug: withAbs.slug as string })
    expect(b.data).toMatchObject({ showAbstract: true, shortDescription: 'Corta' })
    // el texto es de la propia obra: editarlo se refleja bajo la misma etiqueta `work:{id}`
    expect(b.tags).toContain(`work:${withAbs.id}`)
  })

  it('AC-work-03 R-07: a work in 12 published series lists all 12; draft series do not appear', async () => {
    const on = await f.area('Sala')
    const w = await publishedWork(f, mediaId, 'Muchas', on.id)
    for (let i = 1; i <= 12; i++) {
      await f.series(`S${String(i).padStart(2, '0')}`, { status: 'published', works: [w.id] })
    }
    await f.series('Borrador', { works: [w.id] })
    const r = await loadWork(payload, { slug: w.slug as string })
    expect(r.data?.series).toHaveLength(12)
    expect(r.data?.series.every((s) => s.status === 'published')).toBe(true)
    expect(r.tags.filter((t) => t.startsWith('series:'))).toHaveLength(12)
    const e = await loadWork(payload, { slug: w.slug as string }, editor)
    expect(e.data?.series).toHaveLength(13)
  })

  it('AC-work-06 D-13: gallery comes principal, detalle, proceso, ambiente', async () => {
    const on = await f.area('Sala')
    const m2 = (await f.media('b.png')).id
    const m3 = (await f.media('c.png')).id
    const w = await f.work('Galería', on.id, {
      status: 'published',
      images: [
        { media: mediaId, role: 'ambiente' },
        { media: m2, role: 'principal', caption: 'Frente' },
        { media: m3, role: 'detalle' },
      ],
    })
    const r = await loadWork(payload, { slug: w.slug as string })
    expect(r.data?.images.map((i) => i.role)).toEqual(['principal', 'detalle', 'ambiente'])
    expect(r.data?.images[0]?.caption).toBe('Frente')
    expect(r.data?.images[0]?.media.id).toBe(m2)
  })

  it('AC-work-04 D-12: loadSeriesNav skips an archived work; the first has no prev', async () => {
    const on = await f.area('Sala')
    const w1 = await publishedWork(f, mediaId, 'Uno', on.id)
    const w2 = await publishedWork(f, mediaId, 'Dos', on.id)
    const w3 = await publishedWork(f, mediaId, 'Tres', on.id)
    const s = await f.series('Ser', { status: 'published', works: [w1.id, w2.id, w3.id] })
    await payload.update({ collection: 'works', id: w2.id, data: { status: 'archived' } })

    const first = await loadSeriesNav(payload, { seriesSlug: s.slug as string, workId: w1.id })
    expect(first.data?.prev).toBeNull()
    expect(first.data?.next).toEqual({ id: w3.id, slug: w3.slug, title: 'Tres' })
    expect(first.data?.series.slug).toBe(s.slug)
    const last = await loadSeriesNav(payload, { seriesSlug: s.slug as string, workId: w3.id })
    expect(last.data?.prev?.id).toBe(w1.id)
    expect(last.data?.next).toBeNull()
    expect(first.tags).toEqual([`series:${s.id}`, 'series-list', 'works'])
  })

  it('AC-work-05 D-12: an invalid ?serie= gives null (no arrows, not a 404)', async () => {
    const on = await f.area('Sala')
    const w1 = await publishedWork(f, mediaId, 'Uno', on.id)
    const other = await publishedWork(f, mediaId, 'Otra', on.id)
    const draft = await f.series('Borrador', { works: [w1.id] })
    const pub = await f.series('Pub', { status: 'published', works: [other.id] })
    const missing = await loadSeriesNav(payload, { seriesSlug: 'no-existe', workId: w1.id })
    expect(missing.data).toBeNull()
    expect(missing.tags).toEqual(['series-list', 'works'])
    // no publicada
    expect(
      (await loadSeriesNav(payload, { seriesSlug: draft.slug as string, workId: w1.id })).data,
    ).toBeNull()
    // la obra no está en la serie
    expect(
      (await loadSeriesNav(payload, { seriesSlug: pub.slug as string, workId: w1.id })).data,
    ).toBeNull()
  })
})
