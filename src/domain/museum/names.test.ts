import { describe, expect, it } from 'vitest'

import { demoContext, demoMuseum } from './demo-museum'
import { doorLabel, edgeName, floorName, nodeName } from './names'
import type { Door } from './types'

const g = demoMuseum()
const node = (id: string) => g.nodes.find((n) => n.id === id)!
const edge = (id: string) => g.edges.find((e) => e.id === id)!

describe('default names', () => {
  it('nodes: own name, or Cruce / Esquina / Fondo by number of edges', () => {
    expect(nodeName(g, node('A'))).toBe('Entrada')
    expect(nodeName(g, node('B'))).toBe('Cruce')
    expect(nodeName(g, node('H'))).toBe('Esquina')
    expect(nodeName(g, node('I'))).toBe('Fondo')
  })

  it('edges: own name, Pasillo, Pasillo curvo, Escalera al … (the floor away from the ground floor)', () => {
    expect(edgeName(g, edge('e0'))).toBe('Pasillo de entrada')
    expect(edgeName(g, edge('e1'))).toBe('Pasillo')
    expect(edgeName(g, edge('e2'))).toBe('Pasillo curvo')
    expect(edgeName(g, edge('e3'))).toBe('Escalera al primer piso')
    expect(edgeName(g, edge('e4'))).toBe('Escalera al subsuelo')
    const up = { ...edge('e3'), a: edge('e3').b, b: edge('e3').a }
    expect(edgeName(g, up)).toBe('Escalera al primer piso')
  })

  it('floorName falls back to a generic name', () => {
    expect(floorName(g, 3)).toBe('Piso 3')
  })

  it('doorLabel: area name, storage name or a generic one', () => {
    const ctx = demoContext()
    const door = (target: Door['target']): Door => ({
      id: 'x',
      kind: 'door',
      target,
      at: { node: 'A', side: 'S' },
    })
    expect(doorLabel(door({ area: 3 }), ctx)).toBe('Escultura')
    expect(doorLabel(door({ area: 99 }), ctx)).toBe('Sala')
    expect(doorLabel(door({ storage: true }), ctx)).toBe('Depósito')
    expect(
      doorLabel(door({ storage: true }), { ...ctx, storage: { enabled: true, name: 'Guardado' } }),
    ).toBe('Guardado')
    expect(doorLabel(door({ storage: true }), { ...ctx, storage: { enabled: true } })).toBe(
      'Depósito',
    )
  })
})
