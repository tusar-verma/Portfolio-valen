/**
 * `archiveWork` y `restoreWork` contra `pg-test` (spec `content-flows.md`, F-07 y F-08; AC-flow-14,
 * AC-flow-15, decisión 11 "Deshacer archivado").
 */

import { sql } from '@payloadcms/db-postgres'
import { getPayload, type Payload } from 'payload'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

const cache = vi.hoisted(() => ({ revalidateTag: vi.fn(), updateTag: vi.fn() }))
vi.mock('next/cache', async (importOriginal) => ({
  ...(await importOriginal<typeof import('next/cache')>()),
  revalidateTag: cache.revalidateTag,
  updateTag: cache.updateTag,
}))

import config from '@/payload.config'
import { runArchiveWork } from '@/server/content/archive'
import { runListUnplaced } from '@/server/content/search'
import { runRestoreWork } from '@/server/content/restore'
import type { EditorUser } from '@/server/content/room-tx'
import { loadArea } from '@/server/queries/area'
import { loadSeries } from '@/server/queries/series'

import { asEditor, ownShelf, roomOf, versionOf } from '../helpers/content'
import { factory, seedAdmin } from '../helpers/factory'
import { publishedWork, resetPublic } from '../helpers/public'

let payload: Payload
let f: ReturnType<typeof factory>
let user: EditorUser
let mediaId: number

const archive = (raw: unknown) => runArchiveWork({ payload, user, raw })
const restore = (raw: unknown) => runRestoreWork({ payload, user, raw })
const workDoc = (id: number) => payload.findByID({ collection: 'works', id, depth: 0 })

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

/** Una sala con una obra en su estante que también está en una serie (con estante en la sala). */
async function seed() {
  const sala = await f.area('Sala')
  const work = await publishedWork(f, mediaId, 'Obra', sala.id)
  const other = await publishedWork(f, mediaId, 'Otra', sala.id)
  const series = await f.series('Serie', { status: 'published', works: [work.id, other.id] })
  const shelf = await f.workShelf(sala.id, work.id, { x: 0, y: 0, w: 6, h: 4 })
  await f.seriesShelf(sala.id, series.id, { x: 0, y: 10, w: 12, h: 4 })
  return { sala, work, other, series, shelf }
}

describe('archiveWork (F-07)', () => {
  it('AC-flow-14 R-12: archives with the chosen showInStorage, deletes its own shelf (room version up), keeps Series.works and hides it from the series for the visitor', async () => {
    const { sala, work, other, series, shelf } = await seed()
    const room = await roomOf(payload, sala.id)
    const result = await archive({ workId: work.id, showInStorage: true, room })
    expect(result).toMatchObject({
      ok: true,
      data: { removedShelfId: shelf.id, previousGrid: { x: 0, y: 0, w: 6, h: 4 } },
    })
    if (!result.ok) return
    expect(await workDoc(work.id)).toMatchObject({ status: 'archived', showInStorage: true })
    expect(await ownShelf(payload, work.id)).toBeNull()
    expect(result.state?.area.layoutVersion).toBeGreaterThan(room.expectedVersion)
    expect(result.state?.shelves.map((s) => s.id)).not.toContain(shelf.id)
    expect(
      (await payload.findByID({ collection: 'series', id: series.id, depth: 0 })).works,
    ).toEqual([work.id, other.id])
    expect(result.tags).toEqual([`work:${work.id}`, 'works', 'storage', `area:${sala.id}`])

    // el visitante: ni su estante ni dentro de la serie
    const area = await loadArea(payload, { slug: sala.slug as string })
    const seriesShelf = area.data?.shelves.find((s) => s.kind === 'series')
    expect(area.data?.shelves.some((s) => s.kind === 'work')).toBe(false)
    expect(seriesShelf?.kind === 'series' && seriesShelf.works.map((w) => w.id)).toEqual([other.id])
    const page = await loadSeries(payload, { slug: series.slug as string })
    expect(page.data?.works.map((w) => w.id)).toEqual([other.id])
  })

  it('AC-flow-14: archiving an already archived work only changes showInStorage; without room there is no CAS', async () => {
    const { work } = await seed()
    expect(await archive({ workId: work.id, showInStorage: false })).toMatchObject({
      ok: true,
      state: null,
    })
    const again = await archive({ workId: work.id, showInStorage: true })
    expect(again).toMatchObject({ ok: true, data: { removedShelfId: null, previousGrid: null } })
    expect(await workDoc(work.id)).toMatchObject({ status: 'archived', showInStorage: true })
  })

  it("AC-flow-05 A-44': a stale room is CONFLICT and the work stays published with its shelf; a missing work is NOT_FOUND", async () => {
    const { sala, work, shelf } = await seed()
    const stale = { areaId: sala.id, expectedVersion: (await versionOf(payload, sala.id)) + 3 }
    expect(await archive({ workId: work.id, showInStorage: true, room: stale })).toMatchObject({
      ok: false,
      code: 'CONFLICT',
    })
    expect((await workDoc(work.id)).status).toBe('published')
    expect((await ownShelf(payload, work.id))?.id).toBe(shelf.id)
    expect(await archive({ workId: 999_999, showInStorage: true })).toMatchObject({
      ok: false,
      code: 'NOT_FOUND',
    })
  })
})

describe('restoreWork (F-08)', () => {
  it('AC-flow-15 R-12: with a place it publishes and creates its shelf in one transaction; it is back in its series', async () => {
    const { sala, work, other, series } = await seed()
    await archive({ workId: work.id, showInStorage: true })
    const room = await roomOf(payload, sala.id)
    const result = await restore({
      workId: work.id,
      place: { room, grid: { x: 12, y: 0, w: 6, h: 4 } },
    })
    expect(result).toMatchObject({ ok: true })
    if (!result.ok) return
    expect(await workDoc(work.id)).toMatchObject({ status: 'published', showInStorage: true })
    expect(await ownShelf(payload, work.id)).toMatchObject({
      id: result.data.shelfId,
      grid: { x: 12, y: 0, w: 6, h: 4 },
    })
    expect(result.state?.area.layoutVersion).toBeGreaterThan(room.expectedVersion)
    expect(result.tags).toEqual([`work:${work.id}`, 'works', 'storage', `area:${sala.id}`])
    const page = await loadSeries(payload, { slug: series.slug as string })
    expect(page.data?.works.map((w) => w.id)).toEqual([work.id, other.id])
  })

  it('AC-flow-15 decisión 11: "Deshacer archivado" restores to the same place with previousGrid', async () => {
    const { sala, work } = await seed()
    const archived = await archive({
      workId: work.id,
      showInStorage: false,
      room: await roomOf(payload, sala.id),
    })
    if (!archived.ok || !archived.state || !archived.data.previousGrid) {
      throw new Error('archivar falló')
    }
    const undo = await restore({
      workId: work.id,
      place: {
        room: { areaId: sala.id, expectedVersion: archived.state.area.layoutVersion },
        grid: archived.data.previousGrid,
      },
    })
    expect(undo).toMatchObject({ ok: true })
    expect((await ownShelf(payload, work.id))?.grid).toMatchObject({ x: 0, y: 0, w: 6, h: 4 })
  })

  it('AC-flow-15: without images it is WORK_PUBLISH_NO_IMAGES and stays archived without a shelf', async () => {
    const { sala, work } = await seed()
    await archive({ workId: work.id, showInStorage: true })
    await payload.db.drizzle.execute(sql`DELETE FROM works_images WHERE _parent_id = ${work.id}`)
    const room = await roomOf(payload, sala.id)
    const result = await restore({
      workId: work.id,
      place: { room, grid: { x: 12, y: 0, w: 6, h: 4 } },
    })
    expect(result).toMatchObject({ ok: false, code: 'WORK_PUBLISH_NO_IMAGES' })
    expect((await workDoc(work.id)).status).toBe('archived')
    expect(await ownShelf(payload, work.id)).toBeNull()
    expect(await versionOf(payload, sala.id)).toBe(room.expectedVersion)
  })

  it('R-01: AC-flow-15 the shelf failing (overlap) leaves the work archived', async () => {
    const { sala, work } = await seed()
    await archive({ workId: work.id, showInStorage: true })
    const result = await restore({
      workId: work.id,
      place: { room: await roomOf(payload, sala.id), grid: { x: 0, y: 10, w: 6, h: 4 } },
    })
    expect(result).toMatchObject({ ok: false, code: 'GRID_OVERLAP' })
    expect((await workDoc(work.id)).status).toBe('archived')
  })

  it('AC-flow-15 R-11: with place: null it is published, without a shelf, and listed in listUnplaced', async () => {
    const { sala, work } = await seed()
    await archive({ workId: work.id, showInStorage: true })
    expect(await restore({ workId: work.id, place: null })).toMatchObject({
      ok: true,
      data: { shelfId: null },
      state: null,
    })
    expect((await workDoc(work.id)).status).toBe('published')
    const unplaced = await runListUnplaced({ payload, user, raw: { areaId: sala.id } })
    expect(unplaced.ok && unplaced.data.works.map((w) => w.id)).toContain(work.id)
  })

  it('AC-flow-15: a work that is not archived is INVALID_INPUT; a missing one is NOT_FOUND', async () => {
    const { work } = await seed()
    expect(await restore({ workId: work.id, place: null })).toMatchObject({
      ok: false,
      code: 'INVALID_INPUT',
    })
    expect(await restore({ workId: 999_999, place: null })).toMatchObject({
      ok: false,
      code: 'NOT_FOUND',
    })
  })
})
