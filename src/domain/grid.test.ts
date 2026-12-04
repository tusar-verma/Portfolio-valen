import { describe, expect, it } from 'vitest'
import {
  GRID_COLUMNS,
  assertLayoutValid,
  assertNoOverlap,
  assertWithinBounds,
  findFreeSpot,
  overlaps,
  readingOrder,
} from './grid'
import { DomainError } from './errors'

const r = (x: number, y: number, w: number, h: number) => ({ x, y, w, h })

function codeOf(fn: () => void) {
  try {
    fn()
  } catch (e) {
    return e instanceof DomainError ? e.code : 'other'
  }
  return null
}

describe('grid', () => {
  it('A-31: the grid has 24 columns', () => {
    expect(GRID_COLUMNS).toBe(24)
  })

  describe('assertWithinBounds', () => {
    it('AC-dom-07: accepts rects inside the grid, including the right edge', () => {
      expect(() => assertWithinBounds(r(0, 0, 24, 1))).not.toThrow()
      expect(() => assertWithinBounds(r(20, 5, 4, 3))).not.toThrow()
    })
    it.each([
      ['negative x', r(-1, 0, 2, 1)],
      ['negative y', r(0, -1, 2, 1)],
      ['w < 1', r(0, 0, 0, 1)],
      ['h < 1', r(0, 0, 1, 0)],
      ['overflow right', r(23, 0, 2, 1)],
      ['non-integer x', r(0.5, 0, 1, 1)],
      ['non-integer h', r(0, 0, 1, 1.5)],
      ['NaN', r(Number.NaN, 0, 1, 1)],
    ])('AC-dom-07: rejects %s with GRID_OUT_OF_BOUNDS', (_n, rect) => {
      expect(codeOf(() => assertWithinBounds(rect))).toBe('GRID_OUT_OF_BOUNDS')
    })
  })

  describe('overlaps / assertNoOverlap', () => {
    it('AC-dom-08: detects overlap and treats touching edges as free', () => {
      expect(overlaps(r(0, 0, 4, 4), r(3, 3, 4, 4))).toBe(true)
      expect(overlaps(r(0, 0, 4, 4), r(4, 0, 4, 4))).toBe(false)
      expect(overlaps(r(0, 0, 4, 4), r(0, 4, 4, 4))).toBe(false)
    })
    it('AC-dom-08: rejects overlap with the id of the conflicting shelf', () => {
      try {
        assertNoOverlap(r(0, 0, 4, 4), [{ id: 9, grid: r(2, 2, 4, 4) }])
        expect.unreachable()
      } catch (e) {
        expect((e as DomainError).code).toBe('GRID_OVERLAP')
        expect((e as DomainError).details).toMatchObject({ conflictId: 9 })
      }
    })
    it('AC-dom-08: ignores itself by id and accepts free space', () => {
      const others = [{ id: 1, grid: r(0, 0, 4, 4) }, { grid: r(10, 0, 2, 2) }]
      expect(() => assertNoOverlap(r(0, 0, 4, 4), others, 1)).not.toThrow()
      expect(() => assertNoOverlap(r(4, 0, 4, 4), others)).not.toThrow()
    })
    it('AC-dom-08: conflict without id reports null', () => {
      try {
        assertNoOverlap(r(0, 0, 2, 2), [{ grid: r(0, 0, 2, 2) }])
        expect.unreachable()
      } catch (e) {
        expect((e as DomainError).details).toMatchObject({ conflictId: null })
      }
    })
  })

  describe('readingOrder', () => {
    it('AC-dom-63: sorts by y then x, stable, without mutating', () => {
      const items = [
        { n: 'a', grid: r(5, 1, 1, 1) },
        { n: 'b', grid: r(0, 1, 1, 1) },
        { n: 'c', grid: r(9, 0, 1, 1) },
        { n: 'd', grid: r(0, 1, 2, 2) },
      ]
      const copy = [...items]
      expect(readingOrder(items).map((i) => i.n)).toEqual(['c', 'b', 'd', 'a'])
      expect(items).toEqual(copy)
    })
  })

  describe('findFreeSpot', () => {
    it('AC-dom-64: empty grid returns the origin', () => {
      expect(findFreeSpot([], { w: 4, h: 3 })).toEqual(r(0, 0, 4, 3))
    })
    it('AC-dom-64: scans left to right, then down', () => {
      expect(findFreeSpot([r(0, 0, 4, 2)], { w: 4, h: 2 })).toEqual(r(4, 0, 4, 2))
      const full = [r(0, 0, 24, 2)]
      expect(findFreeSpot(full, { w: 4, h: 2 })).toEqual(r(0, 2, 4, 2))
    })
    it('AC-dom-64: finds a hole between shelves', () => {
      const occ = [r(0, 0, 10, 2), r(14, 0, 10, 2), r(0, 2, 24, 2)]
      expect(findFreeSpot(occ, { w: 4, h: 2 })).toEqual(r(10, 0, 4, 2))
    })
    it('AC-dom-64: grows downward when nothing fits', () => {
      const occ = [r(0, 0, 24, 3), r(0, 3, 24, 2)]
      expect(findFreeSpot(occ, { w: 24, h: 5 })).toEqual(r(0, 5, 24, 5))
    })
    it('A-30: size wider than the grid throws GRID_OUT_OF_BOUNDS', () => {
      expect(codeOf(() => findFreeSpot([], { w: 25, h: 1 }))).toBe('GRID_OUT_OF_BOUNDS')
      expect(codeOf(() => findFreeSpot([], { w: 0, h: 1 }))).toBe('GRID_OUT_OF_BOUNDS')
    })
  })

  describe('assertLayoutValid', () => {
    it('A-31: accepts a valid layout', () => {
      expect(() =>
        assertLayoutValid([
          { id: 1, grid: r(0, 0, 4, 4) },
          { id: 2, grid: r(4, 0, 4, 4) },
        ]),
      ).not.toThrow()
    })
    it('A-31: rejects out of bounds and overlap', () => {
      expect(codeOf(() => assertLayoutValid([{ id: 1, grid: r(23, 0, 4, 4) }]))).toBe(
        'GRID_OUT_OF_BOUNDS',
      )
      expect(
        codeOf(() =>
          assertLayoutValid([
            { id: 1, grid: r(0, 0, 4, 4) },
            { id: 2, grid: r(2, 2, 4, 4) },
          ]),
        ),
      ).toBe('GRID_OVERLAP')
    })
  })
})
