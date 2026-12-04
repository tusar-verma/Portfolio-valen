import { describe, expect, it } from 'vitest'
import { isDomainError } from './errors'
import {
  assertMediaRemovable,
  assertVisualObjectRemovable,
  orphanedMedia,
  type Usage,
} from './usage'

const usage: Usage = { kind: 'area', id: 1, label: 'Pintura', field: 'door' }

function catchError(fn: () => void) {
  try {
    fn()
  } catch (e) {
    if (isDomainError(e)) return e
    throw e
  }
  return null
}

describe('assertVisualObjectRemovable', () => {
  it('R-18: allows removal when unused', () => {
    expect(() => assertVisualObjectRemovable(5, [])).not.toThrow()
  })
  it('R-18: rejects and lists usages', () => {
    const err = catchError(() => assertVisualObjectRemovable(5, [usage]))
    expect(err?.code).toBe('R-18_VIOLATION')
    expect(err?.details).toEqual({ visualObjectId: 5, usages: [usage] })
    expect(err?.message).toContain('Pintura')
  })
})

describe('assertMediaRemovable', () => {
  it('MEDIA_IN_USE: allows removal when unused', () => {
    expect(() => assertMediaRemovable(9, [])).not.toThrow()
  })
  it('MEDIA_IN_USE: rejects and lists usages', () => {
    const err = catchError(() => assertMediaRemovable(9, [usage]))
    expect(err?.code).toBe('MEDIA_IN_USE')
    expect(err?.details).toEqual({ mediaId: 9, usages: [usage] })
  })
  it('MEDIA_IN_USE: usage without id is described by label', () => {
    const err = catchError(() =>
      assertMediaRemovable(9, [{ kind: 'global', label: 'Fondo', field: 'background' }]),
    )
    expect(err?.message).toContain('Fondo')
  })
})

describe('orphanedMedia', () => {
  it('R-13: keeps media used by another work', () => {
    expect(orphanedMedia({ candidates: [1, 2, 3], usedElsewhere: new Set([2]) })).toEqual([1, 3])
  })
  it('R-13: accepts an array and dedupes candidates', () => {
    expect(orphanedMedia({ candidates: [1, 1, 2], usedElsewhere: [2] })).toEqual([1])
  })
})
