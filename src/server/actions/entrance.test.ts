/** Acción `saveEntranceScene` (spec `entrance-editor.md`; AC-ee-05, AC-ee-08) con dobles de Next y Payload. */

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
vi.mock('@/server/entrance/save-entrance-scene', () => ({ runSaveEntranceScene: m.run }))

import { saveEntranceScene } from './entrance'

const okResult = (alreadySaved = false) => ({
  ok: true,
  layoutVersion: 4,
  alreadySaved,
  state: {},
  warnings: [],
})

beforeEach(() => {
  m.user = { id: 1, collection: 'users', email: 'a@b.c' }
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => {
  vi.clearAllMocks()
  vi.restoreAllMocks()
})

describe('saveEntranceScene (server action)', () => {
  it('AC-ee-05: A-50 without a session → UNAUTHORIZED without reading anything', async () => {
    m.user = null
    expect(await saveEntranceScene({ expectedVersion: 1 })).toMatchObject({
      ok: false,
      code: 'UNAUTHORIZED',
    })
    expect(m.run).not.toHaveBeenCalled()
    expect(m.updateTag).not.toHaveBeenCalled()
  })

  it("AC-ee-08: on success updateTag('entrance') once, after the core resolved", async () => {
    m.run.mockResolvedValue(okResult())
    expect(await saveEntranceScene({})).toMatchObject({ ok: true })
    expect(m.updateTag).toHaveBeenCalledTimes(1)
    expect(m.updateTag).toHaveBeenCalledWith('entrance')
  })

  it('AC-ee-06: alreadySaved or a failure does not invalidate', async () => {
    m.run.mockResolvedValueOnce(okResult(true))
    await saveEntranceScene({})
    m.run.mockResolvedValueOnce({ ok: false, code: 'CONFLICT', message: 'x' })
    await saveEntranceScene({})
    expect(m.updateTag).not.toHaveBeenCalled()
  })

  it('never throws: an unexpected error → INTERNAL', async () => {
    m.run.mockRejectedValue(new Error('boom'))
    expect(await saveEntranceScene({})).toMatchObject({ ok: false, code: 'INTERNAL' })
  })
})
