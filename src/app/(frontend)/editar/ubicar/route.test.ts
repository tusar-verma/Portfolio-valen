import { beforeEach, describe, expect, it, vi } from 'vitest'

const enable = vi.fn()
const editorFromHeaders = vi.fn()
const loadPlacementTarget = vi.fn()

vi.mock('@payload-config', () => ({ default: {} }))
vi.mock('payload', () => ({ getPayload: async () => ({}) }))
vi.mock('next/headers', () => ({ draftMode: async () => ({ enable }) }))
vi.mock('@/server/auth', () => ({
  editorFromHeaders: (...args: unknown[]) => editorFromHeaders(...args),
}))
vi.mock('@/server/actions/content', () => ({
  loadPlacementTarget: (...args: unknown[]) => loadPlacementTarget(...args),
}))

import { GET } from './route'

const call = (qs: string) => GET(new Request(`http://localhost:3000/editar/ubicar${qs}`))
const target = (over: Record<string, unknown> = {}) => ({
  ok: true,
  data: { id: 7, status: 'published', area: { id: 1, slug: 'pintura', name: 'Pintura' }, ...over },
})

beforeEach(() => {
  vi.clearAllMocks()
  vi.spyOn(console, 'info').mockImplementation(() => {})
  editorFromHeaders.mockResolvedValue({ id: 1 })
})

describe('GET /editar/ubicar (AC-flow-34)', () => {
  it('AC-flow-34: with a session it enables Draft Mode and lands on the room with the signal', async () => {
    loadPlacementTarget.mockResolvedValue(target())
    const res = await call('?obra=7')
    expect(res.status).toBe(307)
    expect(res.headers.get('Location')).toBe('/area/pintura?ubicar=obra:7')
    expect(res.headers.get('Cache-Control')).toBe('private, no-store')
    expect(enable).toHaveBeenCalledOnce()
    expect(loadPlacementTarget).toHaveBeenCalledWith({ workId: 7 })
  })

  it('AC-flow-34: an archived work lands with restaurar=1', async () => {
    loadPlacementTarget.mockResolvedValue(target({ status: 'archived' }))
    const res = await call('?obra=7&restaurar=1')
    expect(res.headers.get('Location')).toBe('/area/pintura?ubicar=obra:7&restaurar=1')
  })

  it('AC-flow-34: without a session it does not enable anything and goes to the login with redirect', async () => {
    editorFromHeaders.mockResolvedValue(null)
    const res = await call('?obra=7&restaurar=1')
    expect(res.headers.get('Location')).toBe(
      `/admin/login?redirect=${encodeURIComponent('/editar/ubicar?obra=7&restaurar=1')}`,
    )
    expect(enable).not.toHaveBeenCalled()
    expect(loadPlacementTarget).not.toHaveBeenCalled()
  })

  it('AC-flow-34: a missing work goes to /museo', async () => {
    loadPlacementTarget.mockResolvedValue({ ok: false, code: 'NOT_FOUND', message: 'x' })
    const res = await call('?obra=999')
    expect(res.headers.get('Location')).toBe('/museo')
    expect(enable).not.toHaveBeenCalled()
  })

  it.each(['', '?obra=abc', '?obra=-3', '?obra=1.5'])(
    'AC-flow-34: invalid id %j goes to /museo',
    async (qs) => {
      const res = await call(qs)
      expect(res.headers.get('Location')).toBe('/museo')
      expect(loadPlacementTarget).not.toHaveBeenCalled()
    },
  )

  it('AC-flow-34: a work without area goes to /museo', async () => {
    loadPlacementTarget.mockResolvedValue(target({ area: null }))
    const res = await call('?obra=7')
    expect(res.headers.get('Location')).toBe('/museo')
  })
})
