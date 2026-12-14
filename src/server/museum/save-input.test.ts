import { describe, expect, it } from 'vitest'

import { demoMuseum } from '@/domain/museum/demo-museum'

import { parseMuseumInput } from './save-input'

const ok = () => ({ expectedVersion: 3, graph: demoMuseum() })

describe('parseMuseumInput (AC-pe-09)', () => {
  it('AC-pe-09: a well-formed input passes as is', () => {
    const parsed = parseMuseumInput(ok())
    expect(parsed.expectedVersion).toBe(3)
    expect(parsed.graph).toEqual(demoMuseum())
  })

  it('AC-pe-09: an extra key anywhere → INVALID_INPUT', () => {
    expect(() => parseMuseumInput({ ...ok(), extra: 1 })).toThrow(
      expect.objectContaining({ code: 'INVALID_INPUT' }),
    )
    const deep = ok()
    ;(deep.graph.nodes[0] as unknown as Record<string, unknown>).color = 'red'
    expect(() => parseMuseumInput(deep)).toThrow(expect.objectContaining({ code: 'INVALID_INPUT' }))
  })

  it('AC-pe-09: a non-finite number → INVALID_INPUT', () => {
    const bad = ok()
    bad.graph.nodes[0].x = Number.POSITIVE_INFINITY
    expect(() => parseMuseumInput(bad)).toThrow(expect.objectContaining({ code: 'INVALID_INPUT' }))
    const nan = ok()
    nan.graph.nodes[0].z = Number.NaN
    expect(() => parseMuseumInput(nan)).toThrow(expect.objectContaining({ code: 'INVALID_INPUT' }))
  })

  it('AC-pe-09: more than 60 nodes → INVALID_INPUT', () => {
    const big = ok()
    big.graph.nodes = Array.from({ length: 61 }, (_, i) => ({
      id: `n${i}`,
      x: i * 100,
      z: 0,
      level: 0,
    }))
    expect(() => parseMuseumInput(big)).toThrow(
      expect.objectContaining({ code: 'INVALID_INPUT', message: expect.stringMatching(/60/) }),
    )
  })

  it('AC-pe-09: a bad version or a graph of the wrong shape → INVALID_INPUT', () => {
    expect(() => parseMuseumInput({ ...ok(), expectedVersion: -1 })).toThrow(
      expect.objectContaining({ code: 'INVALID_INPUT' }),
    )
    expect(() => parseMuseumInput({ expectedVersion: 1, graph: { nodes: 'x' } })).toThrow(
      expect.objectContaining({ code: 'INVALID_INPUT' }),
    )
    expect(() => parseMuseumInput(null)).toThrow(expect.objectContaining({ code: 'INVALID_INPUT' }))
  })
})
