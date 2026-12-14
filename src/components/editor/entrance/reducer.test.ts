import { describe, expect, it } from 'vitest'

import { canRedo, canUndo } from '@/domain/history'
import type { EntranceDoc } from '@/domain/scene'

import {
  createEntranceEditor,
  currentDoc,
  entranceReducer,
  isDirty,
  type EntranceAction,
  type EntranceEditorState,
} from './reducer'

// dibujo 1: cuadrado; dibujo 2: el doble de ancho que de alto
const RATIOS = { 1: 1, 2: 2 }

const doc = (): EntranceDoc => ({
  scene: {
    aspect: '1/1',
    bleed: 0,
    layers: [
      {
        depth: 0,
        objects: [
          { visual: 1, x: 10, y: 50, width: 10, z: 0, link: '/museo' },
          { visual: 2, x: 40, y: 50, width: 10, z: 1, link: null },
        ],
      },
      { depth: 1, objects: [] },
    ],
  },
  mascotSpots: [],
  mascotEnabled: true,
})

const run = (...actions: EntranceAction[]) =>
  actions.reduce<EntranceEditorState>(entranceReducer, createEntranceEditor(doc(), RATIOS))
const objects = (s: EntranceEditorState, layer = 0) => currentDoc(s).scene.layers[layer]!.objects

describe('entranceReducer', () => {
  it('AC-ee-03: move and resize (base fixed); each gesture is one history entry; undo/redo', () => {
    const s = run(
      { type: 'move', layer: 0, index: 0, x: 20, y: 60 },
      { type: 'resize', layer: 0, index: 0, width: 20 },
    )
    expect(objects(s)[0]).toMatchObject({ x: 20, y: 60, width: 20 })
    expect(s.history.past).toHaveLength(2)
    expect(isDirty(s)).toBe(true)
    const u = entranceReducer(s, { type: 'undo' })
    expect(objects(u)[0]).toMatchObject({ x: 20, width: 10 })
    expect(canRedo(u.history)).toBe(true)
    expect(objects(entranceReducer(u, { type: 'redo' }))[0]!.width).toBe(20)
    // un gesto que no cambia nada no suma historial
    expect(run({ type: 'move', layer: 0, index: 0, x: 10, y: 50 }).history.past).toHaveLength(0)
    // un objeto que ya no existe
    expect(run({ type: 'move', layer: 0, index: 9, x: 1, y: 1 }).history.past).toHaveLength(0)
  })

  it('AC-ee-15: drag, resize and fields never leave the object outside the scene plus its bleed', () => {
    let s = run({ type: 'move', layer: 0, index: 0, x: 95, y: 3 })
    // ancho 10, cuadrado: alto 10
    expect(objects(s)[0]).toMatchObject({ x: 90, y: 10 })
    s = entranceReducer(s, { type: 'resize', layer: 0, index: 1, width: 300 })
    expect(objects(s)[1]!.width).toBe(60)
    // achicar el margen no mueve nada; "Meter adentro" los corre al límite
    s = run({ type: 'setBleed', bleed: 10 }, { type: 'move', layer: 0, index: 0, x: -8, y: 50 })
    expect(objects(s)[0]!.x).toBe(-8)
    s = entranceReducer(s, { type: 'setBleed', bleed: 0 })
    expect(objects(s)[0]!.x).toBe(-8)
    s = entranceReducer(s, { type: 'fitInside' })
    expect(objects(s)[0]!.x).toBe(0)
    expect(currentDoc(run({ type: 'setBleed', bleed: 50 })).scene.bleed).toBe(20)
  })

  it('AC-ee-03: change layer, forward/backward, duplicate, remove, add', () => {
    let s = run({ type: 'toLayer', layer: 0, index: 0, to: 1 })
    expect(objects(s, 1)).toHaveLength(1)
    expect(s.selection).toEqual({ kind: 'object', layer: 1, index: 0 })
    expect(run({ type: 'toLayer', layer: 0, index: 0, to: 0 }).history.past).toHaveLength(0)

    s = run({ type: 'forward', layer: 0, index: 0 })
    expect(objects(s).map((o) => o.z)).toEqual([1, 0])
    s = entranceReducer(s, { type: 'forward', layer: 0, index: 0 })
    expect(s.notice).toMatch(/adelante de todo/)
    s = entranceReducer(s, { type: 'backward', layer: 0, index: 0 })
    expect(objects(s).map((o) => o.z)).toEqual([0, 1])
    expect(entranceReducer(s, { type: 'backward', layer: 0, index: 0 }).notice).toMatch(/atrás/)
    expect(run({ type: 'forward', layer: 0, index: 7 }).history.past).toHaveLength(0)

    s = run({ type: 'duplicate', layer: 0, index: 0 })
    expect(objects(s)).toHaveLength(3)
    expect(objects(s)[2]).toMatchObject({ x: 12, z: 2, link: '/museo' })
    expect(run({ type: 'duplicate', layer: 0, index: 5 }).history.past).toHaveLength(0)

    s = entranceReducer(s, { type: 'remove', layer: 0, index: 2 })
    expect(objects(s)).toHaveLength(2)
    expect(s.selection).toBeNull()
    expect(run({ type: 'remove', layer: 3, index: 0 }).history.past).toHaveLength(0)

    s = run({ type: 'add', visual: 1, layer: 1, x: 50, y: 90 })
    expect(objects(s, 1)[0]).toMatchObject({ x: 44, y: 90, width: 12, link: null })
    // sin capas: crea una
    const empty = createEntranceEditor({ ...doc(), scene: { ...doc().scene, layers: [] } }, RATIOS)
    const added = entranceReducer(empty, { type: 'add', visual: 1, layer: 0, x: 50, y: 90 })
    expect(currentDoc(added).scene.layers).toHaveLength(1)
  })

  it('AC-ee-03: link, drawing, layers (add, remove only if empty, reorder), aspect, switch', () => {
    let s = run(
      { type: 'setLink', layer: 0, index: 1, link: '  /area/pintura ' },
      { type: 'setVisual', layer: 0, index: 1, visual: 1 },
    )
    expect(objects(s)[1]).toMatchObject({ link: '/area/pintura', visual: 1 })
    expect(
      objects(entranceReducer(s, { type: 'setLink', layer: 0, index: 1, link: '' }))[1]!.link,
    ).toBeNull()

    s = run({ type: 'addLayer' })
    expect(currentDoc(s).scene.layers.map((l) => l.depth)).toEqual([0, 1, 2])
    expect(run({ type: 'removeLayer', layer: 0 }).notice).toMatch(/vacía/)
    expect(currentDoc(run({ type: 'removeLayer', layer: 1 })).scene.layers).toHaveLength(1)
    expect(run({ type: 'removeLayer', layer: 9 }).history.past).toHaveLength(0)

    s = run({ type: 'moveLayer', layer: 0, dir: 'front' })
    expect(currentDoc(s).scene.layers.map((l) => l.depth)).toEqual([1, 0])
    expect(run({ type: 'moveLayer', layer: 0, dir: 'back' }).history.past).toHaveLength(0)

    s = run({ type: 'setAspect', aspect: '4/3' }, { type: 'setMascotEnabled', enabled: false })
    expect(currentDoc(s).scene.aspect).toBe('4/3')
    expect(currentDoc(s).mascotEnabled).toBe(false)
  })

  it('AC-ee-03: limits of layers and objects', () => {
    let s = run()
    for (let i = 0; i < 6; i++) s = entranceReducer(s, { type: 'addLayer' })
    expect(entranceReducer(s, { type: 'addLayer' }).notice).toMatch(/8 capas/)
    let full = run()
    for (let i = 0; i < 58; i++)
      full = entranceReducer(full, { type: 'add', visual: 1, layer: 1, x: 50, y: 90 })
    expect(
      entranceReducer(full, { type: 'add', visual: 1, layer: 1, x: 50, y: 90 }).notice,
    ).toMatch(/60/)
    expect(entranceReducer(full, { type: 'duplicate', layer: 0, index: 0 }).notice).toMatch(/60/)
  })

  it('AC-ee-14: hiding spots (add up to 12, move, side, remove)', () => {
    let s = run({ type: 'addSpot', x: 120, y: 30 })
    expect(currentDoc(s).mascotSpots).toEqual([{ x: 100, y: 30, side: 'left' }])
    s = entranceReducer(s, { type: 'moveSpot', index: 0, x: 20, y: 40 })
    s = entranceReducer(s, { type: 'spotSide', index: 0, side: 'bottom' })
    expect(currentDoc(s).mascotSpots[0]).toEqual({ x: 20, y: 40, side: 'bottom' })
    expect(entranceReducer(s, { type: 'moveSpot', index: 4, x: 1, y: 1 })).toBe(s)
    expect(entranceReducer(s, { type: 'spotSide', index: 4, side: 'left' })).toBe(s)
    expect(entranceReducer(s, { type: 'removeSpot', index: 4 })).toBe(s)
    expect(currentDoc(entranceReducer(s, { type: 'removeSpot', index: 0 })).mascotSpots).toEqual([])
    for (let i = 0; i < 11; i++) s = entranceReducer(s, { type: 'addSpot', x: i, y: 1 })
    expect(entranceReducer(s, { type: 'addSpot', x: 1, y: 1 }).notice).toMatch(/12/)
  })

  it('discard, replace, markSaved and select', () => {
    let s = run({ type: 'move', layer: 0, index: 0, x: 30, y: 50 })
    s = entranceReducer(s, { type: 'discard' })
    expect(isDirty(s)).toBe(false)
    expect(canUndo(s.history)).toBe(true)
    const other = doc()
    other.mascotEnabled = false
    s = entranceReducer(s, { type: 'replace', doc: other })
    expect(isDirty(s)).toBe(true)
    s = entranceReducer(s, { type: 'markSaved', doc: other, ratios: { 1: 3 } })
    expect(isDirty(s)).toBe(false)
    expect(s.ratios).toEqual({ 1: 3 })
    expect(canUndo(s.history)).toBe(false)
    expect(entranceReducer(s, { type: 'markSaved', doc: other }).ratios).toEqual({ 1: 3 })
    s = entranceReducer(s, { type: 'select', selection: { kind: 'spot', index: 0 } })
    expect(s.selection).toEqual({ kind: 'spot', index: 0 })
  })
})
