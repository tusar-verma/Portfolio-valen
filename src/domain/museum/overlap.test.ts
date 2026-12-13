import { describe, expect, it } from 'vitest'

import { footprints, overlapIssues, penetration } from './overlap'
import type { MuseumGraph } from './types'

function cross(levelOfCrossing: number, firstKind: 'hall' | 'stairs' = 'hall'): MuseumGraph {
  return {
    schema: 1,
    floors: [
      { level: 0, name: 'Planta baja' },
      { level: 1, name: 'Primer piso' },
    ],
    nodes: [
      { id: 'A', x: 0, z: 0, level: 0 },
      { id: 'B', x: 0, z: -2000, level: firstKind === 'stairs' ? 1 : 0 },
      { id: 'C', x: -1500, z: -1000, level: levelOfCrossing },
      { id: 'D', x: 1500, z: -1000, level: levelOfCrossing },
    ],
    edges: [
      { id: 'ns', kind: firstKind, a: { node: 'A', side: 'N' }, b: { node: 'B', side: 'S' } },
      { id: 'we', kind: 'hall', a: { node: 'C', side: 'E' }, b: { node: 'D', side: 'W' } },
    ],
    finishes: {},
    fixtures: [],
    mascotSpots: [],
    entry: { node: 'A', facing: 'N' },
  }
}

describe('R-24 MG-06 overlap', () => {
  it('AC-mg-06: two halls crossing on the same floor → error on both', () => {
    expect(overlapIssues(cross(0)).map((i) => i.ref)).toEqual([{ edge: 'ns' }, { edge: 'we' }])
  })

  it('AC-mg-06: the same halls on different floors → valid', () => {
    expect(overlapIssues(cross(1))).toEqual([])
  })

  it('AC-mg-06: a hall under stairs, on their lower floor → error', () => {
    expect(overlapIssues(cross(0, 'stairs')).map((i) => i.ref)).toEqual([
      { edge: 'ns' },
      { edge: 'we' },
    ])
  })

  it('stairs also occupy their upper floor', () => {
    expect(overlapIssues(cross(1, 'stairs')).map((i) => i.ref)).toEqual([
      { edge: 'ns' },
      { edge: 'we' },
    ])
  })

  it('nodes 700 apart overlap; 720 apart only touch (valid); an edge touches its own nodes', () => {
    const g = cross(1)
    g.nodes[3] = { id: 'D', x: -800, z: -1000, level: 1 }
    g.edges.pop()
    expect(overlapIssues(g).map((i) => i.ref)).toEqual([{ node: 'C' }, { node: 'D' }])
    g.nodes[3]!.x = -780
    expect(overlapIssues(g)).toEqual([])
  })

  it('reports each piece once even if it overlaps several', () => {
    const g = cross(0)
    g.nodes.push({ id: 'X', x: 0, z: -1000, level: 0 })
    expect(overlapIssues(g).map((i) => i.ref)).toEqual([
      { node: 'X' },
      { edge: 'ns' },
      { edge: 'we' },
    ])
  })

  it('two nearby curves: their boxes meet but only the pieces that really overlap are reported', () => {
    const g = cross(1)
    g.nodes[1] = { id: 'B', x: 2000, z: -2000, level: 0 }
    g.nodes.push(
      { id: 'C2', x: 400, z: -1800, level: 0 },
      { id: 'D2', x: 2000, z: -3400, level: 0 },
    )
    g.edges[0] = {
      id: 'ns',
      kind: 'curve',
      a: { node: 'A', side: 'N' },
      b: { node: 'B', side: 'W' },
    }
    g.edges.push({
      id: 'in',
      kind: 'curve',
      a: { node: 'C2', side: 'N' },
      b: { node: 'D2', side: 'W' },
    })
    expect(overlapIssues(g).map((i) => i.ref)).toEqual([{ node: 'C2' }, { edge: 'ns' }])
  })

  it('penetration skips degenerate sides', () => {
    const sq: [number, number][] = [
      [0, 0],
      [10, 0],
      [10, 10],
      [0, 10],
    ]
    const tri: [number, number][] = [
      [5, 5],
      [5, 5],
      [20, 5],
      [20, 20],
    ]
    expect(penetration(sq, tri)).toBeGreaterThan(0)
  })

  it('a curve footprint is a strip of quads; skips degenerate sides', () => {
    const g = cross(1)
    g.nodes[1] = { id: 'B', x: 800, z: -800, level: 0 }
    g.edges[0] = {
      id: 'ns',
      kind: 'curve',
      a: { node: 'A', side: 'N' },
      b: { node: 'B', side: 'W' },
    }
    const fp = footprints(g).filter((f) => 'edge' in f.ref)
    expect(fp.length).toBeGreaterThan(10)
    expect(overlapIssues(g)).toEqual([])
  })
})
