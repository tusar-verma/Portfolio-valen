import { describe, expect, it } from 'vitest'

import { decideTier, initialTier, median, medianFps, tierFromParam, TIERS } from './quality'

describe('quality tiers', () => {
  it('AC-mv-18: with medians of 60, 40 and 20 fps it stays, drops a tier and (in low) suggests the plan', () => {
    expect(decideTier('medium', 60)).toEqual({ tier: 'medium', suggestPlan: false })
    expect(decideTier('high', 40)).toEqual({ tier: 'medium', suggestPlan: false })
    expect(decideTier('medium', 40)).toEqual({ tier: 'low', suggestPlan: false })
    expect(decideTier('low', 40)).toEqual({ tier: 'low', suggestPlan: false })
    expect(decideTier('low', 20)).toEqual({ tier: 'low', suggestPlan: true })
  })

  it('AC-mv-18: never goes up by itself', () => {
    for (const fps of [30, 60, 120]) {
      expect(decideTier('low', fps).tier).toBe('low')
      expect(decideTier('medium', fps).tier).not.toBe('high')
    }
    expect(decideTier('medium', Number.NaN).tier).toBe('medium')
  })

  it('starts high on computers and medium elsewhere', () => {
    expect(initialTier({ finePointer: true, touch: false })).toBe('high')
    expect(initialTier({ finePointer: true, touch: true })).toBe('medium')
    expect(initialTier({ finePointer: false, touch: true })).toBe('medium')
  })

  it('?nivel= fixes the tier', () => {
    expect(tierFromParam('bajo')).toBe('low')
    expect(tierFromParam('medio')).toBe('medium')
    expect(tierFromParam('alto')).toBe('high')
    expect(tierFromParam(null)).toBeNull()
    expect(tierFromParam('x')).toBeNull()
  })

  it('median and fps from frame times', () => {
    expect(median([3, 1, 2])).toBe(2)
    expect(median([4, 1, 2, 3])).toBe(2.5)
    expect(median([])).toBeNaN()
    expect(medianFps([16, 17, 15])).toBeCloseTo(62.5)
  })

  it('the table of the spec', () => {
    expect(TIERS.high).toEqual({
      pixelRatio: 2,
      textureSize: 1024,
      anisotropy: 4,
      fogEnd: 9000,
      antialias: true,
    })
    expect(TIERS.low.textureSize).toBe(256)
  })
})
