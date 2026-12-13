import { describe, expect, it } from 'vitest'

import { demoContext, demoMuseum } from './demo-museum'
import type { MuseumGraph, MuseumIssue, MuseumRuleCode } from './types'
import { hasErrors, validateMuseum } from './validate'

const errors = (issues: MuseumIssue[]) => issues.filter((i) => i.level === 'error')
const codes = (issues: MuseumIssue[]) => issues.map((i) => i.code)
const only = (issues: MuseumIssue[], code: MuseumRuleCode) => issues.filter((i) => i.code === code)

/** Dos cruces unidos por un pasillo, en planta baja, sin puertas. */
function small(): MuseumGraph {
  return {
    schema: 1,
    floors: [{ level: 0, name: 'Planta baja' }],
    nodes: [
      { id: 'A', x: 0, z: 0, level: 0 },
      { id: 'B', x: 0, z: -2000, level: 0 },
    ],
    edges: [{ id: 'e', kind: 'hall', a: { node: 'A', side: 'N' }, b: { node: 'B', side: 'S' } }],
    finishes: {},
    fixtures: [],
    mascotSpots: [],
    entry: { node: 'A', facing: 'N' },
  }
}
const noAreas = () => ({ ...demoContext(), areas: [], storage: { enabled: false } })

describe('validateMuseum', () => {
  it('AC-mg-01: the demo F museum (3 floors, a curve, 2 stairs) has no errors nor warnings', () => {
    expect(validateMuseum(demoMuseum(), demoContext())).toEqual([])
  })

  it('a small valid museum only warns about the empty dead end (MG-12)', () => {
    const issues = validateMuseum(small(), noAreas())
    expect(codes(issues)).toEqual(['MG-12'])
    expect(issues[0]).toMatchObject({ level: 'warning', ref: { node: 'B' } })
    expect(hasErrors(issues)).toBe(false)
  })

  describe('R-19 MG-01 format', () => {
    it('AC-mg-02: repeated ids, broken references, off-grid x and undeclared floor → one error each, with its reference', () => {
      const g = small()
      g.nodes.push({ id: 'A', x: 1000, z: 0, level: 0 })
      g.nodes[1]!.x = 50
      g.nodes.push({ id: 'Z', x: 3000, z: 0, level: 2 })
      g.edges.push({
        id: 'e2',
        kind: 'hall',
        a: { node: 'B', side: 'N' },
        b: { node: 'nope', side: 'S' },
      })
      const issues = validateMuseum(g, noAreas())
      expect(issues.every((i) => i.code === 'MG-01' && i.level === 'error')).toBe(true)
      expect(issues.map((i) => i.ref)).toEqual([
        { node: 'B' },
        { node: 'A' },
        { node: 'Z' },
        { edge: 'e2' },
      ])
    })

    it('unknown schema, bad floors, missing entry and limits', () => {
      const g = { ...small(), schema: 2 } as unknown as MuseumGraph
      g.floors.push(
        { level: 0, name: 'Otra' },
        { level: 9, name: 'Alto' },
        { level: 0.5, name: 'Medio' },
      )
      g.entry = { node: 'X', facing: 'N' }
      g.nodes = [
        ...g.nodes,
        ...Array.from({ length: 60 }, (_, i) => ({
          id: `n${i}`,
          x: 10000 + i * 1000,
          z: 0,
          level: 0,
        })),
      ]
      const refs = validateMuseum(g, noAreas()).map((i) => i.ref)
      expect(refs).toEqual([
        { graph: true },
        { floor: 0 },
        { floor: 9 },
        { floor: 0.5 },
        { graph: true },
        { node: 'X' },
      ])
    })

    it('rejects non-finite numbers, unknown kinds and sides, bad spots and wrong visuals', () => {
      const g = small()
      g.nodes[0]!.z = Number.NaN
      g.edges.push({
        id: 'k',
        kind: 'ramp' as 'hall',
        a: { node: 'A', side: 'X' as 'N' },
        b: { node: 'B', side: 'N' },
      })
      g.edges.push({
        id: 'bnd',
        kind: 'curve',
        a: { node: 'A', side: 'W' },
        b: { node: 'B', side: 'W' },
        bend: Infinity,
      })
      g.edges.push({
        id: 'e',
        kind: 'hall',
        a: { node: 'A', side: 'E' },
        b: { node: 'B', side: 'E' },
      })
      g.fixtures = [
        { id: 'f1', kind: 'door', target: { area: 1 }, at: { edge: 'zz', along: 0.5, side: 'L' } },
        {
          id: 'f2',
          kind: 'door',
          target: { area: 1 },
          at: { edge: 'e', along: 0.5, offset: 0 } as never,
        },
        {
          id: 'f3',
          kind: 'decor',
          visual: 999,
          mount: 'wall',
          at: { edge: 'e', along: 0.5, side: 'L' },
          width: 100,
        },
        {
          id: 'f4',
          kind: 'decor',
          visual: 101,
          mount: 'floor',
          at: { edge: 'e', along: 0.5, side: 'L' },
          width: 100,
        },
        {
          id: 'f5',
          kind: 'decor',
          visual: 201,
          mount: 'wall',
          at: { edge: 'e', along: 0.5, side: 'L' },
          width: 100,
        },
        {
          id: 'f6',
          kind: 'door',
          target: { area: 1 },
          visual: 101,
          at: { edge: 'e', along: 0.5, side: 'L' },
        },
        {
          id: 'f7',
          kind: 'decor',
          visual: 101,
          mount: 'wall',
          at: { edge: 'e', along: Number.NaN, side: 'L' },
          width: 100,
        },
        {
          id: 'f8',
          kind: 'decor',
          visual: 102,
          mount: 'floor',
          at: { node: 'nope', dx: 0, dz: 0 },
          width: 50,
        },
        {
          id: 'f9',
          kind: 'decor',
          visual: 102,
          mount: 'hover' as 'floor',
          at: { node: 'A', dx: 0, dz: 0 },
          width: 50,
        },
        {
          id: 'f1',
          kind: 'decor',
          visual: 102,
          mount: 'floor',
          at: { node: 'A', dx: 0, dz: 0 },
          width: -1,
        },
        { id: 'fa', kind: 'door', target: { area: 1 }, width: 0, at: { node: 'A', side: 'W' } },
        {
          id: 'fb',
          kind: 'door',
          target: { area: 1 },
          at: { node: 'A', side: 'W', shift: Number.NaN },
        },
      ]
      g.mascotSpots = [
        { id: 'm', at: { node: 'A', side: 'Q' as 'N' }, height: 0, side: 'left' },
        { id: 'm', at: { edge: 'e', along: 0.5, side: 'L' }, height: 0, side: 'up' as 'left' },
      ]
      const refs = validateMuseum(g, demoContext()).map((i) => i.ref)
      expect(refs).toEqual([
        { node: 'A' },
        { edge: 'k' },
        { edge: 'bnd' },
        { edge: 'e' },
        { fixture: 'f1' },
        { fixture: 'f2' },
        { fixture: 'f3' },
        { fixture: 'f4' },
        { fixture: 'f5' },
        { fixture: 'f6' },
        { fixture: 'f7' },
        { fixture: 'f8' },
        { fixture: 'f9' },
        { fixture: 'f1' },
        { fixture: 'fa' },
        { fixture: 'fb' },
        { spot: 'm' },
        { spot: 'm' },
      ])
    })

    it('limits for edges, fixtures and mascot spots', () => {
      const g = small()
      g.edges = Array.from({ length: 81 }, (_, i) => ({ ...g.edges[0]!, id: `e${i}` }))
      g.fixtures = Array.from({ length: 251 }, (_, i) => ({
        id: `f${i}`,
        kind: 'decor' as const,
        visual: 103,
        mount: 'ceilingFlat' as const,
        at: { node: 'A', dx: 0, dz: 0 },
        width: 10,
      }))
      g.mascotSpots = Array.from({ length: 41 }, (_, i) => ({
        id: `m${i}`,
        at: { node: 'A', side: 'S' as const },
        height: 0,
        side: 'left' as const,
      }))
      const issues = validateMuseum(g, noAreas())
      expect(issues.filter((i) => 'graph' in i.ref)).toHaveLength(3)
    })
  })

  it('AC-mg-03 R-20 MG-02: two edges on the same side of a node → error on that node; a loop on itself → error', () => {
    const g = small()
    g.nodes.push({ id: 'C', x: 0, z: -4000, level: 0 })
    g.edges.push({
      id: 'dup',
      kind: 'curve',
      a: { node: 'A', side: 'N' },
      b: { node: 'C', side: 'S' },
    })
    g.edges.push({
      id: 'self',
      kind: 'curve',
      a: { node: 'B', side: 'E' },
      b: { node: 'B', side: 'W' },
    })
    const issues = only(validateMuseum(g, noAreas()), 'MG-02')
    expect(issues.map((i) => i.ref)).toEqual([{ node: 'A' }, { edge: 'self' }])
  })

  describe('AC-mg-04 R-21 MG-03 / R-23 MG-05', () => {
    it('straight hall between misaligned nodes → error', () => {
      const g = small()
      g.nodes[1]!.x = 100
      expect(only(validateMuseum(g, noAreas()), 'MG-03').map((i) => i.ref)).toEqual([{ edge: 'e' }])
    })

    it('sides that do not face each other → error', () => {
      const g = small()
      g.edges[0]!.a.side = 'S'
      g.edges[0]!.b.side = 'N'
      expect(codes(errors(validateMuseum(g, noAreas())))).toContain('MG-03')
      const h = small()
      h.edges[0]!.b.side = 'E'
      expect(codes(errors(validateMuseum(h, noAreas())))).toContain('MG-03')
    })

    it('a straight hall between different floors, or shorter than 200 → error', () => {
      const g = small()
      g.floors.push({ level: 1, name: 'Primer piso' })
      g.nodes[1]!.level = 1
      expect(codes(errors(validateMuseum(g, noAreas())))).toContain('MG-03')
      const h = small()
      h.nodes[1]!.z = -800
      expect(only(validateMuseum(h, noAreas()), 'MG-03')).toHaveLength(1)
    })

    it('stairs with a run of 980 or between floors 0 and 2 → error; with 1180 between 0 and 1 → valid', () => {
      const stairs = (z: number, level: number) => {
        const g = small()
        g.floors.push({ level: 1, name: 'Primer piso' }, { level: 2, name: 'Segundo piso' })
        g.nodes[1] = { id: 'B', x: 0, z, level }
        g.edges[0]!.kind = 'stairs'
        return only(validateMuseum(g, noAreas()), 'MG-05')
      }
      expect(stairs(-1700, 1)).toHaveLength(1)
      expect(stairs(-1900, 2)).toHaveLength(1)
      expect(stairs(-1900, 1)).toEqual([])
      expect(stairs(-1900, 0)).toHaveLength(1)
    })

    it('stairs need facing, aligned sides like a straight hall', () => {
      const g = small()
      g.floors.push({ level: 1, name: 'Primer piso' })
      g.nodes[1] = { id: 'B', x: 200, z: -2000, level: 1 }
      g.edges[0]!.kind = 'stairs'
      expect(only(validateMuseum(g, noAreas()), 'MG-05')).toHaveLength(1)
    })
  })

  describe('AC-mg-05 R-22 MG-04 curves', () => {
    const curve = (bx: number, bz: number, bend?: number, bLevel = 0) => {
      const g = small()
      g.floors.push({ level: 1, name: 'Primer piso' })
      g.nodes[1] = { id: 'B', x: bx, z: bz, level: bLevel }
      g.edges[0] = {
        id: 'e',
        kind: 'curve',
        a: { node: 'A', side: 'N' },
        b: { node: 'B', side: 'W' },
        bend,
      }
      return only(validateMuseum(g, noAreas()), 'MG-04')
    }

    it('an L curve with bend 0.552 at 2000 u → valid', () => {
      expect(curve(2000, -2000)).toEqual([])
    })

    it('nodes 340 u apart (side to side) → radius error', () => {
      expect(curve(700, -700).map((i) => i.message)).toEqual([expect.stringContaining('radio')])
    })

    it('bend outside 0.3–1, a different floor, or too short → error', () => {
      expect(curve(2000, -2000, 0.2)).toHaveLength(1)
      expect(curve(2000, -2000, 1.2)).toHaveLength(1)
      expect(curve(2000, -2000, undefined, 1)).toHaveLength(1)
      const g = small()
      g.nodes[1] = { id: 'B', x: 800, z: 0, level: 0 }
      g.edges[0] = {
        id: 'e',
        kind: 'curve',
        a: { node: 'A', side: 'E' },
        b: { node: 'B', side: 'W' },
      }
      expect(only(validateMuseum(g, noAreas()), 'MG-04').map((i) => i.message)).toEqual([
        expect.stringContaining('corta'),
      ])
    })
  })

  describe('AC-mg-07 R-25 MG-07 connected', () => {
    it('a loose node → error', () => {
      const g = small()
      g.nodes.push({ id: 'L', x: 5000, z: 0, level: 0 })
      expect(only(validateMuseum(g, noAreas()), 'MG-07').map((i) => i.ref)).toEqual([{ node: 'L' }])
    })

    it('entry facing a side without edge → error', () => {
      const g = small()
      g.entry.facing = 'E'
      expect(only(validateMuseum(g, noAreas()), 'MG-07').map((i) => i.ref)).toEqual([{ node: 'A' }])
    })
  })

  it('R-30 MG-12: a dead end with something on its edge or node is not warned', () => {
    const g = small()
    g.fixtures = [
      {
        id: 'l',
        kind: 'decor',
        visual: 103,
        mount: 'ceilingFlat',
        at: { node: 'B', dx: 0, dz: 0 },
        width: 50,
      },
    ]
    expect(validateMuseum(g, noAreas())).toEqual([])
    g.fixtures = [
      {
        id: 'l',
        kind: 'decor',
        visual: 101,
        mount: 'wall',
        at: { edge: 'e', along: 0.5, side: 'L' },
        width: 50,
        base: 100,
      },
    ]
    expect(validateMuseum(g, noAreas())).toEqual([])
    g.fixtures = []
    g.mascotSpots = [{ id: 'm', at: { node: 'B', side: 'N' }, height: 0, side: 'left' }]
    expect(validateMuseum(g, noAreas())).toEqual([])
  })

  describe('AC-mg-21 R-33 MG-15 finishes', () => {
    it('a floor finish on walls → error; a missing or archived one falls back (no error)', () => {
      const g = small()
      g.finishes = { wall: 202, floor: 202, ceiling: 777, runner: null }
      g.nodes[0]!.finishes = { wall: 201, floor: undefined }
      g.nodes[1]!.finishes = { floor: 201 }
      g.edges[0]!.finishes = { runner: 101 }
      const issues = only(validateMuseum(g, noAreas()), 'MG-15')
      expect(issues.map((i) => i.ref)).toEqual([{ graph: true }, { node: 'B' }, { edge: 'e' }])
    })
  })
})
