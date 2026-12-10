import { describe, expect, it } from 'vitest'

import { canRedo, canUndo } from '@/domain/history'

import { editShelf, editState } from '../lib/test-fixtures'
import {
  editReducer,
  initEditState,
  isDirty,
  layoutChanges,
  present,
  shelfLabel,
  type EditAction,
  type EditState,
} from './reducer'

const init = () => initEditState(editState())
const run = (state: EditState, ...actions: EditAction[]) => actions.reduce(editReducer, state)
const shelf = (state: EditState, id: number) => present(state).find((s) => s.id === id)!
const move = (id: number, x: number, y: number, w = 6, h = 4): EditAction => ({
  type: 'MOVE_RESIZE',
  id,
  grid: { x, y, w, h },
})

describe('editReducer: history (A-42, AC-edit-10)', () => {
  it('AC-edit-10: starts clean, with the loaded layout as baseline and present', () => {
    const s = init()
    expect(present(s)).toEqual(editState().shelves)
    expect(s.baseline).toEqual(editState().shelves)
    expect(isDirty(s)).toBe(false)
    expect(canUndo(s.history)).toBe(false)
    expect(s.selection).toBeNull()
    expect(s.viewAsVisitor).toBe(false)
    expect(s.save.status).toBe('idle')
  })

  it('AC-edit-10: each edit action pushes exactly one history entry', () => {
    let s = init()
    const actions: EditAction[] = [
      move(1, 0, 20),
      { type: 'SET_TEXT', id: 1, anchor: 'right', span: 2 },
      { type: 'SET_SHELF_TYPE', id: 1, shelfType: 7 },
      { type: 'SET_MAX_VISIBLE', id: 3, n: 2 },
      { type: 'REORDER_ITEMS', id: 3, works: [53, 51, 52] },
      { type: 'ADJUST_ITEM', id: 1, work: 10, scale: 2 },
      { type: 'RESET_ITEM', id: 1, work: 10 },
      { type: 'REMOVE_SHELF', id: 2 },
    ]
    actions.forEach((action, i) => {
      s = editReducer(s, action)
      expect(s.history.past, action.type).toHaveLength(i + 1)
    })
  })

  it('AC-edit-10: undo and redo walk the history', () => {
    const s = run(init(), move(1, 0, 20), move(1, 0, 30))
    const u1 = editReducer(s, { type: 'UNDO' })
    expect(shelf(u1, 1).grid.y).toBe(20)
    const u2 = editReducer(u1, { type: 'UNDO' })
    expect(shelf(u2, 1).grid.y).toBe(0)
    expect(canUndo(u2.history)).toBe(false)
    const r1 = editReducer(u2, { type: 'REDO' })
    expect(shelf(r1, 1).grid.y).toBe(20)
    expect(canRedo(r1.history)).toBe(true)
    // un cambio nuevo borra el rehacer
    expect(canRedo(editReducer(r1, move(1, 0, 40)).history)).toBe(false)
  })

  it('AC-edit-10: the history keeps at most 100 steps (decision 3)', () => {
    let s = init()
    for (let i = 1; i <= 105; i++) s = editReducer(s, move(1, 0, 20 + i))
    expect(s.history.past).toHaveLength(100)
    expect(s.history.limit).toBe(100)
  })

  it('AC-edit-10: SELECT and TOGGLE_VISITOR do not enter the history', () => {
    let s = run(init(), { type: 'SELECT', id: 2 })
    expect(s.selection).toBe(2)
    s = run(s, { type: 'TOGGLE_VISITOR' })
    expect(s.viewAsVisitor).toBe(true)
    // ver como visitante no edita: suelta la selección
    expect(s.selection).toBeNull()
    expect(s.history.past).toHaveLength(0)
    expect(isDirty(s)).toBe(false)
  })

  it('AC-edit-10: a change to the same value is not a step', () => {
    const s = run(init(), move(1, 0, 0), { type: 'SET_SHELF_TYPE', id: 1, shelfType: null })
    expect(s.history.past).toHaveLength(0)
  })

  it('AC-edit-10: undo keeps the selection only if the shelf is still there', () => {
    const s = run(
      init(),
      { type: 'REMOVE_SHELF', id: 2 },
      { type: 'UNDO' },
      { type: 'SELECT', id: 2 },
    )
    expect(s.selection).toBe(2)
    expect(run(s, { type: 'REDO' }).selection).toBeNull()
  })
})

describe('editReducer: domain validation (A-31, AC-dom-09, AC-edit-11)', () => {
  it('AC-edit-11: a shelf out of the 24 columns does not change the state and leaves the message', () => {
    const s = init()
    const next = editReducer(s, move(1, 20, 0, 6, 4))
    expect(present(next)).toBe(present(s))
    expect(next.history.past).toHaveLength(0)
    expect(next.message).toMatchObject({ tone: 'error' })
    expect(next.message?.text).toMatch(/24 columnas/)
  })

  it('AC-edit-11: a shelf on top of another shelf is rejected with the shelf name', () => {
    const next = editReducer(init(), move(1, 10, 0))
    expect(present(next)).toEqual(editState().shelves)
    expect(next.message?.text).toBe('El estante se pisa con el estante «Boceto».')
  })

  it('AC-edit-11: a shelf on top of the drawn plaque of another one is rejected', () => {
    const base = editState()
    base.shelves[1]!.text.hasContent = true // cartela de «Boceto» debajo: (12,4) 6×2
    const next = editReducer(initEditState(base), move(1, 12, 5))
    expect(next.message?.text).toBe('El estante pisa el texto del estante «Boceto».')
    expect(next.history.past).toHaveLength(0)
  })

  it('AC-edit-11: its own plaque on top of another shelf is rejected', () => {
    const base = editState()
    base.shelves[0]!.text = { ...base.shelves[0]!.text, hasContent: true, anchor: 'right' }
    // cartela de 1 a la derecha (5 columnas): pisa al estante 2 en x = 12
    const next = editReducer(initEditState(base), move(1, 6, 0))
    expect(next.message?.text).toBe('El texto de este estante pisa al estante «Boceto».')
  })

  it('AC-edit-11: a plaque over another plaque is rejected; an empty plaque blocks nothing', () => {
    const base = editState()
    base.shelves[0]!.text.hasContent = true
    base.shelves[1]!.text.hasContent = true
    const s = initEditState(base)
    // las dos cartelas debajo (filas 4-5): 1 en x 6..11 y 2 en x 12..17 no se tocan...
    const ok = editReducer(s, move(1, 6, 0))
    expect(ok.message?.tone).not.toBe('error')
    // ...con span 8 la cartela de 1 llega a x 13 y pisa la de 2
    const bad = editReducer(ok, { type: 'SET_TEXT', id: 1, span: 8 })
    expect(bad.message?.text).toBe('El texto de este estante pisa el texto del estante «Boceto».')
    // sin contenido, la misma cartela no ocupa celdas (AC-dom-09)
    const empty = editState()
    const free = editReducer(initEditState(empty), move(1, 12, 4))
    expect(free.message?.tone).not.toBe('error')
  })

  it('AC-edit-11: an invalid shelf in the saved layout does not block moving the others', () => {
    const base = editState()
    base.shelves.push(editShelf(4, { x: 1, y: 1, w: 2, h: 2 })) // pisa al 1 ya guardado
    const next = editReducer(initEditState(base), move(2, 18, 0))
    expect(shelf(next, 2).grid.x).toBe(18)
  })

  it('AC-edit-23: a successful move announces the new position', () => {
    const next = editReducer(init(), move(1, 2, 20, 6, 4))
    expect(next.message).toMatchObject({
      tone: 'info',
      text: '«Paisaje», columna 3, fila 21, 6 × 4',
    })
  })
})

describe('editReducer: plaque, type, series and items', () => {
  it('AC-edit-22: switching to free starts the box on the current textRect (nothing moves)', () => {
    const s = run(init(), { type: 'SET_TEXT', id: 1, anchor: 'free' })
    expect(shelf(s, 1).text).toMatchObject({
      anchor: 'free',
      freeGrid: { x: 0, y: 4, w: 6, h: 2 },
    })
  })

  it('AC-edit-22: MOVE_TEXT moves the free box; it is validated like a shelf', () => {
    const base = editState()
    base.shelves[0]!.text.hasContent = true
    let s = run(initEditState(base), { type: 'SET_TEXT', id: 1, anchor: 'free' })
    s = editReducer(s, { type: 'MOVE_TEXT', id: 1, freeGrid: { x: 0, y: 20, w: 4, h: 2 } })
    expect(shelf(s, 1).text.freeGrid).toEqual({ x: 0, y: 20, w: 4, h: 2 })
    const bad = editReducer(s, {
      type: 'MOVE_TEXT',
      id: 1,
      freeGrid: { x: 12, y: 0, w: 4, h: 2 },
    })
    expect(bad.message?.text).toBe('El texto de este estante pisa al estante «Boceto».')
  })

  it('AC-edit-22: an anchored plaque moves with its shelf (no extra step)', () => {
    const base = editState()
    base.shelves[0]!.text.hasContent = true
    const s = run(initEditState(base), move(1, 0, 20))
    expect(shelf(s, 1).text.anchor).toBe('below')
    expect(s.history.past).toHaveLength(1)
  })

  it('SET_MAX_VISIBLE only applies to series and takes null or an integer ≥ 1', () => {
    expect(shelf(run(init(), { type: 'SET_MAX_VISIBLE', id: 3, n: 2 }), 3).maxVisible).toBe(2)
    const onWork = run(init(), { type: 'SET_MAX_VISIBLE', id: 1, n: 2 })
    expect(onWork.history.past).toHaveLength(0)
    const bad = run(init(), { type: 'SET_MAX_VISIBLE', id: 3, n: 0 })
    expect(bad.history.past).toHaveLength(0)
    expect(bad.message?.tone).toBe('error')
  })

  it('D-14: REORDER_ITEMS sets the order of the series works and keeps their adjustments', () => {
    const s = run(
      init(),
      { type: 'ADJUST_ITEM', id: 3, work: 53, scale: 2 },
      { type: 'REORDER_ITEMS', id: 3, works: [53, 51, 52] },
    )
    expect(shelf(s, 3).items.map((i) => [i.work, i.scale])).toEqual([
      [53, 2],
      [51, 1],
      [52, 1],
    ])
    // obras ajenas a la serie no entran
    const bad = run(init(), { type: 'REORDER_ITEMS', id: 3, works: [53, 99] })
    expect(bad.history.past).toHaveLength(0)
  })

  it('A-11: ADJUST_ITEM clamps scale to [0.2, 3] in 0.05 steps and rounds offsets to 0.01', () => {
    // en el estante de 12 columnas (una obra cuadrada a escala 3 pide 8)
    const s = run(init(), {
      type: 'ADJUST_ITEM',
      id: 3,
      work: 53,
      scale: 9,
      offsetX: -300,
      offsetY: -12.263,
    })
    // el límite real es el área de las obras (lo aplica el ItemAdjuster midiendo, AC-edit-39)
    expect(shelf(s, 3).items.find((i) => i.work === 53)).toEqual({
      work: 53,
      scale: 3,
      offsetX: -300,
      offsetY: -12.26,
    })
    const small = run(init(), { type: 'ADJUST_ITEM', id: 1, work: 10, scale: 0.01 })
    expect(shelf(small, 1).items[0]!.scale).toBe(0.2)
    const reset = run(s, { type: 'RESET_ITEM', id: 3, work: 53 })
    expect(shelf(reset, 3).items.find((i) => i.work === 53)).toEqual({
      work: 53,
      scale: 1,
      offsetX: 0,
      offsetY: 0,
    })
  })

  it('AC-edit-39 D-18: FIT_ITEMS amends the present (no extra history step), so one undo reverts gesture and fit', () => {
    const scaled = run(init(), { type: 'ADJUST_ITEM', id: 1, work: 10, scale: 1.5, offsetX: 80 })
    expect(scaled.history.past).toHaveLength(1)
    const fitted = run(scaled, {
      type: 'FIT_ITEMS',
      id: 1,
      items: [{ work: 10, offsetX: 33.333, offsetY: -0 }],
    })
    expect(fitted.history.past).toHaveLength(1)
    expect(shelf(fitted, 1).items[0]).toEqual({ work: 10, scale: 1.5, offsetX: 33.33, offsetY: 0 })
    expect(isDirty(fitted)).toBe(true)
    const undone = run(fitted, { type: 'UNDO' })
    expect(shelf(undone, 1).items).toEqual(shelf(init(), 1).items)
    // nada que reacomodar: mismo estado
    expect(
      run(fitted, { type: 'FIT_ITEMS', id: 1, items: [{ work: 10, offsetX: 33.33, offsetY: 0 }] }),
    ).toBe(fitted)
    // estante que no existe: mismo estado
    expect(run(fitted, { type: 'FIT_ITEMS', id: 99, items: [] })).toBe(fitted)
  })

  it('AC-edit-37 D-18: a work shelf cannot be resized narrower than its work (mouse and keyboard path)', () => {
    // obra cuadrada a escala 1 → 3 columnas como mínimo
    const ok = run(init(), move(1, 0, 0, 3, 4))
    expect(shelf(ok, 1).grid.w).toBe(3)
    const narrow = run(ok, move(1, 0, 0, 2, 4))
    expect(shelf(narrow, 1).grid.w).toBe(3)
    expect(narrow.history.past).toHaveLength(1)
    expect(narrow.message).toMatchObject({
      tone: 'error',
      text: '«Paisaje» no entra en un estante de 2 columnas: necesita al menos 3.',
    })
  })

  it('AC-edit-37 D-18: growing a work past its shelf width is rejected; growing it within is fine', () => {
    const fits = run(init(), { type: 'ADJUST_ITEM', id: 1, work: 10, scale: 2 })
    expect(shelf(fits, 1).items[0]!.scale).toBe(2)
    // escala 3: 8,4 filas con marco → más de 6 columnas → pide 7, el estante tiene 6
    const big = run(fits, { type: 'ADJUST_ITEM', id: 1, work: 10, scale: 3 })
    expect(shelf(big, 1).items[0]!.scale).toBe(2)
    expect(big.message?.text).toBe(
      '«Paisaje» no entra en un estante de 6 columnas: necesita al menos 7.',
    )
    // achicarla siempre se puede, y correrla no cuenta
    const moved = run(fits, { type: 'ADJUST_ITEM', id: 1, work: 10, offsetX: 80, scale: 1 })
    expect(shelf(moved, 1).items[0]).toMatchObject({ scale: 1, offsetX: 80 })
  })

  it('AC-edit-37 D-18: a series shelf only needs its widest single work (the rest is the carousel)', () => {
    // 3 obras cuadradas a escala 1: 3 columnas alcanzan (no 3 × 3)
    expect(shelf(run(init(), move(3, 0, 8, 3, 4)), 3).grid.w).toBe(3)
    expect(run(init(), move(3, 0, 8, 2, 4)).message?.text).toBe(
      '«Colores» no entra en un estante de 2 columnas: necesita al menos 3.',
    )
  })

  it('AC-edit-37: a shelf saved narrower than its work does not block other gestures (only making it worse)', () => {
    const state = editState()
    state.shelves[0] = editShelf(1, { x: 0, y: 0, w: 2, h: 4 })
    const s = run(initEditState(state), move(1, 0, 12, 2, 4))
    expect(shelf(s, 1).grid).toEqual({ x: 0, y: 12, w: 2, h: 4 })
    expect(shelf(run(s, move(1, 0, 12, 3, 4)), 1).grid.w).toBe(3)
  })

  it('F-06: REMOVE_SHELF takes it out of the grid, names it in the message and can be undone', () => {
    const s = run(init(), { type: 'SELECT', id: 1 }, { type: 'REMOVE_SHELF', id: 1 })
    expect(present(s).map((x) => x.id)).toEqual([2, 3])
    expect(s.selection).toBeNull()
    expect(s.message?.text).toBe('Al guardar, «Paisaje» queda sin ubicar (sigue publicada).')
    expect(layoutChanges(s).remove).toEqual([1])
    expect(present(run(s, { type: 'UNDO' })).map((x) => x.id)).toEqual([1, 2, 3])
  })

  it('shelfLabel names the work or the series', () => {
    const s = init()
    expect(shelfLabel(shelf(s, 1), s.catalog)).toBe('Paisaje')
    expect(shelfLabel(shelf(s, 3), s.catalog)).toBe('Colores')
  })
})

describe('editReducer: dirty, discard and save (AC-edit-12, AC-edit-42)', () => {
  it('AC-edit-12: dirty follows layoutDiff(baseline, present)', () => {
    const moved = run(init(), move(1, 0, 20))
    expect(isDirty(moved)).toBe(true)
    expect(layoutChanges(moved).update).toEqual([
      { id: 1, changes: { grid: { x: 0, y: 20, w: 6, h: 4 } } },
    ])
    // volver a la posición guardada deja la sala limpia aunque el historial tenga pasos
    const back = run(moved, move(1, 0, 0))
    expect(isDirty(back)).toBe(false)
    expect(back.history.past).toHaveLength(2)
  })

  it('AC-edit-12: a free box left behind by an anchored plaque does not count as a change', () => {
    const s = run(
      init(),
      { type: 'SET_TEXT', id: 1, anchor: 'free' },
      { type: 'SET_TEXT', id: 1, anchor: 'below' },
    )
    expect(isDirty(s)).toBe(false)
  })

  it('AC-edit-12: DISCARD goes back to the saved layout as a new undoable step (decision 4)', () => {
    const moved = run(init(), move(1, 0, 20), { type: 'SELECT', id: 1 })
    const discarded = editReducer(moved, { type: 'DISCARD' })
    expect(isDirty(discarded)).toBe(false)
    expect(present(discarded)).toEqual(editState().shelves)
    expect(discarded.history.past).toHaveLength(2)
    expect(isDirty(editReducer(discarded, { type: 'UNDO' }))).toBe(true)
    // sin cambios, descartar no hace nada
    expect(editReducer(init(), { type: 'DISCARD' }).history.past).toHaveLength(0)
  })

  it('AC-edit-42: SAVE_FAIL keeps the editor state and leaves an error message', () => {
    const moved = run(init(), move(1, 0, 20), { type: 'SAVE_START' })
    expect(moved.save.status).toBe('saving')
    const failed = editReducer(moved, {
      type: 'SAVE_FAIL',
      code: 'GRID_OVERLAP',
      message: 'El estante se pisa con otro.',
    })
    expect(present(failed)).toBe(present(moved))
    expect(isDirty(failed)).toBe(true)
    expect(failed.save).toEqual({ status: 'error', code: 'GRID_OVERLAP' })
    expect(failed.message).toMatchObject({ tone: 'error', text: 'El estante se pisa con otro.' })
    // seguir editando vuelve a habilitar el guardado
    expect(editReducer(failed, move(1, 0, 24)).save.status).toBe('idle')
  })

  it("A-44': SAVE_OK replaces the baseline (new version) and keeps the history", () => {
    const moved = run(init(), move(1, 0, 20), { type: 'SAVE_START' })
    const server = editState()
    server.area.layoutVersion = 4
    server.shelves[0]!.grid = { x: 0, y: 20, w: 6, h: 4 }
    const saved = editReducer(moved, { type: 'SAVE_OK', state: server })
    expect(saved.area.layoutVersion).toBe(4)
    expect(isDirty(saved)).toBe(false)
    expect(saved.save.status).toBe('idle')
    expect(saved.message).toMatchObject({ tone: 'info', text: 'Guardado.' })
    // deshacer después de guardar deja la sala otra vez "con cambios"
    expect(isDirty(editReducer(saved, { type: 'UNDO' }))).toBe(true)
  })

  it('A-42: edits made while the save runs survive SAVE_OK and keep the room dirty', () => {
    const sending = run(init(), move(1, 0, 20), { type: 'SAVE_START' })
    const more = editReducer(sending, move(1, 0, 24))
    const server = editState()
    server.area.layoutVersion = 4
    server.shelves[0]!.grid = { x: 0, y: 20, w: 6, h: 4 }
    const saved = editReducer(more, { type: 'SAVE_OK', state: server })
    expect(saved.baseline).toBe(server.shelves)
    expect(shelf(saved, 1).grid.y).toBe(24)
    expect(isDirty(saved)).toBe(true)
    expect(saved.area.layoutVersion).toBe(4)
  })

  it('R-11 F-06: SAVE_OK names what was left unplaced, with a link to its admin page', () => {
    const removed = run(init(), { type: 'REMOVE_SHELF', id: 1 }, { type: 'SAVE_START' })
    const server = editState()
    server.area.layoutVersion = 4
    server.shelves = server.shelves.filter((s) => s.id !== 1)
    const saved = editReducer(removed, {
      type: 'SAVE_OK',
      state: server,
      unplaced: [
        { kind: 'work', id: 10, title: 'Mar' },
        { kind: 'series', id: 3, title: 'Colores' },
      ],
    })
    expect(isDirty(saved)).toBe(false)
    expect(saved.message).toMatchObject({
      tone: 'info',
      text: 'Guardado. «Mar» y «Colores» quedaron sin ubicar.',
      links: [
        { href: '/admin/collections/works/10', label: 'Abrir «Mar» en el admin' },
        { href: '/admin/collections/series/3', label: 'Abrir «Colores» en el admin' },
      ],
    })
    const one = editReducer(removed, {
      type: 'SAVE_OK',
      state: server,
      unplaced: [{ kind: 'work', id: 10, title: 'Mar' }],
    })
    expect(one.message?.text).toBe('Guardado. «Mar» quedó sin ubicar.')
  })

  it("A-44': SAVE_CONFLICT blocks saving until reload, even after more edits", () => {
    const conflict = run(
      init(),
      move(1, 0, 20),
      { type: 'SAVE_START' },
      {
        type: 'SAVE_CONFLICT',
        currentVersion: 9,
      },
    )
    expect(conflict.save).toEqual({ status: 'conflict', currentVersion: 9 })
    expect(editReducer(conflict, move(1, 0, 24)).save.status).toBe('conflict')
  })

  it('RESTORE_DRAFT pushes the recovered layout as one step (decision 5)', () => {
    const draft = run(init(), move(1, 0, 20))
    const restored = editReducer(init(), { type: 'RESTORE_DRAFT', layout: present(draft) })
    expect(isDirty(restored)).toBe(true)
    expect(restored.history.past).toHaveLength(1)
    expect(shelf(restored, 1).grid.y).toBe(20)
  })

  it('NOTIFY leaves a message with a fresh id (so the live region repeats it)', () => {
    const a = editReducer(init(), { type: 'NOTIFY', tone: 'info', text: 'Hola' })
    const b = editReducer(a, { type: 'NOTIFY', tone: 'info', text: 'Hola' })
    expect(b.message?.text).toBe('Hola')
    expect(b.message?.id).not.toBe(a.message?.id)
  })
})

describe('editReducer: content flows (P4.T4, content-flows.md)', () => {
  const created = () => {
    const server = editState()
    server.area.layoutVersion = 7
    server.shelves = [...server.shelves, editShelf(9, { x: 0, y: 20, w: 6, h: 4 })]
    server.catalog.works[90] = { ...server.catalog.works[10]!, id: 90, title: 'Nueva' }
    return server
  }

  it('AC-flow-24: CONTENT_APPLIED replaces the baseline, resets the history (undo disabled), selects the new shelf and leaves the room clean', () => {
    const edited = run(init(), move(1, 0, 20), { type: 'UNDO' }, { type: 'SELECT', id: 2 })
    expect(canRedo(edited.history)).toBe(true)
    const server = created()
    const applied = editReducer(edited, {
      type: 'CONTENT_APPLIED',
      state: server,
      select: 9,
      text: 'Creaste «Nueva».',
    })
    expect(applied.baseline).toBe(server.shelves)
    expect(present(applied)).toBe(server.shelves)
    expect(applied.area.layoutVersion).toBe(7)
    expect(applied.catalog.works[90]?.title).toBe('Nueva')
    expect(canUndo(applied.history)).toBe(false)
    expect(canRedo(applied.history)).toBe(false)
    expect(isDirty(applied)).toBe(false)
    expect(applied.selection).toBe(9)
    expect(applied.save.status).toBe('idle')
    expect(applied.message).toMatchObject({ tone: 'info', text: 'Creaste «Nueva».' })
  })

  it('AC-flow-24: CONTENT_APPLIED selects nothing if the shelf is not in the room, and carries tone and actions', () => {
    const applied = editReducer(init(), {
      type: 'CONTENT_APPLIED',
      state: created(),
      select: 123,
      tone: 'error',
      text: 'La sala cambió.',
      actions: [
        {
          type: 'undo-archive',
          workId: 10,
          title: 'Paisaje',
          grid: null,
          label: 'Deshacer archivado',
        },
      ],
    })
    expect(applied.selection).toBeNull()
    expect(applied.message).toMatchObject({
      tone: 'error',
      actions: [{ type: 'undo-archive', workId: 10 }],
    })
  })

  it('AC-flow-24: placing mode (PLACE_START / PLACE_CANCEL) never enters the history and drops the selection', () => {
    const selected = run(init(), { type: 'SELECT', id: 1 })
    const target = {
      kind: 'work' as const,
      id: 40,
      title: 'Mar',
      size: { w: 6, h: 4 },
      restore: false,
    }
    const placing = editReducer(selected, { type: 'PLACE_START', target })
    expect(placing.placing).toEqual(target)
    expect(placing.selection).toBeNull()
    expect(placing.history).toBe(selected.history)
    expect(isDirty(placing)).toBe(false)
    const out = editReducer(placing, { type: 'PLACE_CANCEL' })
    expect(out.placing).toBeNull()
    expect(out.history).toBe(selected.history)
    expect(editReducer(out, { type: 'PLACE_CANCEL' })).toBe(out)
    // aplicar una acción de contenido sale del modo ubicar
    expect(
      editReducer(placing, { type: 'CONTENT_APPLIED', state: created(), text: 'Ubicaste «Mar».' })
        .placing,
    ).toBeNull()
  })

  it('AC-flow-32 R-11: SAVE_OK with something unplaced offers "Ubicar de nuevo" besides the admin link', () => {
    const removed = run(init(), { type: 'REMOVE_SHELF', id: 1 }, { type: 'SAVE_START' })
    const server = editState()
    server.shelves = server.shelves.filter((s) => s.id !== 1)
    const one = editReducer(removed, {
      type: 'SAVE_OK',
      state: server,
      unplaced: [{ kind: 'work', id: 10, title: 'Paisaje' }],
    })
    expect(one.message?.links).toEqual([
      { href: '/admin/collections/works/10', label: 'Abrir «Paisaje» en el admin' },
    ])
    expect(one.message?.actions).toEqual([
      { type: 'place', kind: 'work', id: 10, title: 'Paisaje', label: 'Ubicar de nuevo' },
    ])
    const two = editReducer(removed, {
      type: 'SAVE_OK',
      state: server,
      unplaced: [
        { kind: 'work', id: 10, title: 'Paisaje' },
        { kind: 'series', id: 5, title: 'Colores' },
      ],
    })
    expect(two.message?.actions?.map((a) => a.label)).toEqual([
      'Ubicar de nuevo «Paisaje»',
      'Ubicar de nuevo «Colores»',
    ])
    expect(
      editReducer(removed, { type: 'SAVE_OK', state: server }).message?.actions,
    ).toBeUndefined()
  })
})
