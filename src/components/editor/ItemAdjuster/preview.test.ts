import { describe, expect, it } from 'vitest'

import { editShelf } from '../lib/test-fixtures'
import { rowsLabel, withScalePreview } from './preview'

describe('ItemAdjuster preview', () => {
  const layout = [
    editShelf(
      1,
      { x: 0, y: 0, w: 6, h: 4 },
      { items: [{ work: 10, scale: 1, offsetX: 5, offsetY: 0 }] },
    ),
    editShelf(2, { x: 6, y: 0, w: 6, h: 4 }),
  ]

  it('AC-edit-30 D-18: applies a candidate scale (clamped) without touching other shelves', () => {
    const next = withScalePreview(layout, { shelf: 1, work: 10, scale: 2.02 })
    expect(next[0].items).toEqual([{ work: 10, scale: 2, offsetX: 5, offsetY: 0 }])
    expect(next[1]).toBe(layout[1])
  })

  it('AC-edit-30: a work without an item gets one with the candidate scale', () => {
    const next = withScalePreview(layout, { shelf: 2, work: 20, scale: 0.5 })
    expect(next[1].items).toEqual([{ work: 20, scale: 0.5, offsetX: 0, offsetY: 0 }])
  })

  it('without a preview the layout is the same object', () => {
    expect(withScalePreview(layout, null)).toBe(layout)
  })

  it('D-18: the height label is in rows, in Spanish', () => {
    expect(rowsLabel(3.25)).toBe('3,25 filas')
    expect(rowsLabel(1)).toBe('1 fila')
    expect(rowsLabel(6.5)).toBe('6,5 filas')
  })
})
