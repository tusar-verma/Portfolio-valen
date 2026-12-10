import { describe, expect, it } from 'vitest'

import { editShelf } from '../lib/test-fixtures'
import {
  firstFree,
  fitGrid,
  fitsAt,
  ghostAt,
  occupiedOf,
  parsePlaceParam,
  visibleRow,
  withoutPlaceParam,
} from './geometry'

const withText = {
  mode: 'auto' as const,
  hasContent: true,
  custom: null,
  anchor: 'below' as const,
  span: null,
  freeGrid: null,
}

describe('content flows geometry (A-30, A-31, D-18)', () => {
  it('AC-dom-09: occupiedOf counts the shelves and only the drawn cartelas', () => {
    const cells = occupiedOf([
      editShelf(1, { x: 0, y: 0, w: 6, h: 4 }),
      editShelf(2, { x: 10, y: 0, w: 6, h: 4 }, { text: withText }),
    ])
    expect(cells).toEqual([
      { x: 0, y: 0, w: 6, h: 4 },
      { x: 10, y: 0, w: 6, h: 4 },
      { x: 10, y: 4, w: 6, h: 2 },
    ])
  })

  it('AC-flow-26: the ghost is centered on the pointer cell, snapped and kept inside the 24 columns', () => {
    expect(ghostAt({ col: 10, row: 10 }, { w: 6, h: 4 }, [])).toEqual({
      grid: { x: 7, y: 8, w: 6, h: 4 },
      valid: true,
    })
    expect(ghostAt({ col: 23, row: 0 }, { w: 6, h: 4 }, []).grid).toEqual({
      x: 18,
      y: 0,
      w: 6,
      h: 4,
    })
    expect(ghostAt({ col: 0, row: 1 }, { w: 6, h: 4 }, []).grid).toEqual({ x: 0, y: 0, w: 6, h: 4 })
  })

  it('AC-flow-26: the ghost is invalid over a shelf or under it on its own cartela rows', () => {
    const occupied = [{ x: 0, y: 0, w: 6, h: 4 }]
    expect(ghostAt({ col: 3, row: 2 }, { w: 6, h: 4 }, occupied).valid).toBe(false)
    // su cartela (2 filas debajo) pisaría el estante de abajo
    expect(fitsAt({ x: 0, y: 5, w: 6, h: 4 }, [{ x: 0, y: 10, w: 6, h: 4 }])).toBe(false)
    expect(fitsAt({ x: 0, y: 4, w: 6, h: 4 }, [{ x: 0, y: 10, w: 6, h: 4 }])).toBe(true)
    expect(fitsAt({ x: 20, y: 0, w: 6, h: 4 }, [])).toBe(false)
  })

  it('A-30: fitGrid keeps the spot if it fits, else the first free spot from that row', () => {
    const occupied = [{ x: 10, y: 0, w: 6, h: 4 }]
    expect(fitGrid({ x: 0, y: 0 }, { w: 6, h: 4 }, occupied)).toEqual({ x: 0, y: 0, w: 6, h: 4 })
    // una serie (12 × 4) pedida en x=4 pisa el estante de x=10 → primer lugar libre desde y=0
    expect(fitGrid({ x: 4, y: 0 }, { w: 12, h: 4 }, occupied)).toEqual({ x: 0, y: 4, w: 12, h: 4 })
    // corrida a la izquierda para no salirse
    expect(fitGrid({ x: 20, y: 10 }, { w: 6, h: 4 }, occupied)).toEqual({
      x: 18,
      y: 10,
      w: 6,
      h: 4,
    })
    expect(firstFree(occupied, { w: 30, h: 4 }, 2)).toEqual({ x: 0, y: 4, w: 24, h: 4 })
  })

  it('A-30: visibleRow is the first grid row fully below the bar', () => {
    expect(visibleRow(100, 48, 40)).toBe(0)
    expect(visibleRow(-400, 48, 40)).toBe(12)
    expect(visibleRow(0, 0, 0)).toBe(0)
  })

  it('P4.T5 entry: parses ?ubicar=obra:{id}[&restaurar=1] / ?archivar=obra:{id} and strips them from the URL', () => {
    expect(parsePlaceParam('?ubicar=obra:12')).toEqual({
      action: 'place',
      workId: 12,
      restore: false,
    })
    expect(parsePlaceParam('?ubicar=obra:12&restaurar=1')).toEqual({
      action: 'place',
      workId: 12,
      restore: true,
    })
    expect(parsePlaceParam('?archivar=obra:7')).toEqual({
      action: 'archive',
      workId: 7,
      restore: false,
    })
    expect(
      withoutPlaceParam({ pathname: '/area/pintura', search: '?archivar=obra:7', hash: '' }),
    ).toBe('/area/pintura')
    expect(parsePlaceParam('?ubicar=serie:3')).toBeNull()
    expect(parsePlaceParam('?ubicar=obra:0')).toBeNull()
    expect(parsePlaceParam('')).toBeNull()
    expect(
      withoutPlaceParam({
        pathname: '/area/pintura',
        search: '?ubicar=obra:12&restaurar=1&x=2',
        hash: '#a',
      }),
    ).toBe('/area/pintura?x=2#a')
    expect(
      withoutPlaceParam({ pathname: '/area/pintura', search: '?ubicar=obra:1', hash: '' }),
    ).toBe('/area/pintura')
  })
})
