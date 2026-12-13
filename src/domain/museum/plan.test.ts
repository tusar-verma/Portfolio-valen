import { describe, expect, it } from 'vitest'

import { demoContext, demoMuseum } from './demo-museum'
import { planOf } from './plan'

describe('planOf', () => {
  it('ground floor: its nodes and edges (stairs too), doors with names, stairs up and down', () => {
    const p = planOf(demoMuseum(), demoContext(), 0)
    expect(p.name).toBe('Planta baja')
    expect(p.pieces.map((x) => ('node' in x.ref ? x.ref.node : x.ref.edge))).toEqual([
      'A',
      'B',
      'C',
      'D',
      'e0',
      'e1',
      'e2',
      'e3',
      'e4',
    ])
    expect(p.pieces.find((x) => 'edge' in x.ref && x.ref.edge === 'e0')!.outline).toEqual([
      [-360, -360],
      [-360, -2240],
      [360, -2240],
      [360, -360],
    ])
    expect(p.doors.map((d) => d.label)).toEqual(['Dibujo', 'Pintura', 'Escultura', 'Bocetos'])
    expect(p.doors[0]).toMatchObject({
      visible: true,
      at: [-360, -360 - 0.32 * 1880],
      normal: [1, 0],
      width: 150,
    })
    expect(p.stairs.map((s) => s.label)).toEqual(['↑ Primer piso', '↓ Subsuelo'])
    expect(p.bounds).toEqual({ x0: -3160, x1: 3640, z0: -4760, z1: 360 })
  })

  it('upper and lower floors show the stairs going back', () => {
    expect(planOf(demoMuseum(), demoContext(), 1).stairs.map((s) => [s.label, s.dir])).toEqual([
      ['↓ Planta baja', 'down'],
    ])
    expect(planOf(demoMuseum(), demoContext(), -1).stairs.map((s) => s.label)).toEqual([
      '↑ Planta baja',
    ])
  })

  it('marks doors the visitor does not see', () => {
    const ctx = demoContext()
    ctx.storage.enabled = false
    expect(planOf(demoMuseum(), ctx, -1).doors.find((d) => d.label === 'Depósito')!.visible).toBe(
      false,
    )
  })

  it('an empty floor has empty bounds; loops are ignored', () => {
    const g = demoMuseum()
    g.edges.push({
      id: 'self',
      kind: 'hall',
      a: { node: 'C', side: 'N' },
      b: { node: 'C', side: 'S' },
    })
    expect(planOf(g, demoContext(), 0).pieces).toHaveLength(9)
    expect(planOf(g, demoContext(), 2)).toMatchObject({
      name: 'Piso 2',
      pieces: [],
      bounds: { x0: 0, x1: 0, z0: 0, z1: 0 },
    })
  })
})
