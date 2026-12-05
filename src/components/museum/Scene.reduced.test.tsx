import { cleanup, render } from '@testing-library/react'
import { afterAll, describe, expect, it, vi } from 'vitest'

import { Scene } from './Scene'

// `useReducedMotion` de motion lee `matchMedia` una sola vez por módulo: por eso este caso va solo.
class NoopObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}
vi.stubGlobal('ResizeObserver', NoopObserver)
vi.stubGlobal('IntersectionObserver', NoopObserver)
vi.stubGlobal('matchMedia', (query: string) => ({
  matches: query.includes('prefers-reduced-motion'),
  media: query,
  addEventListener() {},
  removeEventListener() {},
  addListener() {},
  removeListener() {},
}))
afterAll(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('Scene with prefers-reduced-motion', () => {
  it('D-05: the canvas is flagged as reduced and the pointer writes no parallax variables', () => {
    const { container } = render(<Scene aspect="16/9" layers={[]} hint={false} />)
    const canvas = container.querySelector<HTMLElement>('[data-reduced]')!
    expect(canvas).not.toBeNull()
    canvas.dispatchEvent(
      new PointerEvent('pointermove', { bubbles: true, clientX: 10, clientY: 10 }),
    )
    expect(canvas.style.getPropertyValue('--mx')).toBe('')
    expect(canvas.style.getPropertyValue('--my')).toBe('')
  })
})
