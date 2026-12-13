import { describe, expect, it } from 'vitest'

import { demoContext, demoMuseum } from './demo-museum'
import { fixtureIssues, visibleFixtures } from './fixtures'
import type {
  Decor,
  Fixture,
  MuseumContext,
  MuseumGraph,
  MuseumMascotSpot,
  MuseumRuleCode,
} from './types'

/** Pasillo recto A → B (1280 de pared), con una escalera de B a C y un piso arriba. */
function base(fixtures: Fixture[] = [], mascotSpots: MuseumMascotSpot[] = []): MuseumGraph {
  return {
    schema: 1,
    floors: [
      { level: 0, name: 'Planta baja' },
      { level: 1, name: 'Primer piso' },
    ],
    nodes: [
      { id: 'A', x: 0, z: 0, level: 0 },
      { id: 'B', x: 0, z: -2000, level: 0 },
      { id: 'C', x: 0, z: -4200, level: 1 },
    ],
    edges: [
      { id: 'h', kind: 'hall', a: { node: 'A', side: 'N' }, b: { node: 'B', side: 'S' } },
      { id: 's', kind: 'stairs', a: { node: 'B', side: 'N' }, b: { node: 'C', side: 'S' } },
    ],
    finishes: {},
    fixtures,
    mascotSpots,
    entry: { node: 'A', facing: 'N' },
  }
}

const ctx = (patch: Partial<MuseumContext> = {}): MuseumContext => ({
  areas: [
    { id: 1, name: 'Dibujo', status: 'active' },
    { id: 2, name: 'Pintura', status: 'active' },
    { id: 3, name: 'Escultura', status: 'disabled' },
  ],
  storage: { enabled: true },
  visuals: [
    { id: 10, category: 'door', aspect: 2 },
    { id: 11, category: 'door', aspect: 4 },
    { id: 101, category: 'frame', aspect: 1 },
    { id: 102, category: 'decoration', aspect: 2 },
    { id: 103, category: 'decoration', aspect: 0.5 },
  ],
  ...patch,
})

/** Puertas de las áreas 1 y 2 que no molestan (para que no aparezca MG-10). */
const doors12: Fixture[] = [
  { id: 'd1', kind: 'door', target: { area: 1 }, at: { node: 'A', side: 'S' } },
  { id: 'd2', kind: 'door', target: { area: 2 }, at: { node: 'A', side: 'E' } },
]

const run = (
  fixtures: Fixture[],
  code: MuseumRuleCode,
  spots: MuseumMascotSpot[] = [],
  c = ctx(),
) =>
  fixtureIssues(base([...doors12, ...fixtures], spots), c)
    .filter((i) => i.code === code)
    .map((i) => i.ref)

const decor = (id: string, d: Omit<Decor, 'id' | 'kind'>): Decor => ({ id, kind: 'decor', ...d })

describe('R-26 MG-08 walls', () => {
  it('AC-mg-08: a door on stairs, one that does not fit its wall, or one over another → error', () => {
    expect(
      run(
        [
          {
            id: 'x',
            kind: 'door',
            target: { storage: true },
            at: { edge: 's', along: 0.5, side: 'L' },
          },
        ],
        'MG-08',
      ),
    ).toEqual([{ fixture: 'x' }])
    expect(
      run(
        [
          {
            id: 'x',
            kind: 'door',
            target: { storage: true },
            at: { edge: 'h', along: 0.01, side: 'L' },
          },
        ],
        'MG-08',
      ),
    ).toEqual([{ fixture: 'x' }])
    expect(
      run(
        [
          {
            id: 'x',
            kind: 'door',
            target: { storage: true },
            at: { edge: 'h', along: 0.5, side: 'L' },
          },
          decor('y', {
            visual: 101,
            mount: 'wall',
            at: { edge: 'h', along: 0.55, side: 'L' },
            width: 100,
            base: 100,
          }),
        ],
        'MG-08',
      ),
    ).toEqual([{ fixture: 'x' }, { fixture: 'y' }])
  })

  it('a door too tall for the wall, or on a node side that has an edge → error', () => {
    expect(
      run(
        [
          {
            id: 'x',
            kind: 'door',
            target: { storage: true },
            visual: 11,
            at: { edge: 'h', along: 0.5, side: 'R' },
          },
        ],
        'MG-08',
      ),
    ).toEqual([{ fixture: 'x' }])
    expect(
      run(
        [{ id: 'x', kind: 'door', target: { storage: true }, at: { node: 'A', side: 'N' } }],
        'MG-08',
      ),
    ).toEqual([{ fixture: 'x' }])
  })

  it('node walls: shift moves the thing along; it must still fit', () => {
    const at = (shift: number): Fixture[] => [
      { id: 'x', kind: 'door', target: { storage: true }, at: { node: 'A', side: 'W', shift } },
    ]
    expect(run(at(200), 'MG-08')).toEqual([])
    expect(run(at(300), 'MG-08')).toEqual([{ fixture: 'x' }])
  })

  it('AC-mg-18: a frame over a label on the same wall without overlapping in height → valid; overlapping → error', () => {
    const label = decor('lab', {
      visual: 103,
      mount: 'wall',
      at: { edge: 'h', along: 0.5, side: 'R' },
      width: 100,
      base: 100,
    })
    const frame = (b: number) =>
      decor('fr', {
        visual: 101,
        mount: 'wall',
        at: { edge: 'h', along: 0.5, side: 'R' },
        width: 100,
        base: b,
      })
    expect(run([label, frame(170)], 'MG-08')).toEqual([])
    expect(run([label, frame(160)], 'MG-08')).toEqual([{ fixture: 'lab' }, { fixture: 'fr' }])
  })

  it('AC-mg-18: something 20 u over the lintel of a door → error; 40 u → valid', () => {
    const door: Fixture = {
      id: 'x',
      kind: 'door',
      target: { storage: true },
      visual: 10,
      at: { edge: 'h', along: 0.5, side: 'L' },
    }
    const over = (b: number) =>
      decor('o', {
        visual: 103,
        mount: 'wall',
        at: { edge: 'h', along: 0.5, side: 'L' },
        width: 100,
        base: b,
      })
    expect(run([door, over(320)], 'MG-08')).toEqual([{ fixture: 'x' }, { fixture: 'o' }])
    expect(run([door, over(340)], 'MG-08')).toEqual([])
  })

  it('a wall decoration without base sits on the floor', () => {
    expect(
      run(
        [
          decor('o', {
            visual: 101,
            mount: 'wall',
            at: { edge: 'h', along: 0.5, side: 'L' },
            width: 100,
          }),
        ],
        'MG-08',
      ),
    ).toEqual([])
  })

  it('a wall decoration above the wall height → error', () => {
    expect(
      run(
        [
          decor('o', {
            visual: 101,
            mount: 'wall',
            at: { edge: 'h', along: 0.5, side: 'L' },
            width: 100,
            base: 450,
          }),
        ],
        'MG-08',
      ),
    ).toEqual([{ fixture: 'o' }])
  })

  it('uses the area door drawing when the door has none', () => {
    const c = ctx({
      areas: [{ id: 1, name: 'Dibujo', status: 'active', door: 11 }, ctx().areas[1]!],
    })
    const issues = fixtureIssues(base(doors12), c).filter((i) => i.code === 'MG-08')
    // aspecto 4 → 600 de alto: no entra
    expect(issues.map((i) => i.ref)).toEqual([{ fixture: 'd1' }])
    const s = ctx({ storage: { enabled: true, door: 11 } })
    const st: Fixture = {
      id: 'x',
      kind: 'door',
      target: { storage: true },
      at: { edge: 'h', along: 0.5, side: 'L' },
    }
    expect(run([st], 'MG-08', [], s)).toEqual([{ fixture: 'x' }])
  })
})

describe('R-27 MG-09 / R-28 MG-10 / R-29 MG-11 doors and areas', () => {
  it('AC-mg-09: two doors to the same area → error', () => {
    expect(
      run(
        [{ id: 'x', kind: 'door', target: { area: 1 }, at: { edge: 'h', along: 0.5, side: 'L' } }],
        'MG-09',
      ),
    ).toEqual([{ fixture: 'x' }])
  })

  it('two storage doors, or a door to an area that does not exist → error', () => {
    const st = (id: string, along: number): Fixture => ({
      id,
      kind: 'door',
      target: { storage: true },
      at: { edge: 'h', along, side: 'L' },
    })
    expect(run([st('x', 0.3), st('y', 0.7)], 'MG-09')).toEqual([{ fixture: 'y' }])
    expect(
      run(
        [{ id: 'x', kind: 'door', target: { area: 99 }, at: { edge: 'h', along: 0.5, side: 'L' } }],
        'MG-09',
      ),
    ).toEqual([{ fixture: 'x' }])
  })

  it('AC-mg-09: an active area without a door → warning', () => {
    const issues = fixtureIssues(base([doors12[0]!]), ctx()).filter((i) => i.code === 'MG-10')
    expect(issues).toEqual([expect.objectContaining({ level: 'warning', ref: { area: 2 } })])
  })

  it('AC-mg-09: a door of a disabled area → warning, and visibleFixtures leaves it out', () => {
    const d3: Fixture = {
      id: 'x',
      kind: 'door',
      target: { area: 3 },
      at: { edge: 'h', along: 0.5, side: 'L' },
    }
    const issues = fixtureIssues(base([...doors12, d3]), ctx()).filter((i) => i.code === 'MG-11')
    expect(issues).toEqual([expect.objectContaining({ level: 'warning', ref: { fixture: 'x' } })])
    expect(visibleFixtures(base([...doors12, d3]), ctx()).map((f) => f.id)).toEqual(['d1', 'd2'])
  })

  it('the storage door with storage disabled → warning and not visible; a door to a missing area is not visible', () => {
    const st: Fixture = {
      id: 'x',
      kind: 'door',
      target: { storage: true },
      at: { edge: 'h', along: 0.5, side: 'L' },
    }
    const ghost: Fixture = {
      id: 'g',
      kind: 'door',
      target: { area: 99 },
      at: { edge: 'h', along: 0.2, side: 'R' },
    }
    const off = ctx({ storage: { enabled: false } })
    expect(run([st], 'MG-11', [], off)).toEqual([{ fixture: 'x' }])
    const lamp = decor('l', {
      visual: 103,
      mount: 'ceilingFlat',
      at: { node: 'A', dx: 0, dz: 0 },
      width: 50,
    })
    expect(visibleFixtures(base([...doors12, st, ghost, lamp]), off).map((f) => f.id)).toEqual([
      'd1',
      'd2',
      'l',
    ])
    expect(visibleFixtures(base([...doors12, st]), ctx()).map((f) => f.id)).toEqual([
      'd1',
      'd2',
      'x',
    ])
  })
})

describe('R-31 MG-13 floor', () => {
  const plant = (id: string, at: Decor['at'], width = 62) =>
    decor(id, { visual: 102, mount: 'floor', at, width })

  it('AC-mg-19: a standing plant 100 u from the center of a hall → error; at 250 → valid', () => {
    expect(run([plant('p', { edge: 'h', along: 0.5, offset: 100 })], 'MG-13')).toEqual([
      { fixture: 'p' },
    ])
    expect(run([plant('p', { edge: 'h', along: 0.5, offset: -250 })], 'MG-13')).toEqual([])
  })

  it('AC-mg-19: a rug lying in the center of a node → valid; a plant on stairs → error', () => {
    const rug = decor('r', {
      visual: 101,
      mount: 'floorFlat',
      at: { node: 'B', dx: 0, dz: 0 },
      width: 300,
      rotation: 45,
    })
    expect(run([rug], 'MG-13')).toEqual([])
    expect(run([plant('p', { edge: 's', along: 0.5, offset: 250 })], 'MG-13')).toEqual([
      { fixture: 'p' },
    ])
  })

  it('outside the floor, or two plants too close → error', () => {
    expect(run([plant('p', { edge: 'h', along: 0.5, offset: 340 })], 'MG-13')).toEqual([
      { fixture: 'p' },
    ])
    expect(run([plant('p', { edge: 'h', along: 0, offset: 250 })], 'MG-13')).toEqual([
      { fixture: 'p' },
    ])
    expect(
      run(
        [
          plant('p', { edge: 'h', along: 0.5, offset: 250 }),
          plant('q', { edge: 'h', along: 0.52, offset: 250 }),
        ],
        'MG-13',
      ),
    ).toEqual([{ fixture: 'p' }, { fixture: 'q' }])
  })

  it('in a node: not in the pass band towards a side with an edge; corners are fine', () => {
    expect(run([plant('p', { node: 'A', dx: 0, dz: -250 })], 'MG-13')).toEqual([{ fixture: 'p' }])
    expect(run([plant('p', { node: 'A', dx: 250, dz: -250 })], 'MG-13')).toEqual([])
    expect(run([plant('p', { node: 'A', dx: 340, dz: 0 })], 'MG-13')).toEqual([{ fixture: 'p' }])
    // B tiene tramos al N y al S: el centro es parte del paso
    expect(run([plant('p', { node: 'B', dx: 0, dz: 0 })], 'MG-13')).toEqual([{ fixture: 'p' }])
  })

  it('things on different floors never collide', () => {
    expect(
      run(
        [plant('p', { node: 'A', dx: 250, dz: -250 }), plant('q', { node: 'C', dx: 250, dz: 250 })],
        'MG-13',
      ),
    ).toEqual([])
  })

  it('a rug that sticks out of the floor → error', () => {
    const rug = decor('r', {
      visual: 101,
      mount: 'floorFlat',
      at: { edge: 'h', along: 0.5, offset: 200 },
      width: 400,
    })
    expect(run([rug], 'MG-13')).toEqual([{ fixture: 'r' }])
  })
})

describe('R-32 MG-14 ceiling', () => {
  const lamp = (id: string, drop: number, at: Decor['at'] = { edge: 'h', along: 0.5, offset: 0 }) =>
    decor(id, { visual: 103, mount: 'ceiling', at, width: 100, drop })

  it('AC-mg-20: a lamp hanging down to 300 u from the floor → error; to 340 → valid', () => {
    expect(run([lamp('l', 200)], 'MG-14')).toEqual([{ fixture: 'l' }])
    expect(run([lamp('l', 160)], 'MG-14')).toEqual([])
  })

  it('AC-mg-20: two flat roses overlapping → valid; two hanging lamps touching → error', () => {
    const rose = (id: string) =>
      decor(id, { visual: 101, mount: 'ceilingFlat', at: { node: 'A', dx: 0, dz: 0 }, width: 200 })
    expect(run([rose('a'), rose('b')], 'MG-14')).toEqual([])
    expect(
      run([lamp('a', 100), lamp('b', 100, { edge: 'h', along: 0.52, offset: 0 })], 'MG-14'),
    ).toEqual([{ fixture: 'a' }, { fixture: 'b' }])
  })

  it('the drawing must fit under the ceiling (height ≤ drop); default drop = its height', () => {
    expect(run([lamp('l', 20)], 'MG-14')).toEqual([{ fixture: 'l' }])
    expect(
      run(
        [
          decor('l', {
            visual: 103,
            mount: 'ceiling',
            at: { node: 'A', dx: 0, dz: 0 },
            width: 100,
          }),
        ],
        'MG-14',
      ),
    ).toEqual([])
  })

  it('on stairs the ceiling is flat at the upper floor: more room at the bottom', () => {
    expect(run([lamp('l', 600, { edge: 's', along: 0.1, offset: 0 })], 'MG-14')).toEqual([])
    expect(run([lamp('l', 600, { edge: 's', along: 0.9, offset: 0 })], 'MG-14')).toEqual([
      { fixture: 'l' },
    ])
  })

  it('a flat rose that sticks out of the ceiling → error', () => {
    expect(
      run(
        [
          decor('r', {
            visual: 101,
            mount: 'ceilingFlat',
            at: { node: 'A', dx: 300, dz: 0 },
            width: 200,
          }),
        ],
        'MG-14',
      ),
    ).toEqual([{ fixture: 'r' }])
  })
})

describe('R-34 MG-16 mascot spots', () => {
  const door: Fixture = {
    id: 'x',
    kind: 'door',
    target: { storage: true },
    visual: 10,
    at: { edge: 'h', along: 0.5, side: 'L' },
  }
  // la puerta ocupa 565–715 a lo largo de la pared (1280 · 0,5 ± 75) y 0–300 de alto
  const spot = (along: number, height = 0, at?: MuseumMascotSpot['at']): MuseumMascotSpot => ({
    id: 'm',
    at: at ?? { edge: 'h', along, side: 'L' },
    height,
    side: 'left',
  })

  it('AC-mas-12: inside a door → error; at its border → valid', () => {
    expect(run([door], 'MG-16', [spot(0.5, 100)])).toEqual([{ spot: 'm' }])
    expect(run([door], 'MG-16', [spot(565 / 1280, 100)])).toEqual([])
    expect(run([door], 'MG-16', [spot(0.5, 300)])).toEqual([])
  })

  it('AC-mas-12: on stairs, above the wall, or on a node side with an edge → error', () => {
    expect(run([], 'MG-16', [spot(0.5, 0, { edge: 's', along: 0.5, side: 'L' })])).toEqual([
      { spot: 'm' },
    ])
    expect(run([], 'MG-16', [spot(0.5, 600)])).toEqual([{ spot: 'm' }])
    expect(run([], 'MG-16', [spot(0.5, 0, { node: 'A', side: 'N' })])).toEqual([{ spot: 'm' }])
    expect(run([], 'MG-16', [spot(1.2)])).toEqual([{ spot: 'm' }])
  })
})

describe('demo museum', () => {
  it('has no fixture issues and all its doors are visible', () => {
    expect(fixtureIssues(demoMuseum(), demoContext())).toEqual([])
    expect(
      visibleFixtures(demoMuseum(), demoContext()).filter((f) => f.kind === 'door'),
    ).toHaveLength(9)
  })
})
