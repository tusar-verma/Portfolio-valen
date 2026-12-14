import { describe, expect, it } from 'vitest'

import { demoContext, demoMuseum } from '@/domain/museum/demo-museum'
import { placeFixtures } from '@/domain/museum/geometry'
import { entryPosition, railOf } from '@/domain/museum/rails'
import { routeTo } from '@/domain/museum/route'

import { exitChoices, nearbyDoors, placeOf, yawOf } from './ui'
import {
  choose,
  follow,
  forward,
  isMoving,
  nudge,
  onwardExits,
  STEP,
  tick,
  turnAround,
  walkerAt,
} from './walker'

const g = demoMuseum()
const ctx = demoContext()
const len = (id: string) =>
  railOf(
    g,
    g.edges.find((e) => e.id === id)!,
  ).length

/** Avanza hasta que deja de moverse. */
const settle = (w: ReturnType<typeof walkerAt>) => {
  for (let i = 0; i < 200 && isMoving(w); i++) w = tick(g, w, 0.1)
  return w
}

describe('walker', () => {
  it('AC-mv-05: ▲ walks a few steps along the edge at 1100 u/s', () => {
    const w = forward(g, walkerAt(entryPosition(g)))
    expect(w.remaining).toBe(STEP)
    const half = tick(g, w, 0.2)
    expect(half.pos.s).toBeCloseTo(220)
    expect(settle(w).pos).toEqual({ edge: 'e0', s: STEP, dir: 1 })
  })

  it('AC-mv-05: at a crossing with several exits it stops and asks', () => {
    const w = settle(forward(g, walkerAt(entryPosition(g)), 10000))
    expect(w.choice).toBe('B')
    expect(w.pos).toEqual({ edge: 'e0', s: len('e0'), dir: 1 })
    expect(onwardExits(g, 'B', w.pos).map((x) => x.arrow)).toEqual(['←', '↑'])
    // ↑ sigue de frente
    expect(forward(g, w).pos.edge).toBe('e2')
    // ← elige el otro
    const left = choose(w, onwardExits(g, 'B', w.pos)[0])
    expect(left).toMatchObject({ choice: null, remaining: STEP, pos: { edge: 'e1' } })
  })

  it('AC-mv-05: ↑ at a crossing without a straight exit does nothing', () => {
    const w = { ...walkerAt({ edge: 'e0', s: len('e0'), dir: 1 as const }), choice: 'B' }
    const turned = { ...w, pos: { ...w.pos } }
    // mirando al oeste (llegó por e1 desde C): de frente no hay nada
    const fromC = { ...turned, pos: { edge: 'e1', s: 0, dir: -1 as const } }
    expect(forward(g, fromC)).toBe(fromC)
  })

  it('a corner with a single way on keeps walking', () => {
    const w = settle({ ...walkerAt({ edge: 'e3', s: len('e3') - 100, dir: 1 }), remaining: 400 })
    expect(w.choice).toBeNull()
    expect(w.pos).toMatchObject({ edge: 'e5', dir: 1 })
    expect(w.pos.s).toBeCloseTo(300)
  })

  it('a dead end stops and says so', () => {
    const w = settle({ ...walkerAt({ edge: 'e1', s: 0, dir: 1 }), remaining: 10000 })
    expect(w).toMatchObject({ deadEnd: true, choice: null })
    expect(forward(g, w).deadEnd).toBe(false)
  })

  it('↓ turns around and cuts a route', () => {
    const r = routeTo(g, entryPosition(g), 'd5')!
    const w = turnAround(follow(walkerAt(entryPosition(g)), r.legs, r.face))
    expect(w).toMatchObject({ legs: [], face: null, pos: { dir: -1 } })
    expect(turnAround(w).pos.dir).toBe(1)
  })

  it('AC-mv-06: "Llevame a…" walks the route and stops facing the door', () => {
    const r = routeTo(g, entryPosition(g), 'd5')!
    const w = settle(follow(walkerAt(entryPosition(g)), r.legs, r.face))
    expect(w.pos).toEqual(r.stop)
    expect(w.face).toEqual(r.face)
    expect(placeOf(g, w.pos).floor).toBe('Primer piso')
    // ya parado: una ruta vacía solo gira
    expect(follow(w, [], [1, 0])).toMatchObject({ face: [1, 0], legs: [] })
  })

  it('dragging moves at once; backwards it stops at the start of the edge', () => {
    const start = walkerAt({ edge: 'e0', s: 300, dir: 1 })
    expect(nudge(g, start, 200).pos.s).toBeCloseTo(500)
    expect(nudge(g, start, -500).pos.s).toBe(0)
    const atB = { ...walkerAt({ edge: 'e0', s: len('e0'), dir: 1 as const }), choice: 'B' }
    expect(nudge(g, atB, 100).pos.edge).toBe('e2')
  })
})

describe('bar logic (AC-mv-12)', () => {
  it('"Estás en": the node inside its square, the edge between, "En la escalera" on stairs', () => {
    expect(placeOf(g, entryPosition(g))).toEqual({
      floor: 'Planta baja',
      place: 'Entrada',
      level: 0,
    })
    expect(placeOf(g, { edge: 'e0', s: 1000, dir: 1 }).place).toBe('Pasillo de entrada')
    const mid = len('e3') / 2
    expect(placeOf(g, { edge: 'e3', s: mid, dir: 1 }).floor).toBe('En la escalera')
    expect(placeOf(g, { edge: 'e3', s: len('e3') - 400, dir: 1 }).level).toBe(1)
    expect(placeOf(g, { edge: 'e1', s: 1000, dir: 1 }).place).toBe('Pasillo')
  })

  it('AC-mv-05: the exit buttons carry the sign text', () => {
    const w = settle(forward(g, walkerAt(entryPosition(g)), 10000))
    const choices = exitChoices(g, ctx, 'B', w.pos)
    expect(choices.map((c) => c.label)).toEqual([
      '← Escultura · Bocetos',
      '↑ Grabado · Animación · y más',
    ])
    expect(choices[1].floors).toEqual(expect.arrayContaining(['↑ Primer piso']))
  })

  it('an exit that leads to no door shows the name of the edge', () => {
    const w = settle(forward(g, walkerAt(entryPosition(g)), 10000))
    const noDoors = { ...ctx, areas: [], storage: { enabled: false } }
    expect(exitChoices(g, noDoors, 'B', w.pos)[0].label).toBe('← Pasillo')
  })

  it('AC-mv-12: "Entrar a …" for the 2 nearest visible doors within 900 u', () => {
    const placements = placeFixtures(g, ctx)
    const links = ['d1', 'd2', 'd3'].map((id) => ({
      fixture: id,
      name: id,
      href: `/${id}`,
      visible: true,
    }))
    const near = nearbyDoors(g, { edge: 'e0', s: 900, dir: 1 }, placements, links)
    expect(near.map((d) => d.fixture)).toEqual(['d1', 'd2'])
    const hidden = links.map((l) => (l.fixture === 'd1' ? { ...l, visible: false } : l))
    expect(
      nearbyDoors(g, { edge: 'e0', s: 900, dir: 1 }, placements, hidden).map((d) => d.fixture),
    ).toEqual(['d2'])
    expect(nearbyDoors(g, entryPosition(g), placements, links)).toEqual([])
  })

  it('yaw: looking north is 0, east is −90°', () => {
    expect(yawOf([0, -1])).toBeCloseTo(0)
    expect(yawOf([1, 0])).toBeCloseTo(-Math.PI / 2)
  })
})
