/**
 * Acciones de contenido (spec `content-flows.md`; AC-flow-01, AC-flow-16, AC-flow-17) con dobles de
 * Next y de Payload: la sesión (`payload.auth`), `updateTag` y los núcleos.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const m = vi.hoisted(() => ({
  user: null as Record<string, unknown> | null,
  updateTag: vi.fn(),
  runs: {} as Record<string, ReturnType<typeof vi.fn>>,
}))
const run = vi.hoisted(() => (name: string) => {
  m.runs[name] = vi.fn()
  return m.runs[name]
})

vi.mock('@payload-config', () => ({ default: {} }))
vi.mock('next/headers', () => ({ headers: async () => new Headers() }))
vi.mock('next/cache', () => ({ updateTag: m.updateTag, revalidateTag: vi.fn() }))
vi.mock('payload', async (importOriginal) => ({
  ...(await importOriginal<typeof import('payload')>()),
  getPayload: vi.fn(async () => ({ auth: async () => ({ user: m.user }) })),
}))

vi.mock('@/server/content/create-work', () => ({ runCreateWorkAt: run('createWorkAt') }))
vi.mock('@/server/content/create-series', () => ({ runCreateSeriesAt: run('createSeriesAt') }))
vi.mock('@/server/content/place', () => ({
  runPlaceWork: run('placeWork'),
  runPlaceSeries: run('placeSeries'),
}))
vi.mock('@/server/content/series-works', () => ({
  runUpdateSeriesWorks: run('updateSeriesWorks'),
}))
vi.mock('@/server/content/archive', () => ({ runArchiveWork: run('archiveWork') }))
vi.mock('@/server/content/restore', () => ({ runRestoreWork: run('restoreWork') }))
vi.mock('@/server/content/search', () => ({
  runSearchWorks: run('searchWorks'),
  runListUnplaced: run('listUnplaced'),
  runLoadPlacementTarget: run('loadPlacementTarget'),
  runLoadContentFormOptions: run('loadContentFormOptions'),
  runLoadRoomEditState: run('loadRoomEditState'),
}))

import * as actions from './content'
import { formatLog } from '@/server/content/log'

type Action = (input?: unknown) => Promise<{ ok: boolean } & Record<string, unknown>>
const all = actions as unknown as Record<string, Action>

const WRITE = [
  'createWorkAt',
  'createSeriesAt',
  'placeWork',
  'placeSeries',
  'updateSeriesWorks',
  'archiveWork',
  'restoreWork',
] as const
const READ = [
  'searchWorks',
  'listUnplaced',
  'loadPlacementTarget',
  'loadContentFormOptions',
  'loadRoomEditState',
] as const

let warn: ReturnType<typeof vi.spyOn>
let error: ReturnType<typeof vi.spyOn>

beforeEach(() => {
  m.user = { id: 1, collection: 'users', email: 'a@b.c' }
  warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
  error = vi.spyOn(console, 'error').mockImplementation(() => {})
})

afterEach(() => {
  vi.clearAllMocks()
  vi.restoreAllMocks()
})

describe('content actions (server actions)', () => {
  it('exports exactly the actions of the spec', () => {
    expect(Object.keys(actions).sort()).toEqual([...WRITE, ...READ].sort())
  })

  it.each([...WRITE, ...READ])(
    'AC-flow-01: A-50 %s without a session is UNAUTHORIZED, never calls its core nor updateTag, and logs',
    async (name) => {
      m.user = null
      const result = await all[name]({ any: 1 })
      expect(result).toMatchObject({ ok: false, code: 'UNAUTHORIZED' })
      expect(m.runs[name]).not.toHaveBeenCalled()
      expect(m.updateTag).not.toHaveBeenCalled()
      expect(warn).toHaveBeenCalledWith(`[auth] unauthorized action=${name}`)
    },
  )

  it('AC-flow-01: A-50 a user from another collection is UNAUTHORIZED too', async () => {
    m.user = { id: 1, collection: 'customers' }
    expect(await all.createWorkAt({})).toMatchObject({ ok: false, code: 'UNAUTHORIZED' })
    expect(m.runs.createWorkAt).not.toHaveBeenCalled()
  })

  it.each(WRITE)(
    "AC-flow-16 A-15': %s calls updateTag for each tag after the core resolved (commit), and tags never reach the client",
    async (name) => {
      let resolved = false
      m.runs[name].mockImplementation(async () => {
        await Promise.resolve()
        resolved = true
        return { ok: true, data: { x: 1 }, state: null, tags: ['area:7', 'works'] }
      })
      m.updateTag.mockImplementation(() => expect(resolved).toBe(true))
      const input = { some: 'input' }
      const result = await all[name](input)
      expect(result).toEqual({ ok: true, data: { x: 1 }, state: null })
      expect(m.runs[name]).toHaveBeenCalledWith(
        expect.objectContaining({ raw: input, user: expect.objectContaining({ id: 1 }) }),
      )
      expect(m.updateTag.mock.calls).toEqual([['area:7'], ['works']])
    },
  )

  it("AC-flow-16 A-15': the cascade tags of the hooks are invalidated with updateTag too (never with 'max' after it)", async () => {
    m.runs.archiveWork.mockResolvedValueOnce({
      ok: true,
      data: {},
      state: null,
      tags: ['work:3'],
      cascadeTags: ['series:9', 'area:2'],
    })
    expect(await all.archiveWork({})).toEqual({ ok: true, data: {}, state: null })
    expect(m.updateTag.mock.calls).toEqual([['work:3'], ['series:9'], ['area:2']])
  })

  it("AC-flow-16: errors and conflicts don't invalidate", async () => {
    m.runs.placeWork.mockResolvedValueOnce({
      ok: false,
      code: 'CONFLICT',
      message: 'x',
      details: { currentVersion: 5 },
    })
    expect(await all.placeWork({})).toMatchObject({ ok: false, code: 'CONFLICT' })
    m.runs.placeWork.mockResolvedValueOnce({ ok: false, code: 'GRID_OVERLAP', message: 'x' })
    await all.placeWork({})
    expect(m.updateTag).not.toHaveBeenCalled()
  })

  it.each(READ)(
    'AC-flow-16: the read action %s returns its data and never invalidates',
    async (name) => {
      m.runs[name].mockResolvedValueOnce({ ok: true, data: { works: [] } })
      expect(await all[name]({})).toEqual({ ok: true, data: { works: [] } })
      expect(m.updateTag).not.toHaveBeenCalled()
    },
  )

  it('AC-flow-17: an unexpected error is INTERNAL with a generic message; the detail stays in the log', async () => {
    m.runs.createWorkAt.mockRejectedValueOnce(new Error('connection reset by peer'))
    const result = await all.createWorkAt({ room: { areaId: 7 } })
    expect(result).toMatchObject({ ok: false, code: 'INTERNAL' })
    expect(String(result.message)).not.toMatch(/connection reset/)
    expect(error).toHaveBeenCalledWith(
      '[createWorkAt] error code=INTERNAL message=connection reset by peer',
    )
  })

  it('AC-flow-17: if updateTag fails after the commit the action still reports ok (and logs)', async () => {
    m.runs.archiveWork.mockResolvedValueOnce({ ok: true, data: {}, state: null, tags: ['works'] })
    m.updateTag.mockImplementationOnce(() => {
      throw new Error('no store')
    })
    expect(await all.archiveWork({})).toMatchObject({ ok: true })
    expect(error).toHaveBeenCalledWith('[archiveWork] update-tag-failed tag=works message=no store')
  })

  it('AC-flow-17 Q-05: log lines are `[action] event key=value`, skipping empty values', () => {
    expect(
      formatLog('createWorkAt', 'start', {
        area: 7,
        expected: 3,
        user: 1,
        images: 2,
        skip: undefined,
        none: null,
      }),
    ).toBe('[createWorkAt] start area=7 expected=3 user=1 images=2')
    expect(formatLog('placeWork', 'conflict', { area: 7, expected: 3, current: 5 })).toBe(
      '[placeWork] conflict area=7 expected=3 current=5',
    )
  })
})
