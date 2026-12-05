import { cleanup, render } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { TiltController } from './TiltController'

/** Simula `matchMedia`: `finePointer` y `reduced` deciden qué consultas coinciden. */
function stubMedia({ finePointer, reduced }: { finePointer: boolean; reduced: boolean }) {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query.includes('prefers-reduced-motion') ? reduced : finePointer,
    media: query,
    addEventListener() {},
    removeEventListener() {},
    addListener() {},
    removeListener() {},
  }))
}

/** Un link `[data-tilt]` con una imagen de 100×100 px en (0,0) (jsdom no calcula layout). */
function setup() {
  const view = render(
    <>
      <TiltController />
      {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- solo importa el atributo data-tilt */}
      <a href="/obra/x" data-tilt data-testid="link">
        {/* eslint-disable-next-line @next/next/no-img-element -- imagen de prueba */}
        <img alt="obra" data-testid="img" />
      </a>
      <p data-testid="outside">fuera</p>
    </>,
  )
  const link = view.getByTestId('link')
  view.getByTestId('img').getBoundingClientRect = () =>
    ({ left: 0, top: 0, width: 100, height: 100, right: 100, bottom: 100 }) as DOMRect
  return { link, outside: view.getByTestId('outside'), img: view.getByTestId('img') }
}

const move = (el: Element, x: number, y: number) =>
  el.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: x, clientY: y }))

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('TiltController (V-06, D-05)', () => {
  it('V-06: with a fine pointer it tilts toward the cursor (vars -1..1 on the [data-tilt] element)', () => {
    stubMedia({ finePointer: true, reduced: false })
    const { link, img } = setup()
    move(img, 100, 0) // esquina superior derecha de la imagen
    expect(link.hasAttribute('data-tilt-active')).toBe(true)
    expect(link.style.getPropertyValue('--tilt-px')).toBe('1.000')
    expect(link.style.getPropertyValue('--tilt-py')).toBe('-1.000')
    move(img, 50, 50) // centro: sin giro
    expect(link.style.getPropertyValue('--tilt-px')).toBe('0.000')
  })

  it('V-06: leaving the artwork resets it (the CSS transition springs it back)', () => {
    stubMedia({ finePointer: true, reduced: false })
    const { link, img, outside } = setup()
    move(img, 80, 20)
    expect(link.hasAttribute('data-tilt-active')).toBe(true)
    move(outside, 300, 300)
    expect(link.hasAttribute('data-tilt-active')).toBe(false)
    expect(link.style.getPropertyValue('--tilt-px')).toBe('')
    expect(link.style.getPropertyValue('--tilt-py')).toBe('')
  })

  it('V-06: the pointer leaving the window (no relatedTarget) also resets', () => {
    stubMedia({ finePointer: true, reduced: false })
    const { link, img } = setup()
    move(img, 80, 20)
    img.dispatchEvent(new PointerEvent('pointerout', { bubbles: true, relatedTarget: null }))
    expect(link.hasAttribute('data-tilt-active')).toBe(false)
  })

  it('D-05: with prefers-reduced-motion nothing tilts', () => {
    stubMedia({ finePointer: true, reduced: true })
    const { link, img } = setup()
    move(img, 90, 10)
    expect(link.hasAttribute('data-tilt-active')).toBe(false)
    expect(link.style.getPropertyValue('--tilt-px')).toBe('')
  })

  it('V-06: with a touch / coarse pointer nothing tilts', () => {
    stubMedia({ finePointer: false, reduced: false })
    const { link, img } = setup()
    move(img, 90, 10)
    expect(link.hasAttribute('data-tilt-active')).toBe(false)
  })

  it('D-05: turning reduced motion on while hovering releases the artwork', () => {
    stubMedia({ finePointer: true, reduced: false })
    const { link, img } = setup()
    move(img, 90, 10)
    expect(link.hasAttribute('data-tilt-active')).toBe(true)
    stubMedia({ finePointer: true, reduced: true })
    move(img, 91, 10)
    expect(link.hasAttribute('data-tilt-active')).toBe(false)
  })
})
