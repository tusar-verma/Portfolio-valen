import { describe, expect, it } from 'vitest'

import { FLOOR_HEIGHT, HALF_WIDTH } from './constants'
import { demoMuseum } from './demo-museum'
import { curvatureRadii, edgePath, pointAt, sidePoint, wallLine } from './path'

const g = demoMuseum()
const edge = (id: string) => g.edges.find((e) => e.id === id)!

describe('sidePoint', () => {
  it('is the middle of the side of the node square', () => {
    expect(sidePoint({ id: 'x', x: 100, z: 200, level: 0 }, 'E')).toEqual([100 + HALF_WIDTH, 200])
    expect(sidePoint({ id: 'x', x: 100, z: 200, level: 0 }, 'N')).toEqual([100, 200 - HALF_WIDTH])
  })
})

describe('edgePath', () => {
  it('straight hall: one segment from side to side at floor height', () => {
    const p = edgePath(g, edge('e0'))
    expect(p.points).toEqual([
      [0, 0, -360],
      [0, 0, -2240],
    ])
    expect(p.length).toBe(1880)
    expect(p.s).toEqual([0, 1880])
  })

  it('stairs: rise of one floor along the run', () => {
    const p = edgePath(g, edge('e3'))
    expect(p.points[0]).toEqual([2160, 0, -4400])
    expect(p.points[1]).toEqual([3640, FLOOR_HEIGHT, -4400])
    expect(p.run).toBe(1480)
    expect(p.length).toBeCloseTo(Math.hypot(1480, 750))
  })

  it('AC-mg-10: a curve leaves perpendicular to side a and arrives perpendicular to side b; longer than the chord', () => {
    const p = edgePath(g, edge('e2'))
    const [p0, p1] = [p.points[0]!, p.points[1]!]
    const [q1, q0] = [p.points.at(-2)!, p.points.at(-1)!]
    // sale hacia el N (−z) desde B
    expect(p0).toEqual([0, 0, -2960])
    expect(Math.abs(p1[0] - p0[0])).toBeLessThan(Math.abs(p1[2] - p0[2]))
    expect(p1[2]).toBeLessThan(p0[2])
    // llega a D por su lado W, yendo hacia +x
    expect(q0).toEqual([1440, 0, -4400])
    expect(Math.abs(q0[2] - q1[2])).toBeLessThan(Math.abs(q0[0] - q1[0]))
    expect(q0[0]).toBeGreaterThan(q1[0])
    const chord = Math.hypot(1440, 1440)
    expect(p.length).toBeGreaterThan(chord)
    // cuarto de círculo de radio 1440 ≈ 2262
    expect(p.length).toBeCloseTo((Math.PI / 2) * 1440, -1)
  })

  it('uses the bend handle: a tighter bend gives a shorter curve', () => {
    const tight = edgePath(g, { ...edge('e2'), bend: 0.3 })
    const open = edgePath(g, { ...edge('e2'), bend: 1 })
    expect(tight.length).toBeLessThan(open.length)
  })

  it('caches by graph and edge object', () => {
    expect(edgePath(g, edge('e2'))).toBe(edgePath(g, edge('e2')))
  })
})

describe('curvatureRadii', () => {
  it('a quarter circle has radius ≈ its size everywhere; a straight hall, infinite', () => {
    const radii = curvatureRadii(g, edge('e2'))
    for (const r of radii) expect(r).toBeGreaterThan(1300)
    expect(curvatureRadii(g, edge('e0'))).toEqual([Infinity])
  })
})

describe('pointAt', () => {
  it('interpolates position and gives the horizontal direction', () => {
    const p = edgePath(g, edge('e0'))
    const q = pointAt(p, 940)
    expect(q.p).toEqual([0, 0, -1300])
    expect(q.dir).toEqual([0, -1])
  })

  it('clamps to the ends', () => {
    const p = edgePath(g, edge('e0'))
    expect(pointAt(p, -5).p).toEqual([0, 0, -360])
    expect(pointAt(p, 99999).p).toEqual([0, 0, -2240])
  })

  it('a zero-length segment does not divide by zero', () => {
    const q = pointAt(
      {
        points: [
          [0, 0, 0],
          [0, 0, 0],
        ],
        s: [0, 0],
        tangents: [
          [1, 0],
          [1, 0],
        ],
      },
      0,
    )
    expect(q.p).toEqual([0, 0, 0])
  })

  it('on stairs: height follows the run', () => {
    const p = edgePath(g, edge('e3'))
    expect(pointAt(p, p.length / 2).p[1]).toBeCloseTo(FLOOR_HEIGHT / 2)
  })
})

describe('wallLine', () => {
  it('left and right walls of a straight hall are offset by half the width', () => {
    const left = wallLine(g, edge('e0'), 'L')
    const right = wallLine(g, edge('e0'), 'R')
    // yendo hacia el N, la izquierda es −x
    expect(left.points[0]).toEqual([-360, 0, -360])
    expect(right.points[0]).toEqual([360, 0, -360])
    expect(left.length).toBe(1880)
    // la normal mira hacia adentro del pasillo
    expect(left.normal(0)).toEqual([1, 0])
    expect(right.normal(0)).toEqual([-1, 0])
  })

  it('on a curve the inner wall is shorter than the outer one', () => {
    const l = wallLine(g, edge('e2'), 'L')
    const r = wallLine(g, edge('e2'), 'R')
    // de B (N) a D (W) dobla a la derecha: la derecha es la de adentro
    expect(r.length).toBeLessThan(l.length)
  })
})
