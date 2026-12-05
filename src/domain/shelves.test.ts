import { describe, expect, it } from 'vitest'
import { DomainError } from './errors'
import {
  validateShelf,
  validateShelfArea,
  validateShelfContent,
  validateUniqueness,
} from './shelves'
import type { ShelfRef, WorkRef } from './types'

const g = (x: number, y = 0) => ({ x, y, w: 2, h: 2 })
const workShelf = (o: Partial<ShelfRef> = {}): ShelfRef => ({
  area: 1,
  kind: 'work',
  work: 10,
  grid: g(0),
  ...o,
})
const seriesShelf = (o: Partial<ShelfRef> = {}): ShelfRef => ({
  area: 1,
  kind: 'series',
  series: 5,
  grid: g(0),
  ...o,
})
const work: WorkRef = { id: 10, area: 1, status: 'published' }

function codeOf(fn: () => void) {
  try {
    fn()
  } catch (e) {
    return e instanceof DomainError ? e.code : 'other'
  }
  return null
}

describe('validateShelfContent', () => {
  it('AC-dom-01: R-02 rejects kind=work without work', () => {
    expect(codeOf(() => validateShelfContent(workShelf({ work: null })))).toBe('R-02_VIOLATION')
    expect(codeOf(() => validateShelfContent(workShelf({ work: undefined })))).toBe(
      'R-02_VIOLATION',
    )
  })
  it('AC-dom-01: R-02 rejects kind=work with series', () => {
    expect(codeOf(() => validateShelfContent(workShelf({ series: 5 })))).toBe('R-02_VIOLATION')
  })
  it('AC-dom-04: R-05 rejects kind=series without series or with work', () => {
    expect(codeOf(() => validateShelfContent(seriesShelf({ series: null })))).toBe('R-05_VIOLATION')
    expect(codeOf(() => validateShelfContent(seriesShelf({ work: 10 })))).toBe('R-05_VIOLATION')
  })
  it('AC-dom-04: accepts coherent shelves', () => {
    expect(() => validateShelfContent(workShelf())).not.toThrow()
    expect(() => validateShelfContent(seriesShelf({ work: null }))).not.toThrow()
  })
})

describe('validateShelfArea', () => {
  it('AC-dom-02: R-03 rejects work shelf in foreign area', () => {
    expect(codeOf(() => validateShelfArea(workShelf({ area: 2 }), work))).toBe('R-03_VIOLATION')
  })
  it('AC-dom-02: R-03 rejects a work shelf whose work was not found', () => {
    expect(codeOf(() => validateShelfArea(workShelf(), null))).toBe('R-03_VIOLATION')
  })
  it('AC-dom-02: accepts same area; series shelves in any area', () => {
    expect(() => validateShelfArea(workShelf(), work)).not.toThrow()
    expect(() => validateShelfArea(seriesShelf({ area: 7 }), null)).not.toThrow()
  })
})

describe('validateUniqueness', () => {
  it('AC-dom-03: R-04 rejects a second shelf for the same work', () => {
    expect(codeOf(() => validateUniqueness(workShelf(), [workShelf({ id: 1 })]))).toBe(
      'R-04_VIOLATION',
    )
  })
  it('AC-dom-03: R-04 ignores itself', () => {
    expect(() => validateUniqueness(workShelf({ id: 1 }), [workShelf({ id: 1 })])).not.toThrow()
  })
  it('AC-dom-05: R-06 rejects same series in same area', () => {
    expect(codeOf(() => validateUniqueness(seriesShelf(), [seriesShelf({ id: 2 })]))).toBe(
      'R-06_VIOLATION',
    )
  })
  it('AC-dom-05: R-06 accepts same series in another area, and ignores itself', () => {
    expect(() => validateUniqueness(seriesShelf(), [seriesShelf({ id: 2, area: 2 })])).not.toThrow()
    expect(() => validateUniqueness(seriesShelf({ id: 2 }), [seriesShelf({ id: 2 })])).not.toThrow()
  })
  it('AC-dom-05: unrelated shelves do not conflict', () => {
    expect(() =>
      validateUniqueness(seriesShelf(), [workShelf({ id: 1 }), seriesShelf({ id: 3, series: 6 })]),
    ).not.toThrow()
    expect(() => validateUniqueness(workShelf(), [seriesShelf({ id: 1 })])).not.toThrow()
  })
})

describe('validateShelf', () => {
  it('AC-dom-07: rejects out-of-bounds grid', () => {
    expect(
      codeOf(() =>
        validateShelf({
          shelf: workShelf({ grid: { x: 23, y: 0, w: 3, h: 1 } }),
          work,
          existing: [],
        }),
      ),
    ).toBe('GRID_OUT_OF_BOUNDS')
  })
  it('AC-dom-08: rejects overlap in the same area, accepts it in another area', () => {
    const existing = [workShelf({ id: 1, work: 11 })]
    expect(codeOf(() => validateShelf({ shelf: workShelf(), work, existing }))).toBe('GRID_OVERLAP')
    const other = [workShelf({ id: 1, work: 11, area: 2 })]
    expect(() => validateShelf({ shelf: workShelf(), work, existing: other })).not.toThrow()
  })
  it('AC-dom-08: checkOverlap=false skips the overlap check', () => {
    const existing = [workShelf({ id: 1, work: 11 })]
    expect(() =>
      validateShelf({ shelf: workShelf(), work, existing, checkOverlap: false }),
    ).not.toThrow()
  })
  it('AC-dom-09: A-31 the shelf and its text must not cover another shelf or its text', () => {
    // el estante existente (0,0 2x2) tiene su texto abajo (filas 2-3)
    const existing = [workShelf({ id: 1, work: 11, label: 'Obra 11', text: { anchor: 'below' } })]
    expect(
      codeOf(() => validateShelf({ shelf: workShelf({ grid: g(0, 3) }), work, existing })),
    ).toBe('GRID_OVERLAP')
    // el texto del nuevo (abajo) pisaría al estante de la derecha
    const right = [workShelf({ id: 1, work: 11, grid: g(0, 2) })]
    expect(
      codeOf(() =>
        validateShelf({ shelf: workShelf({ text: { anchor: 'below' } }), work, existing: right }),
      ),
    ).toBe('GRID_OVERLAP')
    // sin cartela dibujada (text null) el mismo lugar es válido
    expect(() =>
      validateShelf({ shelf: workShelf({ text: null }), work, existing: right }),
    ).not.toThrow()
  })
  it('AC-dom-08: a shelf does not overlap with itself', () => {
    const existing = [workShelf({ id: 1 })]
    expect(() => validateShelf({ shelf: workShelf({ id: 1 }), work, existing })).not.toThrow()
  })
  it('R-02: composes content, area and uniqueness checks', () => {
    expect(
      codeOf(() => validateShelf({ shelf: workShelf({ work: null }), work: null, existing: [] })),
    ).toBe('R-02_VIOLATION')
    expect(codeOf(() => validateShelf({ shelf: workShelf({ area: 2 }), work, existing: [] }))).toBe(
      'R-03_VIOLATION',
    )
    expect(
      codeOf(() =>
        validateShelf({ shelf: workShelf(), work, existing: [workShelf({ id: 4, grid: g(10) })] }),
      ),
    ).toBe('R-04_VIOLATION')
  })
})

describe('validateUniqueness details', () => {
  it('AC-dom-03: conflicting shelves without id report null', () => {
    const detail = (fn: () => void) => {
      try {
        fn()
      } catch (e) {
        return (e as DomainError).details.shelfId
      }
    }
    expect(detail(() => validateUniqueness(workShelf(), [workShelf()]))).toBeNull()
    expect(detail(() => validateUniqueness(seriesShelf(), [seriesShelf()]))).toBeNull()
  })
})
