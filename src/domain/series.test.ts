import { describe, expect, it } from 'vitest'
import {
  applyMaxVisible,
  assertCanPublishSeries,
  reconcileItems,
  visibleWorksOfSeries,
} from './series'
import { DomainError } from './errors'
import type { ContentStatus, ShelfItem, WorkRef } from './types'

const w = (id: number, status: ContentStatus = 'published'): WorkRef => ({ id, area: 1, status })
const item = (work: number, scale = 1, offsetX = 0, offsetY = 0): ShelfItem => ({
  work,
  scale,
  offsetX,
  offsetY,
})

describe('series', () => {
  it('AC-dom-44 R-12: archived and draft works are hidden but keep membership', () => {
    const series = { id: 1, status: 'published' as const, works: [3, 1, 2, 4] }
    const works = [w(1), w(2, 'archived'), w(3), w(4, 'draft')]
    expect(visibleWorksOfSeries(series, works)).toEqual([3, 1])
    expect(series.works).toEqual([3, 1, 2, 4])
  })

  it('R-17: works of disabled areas stay visible inside a series; missing ids are skipped', () => {
    const series = { id: 1, status: 'published' as const, works: [2, 99, 1] }
    // WorkRef no lleva el estado del área: no influye
    expect(visibleWorksOfSeries(series, [w(1), w(2)])).toEqual([2, 1])
  })

  it('AC-dom-13 A-11 D-14: reconcileItems keeps the shelf order and settings, appends new members, drops absent', () => {
    const items = [item(5, 2, 10, -3), item(1, 0.5, 1, 1), item(7, 3, 0, 0)]
    // 5 y 1 conservan el orden del estante; 2 (nueva) va al final; 7 (ya no es miembro) sale
    expect(reconcileItems([1, 2, 5], items)).toEqual([
      item(5, 2, 10, -3),
      item(1, 0.5, 1, 1),
      item(2, 1, 0, 0),
    ])
  })

  it('AC-dom-13 D-14: several new members are appended in the order received (the series order)', () => {
    expect(reconcileItems([9, 3, 4, 8], [item(4), item(3)])).toEqual([
      item(4),
      item(3),
      item(9),
      item(8),
    ])
  })

  it('AC-dom-13: a repeated item keeps only its first appearance', () => {
    expect(reconcileItems([1, 2], [item(2, 2), item(1), item(2, 3)])).toEqual([item(2, 2), item(1)])
  })

  it('A-11: reconcileItems with no items creates defaults in series order', () => {
    expect(reconcileItems([4, 3], [])).toEqual([item(4), item(3)])
  })

  it('AC-dom-14 D-14: applyMaxVisible shows first N and reports total', () => {
    const items = [item(1), item(2), item(3)]
    expect(applyMaxVisible(items, 2)).toEqual({
      shown: [item(1), item(2)],
      total: 3,
      hasMore: true,
    })
    expect(applyMaxVisible(items, 3)).toEqual({ shown: items, total: 3, hasMore: false })
    expect(applyMaxVisible(items, 10)).toEqual({ shown: items, total: 3, hasMore: false })
  })

  it('D-14: null, undefined, zero or negative maxVisible means no limit', () => {
    const items = [item(1), item(2)]
    for (const max of [null, undefined, 0, -1]) {
      expect(applyMaxVisible(items, max)).toEqual({ shown: items, total: 2, hasMore: false })
    }
  })

  it('D-14: fractional maxVisible is floored', () => {
    expect(applyMaxVisible([item(1), item(2)], 1.9).shown).toEqual([item(1)])
  })

  it('AC-dom-15: publishing a series without works is rejected', () => {
    expect(() => assertCanPublishSeries({ works: [] })).toThrowError(DomainError)
    try {
      assertCanPublishSeries({ works: [] })
    } catch (e) {
      expect((e as DomainError).code).toBe('SERIES_PUBLISH_EMPTY')
    }
    expect(() => assertCanPublishSeries({ works: [1] })).not.toThrow()
  })
})
