import { cleanup, render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { effectiveMode, RoomBackground } from './RoomBackground'
import { media, visual } from '../lib/test-fixtures'

class NoopObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}
beforeEach(() => {
  vi.stubGlobal('ResizeObserver', NoopObserver)
  vi.stubGlobal('IntersectionObserver', NoopObserver)
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

const bg = (mode: 'repeat-y' | 'cover' | 'layers', over = {}) =>
  visual(1, [{ name: 'idle' }], { category: 'background', backgroundMode: mode, ...over })

const root = (c: HTMLElement) => c.firstElementChild as HTMLElement

describe('RoomBackground', () => {
  it('V-08: without a drawn background it is the wall colour with a code floor strip', () => {
    const { container } = render(<RoomBackground background={null}>hola</RoomBackground>)
    expect(root(container).dataset.bgMode).toBe('code')
    expect(root(container).style.backgroundImage).toBe('')
    expect(container.textContent).toBe('hola')
  })

  it('V-08: repeat-y tiles the image downwards in a room', () => {
    const { container } = render(<RoomBackground background={bg('repeat-y')} />)
    expect(root(container).dataset.bgMode).toBe('repeat-y')
    expect(root(container).style.backgroundImage).toContain('m10-1600x1200.webp')
  })

  it('V-08 / page-hall: repeat-y inside a scene is treated as cover', () => {
    expect(effectiveMode(bg('repeat-y'), 'scene')).toBe('cover')
    expect(effectiveMode(bg('repeat-y'), 'room')).toBe('repeat-y')
    expect(effectiveMode(bg('cover'), 'room')).toBe('cover')
  })

  it('V-08: layers stack by depth and are decorative', () => {
    const layers = [
      { depth: 2, media: media(21) },
      { depth: 0, media: media(20) },
    ]
    const { container } = render(<RoomBackground background={bg('layers', { layers })} />)
    expect(root(container).dataset.bgMode).toBe('layers')
    const stacked = [...container.querySelectorAll<HTMLElement>('[data-depth]')]
    expect(stacked.map((l) => l.dataset.depth)).toEqual(['0', '2'])
    expect(container.querySelector('img')!.getAttribute('aria-hidden')).toBe('true')
  })

  it('V-08: layers mode with no layers, an archived visual or no usable image fall back to the code background', () => {
    expect(effectiveMode(bg('layers'), 'room')).toBe('code')
    expect(effectiveMode(bg('cover', { status: 'archived' }), 'room')).toBe('code')
    const huge = visual(2, [{ name: 'idle', media: media(2, { sizes: {}, width: 6000 }) }], {
      category: 'background',
      backgroundMode: 'cover',
    })
    const { container } = render(<RoomBackground background={huge} />)
    expect(root(container).dataset.bgMode).toBe('code')
  })

  it('V-08: the image URL is escaped so it cannot break out of the CSS string', () => {
    const evil = visual(
      3,
      [
        {
          name: 'idle',
          media: media(3, { sizes: { detail: { url: '/a"b);x', width: 10, height: 10 } } }),
        },
      ],
      {
        category: 'background',
        backgroundMode: 'cover',
      },
    )
    const { container } = render(<RoomBackground background={evil} />)
    // el navegador lo normaliza a \" dentro de una sola cadena: la comilla no cierra el url()
    expect(root(container).style.backgroundImage).toBe('url("/a\\"b);x")')
  })
})
