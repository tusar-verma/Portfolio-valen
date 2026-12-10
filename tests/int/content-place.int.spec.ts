/**
 * `placeWork` y `placeSeries` contra `pg-test` (spec `content-flows.md`, F-03 y F-05; AC-flow-05,
 * 06, 10, 11).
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
import { runPlaceSeries, runPlaceWork } from '@/server/content/place'
import type { EditorUser } from '@/server/content/room-tx'

import { asEditor, count, ownShelf, roomOf, versionOf } from '../helpers/content'
import { factory, seedAdmin } from '../helpers/factory'
import { publishedWork, resetPublic } from '../helpers/public'

let payload: Payload
let f: ReturnType<typeof factory>
let user: EditorUser
let mediaId: number

const placeWork = (raw: unknown) => runPlaceWork({ payload, user, raw })
const placeSeries = (raw: unknown) => runPlaceSeries({ payload, user, raw })
const grid = { x: 0, y: 0, w: 6, h: 4 }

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

describe('placeWork (F-03)', () => {
  it('AC-flow-11 R-03 R-09: places a published work without a shelf in its own room', async () => {
    const sala = await f.area('Sala')
    const work = await publishedWork(f, mediaId, 'Suelta', sala.id)
    const room = await roomOf(payload, sala.id)
    const result = await placeWork({ room, grid: { x: 3, y: 2, w: 6, h: 4 }, workId: work.id })
    expect(result).toMatchObject({ ok: true })
    if (!result.ok) return
    expect(await ownShelf(payload, work.id)).toMatchObject({
      id: result.data.shelfId,
      area: sala.id,
      grid: { x: 3, y: 2, w: 6, h: 4 },
    })
    expect(result.state?.area.layoutVersion).toBeGreaterThan(room.expectedVersion)
    expect(result.tags).toEqual([`area:${sala.id}`, `work:${work.id}`])
  })

  it('R-03: AC-flow-11 a work from another area is R-03_VIOLATION and nothing is written', async () => {
    const sala = await f.area('Sala')
    const otra = await f.area('Otra')
    const work = await publishedWork(f, mediaId, 'Ajena', otra.id)
    const room = await roomOf(payload, sala.id)
    expect(await placeWork({ room, grid, workId: work.id })).toMatchObject({
      ok: false,
      code: 'R-03_VIOLATION',
    })
    expect(await ownShelf(payload, work.id)).toBeNull()
    expect(await versionOf(payload, sala.id)).toBe(room.expectedVersion)
  })

  it('R-04: AC-flow-11 a work that already has a shelf is R-04_VIOLATION with details.shelfId', async () => {
    const sala = await f.area('Sala')
    const work = await publishedWork(f, mediaId, 'Ubicada', sala.id)
    const shelf = await f.workShelf(sala.id, work.id, grid)
    const result = await placeWork({
      room: await roomOf(payload, sala.id),
      grid: { x: 12, y: 0, w: 6, h: 4 },
      workId: work.id,
    })
    expect(result).toMatchObject({
      ok: false,
      code: 'R-04_VIOLATION',
      details: { shelfId: shelf.id },
    })
  })

  it('AC-flow-11 R-16: an archived work is INVALID_INPUT ("restaurala primero"); a draft is placed; a missing one is NOT_FOUND', async () => {
    const sala = await f.area('Sala')
    const archived = await publishedWork(f, mediaId, 'Archivada', sala.id)
    await payload.update({ collection: 'works', id: archived.id, data: { status: 'archived' } })
    const archivedResult = await placeWork({
      room: await roomOf(payload, sala.id),
      grid,
      workId: archived.id,
    })
    expect(archivedResult).toMatchObject({ ok: false, code: 'INVALID_INPUT' })
    if (!archivedResult.ok) expect(archivedResult.message).toMatch(/restaurala/)

    const draft = await f.work('Borrador', sala.id)
    expect(
      await placeWork({ room: await roomOf(payload, sala.id), grid, workId: draft.id }),
    ).toMatchObject({ ok: true })

    expect(
      await placeWork({ room: await roomOf(payload, sala.id), grid, workId: 999_999 }),
    ).toMatchObject({ ok: false, code: 'NOT_FOUND' })
  })

  it("AC-flow-05 A-44': a stale version is CONFLICT with currentVersion and writes nothing", async () => {
    const sala = await f.area('Sala')
    const work = await publishedWork(f, mediaId, 'Suelta', sala.id)
    const current = await versionOf(payload, sala.id)
    const result = await placeWork({
      room: { areaId: sala.id, expectedVersion: current + 1 },
      grid,
      workId: work.id,
    })
    expect(result).toMatchObject({
      ok: false,
      code: 'CONFLICT',
      details: { currentVersion: current },
    })
    expect(await count(payload, 'shelves')).toBe(0)
  })

  it('AC-flow-06: with the room full (maxShelvesPerArea), placing is INVALID_INPUT with details.limit', async () => {
    const sala = await f.area('Sala')
    const a = await publishedWork(f, mediaId, 'A', sala.id)
    const b = await publishedWork(f, mediaId, 'B', sala.id)
    await f.workShelf(sala.id, a.id, grid)
    await payload.updateGlobal({
      slug: 'site',
      data: { title: 'Museo', limits: { maxShelvesPerArea: 1 } },
    })
    try {
      expect(
        await placeWork({
          room: await roomOf(payload, sala.id),
          grid: { x: 12, y: 0, w: 6, h: 4 },
          workId: b.id,
        }),
      ).toMatchObject({ ok: false, code: 'INVALID_INPUT', details: { limit: { value: 1 } } })
    } finally {
      await payload.updateGlobal({
        slug: 'site',
        data: { title: 'Museo', limits: { maxShelvesPerArea: 300 } },
      })
    }
  })
})

describe('placeSeries (F-05)', () => {
  it('AC-flow-10 R-05: places a series in any room (works from another area); a second shelf in the same room is R-06_VIOLATION with details.shelfId', async () => {
    const sala = await f.area('Sala')
    const otra = await f.area('Otra')
    const w = await publishedWork(f, mediaId, 'De otra', otra.id)
    const series = await f.series('Serie', { status: 'published', works: [w.id] })
    const first = await placeSeries({
      room: await roomOf(payload, sala.id),
      grid: { x: 0, y: 0, w: 12, h: 4 },
      seriesId: series.id,
    })
    expect(first).toMatchObject({ ok: true })
    if (!first.ok) return
    expect(first.tags).toEqual([`area:${sala.id}`, `series:${series.id}`])
    // R-05: también en la otra sala
    expect(
      await placeSeries({
        room: await roomOf(payload, otra.id),
        grid: { x: 0, y: 0, w: 12, h: 4 },
        seriesId: series.id,
      }),
    ).toMatchObject({ ok: true })

    const second = await placeSeries({
      room: await roomOf(payload, sala.id),
      grid: { x: 0, y: 10, w: 12, h: 4 },
      seriesId: series.id,
    })
    expect(second).toMatchObject({
      ok: false,
      code: 'R-06_VIOLATION',
      details: { shelfId: first.data.shelfId },
    })
  })

  it('AC-flow-10: an archived series is INVALID_INPUT; a missing one is NOT_FOUND', async () => {
    const sala = await f.area('Sala')
    const w = await publishedWork(f, mediaId, 'W', sala.id)
    const series = await f.series('Serie', { status: 'archived', works: [w.id] })
    expect(
      await placeSeries({ room: await roomOf(payload, sala.id), grid, seriesId: series.id }),
    ).toMatchObject({ ok: false, code: 'INVALID_INPUT' })
    expect(
      await placeSeries({ room: await roomOf(payload, sala.id), grid, seriesId: 999_999 }),
    ).toMatchObject({ ok: false, code: 'NOT_FOUND' })
  })
})
