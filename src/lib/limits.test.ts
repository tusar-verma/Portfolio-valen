import { describe, expect, it, vi } from 'vitest'
import type { Payload } from 'payload'

import { DEFAULT_LIMITS, LIMIT_BOUNDS, getLimits, resolveLimits } from './limits'

/** Un `payload` de mentira: solo `findGlobal`. */
const fakePayload = (site: unknown) =>
  ({ findGlobal: vi.fn().mockResolvedValue(site) }) as unknown as Payload & {
    findGlobal: ReturnType<typeof vi.fn>
  }

describe('limits (layout-save.md, "Límites")', () => {
  it('AC-save-19: defaults are 300 shelves per area and 500 items per shelf, inside their bounds', () => {
    expect(DEFAULT_LIMITS).toEqual({ maxShelvesPerArea: 300, maxItemsPerShelf: 500 })
    expect(LIMIT_BOUNDS.maxShelvesPerArea).toEqual({ min: 1, max: 1000 })
    expect(LIMIT_BOUNDS.maxItemsPerShelf).toEqual({ min: 1, max: 1000 })
  })

  it('AC-save-19: without site.limits the defaults are used', () => {
    expect(resolveLimits(undefined)).toEqual(DEFAULT_LIMITS)
    expect(resolveLimits(null)).toEqual(DEFAULT_LIMITS)
    expect(resolveLimits({})).toEqual(DEFAULT_LIMITS)
    expect(resolveLimits({ maxShelvesPerArea: null, maxItemsPerShelf: 'x' })).toEqual(
      DEFAULT_LIMITS,
    )
  })

  it('AC-save-19: values outside LIMIT_BOUNDS are clamped; fractions round down', () => {
    expect(resolveLimits({ maxShelvesPerArea: 0, maxItemsPerShelf: 5000 })).toEqual({
      maxShelvesPerArea: 1,
      maxItemsPerShelf: 1000,
    })
    expect(resolveLimits({ maxShelvesPerArea: 12.9, maxItemsPerShelf: -3 })).toEqual({
      maxShelvesPerArea: 12,
      maxItemsPerShelf: 1,
    })
    expect(resolveLimits({ maxShelvesPerArea: Number.NaN })).toEqual(DEFAULT_LIMITS)
  })

  it('AC-save-19: getLimits reads site.limits at depth 0 and passes req along', async () => {
    const payload = fakePayload({ limits: { maxShelvesPerArea: 7 } })
    const req = { transactionID: 'tx' } as never
    await expect(getLimits(payload, req)).resolves.toEqual({
      maxShelvesPerArea: 7,
      maxItemsPerShelf: 500,
    })
    expect(payload.findGlobal).toHaveBeenCalledWith(
      expect.objectContaining({ slug: 'site', depth: 0, req }),
    )
  })

  it('AC-save-19: getLimits falls back to the defaults if the global cannot be read', async () => {
    const payload = {
      findGlobal: vi.fn().mockRejectedValue(new Error('boom')),
    } as unknown as Payload
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    await expect(getLimits(payload)).resolves.toEqual(DEFAULT_LIMITS)
    expect(warn).toHaveBeenCalledWith(expect.stringMatching(/^\[limits\] fallback=defaults/))
    warn.mockRestore()
  })
})
