import { describe, expect, it } from 'vitest'

import { editShelf } from '../lib/test-fixtures'
import { text, workShelf } from '@/components/museum/lib/test-fixtures'
import {
  ROWS_BELOW,
  cellBox,
  drawnTextRect,
  gridRows,
  parseKey,
  rectOf,
  rowHeightFor,
  sameRect,
  shelfKey,
  textKey,
  toGridLayout,
  type PlacedShelf,
} from './layout'

const placed = (
  id: number,
  grid: { x: number; y: number; w: number; h: number },
  t: Parameters<typeof text>[0] | null = null,
): PlacedShelf => ({
  shelf: editShelf(id, grid),
  view: workShelf(id, grid, { text: t ? text(t) : null }),
})

describe('GridEditor layout', () => {
  it('AC-edit-20: one react-grid-layout item per shelf; only the selected one is resizable, with its handles', () => {
    const layout = toGridLayout(
      [placed(1, { x: 0, y: 0, w: 6, h: 4 }), placed(2, { x: 12, y: 0, w: 6, h: 4 })],
      2,
    )
    expect(layout.map((l) => [l.i, l.x, l.y, l.w, l.h, l.isResizable])).toEqual([
      ['shelf:1', 0, 0, 6, 4, false],
      ['shelf:2', 12, 0, 6, 4, true],
    ])
    expect(layout[1].resizeHandles).toEqual(['e', 's', 'se', 'w', 'sw'])
    expect(layout[0].resizeHandles).toBeUndefined()
  })

  it('AC-edit-22: a free text is its own item; an anchored or empty one is not', () => {
    const layout = toGridLayout(
      [
        placed(
          1,
          { x: 0, y: 0, w: 6, h: 4 },
          { anchor: 'free', freeGrid: { x: 10, y: 1, w: 4, h: 2 } },
        ),
        placed(2, { x: 12, y: 0, w: 6, h: 4 }, { anchor: 'below' }),
        placed(3, { x: 0, y: 8, w: 6, h: 4 }),
      ],
      null,
    )
    expect(layout.map((l) => l.i)).toEqual(['shelf:1', 'text:1', 'shelf:2', 'shelf:3'])
    expect(rectOf(layout[1])).toEqual({ x: 10, y: 1, w: 4, h: 2 })
  })

  it('AC-edit-22: the anchored text follows the grid it is given (live preview while dragging)', () => {
    const p = placed(1, { x: 0, y: 0, w: 6, h: 4 }, { anchor: 'right', span: 3 })
    expect(drawnTextRect(p.view)).toEqual({ x: 6, y: 0, w: 3, h: 4 })
    expect(drawnTextRect(p.view, { x: 4, y: 2, w: 6, h: 4 })).toEqual({ x: 10, y: 2, w: 3, h: 4 })
    expect(drawnTextRect(placed(2, { x: 0, y: 0, w: 6, h: 4 }).view)).toBeNull()
  })

  it('AC-edit-37 D-18: minW is the width of the widest work (never more than the saved width)', () => {
    // obra 4:3 a escala 1: (2,4 filas de imagen × 4/3 + 0,4 de marco) × 0,75 = 2,7 columnas → 3
    const [wide] = toGridLayout([placed(1, { x: 0, y: 0, w: 6, h: 4 })], 1)
    expect(wide!.minW).toBe(3)
    // guardado más angosto que su obra: react-grid-layout no lo agranda solo
    const [narrow] = toGridLayout([placed(1, { x: 0, y: 0, w: 2, h: 4 })], 1)
    expect(narrow!.minW).toBe(2)
  })

  it('keys go both ways', () => {
    expect(parseKey(shelfKey(12))).toEqual({ kind: 'shelf', id: 12 })
    expect(parseKey(textKey(3))).toEqual({ kind: 'text', id: 3 })
    expect(parseKey('otra')).toBeNull()
  })

  it('AC-edit-20 A-07: rows are width/32 (the public --row-unit) and cells have no margins', () => {
    expect(rowHeightFor(1280)).toBe(40)
    expect(cellBox({ x: 6, y: 2, w: 12, h: 2 }, 1280)).toEqual({
      left: 320,
      top: 80,
      width: 640,
      height: 80,
    })
  })

  it('the editor grid is as tall as what is placed (texts included) plus 8 empty rows', () => {
    expect(
      gridRows([
        placed(1, { x: 0, y: 0, w: 6, h: 4 }, { anchor: 'below' }),
        placed(2, { x: 12, y: 2, w: 6, h: 3 }),
      ]),
    ).toBe(6 + ROWS_BELOW)
    expect(gridRows([])).toBe(ROWS_BELOW)
  })

  it('rectOf rounds to whole cells; sameRect compares', () => {
    expect(rectOf({ x: 1.2, y: 2.6, w: 3, h: 4 })).toEqual({ x: 1, y: 3, w: 3, h: 4 })
    expect(sameRect({ x: 1, y: 2, w: 3, h: 4 }, { x: 1, y: 2, w: 3, h: 4 })).toBe(true)
    expect(sameRect({ x: 1, y: 2, w: 3, h: 4 }, { x: 1, y: 2, w: 3, h: 5 })).toBe(false)
    expect(sameRect(null, { x: 1, y: 2, w: 3, h: 4 })).toBe(false)
  })
})
