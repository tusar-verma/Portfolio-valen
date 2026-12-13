import { describe, expect, it } from 'vitest'

import { visualAspect } from './context'

describe('visualAspect', () => {
  it('height / width of the idle state, or of the first one', () => {
    const media = (width: number, height: number) => ({ width, height })
    expect(
      visualAspect([
        { name: 'hover', media: media(100, 100) },
        { name: 'idle', media: media(100, 200) },
      ]),
    ).toBe(2)
    expect(visualAspect([{ name: 'peek', media: media(200, 100) }])).toBe(0.5)
  })

  it('unknown without states, with an unpopulated media or without its size', () => {
    expect(visualAspect(undefined)).toBeUndefined()
    expect(visualAspect([])).toBeUndefined()
    expect(visualAspect([{ name: 'idle', media: 7 }])).toBeUndefined()
    expect(visualAspect([{ name: 'idle', media: { width: 100, height: null } }])).toBeUndefined()
  })
})
