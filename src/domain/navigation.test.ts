import { describe, expect, it } from 'vitest'
import { neighborsFromSeries, seriesNeighbors } from './navigation'
import type { SeriesRef, WorkRef } from './types'

describe('navigation', () => {
  it('AC-dom-61 D-12: prev and next within the series order', () => {
    expect(seriesNeighbors({ seriesWorks: [1, 2, 3], current: 2 })).toEqual({ prev: 1, next: 3 })
  })

  it('D-12: no wraparound at the ends', () => {
    expect(seriesNeighbors({ seriesWorks: [1, 2, 3], current: 1 })).toEqual({ prev: null, next: 2 })
    expect(seriesNeighbors({ seriesWorks: [1, 2, 3], current: 3 })).toEqual({ prev: 2, next: null })
  })

  it('D-12: current not in the list gives no arrows', () => {
    expect(seriesNeighbors({ seriesWorks: [1, 2], current: 9 })).toEqual({ prev: null, next: null })
  })

  const works: WorkRef[] = [
    { id: 1, area: 1, status: 'published' },
    { id: 2, area: 1, status: 'archived' },
    { id: 3, area: 1, status: 'published' },
  ]

  it('AC-dom-61 D-12: neighborsFromSeries skips non-visible works', () => {
    const series: SeriesRef = { id: 1, status: 'published', works: [1, 2, 3] }
    expect(neighborsFromSeries(series, works, 1)).toEqual({ prev: null, next: 3 })
  })

  it('D-12: no series or non-visible series gives no arrows', () => {
    expect(neighborsFromSeries(null, works, 1)).toEqual({ prev: null, next: null })
    const draft: SeriesRef = { id: 1, status: 'draft', works: [1, 3] }
    expect(neighborsFromSeries(draft, works, 1)).toEqual({ prev: null, next: null })
  })
})
