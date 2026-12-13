import { describe, expect, it } from 'vitest'

import { demoMuseum } from '@/domain/museum/demo-museum'
import { parseMuseumShape } from './shape'

describe('parseMuseumShape', () => {
  it('AC-mg-17: accepts the demo museum as it is (same object, unknown keys kept)', () => {
    const g = { ...demoMuseum(), extra: 1 }
    expect(parseMuseumShape(g)).toEqual({ ok: true, graph: g })
  })

  it('AC-mg-17: rejects something that is not a museum, saying where', () => {
    expect(parseMuseumShape('hola')).toEqual({
      ok: false,
      message: 'El museo no tiene el formato esperado.',
    })
    const g = demoMuseum() as unknown as { edges: { a: unknown }[] }
    g.edges[1].a = null
    expect(parseMuseumShape(g)).toEqual({
      ok: false,
      message: 'El museo no tiene el formato esperado en "edges.1.a".',
    })
  })

  it('AC-mg-17: a door needs an area id or the storage', () => {
    const g = demoMuseum()
    ;(g.fixtures[0] as { target: unknown }).target = { area: 'Pintura' }
    expect(parseMuseumShape(g).ok).toBe(false)
  })
})
