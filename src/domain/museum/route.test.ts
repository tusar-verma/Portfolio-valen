import { describe, expect, it } from 'vitest'

import { ROUTE_STOP } from './constants'
import { demoMuseum } from './demo-museum'
import { entryPosition, railOf, railPoint } from './rails'
import { routeTo } from './route'
import type { MuseumGraph } from './types'

const g = demoMuseum()
const edge = (id: string) => g.edges.find((e) => e.id === id)!

describe('routeTo', () => {
  it('AC-mg-13: from the entry to a first-floor door goes up the stairs and stops 420 u before the door, facing it', () => {
    const r = routeTo(g, entryPosition(g), 'd5')!
    expect(r.legs.map((l) => l.edge)).toEqual(['e0', 'e2', 'e3', 'e5'])
    expect(r.stop.edge).toBe('e5')
    expect(r.stop.dir).toBe(1)
    // puerta en e5 a 0,35 del pasillo (2080): s = 360 + 728 = 1088 → para en 668
    expect(r.stop.s).toBeCloseTo(1088 - ROUTE_STOP)
    // mira en diagonal hacia la izquierda (pared W) y hacia adelante (N)
    expect(r.face[0]).toBeLessThan(0)
    expect(r.face[1]).toBeLessThan(0)
    expect(r.length).toBeGreaterThan(5000)
  })

  it('to a door on a node wall: stops on the edge that arrives, before the center', () => {
    const r = routeTo(g, entryPosition(g), 'd9')! // depósito, pared E del cruce I
    expect(r.legs.map((l) => l.edge)).toEqual(['e0', 'e2', 'e4', 'e6'])
    const len = railOf(g, edge('e6')).length
    expect(r.stop).toEqual({ edge: 'e6', s: len - 60, dir: 1 })
    expect(r.face).toEqual([1, 0])
  })

  it('to a door on the wall of the node behind: stops before its center, coming back', () => {
    const g2 = demoMuseum()
    g2.fixtures.push({
      id: 'back',
      kind: 'door',
      target: { storage: true },
      at: { node: 'A', side: 'S' },
    })
    const r = routeTo(g2, { edge: 'e0', s: 1000, dir: 1 }, 'back')!
    expect(r.legs).toEqual([{ edge: 'e0', from: 1000, to: 60 }])
    expect(r.stop.dir).toBe(-1)
    expect(r.face).toEqual([0, 1])
  })

  it('from the basement back to the ground floor: walks edges backwards (b → a)', () => {
    const r = routeTo(g, { edge: 'e6', s: 1000, dir: -1 }, 'd1')!
    expect(r.legs.map((l) => l.edge)).toEqual(['e6', 'e4', 'e2', 'e0'])
    const e4 = r.legs[1]!
    expect([e4.from, e4.to]).toEqual([railOf(g, edge('e4')).length, 0])
    expect(r.stop.dir).toBe(-1)
  })

  it('a door ahead on the same edge: goes straight there', () => {
    const r = routeTo(g, { edge: 'e0', s: 100, dir: 1 }, 'd2')!
    expect(r.legs).toEqual([{ edge: 'e0', from: 100, to: 360 + 0.6 * 1880 - ROUTE_STOP }])
  })

  it('a door behind on the same edge: approaches from the other side if shorter', () => {
    const r = routeTo(g, { edge: 'e0', s: 2500, dir: 1 }, 'd1')!
    expect(r.legs).toEqual([{ edge: 'e0', from: 2500, to: 360 + 0.32 * 1880 + ROUTE_STOP }])
    expect(r.stop.dir).toBe(-1)
  })

  it('leaving backwards through the start node when that is shorter', () => {
    const r = routeTo(g, { edge: 'e1', s: 300, dir: -1 }, 'd2')!
    expect(r.legs[0]).toEqual({ edge: 'e1', from: 300, to: 0 })
    expect(r.legs.at(-1)!.edge).toBe('e0')
    expect(railPoint(g, r.stop)[2]).toBeLessThan(0)
  })

  it('null for something that is not a door, a missing one, or an unreachable door', () => {
    expect(routeTo(g, entryPosition(g), 'f1')).toBeNull()
    expect(routeTo(g, entryPosition(g), 'nope')).toBeNull()
    const cut: MuseumGraph = {
      ...demoMuseum(),
      edges: demoMuseum().edges.filter((e) => e.id !== 'e2'),
    }
    expect(routeTo(cut, entryPosition(cut), 'd5')).toBeNull()
  })
})
