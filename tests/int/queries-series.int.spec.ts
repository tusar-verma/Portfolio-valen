import { getPayload, type Payload } from 'payload'
import config from '@/payload.config'
import { factory, seedAdmin } from '../helpers/factory'
import { publishedWork, resetPublic } from '../helpers/public'
import type { Viewer } from '@/server/queries/shared'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'

import { loadSeries } from '@/server/queries/series'

let payload: Payload
let f: ReturnType<typeof factory>
let mediaId: number
let editor: Viewer

describe('loadSeries', () => {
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

  it('AC-series-01 R-16: draft and archived series are null for visitors', async () => {
    const a = await f.area('Sala')
    const w = await publishedWork(f, mediaId, 'O', a.id)
    const draft = await f.series('Borrador', { works: [w.id] })
    const old = await f.series('Vieja', { status: 'published', works: [w.id] })
    await payload.update({ collection: 'series', id: old.id, data: { status: 'archived' } })
    for (const s of [draft, old]) {
      const r = await loadSeries(payload, { slug: s.slug as string })
      expect(r.data).toBeNull()
      expect(r.tags).toEqual(['series-list'])
    }
    const e = await loadSeries(payload, { slug: draft.slug as string }, editor)
    expect(e.data?.status).toBe('draft')
  })

  it('AC-series-02 AC-series-03 R-07 R-12 R-17: visible works in series order, across areas, without archived or draft', async () => {
    const a = await f.area('A')
    const off = await f.area('Apagada', 'disabled')
    const w1 = await publishedWork(f, mediaId, 'Uno', a.id, { date: { year: 2021 } })
    const w2 = await publishedWork(f, mediaId, 'Dos', off.id)
    const w3 = await publishedWork(f, mediaId, 'Tres', a.id)
    const w4 = await f.work('Cuatro borrador', a.id)
    const cover = (await f.media('cover.png')).id
    const s = await f.series('S', {
      status: 'published',
      works: [w3.id, w4.id, w2.id, w1.id],
      cover,
      shortDescription: 'resumen',
    })
    await payload.update({ collection: 'works', id: w3.id, data: { status: 'archived' } })

    const r = await loadSeries(payload, { slug: s.slug as string })
    expect(r.data?.works.map((w) => w.title)).toEqual(['Dos', 'Uno'])
    expect(r.data?.works[1]?.year).toBe(2021)
    expect(r.data?.works[0]?.slug).toBe(w2.slug)
    expect(r.data?.cover?.id).toBe(cover)
    expect(r.data?.shortDescription).toBe('resumen')
    expect(r.tags).toEqual(
      expect.arrayContaining([
        `series:${s.id}`,
        'series-list',
        'works',
        `media:${cover}`,
        `media:${mediaId}`,
      ]),
    )
    const e = await loadSeries(payload, { slug: s.slug as string }, editor)
    expect(e.data?.works.map((w) => w.status)).toEqual([
      'archived',
      'draft',
      'published',
      'published',
    ])
  })

  it('AC-series-02: a series whose works are all hidden still renders, empty', async () => {
    const a = await f.area('A')
    const w = await publishedWork(f, mediaId, 'Única', a.id)
    const s = await f.series('Sola', { status: 'published', works: [w.id] })
    await payload.update({ collection: 'works', id: w.id, data: { status: 'archived' } })
    const r = await loadSeries(payload, { slug: s.slug as string })
    expect(r.data?.works).toEqual([])
    expect(r.data?.cover).toBeNull()
  })
})
