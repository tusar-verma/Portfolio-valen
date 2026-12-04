import { describe, expect, it } from 'vitest'
import { canRedo, canUndo, createHistory, present, push, redo, undo } from './history'

describe('history', () => {
  it('AC-dom-65: starts with the initial state and nothing to undo/redo', () => {
    const h = createHistory(1)
    expect(present(h)).toBe(1)
    expect(canUndo(h)).toBe(false)
    expect(canRedo(h)).toBe(false)
  })
  it('AC-dom-65: push, undo and redo move through states immutably', () => {
    const h0 = createHistory(1)
    const h1 = push(h0, 2)
    const h2 = push(h1, 3)
    expect(present(h0)).toBe(1)
    const u = undo(h2)
    expect(present(u)).toBe(2)
    expect(canRedo(u)).toBe(true)
    expect(present(redo(u))).toBe(3)
    expect(present(undo(undo(h2)))).toBe(1)
  })
  it('AC-dom-65: undo/redo at the edges return the same history', () => {
    const h = createHistory(1)
    expect(undo(h)).toBe(h)
    expect(redo(h)).toBe(h)
  })
  it('AC-dom-65: push clears the redo stack', () => {
    const h = push(undo(push(createHistory(1), 2)), 9)
    expect(canRedo(h)).toBe(false)
    expect(present(undo(h))).toBe(1)
  })
  it('AC-dom-65: keeps at most `limit` past states', () => {
    let h = createHistory(0, 3)
    for (let i = 1; i <= 10; i++) h = push(h, i)
    let steps = 0
    while (canUndo(h)) {
      h = undo(h)
      steps++
    }
    expect(steps).toBe(3)
    expect(present(h)).toBe(7)
  })
  it('AC-dom-65: default limit is 100', () => {
    let h = createHistory(0)
    for (let i = 1; i <= 150; i++) h = push(h, i)
    let steps = 0
    while (canUndo(h)) {
      h = undo(h)
      steps++
    }
    expect(steps).toBe(100)
  })
})
