import { describe, expect, it } from 'vitest'

import { seedMuseum } from '@/domain/museum/seed'
import type { MuseumContext } from '@/domain/museum/types'

import {
  edgeMid,
  fixturePoint,
  freeSides,
  nearestFloor,
  nearestFreeSide,
  nearestWall,
  nodeAt,
  nudgeSpot,
  spotLevel,
} from './plan-geometry'

const ctx: MuseumContext = {
  areas: [{ id: 1, name: 'Pintura', status: 'active' }],
  storage: { enabled: false },
  visuals: [],
}
const g = seedMuseum(ctx)

describe('plan geometry (editor)', () => {
  it('finds the crossing under a point and its free sides', () => {
    expect(nodeAt(g, 0, { x: 0, z: 0 })).toBe('entrada')
    expect(nodeAt(g, 0, { x: 50000, z: 0 })).toBeNull()
    expect(nodeAt(g, 1, { x: 0, z: 0 })).toBeNull()
    expect(freeSides(g, 'entrada')).not.toContain('N')
  })

  it('the nearest wall of a hall gives an along between 0 and 1 and its side', () => {
    const spot = nearestWall(g, 0, { x: -360, z: -1300 })
    expect(spot).toMatchObject({ edge: 'entrada', side: expect.stringMatching(/L|R/) })
    expect(nearestWall(g, 0, { x: 90000, z: 0 })).toBeNull()
    // un lado libre de un cruce
    expect(nearestWall(g, 0, { x: 0, z: 360 })).toEqual({ node: 'entrada', side: 'S' })
  })

  it('the nearest floor spot is inside a crossing or along a hall', () => {
    expect(nearestFloor(g, 0, { x: 100, z: -50 })).toEqual({ node: 'entrada', dx: 100, dz: -50 })
    expect(nearestFloor(g, 0, { x: 100, z: -1300 })).toMatchObject({ edge: 'entrada' })
    expect(nearestFloor(g, 0, { x: 90000, z: 0 })).toBeNull()
  })

  it('places fixtures, levels and mid points; broken refs give null', () => {
    const door = g.fixtures[0]
    expect(fixturePoint(g, door)).toHaveLength(2)
    expect(fixturePoint(g, { at: { edge: 'nada', along: 0.5, side: 'L' } })).toBeNull()
    expect(fixturePoint(g, { at: { node: 'entrada', dx: 10, dz: 0 } })).toEqual([10, 0])
    expect(spotLevel(g, { node: 'entrada', side: 'S' })).toBe(0)
    expect(spotLevel(g, { edge: 'entrada', along: 0.5, offset: 0 })).toBe(0)
    expect(spotLevel(g, { edge: 'nada', along: 0.5, offset: 0 })).toBeNull()
    expect(edgeMid(g, 'entrada')).toEqual([0, -1300])
    expect(edgeMid(g, 'nada')).toBeNull()
    expect(nearestFreeSide(g, 0, { x: 0, z: 380 })).toEqual({ node: 'entrada', side: 'S' })
    expect(nearestFreeSide(g, 0, { x: 0, z: 9000 })).toBeNull()
  })

  it('nudges wall and floor spots by a step', () => {
    const w = nudgeSpot(g, { edge: 'entrada', along: 0.5, side: 'L' }, 'E', 50)
    expect((w as { along: number }).along).toBeGreaterThan(0.5)
    expect(nudgeSpot(g, { node: 'entrada', side: 'S' }, 'W', 50)).toEqual({
      node: 'entrada',
      side: 'S',
      shift: -50,
    })
    expect(nudgeSpot(g, { node: 'entrada', dx: 0, dz: 0 }, 'S', 10)).toEqual({
      node: 'entrada',
      dx: 0,
      dz: 10,
    })
    const f = nudgeSpot(g, { edge: 'entrada', along: 0.5, offset: 0 }, 'E', 10)
    expect(f).toEqual({ edge: 'entrada', along: 0.5, offset: 10 })
    const f2 = nudgeSpot(g, { edge: 'entrada', along: 0.5, offset: 0 }, 'S', 100)
    expect((f2 as { along: number }).along).not.toBe(0.5)
  })
})
