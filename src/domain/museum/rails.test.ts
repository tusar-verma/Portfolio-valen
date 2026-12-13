import { describe, expect, it } from 'vitest'

import { FLOOR_HEIGHT } from './constants'
import { demoMuseum } from './demo-museum'
import { arrowFor, entryPosition, exitsAt, heading, railOf, railPoint, slope, step } from './rails'

const g = demoMuseum()
const edge = (id: string) => g.edges.find((e) => e.id === id)!

describe('rails', () => {
  it('a rail goes from the center of a to the center of b', () => {
    const r = railOf(g, edge('e0'))
    expect(r.points[0]).toEqual([0, 0, 0])
    expect(r.points.at(-1)).toEqual([0, 0, -2600])
    expect(r.length).toBe(2600)
    expect([r.start, r.end]).toEqual([360, 2240])
    expect(railOf(g, edge('e0'))).toBe(r)
  })

  it('entryPosition: center of the entry node, looking at entry.facing', () => {
    const pos = entryPosition(g)
    expect(pos).toEqual({ edge: 'e0', s: 0, dir: 1 })
    expect(heading(g, pos)).toEqual([0, -1])
    expect(railPoint(g, pos)).toEqual([0, 0, 0])
  })

  it('heading turns around with dir', () => {
    expect(heading(g, { edge: 'e0', s: 1000, dir: -1 })).toEqual([0, 1])
  })

  it('AC-mg-14: step does not go past the end of the edge and reports the node reached', () => {
    expect(step(g, { edge: 'e0', s: 2500, dir: 1 }, 500)).toEqual({
      pos: { edge: 'e0', s: 2600, dir: 1 },
      node: 'B',
    })
    expect(step(g, { edge: 'e0', s: 100, dir: 1 }, -500)).toEqual({
      pos: { edge: 'e0', s: 0, dir: 1 },
      node: 'A',
    })
    expect(step(g, { edge: 'e0', s: 100, dir: -1 }, 50)).toEqual({
      pos: { edge: 'e0', s: 50, dir: -1 },
      node: null,
    })
  })

  it('AC-mg-14: exitsAt gives ← ↑ → depending on where one looks', () => {
    // llegando a B desde la entrada (mirando al N)
    const fromSouth = exitsAt(g, 'B', [0, -1])
    expect(fromSouth.map((x) => [x.arrow, x.edge])).toEqual([
      ['←', 'e1'],
      ['↑', 'e2'],
      ['↓', 'e0'],
    ])
    // llegando desde el oeste (mirando al E)
    expect(exitsAt(g, 'B', [1, 0]).map((x) => x.arrow)).toEqual(['←', '→', '↓'])
    expect(fromSouth[0]!.start).toEqual({ edge: 'e1', s: 0, dir: 1 })
    expect(fromSouth[2]!.start).toEqual({ edge: 'e0', s: 2600, dir: -1 })
  })

  it('arrowFor picks the closest direction', () => {
    expect(arrowFor([0, -1], [0.9, -0.1])).toBe('→')
  })

  it('slope: up or down only on the stairs part of the rail', () => {
    const r = railOf(g, edge('e3'))
    expect(slope(g, { edge: 'e3', s: r.length / 2, dir: 1 })).toBe('up')
    expect(slope(g, { edge: 'e3', s: r.length / 2, dir: -1 })).toBe('down')
    expect(slope(g, { edge: 'e3', s: 100, dir: 1 })).toBe('flat')
    expect(slope(g, { edge: 'e0', s: 1000, dir: 1 })).toBe('flat')
    expect(railPoint(g, { edge: 'e3', s: r.length, dir: 1 })[1]).toBe(FLOOR_HEIGHT)
  })
})
