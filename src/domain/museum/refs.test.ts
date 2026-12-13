import { describe, expect, it } from 'vitest'

import { demoMuseum } from './demo-museum'
import { issuesMessage, referencedVisuals, visualUsesInMuseum, withoutAreaDoors } from './refs'
import type { MuseumIssue } from './types'

describe('museum refs', () => {
  it('referencedVisuals: fixtures, own door visuals and every finish, without repeats', () => {
    const g = demoMuseum()
    g.finishes = { wall: 201, floor: 202, runner: null }
    g.nodes[0].finishes = { ceiling: 203, wall: 201 }
    g.edges[0].finishes = { runner: 204 }
    g.fixtures.push({
      id: 'dv',
      kind: 'door',
      target: { area: 1 },
      visual: 205,
      at: { node: 'A', side: 'W' },
    })
    expect(referencedVisuals(g).sort((a, b) => a - b)).toEqual([
      101, 102, 103, 201, 202, 203, 204, 205,
    ])
  })

  it('R-18: visualUsesInMuseum names each place where a visual object is used', () => {
    const g = demoMuseum()
    g.finishes = { wall: 201 }
    g.nodes[1].finishes = { wall: 201 }
    g.edges[2].finishes = { floor: 201 }
    g.fixtures.push({
      id: 'dv',
      kind: 'door',
      target: { area: 1 },
      visual: 201,
      at: { node: 'A', side: 'W' },
    })
    expect(visualUsesInMuseum(g, 201)).toEqual([
      'acabado del museo',
      'acabado del cruce "B"',
      'acabado del tramo "e2"',
      'puerta "dv"',
    ])
    expect(visualUsesInMuseum(g, 101)).toEqual(['decoración "f1"', 'decoración "f2"'])
    expect(visualUsesInMuseum(g, 999)).toEqual([])
  })

  it('R-15: withoutAreaDoors drops the doors to that area and keeps the rest', () => {
    const g = demoMuseum()
    const before = g.fixtures.length
    const out = withoutAreaDoors(g, 3)
    expect(out.fixtures).toHaveLength(before - 1)
    expect(
      out.fixtures.some((f) => f.kind === 'door' && 'area' in f.target && f.target.area === 3),
    ).toBe(false)
    expect(g.fixtures).toHaveLength(before)
    expect(withoutAreaDoors(g, 999)).toBe(g)
  })

  it('issuesMessage lists the first errors and how many more there are; ignores warnings', () => {
    const e = (n: number): MuseumIssue => ({
      code: 'MG-03',
      level: 'error',
      ref: { edge: `e${n}` },
      message: `Error ${n}.`,
    })
    const warn: MuseumIssue = {
      code: 'MG-10',
      level: 'warning',
      ref: { area: 1 },
      message: 'Aviso.',
    }
    expect(issuesMessage([warn, e(1)])).toBe('El museo no es válido: Error 1. (MG-03, tramo e1)')
    expect(issuesMessage([e(1), e(2), e(3), e(4), e(5)])).toBe(
      'El museo no es válido: Error 1. (MG-03, tramo e1) · Error 2. (MG-03, tramo e2) · Error 3. (MG-03, tramo e3) · y 2 más',
    )
  })

  it('issuesMessage names every kind of reference', () => {
    const at = (ref: MuseumIssue['ref']) =>
      issuesMessage([{ code: 'MG-01', level: 'error', ref, message: 'X.' }])
    expect(at({ graph: true })).toBe('El museo no es válido: X. (MG-01)')
    expect(at({ node: 'A' })).toContain('cruce A')
    expect(at({ fixture: 'd1' })).toContain('puerta o decoración d1')
    expect(at({ spot: 'm1' })).toContain('escondite m1')
    expect(at({ area: 4 })).toContain('área 4')
    expect(at({ floor: 2 })).toContain('piso 2')
  })
})
