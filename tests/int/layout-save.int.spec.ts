/**
 * `saveAreaLayoutCore` contra `pg-test` con la Local API (spec `layout-save.md`, AC-save-04…14 y 19).
 * Sin Next: la acción (`requireEditor`, `updateTag`) se prueba aparte, con dobles.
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
import type { User } from '@/payload-types'
import {
  toLayoutInput,
  type LayoutShelfInput,
  type SaveAreaLayoutInput,
} from '@/server/layout/input'
import { runSaveAreaLayout, saveAreaLayoutCore } from '@/server/layout/save-area-layout'
import { loadAreaEditState, type AreaEditState } from '@/server/queries/area-edit'
import { findUnplacedWorks } from '@/server/queries/unplaced'

import { factory, seedAdmin } from '../helpers/factory'
import { publishedWork, resetPublic } from '../helpers/public'

let payload: Payload
let f: ReturnType<typeof factory>
let user: User & { collection: 'users' }
let mediaId: number

const editor = () => ({ kind: 'editor' as const, user: user as unknown as Record<string, unknown> })

/** Estado del editor de la sala `slug` (lo que vería al abrir). */
const editState = async (slug: string) => {
  const state = await loadAreaEditState(payload, { slug }, editor())
  if (!state) throw new Error(`sin sala ${slug}`)
  return state
}

/** La entrada de un guardado desde un estado del editor, con cambios por estante. */
function inputFrom(
  state: AreaEditState,
  change: (shelf: LayoutShelfInput) => LayoutShelfInput | null = (s) => s,
  expectedVersion = state.area.layoutVersion,
): SaveAreaLayoutInput {
  const base = toLayoutInput(state.area.id, expectedVersion, state.shelves)
  return {
    ...base,
    shelves: base.shelves.flatMap((s) => change(structuredClone(s)) ?? []),
  }
}

const save = (input: SaveAreaLayoutInput) => saveAreaLayoutCore({ payload, user, input })

const version = async (id: number) =>
  Number((await payload.findByID({ collection: 'areas', id, depth: 0 })).layoutVersion ?? 0)

const shelfDoc = (id: number) =>
  payload.findByID({ collection: 'shelves', id, depth: 0, overrideAccess: true })

const gridOf = async (id: number) => {
  const { x, y, w, h } = (await shelfDoc(id)).grid ?? {}
  return { x, y, w, h }
}

/** Una sala con tres estantes de obra en fila y uno de serie abajo. */
async function seedRoom() {
  const area = await f.area('Sala', 'active')
  const w1 = await publishedWork(f, mediaId, 'Uno', area.id, { shortDescription: 'Corta uno' })
  const w2 = await publishedWork(f, mediaId, 'Dos', area.id)
  const w3 = await publishedWork(f, mediaId, 'Tres', area.id)
  const m1 = await publishedWork(f, mediaId, 'Serie 1', area.id)
  const m2 = await publishedWork(f, mediaId, 'Serie 2', area.id)
  const m3 = await publishedWork(f, mediaId, 'Serie 3', area.id)
  const series = await f.series('Serie', { status: 'published', works: [m1.id, m2.id, m3.id] })
  const s1 = await f.workShelf(area.id, w1.id, { x: 0, y: 0, w: 4, h: 4 })
  const s2 = await f.workShelf(area.id, w2.id, { x: 8, y: 0, w: 4, h: 4 })
  const s3 = await f.workShelf(area.id, w3.id, { x: 16, y: 0, w: 4, h: 4 })
  const ss = await f.seriesShelf(area.id, series.id, { x: 0, y: 10, w: 12, h: 4 })
  return {
    area,
    works: { w1, w2, w3, m1, m2, m3 },
    series,
    shelves: { s1: s1.id, s2: s2.id, s3: s3.id, ss: ss.id },
  }
}

type Room = Awaited<ReturnType<typeof seedRoom>>

const moveDown =
  (id: number, rows = 1) =>
  (s: LayoutShelfInput) =>
    s.id === id ? { ...s, grid: { ...s.grid, y: s.grid.y + rows } } : s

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
  user = await seedAdmin(payload)
  mediaId = (await f.media()).id
  cache.revalidateTag.mockClear()
  cache.updateTag.mockClear()
})

describe('saveAreaLayoutCore', () => {
  let room: Room
  let state: AreaEditState

  beforeEach(async () => {
    room = await seedRoom()
    state = await editState(room.area.slug as string)
  })

  it('AC-save-05: success bumps the version by exactly 1, writes the input and returns loadAreaEditState', async () => {
    const before = state.area.layoutVersion
    const result = await save(
      inputFrom(state, (s) =>
        s.id === room.shelves.s1
          ? {
              ...s,
              grid: { x: 0, y: 4, w: 5, h: 3 },
              text: { anchor: 'free', span: null, freeGrid: { x: 6, y: 20, w: 4, h: 2 } },
            }
          : s,
      ),
    )
    expect(result).toMatchObject({ ok: true, alreadySaved: false, layoutVersion: before + 1 })
    expect(await version(room.area.id)).toBe(before + 1)
    expect(await gridOf(room.shelves.s1)).toEqual({ x: 0, y: 4, w: 5, h: 3 })
    const doc = await shelfDoc(room.shelves.s1)
    expect(doc.text?.anchor).toBe('free')
    expect(doc.text?.freeGrid).toMatchObject({ x: 6, y: 20, w: 4, h: 2 })
    // lo que no viaja queda igual
    expect(doc.text?.mode).toBe('auto')
    expect(doc.label).toBe('Obra: Uno')
    if (!result.ok) throw new Error('se esperaba ok')
    expect(result.state).toEqual(await editState(room.area.slug as string))
    expect(result.state.area.layoutVersion).toBe(before + 1)
    expect(result.unplaced).toEqual([])
  })

  it('AC-save-16: shelf hooks send no cache tags during the save (context.disableRevalidate)', async () => {
    // sembrar la sala sí manda etiquetas: se mira solo el guardado
    await new Promise((r) => setTimeout(r, 50))
    cache.revalidateTag.mockClear()
    const result = await save(inputFrom(state, moveDown(room.shelves.s2)))
    expect(result.ok).toBe(true)
    // el sondeo de `revalidate.ts` manda las etiquetas al terminar la transacción: se le da tiempo
    await new Promise((r) => setTimeout(r, 50))
    expect(cache.revalidateTag).not.toHaveBeenCalled()
    // el core no invalida: eso es de la acción, después del commit
    expect(cache.updateTag).not.toHaveBeenCalled()
  })

  it("AC-save-04: A-44' a stale expectedVersion with different changes is CONFLICT and nothing changes", async () => {
    // el admin mueve un estante mientras el editor está abierto
    await payload.update({
      collection: 'shelves',
      id: room.shelves.s3,
      data: { grid: { x: 18, y: 0, w: 4, h: 4 } },
    })
    const current = await version(room.area.id)
    expect(current).toBe(state.area.layoutVersion + 1)
    const result = await save(inputFrom(state, moveDown(room.shelves.s1, 2)))
    expect(result).toMatchObject({
      ok: false,
      code: 'CONFLICT',
      details: { currentVersion: current },
    })
    if (result.ok) throw new Error('se esperaba CONFLICT')
    expect(result.message).toMatch(/cambió/)
    expect(await version(room.area.id)).toBe(current)
    expect(await gridOf(room.shelves.s1)).toEqual({ x: 0, y: 0, w: 4, h: 4 })
    expect(await gridOf(room.shelves.s3)).toEqual({ x: 18, y: 0, w: 4, h: 4 })
  })

  it('AC-save-06: R-11 F-06 a shelf missing from the input is deleted; the work stays published and unplaced', async () => {
    expect(await findUnplacedWorks(payload)).not.toContain(room.works.w2.id)
    const result = await save(
      inputFrom(state, (s) => (s.id === room.shelves.s2 || s.id === room.shelves.ss ? null : s)),
    )
    expect(result).toMatchObject({ ok: true, alreadySaved: false })
    if (!result.ok) throw new Error('se esperaba ok')
    expect(result.unplaced).toEqual(
      expect.arrayContaining([
        { kind: 'work', id: room.works.w2.id, title: 'Dos' },
        { kind: 'series', id: room.series.id, title: 'Serie' },
      ]),
    )
    expect(result.unplaced).toHaveLength(2)
    const shelves = await payload.find({
      collection: 'shelves',
      where: { area: { equals: room.area.id } },
      depth: 0,
    })
    expect(shelves.docs.map((s) => s.id).sort()).toEqual([room.shelves.s1, room.shelves.s3].sort())
    const work = await payload.findByID({ collection: 'works', id: room.works.w2.id, depth: 0 })
    expect(work.status).toBe('published')
    // las obras de la serie no tienen estante propio: ya contaban; «Dos» se suma
    expect(await findUnplacedWorks(payload)).toContain(room.works.w2.id)
    const series = await payload.findByID({ collection: 'series', id: room.series.id, depth: 0 })
    expect(series.status).toBe('published')
    expect(series.works).toEqual([room.works.m1.id, room.works.m2.id, room.works.m3.id])
    // R-11 no sube la versión dos veces (los borrados van con context.layoutSave)
    expect(await version(room.area.id)).toBe(state.area.layoutVersion + 1)
  })

  it('AC-save-07: A-42 if the 2nd of 3 shelf writes fails, none changes and layoutVersion stays', async () => {
    const other = await f.area('Otra', 'active')
    // la obra del 2.º estante pasa a otra área por debajo de los hooks: su estante ya no vale (R-03)
    await payload.db.drizzle.execute(
      sql`UPDATE works SET area_id = ${other.id} WHERE id = ${room.works.w2.id}`,
    )
    const before = await version(room.area.id)
    const result = await save(
      inputFrom(state, (s) =>
        // una columna a la derecha: sin choques (el 2.º falla por R-03 en su hook)
        s.id === room.shelves.ss ? s : { ...s, grid: { ...s.grid, x: s.grid.x + 1 } },
      ),
    )
    expect(result).toMatchObject({ ok: false, code: 'R-03_VIOLATION' })
    expect(await version(room.area.id)).toBe(before)
    expect(await gridOf(room.shelves.s1)).toEqual({ x: 0, y: 0, w: 4, h: 4 })
    expect(await gridOf(room.shelves.s2)).toEqual({ x: 8, y: 0, w: 4, h: 4 })
    expect(await gridOf(room.shelves.s3)).toEqual({ x: 16, y: 0, w: 4, h: 4 })
  })

  it('AC-save-07: a removal rolls back too when a later write fails', async () => {
    const other = await f.area('Otra', 'active')
    await payload.db.drizzle.execute(
      sql`UPDATE works SET area_id = ${other.id} WHERE id = ${room.works.w3.id}`,
    )
    const result = await save(
      inputFrom(state, (s) => (s.id === room.shelves.s1 ? null : moveDown(room.shelves.s3)(s))),
    )
    expect(result).toMatchObject({ ok: false, code: 'R-03_VIOLATION' })
    await expect(shelfDoc(room.shelves.s1)).resolves.toBeDefined()
  })

  describe('AC-save-08: A-31 AC-dom-09 the whole final layout is validated before writing', () => {
    it('AC-save-08: a shelf on top of another is GRID_OVERLAP and nothing is written', async () => {
      const before = await version(room.area.id)
      const result = await save(
        inputFrom(state, (s) =>
          s.id === room.shelves.s2 ? { ...s, grid: { x: 2, y: 0, w: 4, h: 4 } } : s,
        ),
      )
      expect(result).toMatchObject({ ok: false, code: 'GRID_OVERLAP' })
      expect(await gridOf(room.shelves.s2)).toEqual({ x: 8, y: 0, w: 4, h: 4 })
      expect(await version(room.area.id)).toBe(before)
    })

    it('AC-save-08: a shelf on the caption of another (and a caption on a shelf) is GRID_OVERLAP', async () => {
      // «Uno» tiene descripción corta: su cartela abajo ocupa y=4..5, x=0..3
      const onCaption = await save(
        inputFrom(state, (s) =>
          s.id === room.shelves.s2 ? { ...s, grid: { x: 2, y: 4, w: 4, h: 4 } } : s,
        ),
      )
      expect(onCaption).toMatchObject({ ok: false, code: 'GRID_OVERLAP' })
      // la cartela de «Uno» a la derecha, ancha, pisa el estante de «Dos» (x=8)
      const captionOnShelf = await save(
        inputFrom(state, (s) =>
          s.id === room.shelves.s1
            ? { ...s, text: { anchor: 'right', span: 6, freeGrid: null } }
            : s,
        ),
      )
      expect(captionOnShelf).toMatchObject({ ok: false, code: 'GRID_OVERLAP' })
    })

    it('AC-save-08: a shelf outside the 24 columns is GRID_OUT_OF_BOUNDS', async () => {
      const result = await save(
        inputFrom(state, (s) =>
          s.id === room.shelves.s3 ? { ...s, grid: { x: 22, y: 0, w: 4, h: 4 } } : s,
        ),
      )
      expect(result).toMatchObject({ ok: false, code: 'GRID_OUT_OF_BOUNDS' })
    })

    it('AC-save-08: swapping two shelves (only a transient overlap) is accepted', async () => {
      const result = await save(
        inputFrom(state, (s) =>
          s.id === room.shelves.s2
            ? { ...s, grid: { x: 16, y: 0, w: 4, h: 4 } }
            : s.id === room.shelves.s3
              ? { ...s, grid: { x: 8, y: 0, w: 4, h: 4 } }
              : s,
        ),
      )
      expect(result).toMatchObject({ ok: true })
      expect(await gridOf(room.shelves.s2)).toEqual({ x: 16, y: 0, w: 4, h: 4 })
      expect(await gridOf(room.shelves.s3)).toEqual({ x: 8, y: 0, w: 4, h: 4 })
    })
  })

  it('AC-save-09: a shelf id from another area, or one that does not exist, is INVALID_INPUT', async () => {
    const other = await f.area('Otra', 'active')
    const foreignWork = await f.work('Ajena', other.id)
    const foreign = await f.workShelf(other.id, foreignWork.id)
    state = await editState(room.area.slug as string)
    const base = inputFrom(state)
    const stray: LayoutShelfInput = {
      ...base.shelves[0],
      id: foreign.id,
      grid: { x: 0, y: 30, w: 4, h: 4 },
    }
    const result = await save({ ...base, shelves: [...base.shelves, stray] })
    expect(result).toMatchObject({
      ok: false,
      code: 'INVALID_INPUT',
      details: { shelfIds: [foreign.id] },
    })
    const missing = await save({ ...base, shelves: [...base.shelves, { ...stray, id: 99_999 }] })
    expect(missing).toMatchObject({
      ok: false,
      code: 'INVALID_INPUT',
      details: { shelfIds: [99_999] },
    })
    // el estante ajeno no se tocó
    expect(await gridOf(foreign.id)).toEqual({ x: 0, y: 0, w: 6, h: 4 })
  })

  it('AC-save-09: a shelf without id is INVALID_INPUT (through the full parse)', async () => {
    const base = inputFrom(state)
    const { id: _id, ...noId } = base.shelves[0]
    const result = await runSaveAreaLayout({
      payload,
      user,
      raw: { ...base, shelves: [noId, ...base.shelves.slice(1)] },
    })
    expect(result).toMatchObject({ ok: false, code: 'INVALID_INPUT' })
  })

  it('AC-save-03: extra keys (kind, work…) are rejected through the full parse, before touching the base', async () => {
    const base = inputFrom(state)
    const result = await runSaveAreaLayout({
      payload,
      user,
      raw: { ...base, shelves: [{ ...base.shelves[0], kind: 'series' }, ...base.shelves.slice(1)] },
    })
    expect(result).toMatchObject({ ok: false, code: 'INVALID_INPUT' })
    expect(await version(room.area.id)).toBe(state.area.layoutVersion)
  })

  it('AC-save-10: A-11 D-14 foreign items are dropped, scale/offset kept, input order kept, missing members appended', async () => {
    const { m1, m2, m3, w1 } = room.works
    const result = await save(
      inputFrom(state, (s) =>
        s.id === room.shelves.ss
          ? {
              ...s,
              items: [
                { work: m3.id, scale: 1.5, offsetX: 12.5, offsetY: -4 },
                { work: w1.id, scale: 2, offsetX: 0, offsetY: 0 }, // ajena: se descarta
                { work: m1.id, scale: 0.5, offsetX: -3, offsetY: 7.25 },
              ],
            }
          : s,
      ),
    )
    expect(result).toMatchObject({ ok: true })
    const doc = await shelfDoc(room.shelves.ss)
    expect(doc.items?.map((i) => [i.work, i.scale, i.offsetX, i.offsetY])).toEqual([
      [m3.id, 1.5, 12.5, -4],
      [m1.id, 0.5, -3, 7.25],
      [m2.id, 1, 0, 0], // faltaba: al final, en el orden de la serie
    ])
    if (!result.ok) throw new Error('se esperaba ok')
    const shelf = result.state.shelves.find((s) => s.id === room.shelves.ss)
    expect(shelf?.items.map((i) => i.work)).toEqual([m3.id, m1.id, m2.id])
  })

  it('AC-save-10: the series order chosen in the editor survives a later save of another shelf', async () => {
    const { m1, m2, m3 } = room.works
    const reorder = (s: LayoutShelfInput) =>
      s.id === room.shelves.ss
        ? {
            ...s,
            maxVisible: 2,
            items: [m2, m3, m1].map((w) => ({ work: w.id, scale: 1, offsetX: 0, offsetY: 0 })),
          }
        : s
    const first = await save(inputFrom(state, reorder))
    if (!first.ok) throw new Error(`se esperaba ok: ${first.code}`)
    const second = await save(inputFrom(first.state, moveDown(room.shelves.s1)))
    expect(second).toMatchObject({ ok: true, layoutVersion: first.layoutVersion + 1 })
    const doc = await shelfDoc(room.shelves.ss)
    expect(doc.items?.map((i) => i.work)).toEqual([m2.id, m3.id, m1.id])
    expect(doc.maxVisible).toBe(2)
  })

  it('AC-save-11: an unknown shelfType, or one that is not a shelf, is INVALID_INPUT; so is maxVisible on a work shelf', async () => {
    const door = await f.visual('Puerta', 'door')
    const shelfType = await f.visual('Tabla', 'shelf')
    const withType = (type: number) => (s: LayoutShelfInput) =>
      s.id === room.shelves.s1 ? { ...s, shelfType: type } : s
    expect(await save(inputFrom(state, withType(door.id)))).toMatchObject({
      ok: false,
      code: 'INVALID_INPUT',
      details: { shelfType: door.id },
    })
    expect(await save(inputFrom(state, withType(99_999)))).toMatchObject({
      ok: false,
      code: 'INVALID_INPUT',
    })
    expect(
      await save(inputFrom(state, (s) => (s.id === room.shelves.s2 ? { ...s, maxVisible: 3 } : s))),
    ).toMatchObject({ ok: false, code: 'INVALID_INPUT', details: { shelfId: room.shelves.s2 } })
    // un tipo de estante válido se guarda
    expect(await save(inputFrom(state, withType(shelfType.id)))).toMatchObject({ ok: true })
    expect((await shelfDoc(room.shelves.s1)).shelfType).toBe(shelfType.id)
  })

  it("AC-save-12: A-44' two parallel saves with the same expectedVersion: one ok, the other CONFLICT; +1", async () => {
    const before = state.area.layoutVersion
    const [a, b] = await Promise.all([
      save(inputFrom(state, moveDown(room.shelves.s2, 6))),
      save(inputFrom(state, moveDown(room.shelves.s3, 6))),
    ])
    const codes = [a, b].map((r) => (r.ok ? 'ok' : r.code)).sort()
    expect(codes).toEqual(['CONFLICT', 'ok'])
    expect(await version(room.area.id)).toBe(before + 1)
  })

  it('AC-save-13: resending the same input after a success is ok with alreadySaved, without writing', async () => {
    const input = inputFrom(state, moveDown(room.shelves.s3, 2))
    const first = await save(input)
    expect(first).toMatchObject({ ok: true, alreadySaved: false })
    const updatedAt = (await shelfDoc(room.shelves.s3)).updatedAt
    const again = await save(input) // misma expectedVersion (la vieja): respuesta perdida
    expect(again).toMatchObject({
      ok: true,
      alreadySaved: true,
      layoutVersion: state.area.layoutVersion + 1,
    })
    expect(await version(room.area.id)).toBe(state.area.layoutVersion + 1)
    expect((await shelfDoc(room.shelves.s3)).updatedAt).toBe(updatedAt)
  })

  it('AC-save-14: no changes with the right version is ok with alreadySaved; the version does not move', async () => {
    const result = await save(inputFrom(state))
    expect(result).toMatchObject({
      ok: true,
      alreadySaved: true,
      layoutVersion: state.area.layoutVersion,
      unplaced: [],
    })
    expect(await version(room.area.id)).toBe(state.area.layoutVersion)
  })

  it('AC-mas-11: F-14 hiding spots travel with the layout: saved, version +1; without the key they stay', async () => {
    const spots = [
      { x: 10, y: 80, side: 'left' as const },
      { x: 90, y: 50, side: 'bottom' as const },
    ]
    const result = await save({ ...inputFrom(state), mascotSpots: spots })
    expect(result).toMatchObject({ ok: true, alreadySaved: false })
    if (result.ok) expect(result.state.mascotSpots).toEqual(spots)
    expect(await version(room.area.id)).toBe(state.area.layoutVersion + 1)

    // reintento con lo mismo: alreadySaved
    const again = await save({ ...inputFrom(state), mascotSpots: spots })
    expect(again).toMatchObject({ ok: true, alreadySaved: true })

    // un cambio de estantes sin la clave no toca los escondites
    const next = await editState(room.area.slug as string)
    await save(inputFrom(next, moveDown(room.shelves.s1)))
    expect((await editState(room.area.slug as string)).mascotSpots).toEqual(spots)
  })

  it('AC-mas-11: more than 12 hiding spots, or a bad side, is INVALID_INPUT', async () => {
    const many = Array.from({ length: 13 }, (_, i) => ({ x: i, y: 50, side: 'left' }))
    expect(
      await runSaveAreaLayout({ payload, user, raw: { ...inputFrom(state), mascotSpots: many } }),
    ).toMatchObject({ ok: false, code: 'INVALID_INPUT' })
    expect(
      await runSaveAreaLayout({
        payload,
        user,
        raw: { ...inputFrom(state), mascotSpots: [{ x: 1, y: 2, side: 'top' }] },
      }),
    ).toMatchObject({ ok: false, code: 'INVALID_INPUT' })
    expect(await version(room.area.id)).toBe(state.area.layoutVersion)
  })

  it('NOT_FOUND: a missing area', async () => {
    const result = await save({ areaId: 99_999, expectedVersion: 0, shelves: [] })
    expect(result).toMatchObject({ ok: false, code: 'NOT_FOUND' })
  })

  it('AC-save-19: lowering site.limits.maxShelvesPerArea changes what the save accepts, without code', async () => {
    await payload.updateGlobal({
      slug: 'site',
      data: { title: 'Museo', limits: { maxShelvesPerArea: 2 } },
    })
    try {
      const result = await runSaveAreaLayout({
        payload,
        user,
        raw: inputFrom(state, moveDown(room.shelves.s1)),
      })
      expect(result).toMatchObject({
        ok: false,
        code: 'INVALID_INPUT',
        details: { limit: { name: 'maxShelvesPerArea', value: 2 } },
      })
      await payload.updateGlobal({
        slug: 'site',
        data: { title: 'Museo', limits: { maxShelvesPerArea: 4 } },
      })
      const ok = await runSaveAreaLayout({
        payload,
        user,
        raw: inputFrom(state, moveDown(room.shelves.s1)),
      })
      expect(ok).toMatchObject({ ok: true })
    } finally {
      await payload.updateGlobal({
        slug: 'site',
        data: { title: 'Museo', limits: { maxShelvesPerArea: null, maxItemsPerShelf: null } },
      })
    }
  })
})
