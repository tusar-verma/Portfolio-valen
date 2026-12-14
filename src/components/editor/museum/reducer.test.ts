import { describe, expect, it } from 'vitest'

import { seedMuseum } from '@/domain/museum/seed'
import type { MuseumContext, MuseumGraph } from '@/domain/museum/types'
import { validateMuseum } from '@/domain/museum/validate'

import {
  canRedoPlan,
  canUndoPlan,
  createPlanEditor,
  forSave,
  planReducer,
  type PlanAction,
  type PlanEditor,
} from './reducer'

const ctx: MuseumContext = {
  areas: [
    { id: 1, name: 'Pintura', status: 'active' },
    { id: 2, name: 'Dibujo', status: 'active' },
  ],
  storage: { enabled: true },
  visuals: [{ id: 50, category: 'frame', aspect: 1 }],
}
const start = (): PlanEditor => createPlanEditor(seedMuseum(ctx))
const run = (s: PlanEditor, ...actions: PlanAction[]) => actions.reduce(planReducer, s)
const g = (s: PlanEditor): MuseumGraph => s.history.present.graph
const node = (s: PlanEditor, id: string) => g(s).nodes.find((n) => n.id === id)!
const edge = (s: PlanEditor, id: string) => g(s).edges.find((e) => e.id === id)!
const errorsOf = (graph: MuseumGraph) =>
  validateMuseum(graph, ctx).filter((i) => i.level === 'error')

describe('plan editor reducer', () => {
  it('AC-pe-01: the seed museum starts valid and with an empty history', () => {
    const s = start()
    expect(errorsOf(g(s))).toEqual([])
    expect(canUndoPlan(s)).toBe(false)
  })

  it('AC-pe-01: addNode snaps to the 100 u grid and selects the new crossing', () => {
    const s = run(start(), { type: 'addNode', level: 0, x: 1234, z: 55 })
    const added = g(s).nodes.at(-1)!
    expect(added).toMatchObject({ x: 1200, z: 100, level: 0 })
    expect(s.selection).toEqual({ node: added.id })
    expect(canUndoPlan(s)).toBe(true)
  })

  it('AC-pe-02: moving a crossing that misaligns a straight hall turns it into a curve, with a notice', () => {
    const s = run(start(), { type: 'moveNode', id: 'oeste', x: -2800, z: -2000 })
    expect(node(s, 'oeste')).toMatchObject({ x: -2800, z: -2000 })
    expect(edge(s, 'pasillo-oeste').kind).toBe('curve')
    expect(s.notice).toMatch(/pasó a curva/)
  })

  it('AC-pe-02: moving along the hall keeps it straight', () => {
    const s = run(start(), { type: 'moveNode', id: 'oeste', x: -3010, z: -2600 })
    expect(node(s, 'oeste').x).toBe(-3000)
    expect(edge(s, 'pasillo-oeste').kind).toBe('hall')
    expect(errorsOf(g(s))).toEqual([])
  })

  it('AC-pe-02: connecting aligned crossings that face each other makes a straight hall; otherwise a curve', () => {
    let s = run(start(), { type: 'addNode', level: 0, x: -2800, z: -5000 })
    const n = g(s).nodes.at(-1)!.id
    s = run(s, { type: 'connect', a: { node: 'oeste', side: 'N' }, b: { node: n, side: 'S' } })
    expect(g(s).edges.at(-1)).toMatchObject({ kind: 'hall', a: { node: 'oeste' }, b: { node: n } })
    expect(errorsOf(g(s))).toEqual([])

    let c = run(start(), { type: 'addNode', level: 0, x: 2000, z: -1200 })
    const m = g(c).nodes.at(-1)!.id
    c = run(c, { type: 'connect', a: { node: 'entrada', side: 'E' }, b: { node: m, side: 'S' } })
    expect(g(c).edges.at(-1)!.kind).toBe('curve')
  })

  it('AC-pe-01: MG-02 connecting to a side that already has a hall does nothing', () => {
    const s = start()
    const after = run(s, {
      type: 'connect',
      a: { node: 'cruce', side: 'N' },
      b: { node: 'oeste', side: 'N' },
    })
    expect(after).toBe(s)
  })

  it('AC-pe-01: connectToEmpty creates a crossing where it was dropped and joins it facing back', () => {
    const s = run(start(), {
      type: 'connectToEmpty',
      from: { node: 'oeste', side: 'N' },
      x: -2790,
      z: -4980,
    })
    const n = g(s).nodes.at(-1)!
    expect(n).toMatchObject({ x: -2800, z: -5000, level: 0 })
    expect(g(s).edges.at(-1)).toMatchObject({ kind: 'hall', b: { node: n.id, side: 'S' } })
  })

  it('AC-pe-01: cutting a hall puts a crossing in the middle and keeps what hung on it', () => {
    const before = start()
    const doorsBefore = g(before).fixtures.filter((f) => 'edge' in f.at && f.at.edge === 'entrada')
    const s = run(before, { type: 'split', edge: 'entrada' })
    expect(g(s).nodes).toHaveLength(g(before).nodes.length + 1)
    expect(g(s).edges).toHaveLength(g(before).edges.length + 1)
    expect(g(s).edges.find((e) => e.id === 'entrada')).toBeUndefined()
    const mid = g(s).nodes.at(-1)!
    expect(mid).toMatchObject({ x: 0, z: -1300 })
    // las puertas siguen colgadas, en los tramos nuevos
    const doorIds = doorsBefore.map((d) => d.id)
    expect(g(s).fixtures.filter((f) => doorIds.includes(f.id))).toHaveLength(doorIds.length)
    expect(errorsOf(g(s))).toEqual([])
  })

  it('AC-pe-03: "Escalera ↑" from a ground crossing creates the first floor, a crossing 1500 u away and valid stairs', () => {
    const s = run(start(), { type: 'addStairs', node: 'rellano', side: 'E', dir: 1 })
    expect(g(s).floors.map((f) => f.level)).toContain(1)
    const top = g(s).nodes.at(-1)!
    // 1500 u de recorrido de escalera (lado a lado), ajustado a la grilla: centros a 2200
    expect(top).toMatchObject({ level: 1, x: 4000, z: -4400 })
    const stairs = g(s).edges.at(-1)!
    expect(stairs).toMatchObject({
      kind: 'stairs',
      a: { node: 'rellano', side: 'E' },
      b: { node: top.id, side: 'W' },
    })
    expect(errorsOf(g(s)).filter((i) => i.code === 'MG-05')).toEqual([])
  })

  it('AC-pe-04: deleting a hall sends its door and its frame to "Sin ubicar"; saving drops the frame', () => {
    let s = run(start(), {
      type: 'addDecor',
      visual: 50,
      mount: 'wall',
      at: { edge: 'entrada', along: 0.8, side: 'R' },
      width: 150,
    })
    const frame = g(s).fixtures.at(-1)!
    const doorOnWest = g(s).fixtures.find(
      (f) => f.kind === 'door' && 'edge' in f.at && f.at.edge === 'entrada',
    )!
    s = run(s, { type: 'deleteEdge', id: 'entrada' })
    expect(g(s).edges.find((e) => e.id === 'entrada')).toBeUndefined()
    expect(s.history.present.unplaced.map((f) => f.id).sort()).toEqual(
      [doorOnWest.id, frame.id].sort(),
    )
    expect(g(s).fixtures.find((f) => f.id === frame.id)).toBeUndefined()
    const out = forSave(s)
    expect(out.droppedDecor).toBe(1)
    expect(out.graph.fixtures.find((f) => f.id === doorOnWest.id)).toBeUndefined()
  })

  it('AC-pe-01: a loose door can be hung again on a wall', () => {
    let s = run(start(), { type: 'deleteEdge', id: 'entrada' })
    const loose = s.history.present.unplaced[0]
    s = run(s, { type: 'hangDoor', id: loose.id, at: { edge: 'curva', along: 0.5, side: 'L' } })
    expect(s.history.present.unplaced).toEqual([])
    expect(g(s).fixtures.find((f) => f.id === loose.id)?.at).toEqual({
      edge: 'curva',
      along: 0.5,
      side: 'L',
    })
  })

  it('AC-pe-01: a door from the library (an area without one) is hung with a new id', () => {
    let s = run(start(), { type: 'removeFixture', id: g(start()).fixtures[0].id })
    const target = (g(start()).fixtures[0] as { target: unknown }).target
    s = run(s, {
      type: 'addDoor',
      target: target as { area: number },
      at: { edge: 'curva', along: 0.5, side: 'R' },
    })
    expect(g(s).fixtures.at(-1)).toMatchObject({ kind: 'door', target })
  })

  it('AC-pe-01: moving and updating a fixture; finishes of the museum and of a piece', () => {
    const first = g(start()).fixtures[0]
    let s = run(start(), {
      type: 'moveFixture',
      id: first.id,
      at: { edge: 'entrada', along: 0.2, side: 'L' },
    })
    expect(g(s).fixtures[0].at).toEqual({ edge: 'entrada', along: 0.2, side: 'L' })
    s = run(s, { type: 'updateFixture', id: first.id, patch: { width: 180 } })
    expect(g(s).fixtures[0]).toMatchObject({ width: 180 })
    s = run(s, { type: 'setFinish', scope: { museum: true }, kind: 'wall', visual: 7 })
    expect(g(s).finishes.wall).toBe(7)
    s = run(s, { type: 'setFinish', scope: { edge: 'entrada' }, kind: 'floor', visual: 8 })
    expect(edge(s, 'entrada').finishes).toEqual({ floor: 8 })
    s = run(s, { type: 'setFinish', scope: { edge: 'entrada' }, kind: 'floor', visual: null })
    expect(edge(s, 'entrada').finishes).toEqual({})
  })

  it('AC-pe-01: deleting a crossing removes its halls; entry, floors, names and bend', () => {
    let s = run(start(), { type: 'deleteNode', id: 'oeste' })
    expect(g(s).nodes.find((n) => n.id === 'oeste')).toBeUndefined()
    expect(g(s).edges.find((e) => e.id === 'pasillo-oeste')).toBeUndefined()
    s = run(s, { type: 'setEntry', node: 'cruce', facing: 'N' })
    expect(g(s).entry).toEqual({ node: 'cruce', facing: 'N' })
    s = run(s, { type: 'addFloor', level: -1 })
    expect(g(s).floors.map((f) => f.level)).toEqual([0, -1])
    s = run(s, { type: 'renameFloor', level: -1, name: 'Sótano' })
    expect(g(s).floors[1].name).toBe('Sótano')
    s = run(s, { type: 'updateEdge', id: 'curva', patch: { name: 'La curva', bend: 0.8 } })
    expect(edge(s, 'curva')).toMatchObject({ name: 'La curva', bend: 0.8 })
    s = run(s, { type: 'updateNode', id: 'cruce', patch: { name: 'El cruce' } })
    expect(node(s, 'cruce').name).toBe('El cruce')
  })

  it('AC-pe-01: every gesture is one history entry; undo, redo, discard and reset', () => {
    let s = run(start(), { type: 'addNode', level: 0, x: 0, z: 2000 })
    s = run(s, { type: 'moveNode', id: 'oeste', x: -3000, z: -2600 })
    expect(s.history.past).toHaveLength(2)
    s = run(s, { type: 'undo' })
    expect(node(s, 'oeste').x).toBe(-2800)
    expect(canRedoPlan(s)).toBe(true)
    s = run(s, { type: 'redo' })
    expect(node(s, 'oeste').x).toBe(-3000)
    const saved = s.saved
    s = run(s, { type: 'discard' })
    expect(g(s)).toEqual(saved)
    expect(canUndoPlan(s)).toBe(true)
    s = run(s, { type: 'replace', graph: seedMuseum(ctx) })
    expect(g(s)).toEqual(seedMuseum(ctx))
    s = run(s, { type: 'markSaved', graph: g(s) })
    expect(s.saved).toEqual(g(s))
    // AC-pe-04: tras guardar, lo suelto deja de contar
    let d = run(start(), { type: 'deleteEdge', id: 'entrada' })
    expect(d.history.present.unplaced.length).toBeGreaterThan(0)
    d = run(d, { type: 'markSaved', graph: g(d) })
    expect(d.history.present.unplaced).toEqual([])
    const other = run(d, { type: 'markSaved', graph: seedMuseum(ctx) })
    expect(other.history).toBe(d.history)
  })

  it('selection and Esc do not touch the history', () => {
    let s = run(start(), { type: 'select', selection: { edge: 'curva' } })
    expect(s.selection).toEqual({ edge: 'curva' })
    expect(canUndoPlan(s)).toBe(false)
    s = run(s, { type: 'select', selection: null })
    expect(s.selection).toBeNull()
  })
})

describe('plan editor reducer · mascot spots (P5.T7, F-14)', () => {
  it('AC-mas-12: add, move, update and remove a hiding spot; each is one history entry', () => {
    let s = run(start(), { type: 'addSpot', at: { edge: 'pasillo-oeste', along: 0.3, side: 'L' } })
    const spot = g(s).mascotSpots.at(-1)!
    expect(spot).toMatchObject({ height: 120, side: 'left', at: { edge: 'pasillo-oeste' } })
    expect(s.selection).toEqual({ spot: spot.id })
    s = run(s, { type: 'moveSpot', id: spot.id, at: { edge: 'curva', along: 0.5, side: 'R' } })
    expect(g(s).mascotSpots.at(-1)!.at).toEqual({ edge: 'curva', along: 0.5, side: 'R' })
    s = run(s, { type: 'updateSpot', id: spot.id, patch: { height: 300, side: 'bottom' } })
    expect(g(s).mascotSpots.at(-1)).toMatchObject({ height: 300, side: 'bottom' })
    s = run(s, { type: 'updateSpot', id: spot.id, patch: { height: 900 } })
    expect(g(s).mascotSpots.at(-1)!.height).toBe(500)
    const n = g(s).mascotSpots.length
    s = run(s, { type: 'removeSpot', id: spot.id })
    expect(g(s).mascotSpots).toHaveLength(n - 1)
    expect(s.selection).toBeNull()
    expect(s.history.past).toHaveLength(5)
    // ids que no existen: nada
    expect(run(s, { type: 'removeSpot', id: 'nada' })).toBe(s)
    expect(run(s, { type: 'moveSpot', id: 'nada', at: spot.at })).toBe(s)
    expect(run(s, { type: 'updateSpot', id: 'nada', patch: {} })).toBe(s)
  })

  it('AC-mas-12: a spot on stairs is an MG-16 error', () => {
    let s = run(start(), { type: 'addStairs', node: 'rellano', side: 'E', dir: 1 })
    const stairs = g(s).edges.at(-1)!.id
    s = run(s, { type: 'addSpot', at: { edge: stairs, along: 0.5, side: 'L' } })
    expect(errorsOf(g(s)).map((i) => i.code)).toContain('MG-16')
  })
})
