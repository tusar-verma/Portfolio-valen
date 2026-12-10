/**
 * `createWorkAt` contra `pg-test` (spec `content-flows.md`, F-01; AC-flow-03…07). Sin Next: la acción
 * (`requireEditor`, `updateTag`) se prueba aparte con dobles (`src/server/actions/content.test.ts`).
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
import type { EditorUser } from '@/server/content/room-tx'
import { runCreateWorkAt } from '@/server/content/create-work'

import { asEditor, count, nonImageMedia, ownShelf, roomOf, versionOf } from '../helpers/content'
import { factory, seedAdmin } from '../helpers/factory'
import { publishedWork, resetPublic } from '../helpers/public'

let payload: Payload
let f: ReturnType<typeof factory>
let user: EditorUser
let m1: number
let m2: number

const create = (raw: unknown) => runCreateWorkAt({ payload, user, raw })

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
  m1 = (await f.media('uno.png')).id
  m2 = (await f.media('dos.png')).id
  cache.updateTag.mockClear()
})

describe('createWorkAt (F-01)', () => {
  it('R-01: AC-flow-03 A-13 creates the published work (room area, images in order as principal) and its work shelf in one transaction', async () => {
    const area = await f.area('Sala')
    const room = await roomOf(payload, area.id)
    const result = await create({
      room,
      grid: { x: 2, y: 3, w: 6, h: 4 },
      work: {
        title: 'Nueva',
        images: [m2, m1],
        date: { year: 1999, circa: true },
        technique: 'Óleo',
        shortDescription: 'Corta',
      },
    })
    expect(result.ok).toBe(true)
    if (!result.ok) return

    const work = await payload.findByID({ collection: 'works', id: result.data.workId, depth: 0 })
    expect(work).toMatchObject({
      title: 'Nueva',
      status: 'published',
      area: area.id,
      technique: 'Óleo',
      shortDescription: 'Corta',
      date: { year: 1999, circa: true },
    })
    expect(work.slug).toBe(result.data.workSlug)
    expect(work.images?.map((i) => [i.media, i.role])).toEqual([
      [m2, 'principal'],
      [m1, 'principal'],
    ])

    const shelf = await ownShelf(payload, work.id)
    expect(shelf).toMatchObject({
      id: result.data.shelfId,
      area: area.id,
      kind: 'work',
      grid: { x: 2, y: 3, w: 6, h: 4 },
      text: { mode: 'auto', anchor: 'below' },
    })
    expect(shelf?.items?.map((i) => ({ work: i.work, scale: i.scale }))).toEqual([
      { work: work.id, scale: 1 },
    ])

    // el estado nuevo del editor: con el estante y una versión mayor (puede subir más de 1)
    expect(result.state?.area.layoutVersion).toBeGreaterThan(room.expectedVersion)
    expect(result.state?.area.layoutVersion).toBe(await versionOf(payload, area.id))
    expect(result.state?.shelves.map((s) => s.id)).toContain(result.data.shelfId)
    expect(result.tags).toEqual([`area:${area.id}`, `work:${work.id}`, 'works'])
    // A-15' (P4.T6): lo que mandan los hooks se junta para `updateTag` (no 'max' en un `after()`)
    expect(result.cascadeTags).toContain('storage')
    expect(result.cascadeTags).not.toContain('works')
  })

  describe('AC-flow-04: R-01 if the shelf cannot be created nothing stays', () => {
    let area: { id: number }
    beforeEach(async () => {
      area = await f.area('Sala')
      const other = await publishedWork(f, m1, 'Otra', area.id, { shortDescription: 'Con cartela' })
      await f.workShelf(area.id, other.id, { x: 0, y: 0, w: 6, h: 4 })
    })

    const attempt = async (grid: Record<string, number>) => {
      const room = await roomOf(payload, area.id)
      const works = await count(payload, 'works')
      const result = await create({ room, grid, work: { title: 'Nunca', images: [m1] } })
      expect(await count(payload, 'works')).toBe(works)
      expect(await versionOf(payload, area.id)).toBe(room.expectedVersion)
      const found = await payload.find({
        collection: 'works',
        where: { title: { equals: 'Nunca' } },
        overrideAccess: true,
      })
      expect(found.totalDocs).toBe(0)
      return result
    }

    it('R-01: AC-flow-04 on top of another shelf is GRID_OVERLAP and the work is rolled back', async () => {
      expect(await attempt({ x: 2, y: 1, w: 6, h: 4 })).toMatchObject({
        ok: false,
        code: 'GRID_OVERLAP',
      })
    })

    it("R-01: AC-flow-04 on another shelf's caption is GRID_OVERLAP too", async () => {
      // la cartela de abajo de la otra ocupa (0,4)-(6,6)
      expect(await attempt({ x: 0, y: 5, w: 6, h: 4 })).toMatchObject({
        ok: false,
        code: 'GRID_OVERLAP',
      })
    })

    it('R-01: AC-flow-04 outside the 24 columns is GRID_OUT_OF_BOUNDS', async () => {
      expect(await attempt({ x: 20, y: 10, w: 6, h: 4 })).toMatchObject({
        ok: false,
        code: 'GRID_OUT_OF_BOUNDS',
      })
    })
  })

  it("AC-flow-05 A-44': a stale expectedVersion is CONFLICT with currentVersion and writes nothing; repeating a success is CONFLICT too (no duplicate)", async () => {
    const area = await f.area('Sala')
    const room = await roomOf(payload, area.id)
    const input = { room, grid: { x: 0, y: 0, w: 6, h: 4 }, work: { title: 'Una', images: [m1] } }
    const first = await create(input)
    expect(first.ok).toBe(true)
    const works = await count(payload, 'works')
    const again = await create({ ...input, grid: { x: 12, y: 0, w: 6, h: 4 } })
    expect(again).toMatchObject({
      ok: false,
      code: 'CONFLICT',
      details: { currentVersion: await versionOf(payload, area.id) },
    })
    expect(await count(payload, 'works')).toBe(works)
  })

  it('AC-flow-05: a room that does not exist is NOT_FOUND', async () => {
    const result = await create({
      room: { areaId: 999_999, expectedVersion: 0 },
      grid: { x: 0, y: 0, w: 6, h: 4 },
      work: { title: 'X', images: [m1] },
    })
    expect(result).toMatchObject({ ok: false, code: 'NOT_FOUND' })
  })

  it('AC-flow-06: with the room at maxShelvesPerArea, creating is INVALID_INPUT with details.limit', async () => {
    const area = await f.area('Sala')
    const w = await publishedWork(f, m1, 'Ya', area.id)
    await f.workShelf(area.id, w.id, { x: 0, y: 0, w: 6, h: 4 })
    await payload.updateGlobal({
      slug: 'site',
      data: { title: 'Museo', limits: { maxShelvesPerArea: 1 } },
    })
    try {
      const room = await roomOf(payload, area.id)
      const result = await create({
        room,
        grid: { x: 12, y: 0, w: 6, h: 4 },
        work: { title: 'Sin lugar', images: [m1] },
      })
      expect(result).toMatchObject({
        ok: false,
        code: 'INVALID_INPUT',
        details: { limit: { name: 'maxShelvesPerArea', value: 1 } },
      })
      expect(await versionOf(payload, area.id)).toBe(room.expectedVersion)
    } finally {
      await payload.updateGlobal({
        slug: 'site',
        data: { title: 'Museo', limits: { maxShelvesPerArea: 300 } },
      })
    }
  })

  it('AC-flow-07: a missing media or one that is not an image is INVALID_INPUT with details.media', async () => {
    const area = await f.area('Sala')
    const pdf = await nonImageMedia(payload, f)
    for (const images of [[m1, 999_999], [pdf]]) {
      const result = await create({
        room: await roomOf(payload, area.id),
        grid: { x: 0, y: 0, w: 6, h: 4 },
        work: { title: 'Mal', images },
      })
      expect(result).toMatchObject({ ok: false, code: 'INVALID_INPUT' })
      if (!result.ok) expect(result.details?.media).toEqual(images.filter((id) => id !== m1))
    }
    expect(await count(payload, 'works')).toBe(0)
  })

  it('AC-flow-07 R-16: with draft: true the work is born a draft and its shelf is created anyway', async () => {
    const area = await f.area('Sala')
    const result = await create({
      room: await roomOf(payload, area.id),
      grid: { x: 0, y: 0, w: 6, h: 4 },
      work: { title: 'Borrador', images: [m1], draft: true },
    })
    expect(result.ok).toBe(true)
    if (!result.ok) return
    const work = await payload.findByID({ collection: 'works', id: result.data.workId, depth: 0 })
    expect(work.status).toBe('draft')
    expect((await ownShelf(payload, work.id))?.id).toBe(result.data.shelfId)
  })

  it('AC-flow-02: invalid input is INVALID_INPUT before touching the base (through the full parse)', async () => {
    const area = await f.area('Sala')
    const room = await roomOf(payload, area.id)
    const result = await create({
      room,
      grid: { x: 0, y: 0, w: 6, h: 4 },
      work: { title: '   ', images: [m1] },
    })
    expect(result).toMatchObject({ ok: false, code: 'INVALID_INPUT' })
    expect(await versionOf(payload, area.id)).toBe(room.expectedVersion)
  })

  it('INTERNAL: an unexpected database error rolls back and returns only a generic message', async () => {
    const area = await f.area('Sala')
    const room = await roomOf(payload, area.id)
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    // una restricción que no es del dominio: la tabla de estantes rechaza toda inserción
    await payload.db.drizzle.execute(
      sql`ALTER TABLE shelves ADD CONSTRAINT test_no_shelves CHECK (id < 0) NOT VALID`,
    )
    try {
      const result = await create({
        room,
        grid: { x: 0, y: 0, w: 6, h: 4 },
        work: { title: 'Rota', images: [m1] },
      })
      expect(result.ok).toBe(false)
      if (!result.ok) {
        expect(['INTERNAL', 'INVALID_INPUT']).toContain(result.code)
        expect(result.message).not.toMatch(/test_no_shelves|constraint/i)
      }
      expect(await count(payload, 'works')).toBe(0)
      expect(await versionOf(payload, area.id)).toBe(room.expectedVersion)
    } finally {
      await payload.db.drizzle.execute(
        sql`ALTER TABLE shelves DROP CONSTRAINT IF EXISTS test_no_shelves`,
      )
      error.mockRestore()
    }
  })
})
