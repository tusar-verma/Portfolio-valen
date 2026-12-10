/**
 * Acciones de lectura de los flujos de contenido contra `pg-test` (spec `content-flows.md`,
 * "Acciones de lectura"; AC-flow-18, R-11).
 */

import { getPayload, type Payload } from 'payload'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('next/cache', async (importOriginal) => ({
  ...(await importOriginal<typeof import('next/cache')>()),
  revalidateTag: vi.fn(),
  updateTag: vi.fn(),
}))

import config from '@/payload.config'
import type { EditorUser } from '@/server/content/room-tx'
import {
  normalizeSearch,
  runListUnplaced,
  runLoadContentFormOptions,
  runLoadPlacementTarget,
  runSearchWorks,
} from '@/server/content/search'

import { asEditor } from '../helpers/content'
import { factory, seedAdmin } from '../helpers/factory'
import { publishedWork, resetPublic } from '../helpers/public'

let payload: Payload
let f: ReturnType<typeof factory>
let user: EditorUser
let mediaId: number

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

describe('searchWorks', () => {
  it('AC-flow-18: finds by part of the title ignoring case and accents; excludes archived and `exclude`; ≤ limit; with status and thumbnail', async () => {
    const sala = await f.area('Sala')
    const otra = await f.area('Otra')
    const a = await publishedWork(f, mediaId, 'Canción del Árbol', sala.id)
    const b = await f.work('ÁRBOLES en borrador', otra.id)
    const c = await publishedWork(f, mediaId, 'arbolito', otra.id)
    const archived = await publishedWork(f, mediaId, 'Árbol archivado', sala.id)
    await payload.update({ collection: 'works', id: archived.id, data: { status: 'archived' } })
    await publishedWork(f, mediaId, 'Mar', sala.id)

    const result = await runSearchWorks({ payload, user, raw: { q: 'arbol' } })
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.data.works.map((w) => w.id).sort()).toEqual([a.id, b.id, c.id].sort())
    const hit = result.data.works.find((w) => w.id === a.id)
    expect(hit).toMatchObject({
      title: 'Canción del Árbol',
      status: 'published',
      area: { id: sala.id, name: 'Sala' },
      aspect: 1,
    })
    expect(hit?.thumbUrl).toEqual(expect.any(String))
    expect(result.data.works.find((w) => w.id === b.id)).toMatchObject({
      status: 'draft',
      thumbUrl: null,
      aspect: null,
    })

    const limited = await runSearchWorks({
      payload,
      user,
      raw: { q: 'ÁRBOL', exclude: [a.id], limit: 1 },
    })
    expect(limited.ok && limited.data.works).toHaveLength(1)
    expect(limited.ok && limited.data.works[0].id).not.toBe(a.id)

    expect(await runSearchWorks({ payload, user, raw: { q: 'x', limit: 21 } })).toMatchObject({
      ok: false,
      code: 'INVALID_INPUT',
    })
  })

  it('AC-flow-18: normalizeSearch drops accents and case', () => {
    expect(normalizeSearch('  Canción ÁRBOL ñandú ')).toBe('cancion arbol nandu')
  })
})

describe('listUnplaced', () => {
  it('AC-flow-18 R-11 decisión 14 F-05: only published works of the area without own shelf (with their published series) and published + draft series without a shelf in that room', async () => {
    const sala = await f.area('Sala')
    const otra = await f.area('Otra')
    const placed = await publishedWork(f, mediaId, 'Ubicada', sala.id)
    await f.workShelf(sala.id, placed.id, { x: 0, y: 0, w: 6, h: 4 })
    const loose = await publishedWork(f, mediaId, 'Suelta', sala.id)
    const inSeries = await publishedWork(f, mediaId, 'En serie', sala.id)
    await f.work('Borrador', sala.id)
    await publishedWork(f, mediaId, 'De otra', otra.id)
    const shown = await f.series('Mostrada', { status: 'published', works: [placed.id] })
    await f.seriesShelf(sala.id, shown.id, { x: 0, y: 10, w: 12, h: 4 })
    const hidden = await f.series('Sin estante', { status: 'published', works: [inSeries.id] })
    const draft = await f.series('Borrador', { status: 'draft', works: [loose.id] })
    await f.series('Archivada', { status: 'archived', works: [loose.id] })

    const result = await runListUnplaced({ payload, user, raw: { areaId: sala.id } })
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.data.works.map((w) => w.id)).toEqual([inSeries.id, loose.id])
    expect(result.data.works.find((w) => w.id === inSeries.id)?.series).toEqual([
      { id: hidden.id, title: 'Sin estante' },
    ])
    expect(result.data.works.find((w) => w.id === loose.id)?.series).toEqual([])
    // F-05: el selector ofrece también los borradores (con su estado); nunca las archivadas
    expect(result.data.series).toEqual([
      { id: draft.id, title: 'Borrador', status: 'draft' },
      { id: hidden.id, title: 'Sin estante', status: 'published' },
    ])

    expect(await runListUnplaced({ payload, user, raw: { areaId: 999_999 } })).toMatchObject({
      ok: false,
      code: 'NOT_FOUND',
    })
  })
})

describe('loadPlacementTarget / loadContentFormOptions', () => {
  it('AC-flow-18: the place mode target has title, status, area (with slug), aspect, thumbnail and its own shelf', async () => {
    const sala = await f.area('Sala')
    const work = await publishedWork(f, mediaId, 'Obra', sala.id)
    const before = await runLoadPlacementTarget({ payload, user, raw: { workId: work.id } })
    expect(before).toMatchObject({
      ok: true,
      data: {
        id: work.id,
        title: 'Obra',
        status: 'published',
        area: { id: sala.id, slug: sala.slug, name: 'Sala' },
        aspect: 1,
        shelfId: null,
      },
    })
    const shelf = await f.workShelf(sala.id, work.id, { x: 0, y: 0, w: 6, h: 4 })
    const after = await runLoadPlacementTarget({ payload, user, raw: { workId: work.id } })
    expect(after.ok && after.data.shelfId).toBe(shelf.id)
    expect(await runLoadPlacementTarget({ payload, user, raw: { workId: 999_999 } })).toMatchObject(
      { ok: false, code: 'NOT_FOUND' },
    )
  })

  it('AC-flow-18: the form options list the non-archived areas by name', async () => {
    await f.area('Zeta')
    await f.area('Alfa', 'disabled')
    await f.area('Vieja', 'archived')
    const result = await runLoadContentFormOptions({ payload, user, raw: undefined })
    expect(result.ok && result.data.areas.map((a) => a.name)).toEqual(['Alfa', 'Zeta'])
  })
})
