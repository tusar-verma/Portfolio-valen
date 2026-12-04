import { describe, expect, it } from 'vitest'
import { layoutDiff } from './layout-diff'
import type { ShelfRef } from './types'

const shelf = (id: number | undefined, x: number, extra?: Record<string, unknown>) => ({
  ...(id === undefined ? {} : { id }),
  area: 1,
  kind: 'work' as const,
  work: id ?? 99,
  grid: { x, y: 0, w: 2, h: 2 },
  ...(extra ? { extra } : {}),
})

describe('layoutDiff', () => {
  const saved = [shelf(1, 0), shelf(2, 4), shelf(3, 8)] as (ShelfRef & { id: number })[]

  it('AC-dom-65: no changes yields an empty diff', () => {
    expect(layoutDiff(saved, [shelf(1, 0), shelf(2, 4), shelf(3, 8)])).toEqual({
      create: [],
      update: [],
      remove: [],
    })
  })
  it('AC-dom-65: creates items without id, removes missing ones, moves changed grids', () => {
    const edited = [shelf(1, 10), shelf(3, 8), shelf(undefined, 14)]
    const diff = layoutDiff(saved, edited)
    expect(diff.remove).toEqual([2])
    expect(diff.create).toEqual([shelf(undefined, 14)])
    expect(diff.update).toEqual([{ id: 1, changes: { grid: { x: 10, y: 0, w: 2, h: 2 } } }])
  })
  it('AC-dom-65: detects changes in extra via deep equality', () => {
    const s = [shelf(1, 0, { maxVisible: 3, nested: { a: [1, 2] } })] as (ShelfRef & {
      id: number
    })[]
    const same = layoutDiff(s, [shelf(1, 0, { maxVisible: 3, nested: { a: [1, 2] } })])
    expect(same.update).toEqual([])
    const diff = layoutDiff(s, [shelf(1, 0, { maxVisible: 4, nested: { a: [1, 2] } })])
    expect(diff.update).toEqual([
      { id: 1, changes: { extra: { maxVisible: 4, nested: { a: [1, 2] } } } },
    ])
    const diff2 = layoutDiff(s, [shelf(1, 0, { maxVisible: 3, nested: { a: [1, 3] } })])
    expect(diff2.update).toHaveLength(1)
    const diff3 = layoutDiff(s, [shelf(1, 0)])
    expect(diff3.update).toHaveLength(1)
    expect(layoutDiff([shelf(1, 0)] as never, [shelf(1, 0, { a: 1 })]).update).toHaveLength(1)
    expect(layoutDiff(s, [shelf(1, 0, { maxVisible: 3, nested: null })]).update).toHaveLength(1)
    expect(layoutDiff(s, [shelf(1, 0, { maxVisible: 3 })]).update).toHaveLength(1)
    expect(
      layoutDiff(s, [shelf(1, 0, { maxVisible: 3, nested: { a: [1, 2], b: 1 } })]).update,
    ).toHaveLength(1)
    expect(
      layoutDiff(s, [shelf(1, 0, { maxVisible: 3, nested: { a: [1, 2, 3] } })]).update,
    ).toHaveLength(1)
    expect(
      layoutDiff(s, [shelf(1, 0, { maxVisible: 3, nested: { c: [1, 2] } })]).update,
    ).toHaveLength(1)
  })
  it('AC-dom-65: an edited id that is not in saved is treated as create', () => {
    const diff = layoutDiff(saved, [shelf(1, 0), shelf(2, 4), shelf(3, 8), shelf(77, 20)])
    expect(diff.create).toHaveLength(1)
    expect(diff.remove).toEqual([])
  })
})

describe('layoutDiff extra shapes', () => {
  it('AC-dom-65: array vs object in extra counts as a change', () => {
    const s = [shelf(1, 0, { a: [1] })] as (ShelfRef & { id: number })[]
    expect(layoutDiff(s, [shelf(1, 0, { a: { 0: 1 } })]).update).toHaveLength(1)
  })
})
