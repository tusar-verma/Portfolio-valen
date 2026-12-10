import { describe, expect, it } from 'vitest'
import {
  GRID_COLUMNS,
  assertLayoutValid,
  assertNoOverlap,
  assertWithinBounds,
  findFreeSpot,
  occupiedCells,
  occupiedRects,
  overlaps,
  readingOrder,
  textRect,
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
    it('AC-flow-19 A-30: fromY starts the scan at the visible row (rows above are skipped)', () => {
      const occ = [r(0, 10, 24, 4)]
      // arriba hay lugar, pero la fila visible es la 8: el primer hueco desde ahí está debajo
      expect(findFreeSpot(occ, { w: 6, h: 4 }, 8)).toEqual(r(0, 14, 6, 4))
      expect(findFreeSpot(occ, { w: 6, h: 4 }, 2)).toEqual(r(0, 2, 6, 4))
    })
    it('AC-flow-19: fromY below everything returns that row; without fromY it behaves as AC-dom-64', () => {
      expect(findFreeSpot([r(0, 0, 24, 2)], { w: 6, h: 4 }, 30)).toEqual(r(0, 30, 6, 4))
      expect(findFreeSpot([r(0, 0, 4, 2)], { w: 4, h: 2 })).toEqual(
        findFreeSpot([r(0, 0, 4, 2)], { w: 4, h: 2 }, 0),
      )
    })
    it('AC-flow-19 A-31: captions count (occupiedCells) and so does the new shelf caption', () => {
      const placed = [{ grid: r(0, 0, 6, 4), text: { anchor: 'below' as const } }]
      // la cartela de abajo ocupa (0,4)-(6,6): un estante de 6x2 no entra en la fila 4
      expect(occupiedCells(placed)).toEqual([r(0, 0, 6, 4), r(0, 4, 6, 2)])
      expect(findFreeSpot(occupiedCells(placed), { w: 24, h: 2 }, 4)).toEqual(r(0, 6, 24, 2))
      // con su propia cartela abajo, el estante nuevo necesita 2 filas más libres
      const wall = [r(0, 5, 24, 1)]
      expect(findFreeSpot(wall, { w: 6, h: 4 })).toEqual(r(0, 0, 6, 4))
      expect(findFreeSpot(wall, { w: 6, h: 4 }, 0, { anchor: 'below' })).toEqual(r(0, 6, 6, 4))
    })
    it('AC-flow-19: a negative or fractional fromY is clamped to a whole row ≥ 0', () => {
      expect(findFreeSpot([], { w: 2, h: 2 }, -3)).toEqual(r(0, 0, 2, 2))
      expect(findFreeSpot([], { w: 2, h: 2 }, 2.7)).toEqual(r(0, 2, 2, 2))
      expect(findFreeSpot([], { w: 2, h: 2 }, Number.NaN)).toEqual(r(0, 0, 2, 2))
      // un estante sin cartela solo aporta su grilla
      expect(occupiedCells([{ grid: r(1, 1, 2, 2), text: null }])).toEqual([r(1, 1, 2, 2)])
    })
  })

  describe('A-31: el texto del estante también ocupa lugar (AC-dom-09)', () => {
    const msgOf = (fn: () => void) => {
      try {
        fn()
      } catch (e) {
        return (e as DomainError).message
      }
      return null
    }
    it('AC-dom-09: occupiedRects = grilla + textRect; sin texto, solo la grilla', () => {
      expect(occupiedRects(r(2, 0, 4, 2))).toEqual({ shelf: r(2, 0, 4, 2), text: null })
      expect(occupiedRects(r(2, 0, 4, 2), null).text).toBeNull()
      // sin anchor, la cartela va abajo
      expect(occupiedRects(r(2, 0, 4, 2), {}).text).toEqual(r(2, 2, 4, 2))
      expect(occupiedRects(r(2, 0, 4, 2), { anchor: 'right' }).text).toEqual(r(6, 0, 5, 2))
      expect(
        occupiedRects(r(2, 0, 4, 2), { anchor: 'free', freeGrid: r(10, 5, 3, 1) }).text,
      ).toEqual(r(10, 5, 3, 1))
    })
    it('AC-dom-09: un estante que pisa el texto de otro se rechaza, nombrándolo', () => {
      // el estante 1 (0,0 4x2) tiene el texto abajo: filas 2 y 3
      const others = [
        { id: 1, grid: r(0, 0, 4, 2), text: { anchor: 'below' as const }, label: 'Obra X' },
      ]
      expect(msgOf(() => assertNoOverlap(r(0, 3, 4, 2), others))).toBe(
        'El estante pisa el texto del estante «Obra X».',
      )
      // justo debajo del texto sí entra
      expect(() => assertNoOverlap(r(0, 4, 4, 2), others)).not.toThrow()
    })
    it('AC-dom-09: el texto propio no puede pisar a otro estante', () => {
      const others = [{ id: 1, grid: r(0, 2, 4, 2), label: 'Obra X' }]
      expect(
        msgOf(() => assertNoOverlap(r(0, 0, 4, 2), others, undefined, { anchor: 'below' })),
      ).toBe('El texto de este estante pisa al estante «Obra X».')
      // sin texto propio (no se dibuja), el mismo lugar es válido
      expect(() => assertNoOverlap(r(0, 0, 4, 2), others)).not.toThrow()
    })
    it('AC-dom-09: texto contra texto, y los de anclaje libre cuentan', () => {
      const others = [
        {
          id: 1,
          grid: r(0, 10, 2, 2),
          text: { anchor: 'free' as const, freeGrid: r(10, 0, 4, 2) },
        },
      ]
      expect(
        msgOf(() =>
          assertNoOverlap(r(12, 4, 2, 2), others, undefined, { anchor: 'left', span: 4 }),
        ),
      ).toBeNull()
      expect(
        msgOf(() =>
          assertNoOverlap(r(14, 0, 2, 2), others, undefined, { anchor: 'left', span: 3 }),
        ),
      ).toBe('El texto de este estante pisa el texto del estante «#1».')
    })
    it('AC-dom-09: sin id ni título el mensaje igual nombra algo', () => {
      expect(
        msgOf(() =>
          assertNoOverlap(r(0, 0, 2, 2), [{ grid: r(0, 2, 2, 2) }], undefined, { anchor: 'below' }),
        ),
      ).toBe('El texto de este estante pisa al estante «sin nombre».')
    })
    it('AC-dom-09: la cartela pegada al borde se recorta a las 24 columnas y no choca de más', () => {
      // un estante en x=20 con texto a la derecha: solo quedan 0 columnas → cae abajo, sigue dentro
      const t = occupiedRects(r(20, 0, 4, 2), { anchor: 'right', span: 9 }).text!
      expect(t.x + t.w).toBeLessThanOrEqual(GRID_COLUMNS)
    })
    it('AC-dom-09: assertLayoutValid también mira los textos', () => {
      expect(
        codeOf(() =>
          assertLayoutValid([
            { id: 1, grid: r(0, 0, 4, 2), text: { anchor: 'below' } },
            { id: 2, grid: r(0, 3, 4, 2) },
          ]),
        ),
      ).toBe('GRID_OVERLAP')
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

describe('textRect', () => {
  const inside = (t: { x: number; y: number; w: number; h: number }) =>
    t.x >= 0 && t.y >= 0 && t.w >= 1 && t.h >= 1 && t.x + t.w <= GRID_COLUMNS

  it('AC-pub-10: right goes next to the shelf, same rows, default span', () => {
    expect(textRect(r(2, 3, 8, 5), 'right', null)).toEqual(r(10, 3, 5, 5))
  })
  it('AC-pub-10: left ends where the shelf starts', () => {
    expect(textRect(r(10, 3, 8, 5), 'left', 4)).toEqual(r(6, 3, 4, 5))
  })
  it('AC-pub-10: below sits under the shelf and defaults to its width', () => {
    expect(textRect(r(4, 2, 8, 3), 'below', null)).toEqual(r(4, 5, 8, 2))
    expect(textRect(r(4, 2, 8, 3), 'below', 5)).toEqual(r(4, 5, 5, 2))
  })
  it('AC-pub-10: a span larger than the free room is clamped to the 24 columns', () => {
    expect(textRect(r(20, 0, 4, 2), 'below', 10)).toEqual(r(20, 2, 4, 2))
    expect(textRect(r(2, 0, 6, 2), 'left', 9)).toEqual(r(0, 0, 2, 2))
    expect(textRect(r(0, 0, 20, 2), 'right', 9)).toEqual(r(20, 0, 4, 2))
  })
  it('AC-pub-10: with no room on the side, falls back to below', () => {
    expect(textRect(r(0, 1, 6, 3), 'left', 4)).toEqual(r(0, 4, 6, 2))
    expect(textRect(r(18, 1, 6, 3), 'right', 4)).toEqual(r(18, 4, 6, 2))
  })
  it('AC-pub-10: free uses the given cell, filling the gaps and clamping to the grid', () => {
    const shelf = r(0, 6, 6, 4)
    expect(textRect(shelf, 'free', null, { x: 8, y: 1, w: 5, h: 3 })).toEqual(r(8, 1, 5, 3))
    expect(textRect(shelf, 'free', null, null)).toEqual(r(0, 6, 6, 2))
    expect(textRect(shelf, 'free', null, { x: 22, w: 9 })).toEqual(r(22, 6, 2, 2))
  })
  it('AC-pub-10: every anchor keeps the plaque inside the grid', () => {
    for (const anchor of ['left', 'right', 'below', 'free'] as const) {
      for (const x of [0, 5, 18, 23]) {
        const shelf = r(x, 0, Math.min(6, GRID_COLUMNS - x), 3)
        expect(inside(textRect(shelf, anchor, 7, { x: 23, y: 0, w: 99, h: 0 }))).toBe(true)
      }
    }
  })
})
