import { describe, expect, it } from 'vitest'

import { DEFAULT_RUNNER_WIDTH, FLOOR_HEIGHT, MAX_STEP_RISE, WALL_HEIGHT } from './constants'
import { demoContext, demoMuseum } from './demo-museum'
import { museumGeometry, resolveFinish, rotate, type Quad } from './geometry'
import type { MuseumContext, MuseumGraph } from './types'

const key = (x: number, z: number) =>
  `${Math.round(x * 1000) / 1000},${Math.round(z * 1000) / 1000}`
const cross = (a: number[], b: number[]) => [
  a[1]! * b[2]! - a[2]! * b[1]!,
  a[2]! * b[0]! - a[0]! * b[2]!,
  a[0]! * b[1]! - a[1]! * b[0]!,
]
const sub = (a: number[], b: number[]) => a.map((x, i) => x - b[i]!)
const of = (quads: Quad[], role: Quad['role'], piece?: string) =>
  quads.filter(
    (q) =>
      q.role === role &&
      (piece === undefined || ('node' in q.piece ? q.piece.node : q.piece.edge) === piece),
  )

describe('museumGeometry', () => {
  const geo = museumGeometry(demoMuseum(), demoContext())

  it('every quad is wound counterclockwise as seen from its normal side', () => {
    for (const q of geo.quads) {
      const w = cross(sub(q.v[1], q.v[0]), sub(q.v[2], q.v[0]))
      expect(w[0]! * q.normal[0] + w[1]! * q.normal[1] + w[2]! * q.normal[2]).toBeGreaterThan(0)
    }
  })

  it('AC-mg-11: closes with a wall every node side without an edge', () => {
    expect(of(geo.quads, 'wall', 'A')).toHaveLength(3)
    expect(of(geo.quads, 'wall', 'B')).toHaveLength(1)
    expect(of(geo.quads, 'wall', 'D')).toHaveLength(1)
    expect(of(geo.quads, 'wall', 'I')).toHaveLength(3)
  })

  it('AC-mg-11: no gaps between edge walls and node walls (every wall end is shared by exactly two walls)', () => {
    const ends = new Map<string, number>()
    for (const q of geo.quads.filter((x) => x.role === 'wall' || x.role === 'stairWall')) {
      // los dos vértices de abajo (los de menor altura en cada extremo)
      const bottom = [...q.v].sort((p, r) => p[1] - r[1]).slice(0, 2)
      for (const p of bottom) ends.set(key(p[0], p[2]), (ends.get(key(p[0], p[2])) ?? 0) + 1)
    }
    const odd = [...ends].filter(([, n]) => n !== 2)
    // la curva se muestrea: sus vértices intermedios también los comparten dos paredes
    expect(odd).toEqual([])
  })

  it('stairs: risers and treads climb one floor; flat ceiling at the upper floor; a lintel at the low end', () => {
    const treads = of(geo.quads, 'tread', 'e3')
    expect(treads).toHaveLength(Math.ceil(FLOOR_HEIGHT / MAX_STEP_RISE))
    expect(Math.max(...treads.flatMap((q) => q.v.map((p) => p[1])))).toBeCloseTo(FLOOR_HEIGHT)
    expect(of(geo.quads, 'riser', 'e3')).toHaveLength(treads.length)
    const ceiling = of(geo.quads, 'ceiling', 'e3')[0]!
    expect(ceiling.v.every((p) => p[1] === FLOOR_HEIGHT + WALL_HEIGHT)).toBe(true)
    const lintel = of(geo.quads, 'lintel', 'e3')[0]!
    expect(lintel.v.map((p) => p[1]).sort((a, b) => a - b)).toEqual([500, 500, 1250, 1250])
    // escalera que baja (e4: de planta baja al subsuelo): el dintel queda en el extremo de abajo
    const down = of(geo.quads, 'lintel', 'e4')[0]!
    expect(Math.min(...down.v.map((p) => p[1]))).toBe(-FLOOR_HEIGHT + WALL_HEIGHT)
    expect(of(geo.quads, 'stairWall', 'e3')).toHaveLength(2)
  })

  it('the runner follows halls, curves, nodes and treads', () => {
    expect(of(geo.quads, 'runner', 'e0')).toHaveLength(1)
    expect(of(geo.quads, 'runner', 'e2')).toHaveLength(24)
    expect(of(geo.quads, 'runner', 'B')).toHaveLength(4) // centro + 3 brazos
    expect(of(geo.quads, 'runner', 'e3')).toHaveLength(treads())
    const r = of(geo.quads, 'runner', 'e0')[0]!
    const xs = r.v.map((p) => p[0])
    expect(Math.max(...xs) - Math.min(...xs)).toBe(DEFAULT_RUNNER_WIDTH)
    expect(r.uv.map((u) => u[1]).sort((a, b) => a - b)).toEqual([0, 0, 240, 240])
  })

  const treads = () => Math.ceil(FLOOR_HEIGHT / MAX_STEP_RISE)

  it('AC-mg-21: an edge with its own wall finish uses it; the rest uses the museum one', () => {
    const g = demoMuseum()
    g.finishes = { wall: 201, floor: 202 }
    g.edges[0]!.finishes = { wall: 299 }
    const ctx: MuseumContext = {
      ...demoContext(),
      visuals: [
        ...demoContext().visuals,
        { id: 299, category: 'surface', surface: { kind: 'wall', repeat: 300 } },
      ],
    }
    const quads = museumGeometry(g, ctx).quads
    expect(new Set(of(quads, 'wall', 'e0').map((q) => q.finish))).toEqual(new Set([299]))
    expect(new Set(of(quads, 'wall', 'e1').map((q) => q.finish))).toEqual(new Set([201]))
    expect(new Set(of(quads, 'floor', 'B').map((q) => q.finish))).toEqual(new Set([202]))
    expect(new Set(of(quads, 'ceiling', 'B').map((q) => q.finish))).toEqual(new Set([null]))
  })

  it('AC-mg-21: texture coordinates of two walls in a row continue (no jump at the joint)', () => {
    // pared E del cruce A (x = 360, z de 360 a −360) y pared derecha del pasillo e0 (x = 360, z de −360 a −2240)
    const nodeWall = of(geo.quads, 'wall', 'A').find((q) => q.v.every((p) => p[0] === 360))!
    const hallWall = of(geo.quads, 'wall', 'e0').find((q) => q.v.every((p) => p[0] === 360))!
    const uAt = (q: Quad, z: number) => q.uv[q.v.findIndex((p) => p[2] === z && p[1] === 0)]![0]
    expect(uAt(nodeWall, -360)).toBe(uAt(hallWall, -360))
    // y crece hacia la derecha de quien mira la pared (mirando al E, la derecha es +z)
    expect(uAt(nodeWall, 360) - uAt(nodeWall, -360)).toBe(720)
  })

  it('curve walls: u grows along the wall by its length', () => {
    const walls = of(geo.quads, 'wall', 'e2')
    expect(walls).toHaveLength(48)
    for (const q of walls) {
      const us = q.uv.map((u) => u[0])
      expect(Math.max(...us) - Math.min(...us)).toBeGreaterThan(0)
    }
  })

  it('runner null in a piece removes it there only', () => {
    const g = demoMuseum()
    g.edges[0]!.finishes = { runner: null }
    const quads = museumGeometry(g, demoContext()).quads
    expect(of(quads, 'runner', 'e0')).toHaveLength(0)
    expect(of(quads, 'runner', 'e1')).toHaveLength(1)
  })

  it('runner width comes from its drawing (repeat × aspect)', () => {
    const g = demoMuseum()
    g.finishes = { runner: 301 }
    const ctx: MuseumContext = {
      ...demoContext(),
      visuals: [
        { id: 301, category: 'surface', surface: { kind: 'runner', repeat: 200 }, aspect: 1.5 },
      ],
    }
    const r = of(museumGeometry(g, ctx).quads, 'runner', 'e0')[0]!
    const xs = r.v.map((p) => p[0])
    expect(Math.max(...xs) - Math.min(...xs)).toBe(300)
  })

  it('skips loops on the same node (MG-02)', () => {
    const g: MuseumGraph = demoMuseum()
    g.edges.push({
      id: 'self',
      kind: 'hall',
      a: { node: 'C', side: 'N' },
      b: { node: 'C', side: 'S' },
    })
    g.nodes.push({ id: 'Z', x: 9000, z: 0, level: 0 })
    const quads = museumGeometry(g, demoContext()).quads
    expect(quads.some((q) => 'edge' in q.piece && q.piece.edge === 'self')).toBe(false)
    // un cruce suelto: cuatro paredes y sin alfombra
    expect(of(quads, 'wall', 'Z')).toHaveLength(4)
    expect(of(quads, 'runner', 'Z')).toHaveLength(0)
  })
})

describe('resolveFinish', () => {
  const ctx = (): MuseumContext => ({
    ...demoContext(),
    visuals: [
      { id: 1, category: 'surface', surface: { kind: 'wall', repeat: 100 } },
      { id: 2, category: 'surface', surface: { kind: 'wall', repeat: 100 }, archived: true },
      { id: 3, category: 'frame' },
    ],
  })
  it('own, then museum, then provisional; archived, missing or wrong ones fall back', () => {
    const g = demoMuseum()
    g.finishes = { wall: 1 }
    expect(resolveFinish(g, ctx(), undefined, 'wall')).toEqual({ draw: true, finish: 1 })
    expect(resolveFinish(g, ctx(), { wall: 2 }, 'wall')).toEqual({ draw: true, finish: null })
    expect(resolveFinish(g, ctx(), { wall: 3 }, 'wall')).toEqual({ draw: true, finish: null })
    expect(resolveFinish(g, ctx(), { wall: 9 }, 'wall')).toEqual({ draw: true, finish: null })
    expect(resolveFinish(g, ctx(), {}, 'floor')).toEqual({ draw: true, finish: null })
    expect(resolveFinish(g, ctx(), { runner: null }, 'runner')).toEqual({
      draw: false,
      finish: null,
    })
  })
})

describe('placements', () => {
  const geo = museumGeometry(demoMuseum(), demoContext())
  const fx = (id: string) => geo.fixtures.find((f) => f.id === id)!

  it('doors and wall decorations sit on their wall, facing into the hall', () => {
    const d1 = fx('d1') // e0 izquierda (x = −360), mirando al E
    expect(d1.anchor[0]).toBe(-359)
    expect(d1.normal).toEqual([1, 0, 0])
    expect(d1.anchor[1]).toBe(0)
    expect([d1.width, d1.height]).toEqual([150, 300])
    expect(d1.target).toEqual({ area: 1 })
    const f1 = fx('f1') // cuadro a 200 del piso, pared derecha
    expect(f1.anchor[1]).toBe(200)
    expect(f1.normal).toEqual([-1, 0, 0])
    expect(f1.height).toBe(150)
    const d9 = fx('d9') // depósito, pared E del cruce I (subsuelo)
    expect(d9.anchor).toEqual([4400 + 359, -FLOOR_HEIGHT, -2200])
    expect(d9.level).toBe(-1)
  })

  it('standing decorations face the center of the hall; flats lie on the floor or ceiling', () => {
    const p2 = fx('p2') // e1 (hacia el W), 270 a la izquierda
    expect(p2.normal[2]).toBeLessThan(0)
    expect(p2.forward).toBeNull()
    const l1 = fx('l1') // plafón pegado al techo del cruce B
    expect(l1.anchor).toEqual([0, WALL_HEIGHT - 2, -2600])
    expect(l1.normal).toEqual([0, -1, 0])
    expect(l1.forward).toEqual([0, -1])
  })

  it('hanging, rotated, centered and node-placed decorations', () => {
    const g = demoMuseum()
    g.fixtures = [
      {
        id: 'h',
        kind: 'decor',
        visual: 103,
        mount: 'ceiling',
        at: { node: 'B', dx: 200, dz: 0 },
        width: 100,
        drop: 150,
      },
      {
        id: 'c',
        kind: 'decor',
        visual: 102,
        mount: 'floor',
        at: { node: 'C', dx: 0, dz: 0 },
        width: 50,
      },
      {
        id: 'o',
        kind: 'decor',
        visual: 102,
        mount: 'floor',
        at: { edge: 'e0', along: 0.5, offset: 0 },
        width: 50,
        rotation: 90,
      },
      {
        id: 'r',
        kind: 'decor',
        visual: 101,
        mount: 'floorFlat',
        at: { edge: 'e0', along: 0.5, offset: 0 },
        width: 200,
        rotation: 90,
      },
      {
        id: 's',
        kind: 'decor',
        visual: 101,
        mount: 'floorFlat',
        at: { node: 'A', dx: 0, dz: 0 },
        width: 200,
      },
      {
        id: 'k',
        kind: 'decor',
        visual: 103,
        mount: 'ceiling',
        at: { node: 'B', dx: -200, dz: 0 },
        width: 100,
      },
      {
        id: 'w',
        kind: 'decor',
        visual: 101,
        mount: 'wall',
        at: { node: 'C', side: 'N' },
        width: 100,
      },
    ]
    const p = museumGeometry(g, demoContext()).fixtures
    const by = (id: string) => p.find((x) => x.id === id)!
    expect(by('h').anchor[1]).toBe(WALL_HEIGHT - 150)
    expect(by('h').normal).toEqual([-1, 0, 0])
    expect(by('k').anchor[1]).toBe(WALL_HEIGHT - 100)
    expect(by('c').normal).toEqual([0, 0, 1])
    // en el centro del pasillo mira hacia a (S), girado 90° → W
    expect(by('o').normal).toEqual([-1, 0, 0])
    expect(by('r').forward).toEqual([1, 0])
    expect(by('r').anchor[1]).toBe(2)
    expect(by('s').anchor[1]).toBe(2.01)
    expect(by('w').anchor[1]).toBe(0)
  })

  it('mascot spots: on the wall at their height', () => {
    const m1 = geo.spots[0]!
    expect(m1).toMatchObject({ id: 'm1', side: 'left', normal: [1, 0, 0] })
    expect(m1.anchor[0]).toBe(-359)
  })

  it('rotate turns clockwise seen from above', () => {
    expect(rotate([0, -1], 90)).toEqual([1, 0])
  })
})
