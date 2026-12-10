/**
 * Acción `saveAreaLayout` (spec `layout-save.md`; AC-save-01, AC-save-16, AC-save-18) con dobles de
 * Next y de Payload: la sesión (`payload.auth`), `updateTag` y el core.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const m = vi.hoisted(() => ({
  user: null as Record<string, unknown> | null,
  updateTag: vi.fn(),
  run: vi.fn(),
}))

vi.mock('@payload-config', () => ({ default: {} }))
vi.mock('next/headers', () => ({ headers: async () => new Headers() }))
vi.mock('next/cache', () => ({ updateTag: m.updateTag, revalidateTag: vi.fn() }))
vi.mock('payload', async (importOriginal) => ({
  ...(await importOriginal<typeof import('payload')>()),
  getPayload: vi.fn(async () => ({ auth: async () => ({ user: m.user }) })),
}))
vi.mock('@/server/layout/save-area-layout', () => ({ runSaveAreaLayout: m.run }))

import { saveAreaLayout } from './layout'

const input = { areaId: 7, expectedVersion: 3, shelves: [] }
const okResult = (alreadySaved = false) => ({
  ok: true,
  layoutVersion: 4,
  alreadySaved,
  state: { area: { id: 7 } },
  unplaced: [],
})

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

describe('saveAreaLayout (server action)', () => {
  it('AC-save-01: A-50 without a session returns UNAUTHORIZED, never calls the core nor updateTag, and logs', async () => {
    m.user = null
    const result = await saveAreaLayout(input)
    expect(result).toMatchObject({ ok: false, code: 'UNAUTHORIZED' })
    if (!result.ok) expect(result.message).toMatch(/sesión venció/)
    expect(m.run).not.toHaveBeenCalled()
    expect(m.updateTag).not.toHaveBeenCalled()
    expect(warn).toHaveBeenCalledWith('[auth] unauthorized action=saveAreaLayout')
  })

  it('AC-save-01: A-50 a user from another collection is UNAUTHORIZED too', async () => {
    m.user = { id: 1, collection: 'customers' }
    expect(await saveAreaLayout(input)).toMatchObject({ ok: false, code: 'UNAUTHORIZED' })
    expect(m.run).not.toHaveBeenCalled()
  })

  it('AC-save-16: on success updateTag(area:{id}) is called once, after the core resolved (commit)', async () => {
    let resolved = false
    m.run.mockImplementation(async () => {
      await Promise.resolve()
      resolved = true
      return okResult()
    })
    m.updateTag.mockImplementation(() => expect(resolved).toBe(true))
    const result = await saveAreaLayout(input)
    expect(result).toMatchObject({ ok: true, layoutVersion: 4 })
    expect(m.run).toHaveBeenCalledWith(
      expect.objectContaining({ raw: input, user: expect.objectContaining({ id: 1 }) }),
    )
    expect(m.updateTag).toHaveBeenCalledTimes(1)
    expect(m.updateTag).toHaveBeenCalledWith('area:7')
  })

  it('AC-save-16: alreadySaved, conflict and errors do not invalidate', async () => {
    m.run.mockResolvedValueOnce(okResult(true))
    await saveAreaLayout(input)
    m.run.mockResolvedValueOnce({
      ok: false,
      code: 'CONFLICT',
      message: 'x',
      details: { currentVersion: 5 },
    })
    await saveAreaLayout(input)
    m.run.mockResolvedValueOnce({ ok: false, code: 'GRID_OVERLAP', message: 'x' })
    await saveAreaLayout(input)
    expect(m.updateTag).not.toHaveBeenCalled()
  })

  it('AC-save-18: an unexpected error is INTERNAL with a generic message; the detail stays in the log', async () => {
    m.run.mockRejectedValueOnce(new Error('connection reset by peer'))
    const result = await saveAreaLayout(input)
    expect(result).toMatchObject({ ok: false, code: 'INTERNAL' })
    if (!result.ok) expect(result.message).not.toMatch(/connection reset/)
    expect(error).toHaveBeenCalledWith(
      '[saveAreaLayout] error code=INTERNAL area=7 message=connection reset by peer',
    )
    expect(m.updateTag).not.toHaveBeenCalled()
  })

  it('AC-save-18: if updateTag fails after the commit the save still reports ok (and logs)', async () => {
    m.run.mockResolvedValueOnce(okResult())
    m.updateTag.mockImplementationOnce(() => {
      throw new Error('no store')
    })
    expect(await saveAreaLayout(input)).toMatchObject({ ok: true })
    expect(error).toHaveBeenCalledWith('[saveAreaLayout] update-tag-failed area=7 message=no store')
  })
})
