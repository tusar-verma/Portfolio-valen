/**
 * `createSeriesAt` y `updateSeriesWorks` contra `pg-test` (spec `content-flows.md`, F-02 y F-04;
 * AC-flow-06, 08, 09, 12, 13).
 */

import { getPayload, type Payload } from 'payload'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

const cache = vi.hoisted(() => ({ revalidateTag: vi.fn(), updateTag: vi.fn() }))
vi.mock('next/cache', async (importOriginal) => ({
  ...(await importOriginal<typeof import('next/cache')>()),
  revalidateTag: cache.revalidateTag,
  updateTag: cache.updateTag,
}))

import config from '@/payload.config'
import { runCreateSeriesAt } from '@/server/content/create-series'
import type { EditorUser } from '@/server/content/room-tx'
import { runUpdateSeriesWorks } from '@/server/content/series-works'

import { asEditor, count, ownShelf, roomOf, versionOf } from '../helpers/content'
import { factory, seedAdmin } from '../helpers/factory'
import { publishedWork, resetPublic } from '../helpers/public'

let payload: Payload
let f: ReturnType<typeof factory>
let user: EditorUser
let mediaId: number

const createSeries = (raw: unknown) => runCreateSeriesAt({ payload, user, raw })
const updateWorks = (raw: unknown) => runUpdateSeriesWorks({ payload, user, raw })

const seriesDoc = (id: number) => payload.findByID({ collection: 'series', id, depth: 0 })
const itemsOf = async (shelfId: number) =>
  ((await payload.findByID({ collection: 'shelves', id: shelfId, depth: 0 })).items ?? []).map(
    (i) => i.work,
  )

beforeAll(async () => {
  payload = await getPayload({ config: await config })
  f = factory(payload)
})

afterAll(async () => {
  await resetPublic(payload)
  await payload?.destroy()
})

beforeEach(async () => {
  await resetPublic(payload)
  user = asEditor(await seedAdmin(payload))
  mediaId = (await f.media()).id
})

describe('createSeriesAt (F-02)', () => {
  it('AC-flow-08 R-07 R-08 R-09: an existing work from another area + a new one (own area, no shelf); series published in that order; series shelf with items in that order', async () => {
    const sala = await f.area('Sala')
    const otra = await f.area('Otra')
    const ajena = await publishedWork(f, mediaId, 'Ajena', otra.id)
    const room = await roomOf(payload, sala.id)
    const result = await createSeries({
      room,
      grid: { x: 0, y: 0, w: 12, h: 4 },
      series: {
        title: 'Mi serie',
        shortDescription: 'De todo',
        works: [
          { new: { title: 'Recién hecha', images: [mediaId], areaId: otra.id } },
          { id: ajena.id },
        ],
      },
    })
    expect(result.ok).toBe(true)
    if (!result.ok) return
    const [createdId] = result.data.createdWorkIds
    const created = await payload.findByID({ collection: 'works', id: createdId, depth: 0 })
    expect(created).toMatchObject({ title: 'Recién hecha', area: otra.id, status: 'published' })
    // R-09: sin estante propio
    expect(await ownShelf(payload, createdId)).toBeNull()

    const series = await seriesDoc(result.data.seriesId)
    expect(series).toMatchObject({
      title: 'Mi serie',
      status: 'published',
      shortDescription: 'De todo',
    })
    expect(series.slug).toBe(result.data.seriesSlug)
    expect(series.works).toEqual([createdId, ajena.id])

    const shelf = await payload.findByID({
      collection: 'shelves',
      id: result.data.shelfId,
      depth: 0,
    })
    expect(shelf).toMatchObject({ area: sala.id, kind: 'series', series: series.id })
    expect(await itemsOf(shelf.id)).toEqual([createdId, ajena.id])
    expect(result.state?.area.layoutVersion).toBeGreaterThan(room.expectedVersion)
    expect(result.tags).toEqual(
      expect.arrayContaining([
        `area:${sala.id}`,
        `series:${series.id}`,
        'series-list',
        'works',
        `work:${createdId}`,
        `area:${otra.id}`,
      ]),
    )
  })

  it('AC-flow-09: an archived or missing chosen work is INVALID_INPUT and nothing is created (not even the new works)', async () => {
    const sala = await f.area('Sala')
    const archived = await publishedWork(f, mediaId, 'Archivada', sala.id)
    await payload.update({ collection: 'works', id: archived.id, data: { status: 'archived' } })
    const works = await count(payload, 'works')
    for (const bad of [archived.id, 999_999]) {
      const room = await roomOf(payload, sala.id)
      const result = await createSeries({
        room,
        grid: { x: 0, y: 0, w: 12, h: 4 },
        series: {
          title: 'No',
          works: [{ new: { title: 'Nueva', images: [mediaId], areaId: sala.id } }, { id: bad }],
        },
      })
      expect(result).toMatchObject({ ok: false, code: 'INVALID_INPUT', details: { works: [bad] } })
      expect(await versionOf(payload, sala.id)).toBe(room.expectedVersion)
    }
    expect(await count(payload, 'works')).toBe(works)
    expect(await count(payload, 'series')).toBe(0)
  })

  it('AC-flow-09: a new work in an archived or missing area is INVALID_INPUT', async () => {
    const sala = await f.area('Sala')
    const cerrada = await f.area('Cerrada', 'archived')
    for (const areaId of [cerrada.id, 999_999]) {
      const result = await createSeries({
        room: await roomOf(payload, sala.id),
        grid: { x: 0, y: 0, w: 12, h: 4 },
        series: { title: 'No', works: [{ new: { title: 'N', images: [mediaId], areaId } }] },
      })
      expect(result).toMatchObject({ ok: false, code: 'INVALID_INPUT', details: { areaId } })
    }
    expect(await count(payload, 'works')).toBe(0)
  })

  it('AC-flow-06: a series with more works than maxItemsPerShelf is INVALID_INPUT', async () => {
    const sala = await f.area('Sala')
    const a = await publishedWork(f, mediaId, 'A', sala.id)
    const b = await publishedWork(f, mediaId, 'B', sala.id)
    await payload.updateGlobal({
      slug: 'site',
      data: { title: 'Museo', limits: { maxItemsPerShelf: 1 } },
    })
    try {
      const result = await createSeries({
        room: await roomOf(payload, sala.id),
        grid: { x: 0, y: 0, w: 12, h: 4 },
        series: { title: 'Grande', works: [{ id: a.id }, { id: b.id }] },
      })
      expect(result).toMatchObject({
        ok: false,
        code: 'INVALID_INPUT',
        details: { limit: { name: 'maxItemsPerShelf', value: 1 } },
      })
    } finally {
      await payload.updateGlobal({
        slug: 'site',
        data: { title: 'Museo', limits: { maxItemsPerShelf: 500 } },
      })
    }
  })

  it('R-01: the series shelf failing (overlap) rolls back the series and the new works', async () => {
    const sala = await f.area('Sala')
    const w = await publishedWork(f, mediaId, 'Ocupa', sala.id)
    await f.workShelf(sala.id, w.id, { x: 0, y: 0, w: 6, h: 4 })
    const works = await count(payload, 'works')
    const result = await createSeries({
      room: await roomOf(payload, sala.id),
      grid: { x: 0, y: 0, w: 12, h: 4 },
      series: {
        title: 'Pisa',
        works: [{ new: { title: 'Nueva', images: [mediaId], areaId: sala.id } }],
      },
    })
    expect(result).toMatchObject({ ok: false, code: 'GRID_OVERLAP' })
    expect(await count(payload, 'works')).toBe(works)
    expect(await count(payload, 'series')).toBe(0)
  })
})

describe('updateSeriesWorks (F-04)', () => {
  it('AC-flow-12 R-10 A-11 D-14: changes membership and order; the removed work keeps its status; every shelf of the series (all rooms) is reconciled (added at the end of the shelf order) and its room version goes up', async () => {
    const sala = await f.area('Sala')
    const otra = await f.area('Otra')
    const [a, b, c] = await Promise.all(
      ['A', 'B', 'C'].map((t) => publishedWork(f, mediaId, t, sala.id)),
    )
    const d = await publishedWork(f, mediaId, 'D', otra.id)
    const series = await f.series('Serie', { status: 'published', works: [a.id, b.id, c.id] })
    const here = await f.seriesShelf(sala.id, series.id, { x: 0, y: 0, w: 12, h: 4 })
    const there = await f.seriesShelf(otra.id, series.id, { x: 0, y: 0, w: 12, h: 4 })
    // el orden de ESTE estante es otro (D-14): c, a, b
    await payload.update({
      collection: 'shelves',
      id: here.id,
      data: {
        items: [c.id, a.id, b.id].map((work) => ({ work, scale: 1, offsetX: 0, offsetY: 0 })),
      },
    })
    const room = await roomOf(payload, sala.id)
    const otherBefore = await versionOf(payload, otra.id)

    const result = await updateWorks({
      seriesId: series.id,
      room,
      works: [
        { id: c.id },
        { id: a.id },
        { id: d.id },
        { new: { title: 'Nueva', images: [mediaId], areaId: sala.id } },
      ],
    })
    expect(result.ok).toBe(true)
    if (!result.ok) return
    const [created] = result.data.createdWorkIds
    expect(result.data.works).toEqual([c.id, a.id, d.id, created])
    expect((await seriesDoc(series.id)).works).toEqual([c.id, a.id, d.id, created])
    // R-10: la quitada no se archiva ni se borra
    expect((await payload.findByID({ collection: 'works', id: b.id, depth: 0 })).status).toBe(
      'published',
    )
    // cada estante conserva SU orden (D-14); las agregadas van al final, en el orden de la serie
    expect(await itemsOf(here.id)).toEqual([c.id, a.id, d.id, created])
    expect(await itemsOf(there.id)).toEqual([a.id, c.id, d.id, created])
    expect(await versionOf(payload, otra.id)).toBeGreaterThan(otherBefore)
    expect(result.state?.area.layoutVersion).toBe(await versionOf(payload, sala.id))
    expect(result.tags).toEqual(
      expect.arrayContaining([
        `series:${series.id}`,
        'series-list',
        'works',
        `work:${b.id}`,
        `work:${d.id}`,
        `work:${created}`,
        `area:${sala.id}`,
        `area:${otra.id}`,
      ]),
    )
    expect(result.tags).not.toContain(`work:${a.id}`)
  })

  it('AC-flow-13: emptying a published series is SERIES_PUBLISH_EMPTY and nothing changes', async () => {
    const sala = await f.area('Sala')
    const a = await publishedWork(f, mediaId, 'A', sala.id)
    const series = await f.series('Serie', { status: 'published', works: [a.id] })
    const room = await roomOf(payload, sala.id)
    const result = await updateWorks({ seriesId: series.id, room, works: [] })
    expect(result).toMatchObject({ ok: false, code: 'SERIES_PUBLISH_EMPTY' })
    expect((await seriesDoc(series.id)).works).toEqual([a.id])
    expect(await versionOf(payload, sala.id)).toBe(room.expectedVersion)
  })

  it('AC-flow-12 decisión 8: an archived work already in the series is kept; adding a new archived one is INVALID_INPUT', async () => {
    const sala = await f.area('Sala')
    const [a, b, z] = await Promise.all(
      ['A', 'B', 'Z'].map((t) => publishedWork(f, mediaId, t, sala.id)),
    )
    const series = await f.series('Serie', { status: 'published', works: [a.id, b.id] })
    for (const id of [b.id, z.id]) {
      await payload.update({ collection: 'works', id, data: { status: 'archived' } })
    }
    // sin sala: no hay CAS
    const kept = await updateWorks({ seriesId: series.id, works: [{ id: b.id }, { id: a.id }] })
    expect(kept).toMatchObject({ ok: true, state: null })
    const added = await updateWorks({
      seriesId: series.id,
      works: [{ id: b.id }, { id: a.id }, { id: z.id }],
    })
    expect(added).toMatchObject({ ok: false, code: 'INVALID_INPUT', details: { works: [z.id] } })
    expect((await seriesDoc(series.id)).works).toEqual([b.id, a.id])
  })

  it("AC-flow-05 A-44': a stale room is CONFLICT and the series does not change; a missing series is NOT_FOUND", async () => {
    const sala = await f.area('Sala')
    const a = await publishedWork(f, mediaId, 'A', sala.id)
    const b = await publishedWork(f, mediaId, 'B', sala.id)
    const series = await f.series('Serie', { status: 'published', works: [a.id] })
    const stale = { areaId: sala.id, expectedVersion: (await versionOf(payload, sala.id)) + 5 }
    expect(
      await updateWorks({ seriesId: series.id, room: stale, works: [{ id: a.id }, { id: b.id }] }),
    ).toMatchObject({ ok: false, code: 'CONFLICT' })
    expect((await seriesDoc(series.id)).works).toEqual([a.id])
    expect(await updateWorks({ seriesId: 999_999, works: [{ id: a.id }] })).toMatchObject({
      ok: false,
      code: 'NOT_FOUND',
    })
  })
})
