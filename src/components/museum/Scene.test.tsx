/* eslint-disable @next/next/no-html-link-for-pages -- los tests usan <a> planos */
import { act, cleanup, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { Scene, SWIPE_HINT_KEY } from './Scene'
import { SceneStage } from './SceneStage'
import { media, visual } from './test-fixtures'
import type { SceneObjectView, SceneView } from '@/server/queries/shared'

// jsdom no trae ResizeObserver / IntersectionObserver (motion los usa para `useScroll`)
class NoopObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}

/** Node ≥ 25 trae un `localStorage` experimental que pisa al de jsdom: se usa uno de memoria. */
function memoryStorage(): Storage {
  const data = new Map<string, string>()
  return {
    get length() {
      return data.size
    },
    clear: () => data.clear(),
    getItem: (k) => data.get(k) ?? null,
    key: (i) => [...data.keys()][i] ?? null,
    removeItem: (k) => void data.delete(k),
    setItem: (k, v) => void data.set(k, String(v)),
  }
}

beforeEach(() => {
  vi.stubGlobal('ResizeObserver', NoopObserver)
  vi.stubGlobal('IntersectionObserver', NoopObserver)
  Object.defineProperty(window, 'localStorage', { value: memoryStorage(), configurable: true })
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

const object = (id: number, over: Partial<SceneObjectView> = {}): SceneObjectView => ({
  visual: visual(id, [{ name: 'idle', media: media(id, { alt: `Dibujo ${id}` }) }]),
  x: id * 10,
  y: 20,
  width: 15,
  z: 0,
  link: null,
  ...over,
})

const scene = (layers: SceneView['layers'], aspect = '16/9'): SceneView => ({ aspect, layers })

describe('Scene', () => {
  it('AC-entrance-04: an object with link "/museo" is <a href="/museo"> with an accessible name', () => {
    render(<SceneStage scene={scene([{ depth: 0, objects: [object(1, { link: '/museo' })] }])} />)
    const link = screen.getByRole('link', { name: 'Dibujo 1' })
    expect(link.getAttribute('href')).toBe('/museo')
  })

  it('AC-entrance-04: an object with no link (or an invalid one, dropped upstream) is not a link', () => {
    const { container } = render(
      <SceneStage scene={scene([{ depth: 0, objects: [object(1, { link: null })] }])} />,
    )
    expect(container.querySelector('a')).toBeNull()
    // sin link es decorado: ni nombre ni foco
    expect(container.querySelector('img')!.getAttribute('aria-hidden')).toBe('true')
  })

  it('AC-entrance-04: the accessible name falls back to the visual name when the medium has no alt', () => {
    const o = object(2, { link: '/museo' })
    o.visual.states[0].media.alt = null
    render(<SceneStage scene={scene([{ depth: 0, objects: [o] }])} />)
    expect(screen.getByRole('link', { name: 'Visual 2' })).toBeDefined()
  })

  it('AC-entrance-10: an external link never reaches the DOM as a link (internalLink drops it)', async () => {
    const { internalLink } = await import('@/server/queries/shared')
    expect(internalLink('https://example.com')).toBeNull()
    expect(internalLink('//evil.test')).toBeNull()
    expect(internalLink('/museo')).toBe('/museo')
    const { container } = render(
      <SceneStage
        scene={scene([
          { depth: 0, objects: [object(3, { link: internalLink('https://example.com') })] },
        ])}
      />,
    )
    expect(container.querySelector('a')).toBeNull()
  })

  it('A-30: layers go by depth, objects keep their % position, z orders inside the layer', () => {
    const { container } = render(
      <SceneStage
        scene={scene([
          { depth: 0, objects: [object(1, { x: 5, y: 10, width: 30, z: 3 })] },
          { depth: 2, objects: [object(2)] },
        ])}
      />,
    )
    const layers = [...container.querySelectorAll<HTMLElement>('[data-depth]')]
    expect(layers.map((l) => l.dataset.depth)).toEqual(['0', '2'])
    const first = layers[0].querySelector<HTMLElement>('[data-visual]')!
    expect(first.style.left).toBe('5%')
    expect(first.style.top).toBe('10%')
    expect(first.style.width).toBe('30%')
    expect(first.style.zIndex).toBe('3')
  })

  it('D-01: the canvas has a fixed aspect ratio taken from scene.aspect', () => {
    const { container } = render(<SceneStage scene={scene([], '4/3')} />)
    const canvas = container.querySelector<HTMLElement>('[data-scene] > div')!
    expect(Number(canvas.style.getPropertyValue('--ratio'))).toBeCloseTo(4 / 3)
  })

  it('A-30: reserves an empty, hidden mascot layer for Phase 5', () => {
    const { container } = render(<SceneStage scene={scene([])} />)
    const mascot = container.querySelector('[data-layer="mascot"]')!
    expect(mascot.childElementCount).toBe(0)
    expect(mascot.getAttribute('aria-hidden')).toBe('true')
  })

  it('A-30: extras (hall doors) go in their layer before the scene objects, creating the layer if needed', () => {
    const { container } = render(
      <SceneStage
        scene={scene([{ depth: 0, objects: [object(1)] }])}
        extras={[
          { key: 'door-b', layer: 0, x: 50, y: 62, width: 12, z: 0, node: <a href="/area/b">B</a> },
          { key: 'door-a', layer: 0, x: 10, y: 62, width: 12, z: 0, node: <a href="/area/a">A</a> },
          {
            key: 'door-c',
            layer: 3,
            x: 80,
            y: 62,
            width: null,
            z: 0,
            node: <a href="/area/c">C</a>,
          },
        ]}
      />,
    )
    const layers = [...container.querySelectorAll('[data-depth]')]
    expect(layers.map((l) => l.getAttribute('data-depth'))).toEqual(['0', '3'])
    expect([...layers[0].querySelectorAll('a')].map((a) => a.textContent)).toEqual(['A', 'B'])
    expect(
      layers[0]
        .querySelector('[data-visual]')!
        .compareDocumentPosition(layers[0].querySelector('a')!),
    ).toBe(Node.DOCUMENT_POSITION_PRECEDING)
  })

  it('D-02\': the first visit shows "deslizá →" and remembers it was shown after the first pan', () => {
    render(<Scene aspect="16/9" layers={[]} />)
    expect(screen.getByRole('status').textContent).toBe('deslizá →')
    expect(window.localStorage.getItem(SWIPE_HINT_KEY)).toBeNull()
  })

  it("D-02': a returning visitor does not see the hint", () => {
    window.localStorage.setItem(SWIPE_HINT_KEY, '1')
    render(<Scene aspect="16/9" layers={[]} />)
    expect(screen.queryByRole('status')).toBeNull()
  })

  it("D-02': the hint can be turned off and hides itself (remembering) after a few seconds", () => {
    vi.useFakeTimers()
    const off = render(<Scene aspect="16/9" layers={[]} hint={false} />)
    expect(off.queryByRole('status')).toBeNull()
    off.unmount()
    render(<Scene aspect="16/9" layers={[]} />)
    expect(screen.getByRole('status')).toBeDefined()
    act(() => {
      vi.advanceTimersByTime(7000)
    })
    expect(screen.queryByRole('status')).toBeNull()
    expect(window.localStorage.getItem(SWIPE_HINT_KEY)).toBe('1')
  })

  it('the server HTML has no hint (it appears on the client only), so JS-off visitors see none', async () => {
    const { renderToString } = await import('react-dom/server')
    const html = renderToString(<Scene aspect="16/9" layers={[]} />)
    expect(html).not.toContain('deslizá')
  })
})
