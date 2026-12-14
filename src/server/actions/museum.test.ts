/** Acción `saveMuseumGraph` (spec `plan-editor.md`; AC-pe-06, AC-pe-10) con dobles de Next y Payload. */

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
vi.mock('@/server/museum/save-museum-graph', () => ({ runSaveMuseumGraph: m.run }))

import { saveMuseumGraph } from './museum'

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

describe('saveMuseumGraph (server action)', () => {
  it('AC-pe-06: A-50 without a session → UNAUTHORIZED without reading anything', async () => {
    m.user = null
    expect(await saveMuseumGraph({ expectedVersion: 1, graph: {} })).toMatchObject({
      ok: false,
      code: 'UNAUTHORIZED',
    })
    expect(m.run).not.toHaveBeenCalled()
    expect(m.updateTag).not.toHaveBeenCalled()
  })

  it("AC-pe-10: on success updateTag('hall') once, after the core resolved", async () => {
    m.run.mockResolvedValue(okResult())
    expect(await saveMuseumGraph({})).toMatchObject({ ok: true })
    expect(m.updateTag).toHaveBeenCalledTimes(1)
    expect(m.updateTag).toHaveBeenCalledWith('hall')
  })

  it('AC-pe-07: alreadySaved or a failure does not invalidate', async () => {
    m.run.mockResolvedValueOnce(okResult(true))
    await saveMuseumGraph({})
    m.run.mockResolvedValueOnce({ ok: false, code: 'CONFLICT', message: 'x' })
    await saveMuseumGraph({})
    expect(m.updateTag).not.toHaveBeenCalled()
  })

  it('never throws: an unexpected error → INTERNAL', async () => {
    m.run.mockRejectedValue(new Error('boom'))
    expect(await saveMuseumGraph({})).toMatchObject({ ok: false, code: 'INTERNAL' })
  })
})
