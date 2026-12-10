import { describe, expect, it } from 'vitest'

import { applyNudge, isTypingTarget, keyCommand, type KeyInput } from './keyboard'

const key = (k: string, mods: Partial<KeyInput> = {}): KeyInput => ({
  key: k,
  shiftKey: false,
  ctrlKey: false,
  metaKey: false,
  altKey: false,
  ...mods,
})

describe('keyCommand (edit-mode.md, Teclado; AC-edit-23)', () => {
  it('AC-edit-23: Ctrl/Cmd+Z undoes; Ctrl/Cmd+Shift+Z and Ctrl+Y redo; Ctrl/Cmd+S saves', () => {
    expect(keyCommand(key('z', { ctrlKey: true }))).toEqual({ type: 'undo' })
    expect(keyCommand(key('z', { metaKey: true }))).toEqual({ type: 'undo' })
    expect(keyCommand(key('Z', { ctrlKey: true, shiftKey: true }))).toEqual({ type: 'redo' })
    expect(keyCommand(key('z', { metaKey: true, shiftKey: true }))).toEqual({ type: 'redo' })
    expect(keyCommand(key('y', { ctrlKey: true }))).toEqual({ type: 'redo' })
    expect(keyCommand(key('s', { ctrlKey: true }))).toEqual({ type: 'save' })
    expect(keyCommand(key('S', { metaKey: true }))).toEqual({ type: 'save' })
  })

  it('AC-edit-23: arrows move one cell; Shift+arrows resize', () => {
    expect(keyCommand(key('ArrowRight'))).toEqual({ type: 'move', dx: 1, dy: 0 })
    expect(keyCommand(key('ArrowLeft'))).toEqual({ type: 'move', dx: -1, dy: 0 })
    expect(keyCommand(key('ArrowDown'))).toEqual({ type: 'move', dx: 0, dy: 1 })
    expect(keyCommand(key('ArrowUp'))).toEqual({ type: 'move', dx: 0, dy: -1 })
    expect(keyCommand(key('ArrowRight', { shiftKey: true }))).toEqual({
      type: 'resize',
      dw: 1,
      dh: 0,
    })
    expect(keyCommand(key('ArrowUp', { shiftKey: true }))).toEqual({
      type: 'resize',
      dw: 0,
      dh: -1,
    })
  })

  it('AC-edit-23: Delete/Backspace remove, Enter/Space select, Esc deselects', () => {
    expect(keyCommand(key('Delete'))).toEqual({ type: 'remove' })
    expect(keyCommand(key('Backspace'))).toEqual({ type: 'remove' })
    expect(keyCommand(key('Enter'))).toEqual({ type: 'select' })
    expect(keyCommand(key(' '))).toEqual({ type: 'select' })
    expect(keyCommand(key('Escape'))).toEqual({ type: 'escape' })
  })

  it('AC-edit-23: other keys and browser combos are left alone', () => {
    expect(keyCommand(key('a'))).toBeNull()
    expect(keyCommand(key('ArrowRight', { ctrlKey: true }))).toBeNull()
    expect(keyCommand(key('ArrowRight', { altKey: true }))).toBeNull()
    expect(keyCommand(key('r', { ctrlKey: true }))).toBeNull()
    expect(keyCommand(key('Tab'))).toBeNull()
  })
})

describe('applyNudge', () => {
  const grid = { x: 2, y: 3, w: 6, h: 4 }
  it('moves by one cell (the reducer rejects what leaves the grid)', () => {
    expect(applyNudge(grid, { type: 'move', dx: 1, dy: 0 })).toEqual({ x: 3, y: 3, w: 6, h: 4 })
    expect(applyNudge(grid, { type: 'move', dx: 0, dy: -1 })).toEqual({ x: 2, y: 2, w: 6, h: 4 })
  })
  it('resizes and never goes below 1 × 1', () => {
    expect(applyNudge(grid, { type: 'resize', dw: 1, dh: 0 })).toEqual({ x: 2, y: 3, w: 7, h: 4 })
    const tiny = { x: 0, y: 0, w: 1, h: 1 }
    expect(applyNudge(tiny, { type: 'resize', dw: -1, dh: -1 })).toEqual(tiny)
  })
})

describe('isTypingTarget', () => {
  it('AC-edit-23: shortcuts do not act inside a text field, a select or contenteditable', () => {
    const el = (tag: string, attrs: Record<string, string> = {}) =>
      ({
        tagName: tag.toUpperCase(),
        isContentEditable: attrs.contenteditable === 'true',
        getAttribute: (n: string) => attrs[n] ?? null,
      }) as unknown as EventTarget
    expect(isTypingTarget(el('input'))).toBe(true)
    expect(isTypingTarget(el('input', { type: 'text' }))).toBe(true)
    expect(isTypingTarget(el('textarea'))).toBe(true)
    expect(isTypingTarget(el('select'))).toBe(true)
    expect(isTypingTarget(el('div', { contenteditable: 'true' }))).toBe(true)
    // una casilla o un botón no escriben texto
    expect(isTypingTarget(el('input', { type: 'checkbox' }))).toBe(false)
    expect(isTypingTarget(el('button'))).toBe(false)
    expect(isTypingTarget(el('div'))).toBe(false)
    expect(isTypingTarget(null)).toBe(false)
  })
})
