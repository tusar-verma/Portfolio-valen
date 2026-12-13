import { describe, expect, it } from 'vitest'

import { demoContext, demoMuseum } from './demo-museum'
import { signsAt } from './signs'

describe('signsAt', () => {
  it('AC-mg-12: at the T of the demo, arriving from the entry: "← Escultura · Bocetos" and "↑ Grabado · Animación · y más"', () => {
    const signs = signsAt(demoMuseum(), demoContext(), 'B')
    const fromEntry = signs.find((s) => s.from === 'S')!
    expect(fromEntry.lines.map((l) => [l.arrow, l.names, l.more])).toEqual([
      ['←', ['Escultura', 'Bocetos'], false],
      ['↑', ['Grabado', 'Animación'], true],
    ])
    expect(fromEntry.lines[1]!.floors).toEqual([
      { level: 1, name: 'Primer piso', dir: 'up' },
      { level: -1, name: 'Subsuelo', dir: 'down' },
    ])
    expect(fromEntry.lines[0]!.floors).toEqual([])
  })

  it('one sign per side with an edge; arriving from the west the entry is to the right', () => {
    const signs = signsAt(demoMuseum(), demoContext(), 'B')
    expect(signs.map((s) => s.from)).toEqual(['N', 'S', 'W'])
    const fromWest = signs.find((s) => s.from === 'W')!
    expect(fromWest.lines.map((l) => [l.arrow, l.edge])).toEqual([
      ['←', 'e2'],
      ['→', 'e0'],
    ])
    expect(fromWest.lines[1]!.names).toEqual(['Pintura', 'Dibujo'])
  })

  it('AC-mg-12: does not list invisible doors (MG-11)', () => {
    const ctx = demoContext()
    ctx.areas.find((a) => a.id === 3)!.status = 'disabled'
    const fromEntry = signsAt(demoMuseum(), ctx, 'B').find((s) => s.from === 'S')!
    expect(fromEntry.lines[0]!.names).toEqual(['Bocetos'])
  })

  it('no signs at nodes with fewer than 3 edges', () => {
    expect(signsAt(demoMuseum(), demoContext(), 'A')).toEqual([])
  })

  it('a loop back to the node still lists what is on it, without going through the node', () => {
    const g = demoMuseum()
    g.nodes.push({ id: 'Q', x: 0, z: -800, level: 0 })
    // rodeo: B E → Q E (curva) — no es un museo válido, pero signsAt no valida
    g.edges.push({
      id: 'loop',
      kind: 'curve',
      a: { node: 'B', side: 'E' },
      b: { node: 'Q', side: 'E' },
    })
    g.edges.push({
      id: 'qa',
      kind: 'hall',
      a: { node: 'Q', side: 'S' },
      b: { node: 'A', side: 'S' },
    })
    const fromEntry = signsAt(g, demoContext(), 'B').find((s) => s.from === 'S')!
    const right = fromEntry.lines.find((l) => l.arrow === '→')!
    expect(right.names).toEqual(['Dibujo', 'Pintura'])
  })
})
