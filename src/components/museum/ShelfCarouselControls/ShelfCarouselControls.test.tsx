import { act, cleanup, fireEvent, render } from '@testing-library/react'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { ShelfCarouselControls } from './ShelfCarouselControls'
import { ShelfCarouselLayer } from './ShelfCarouselLayer'

type Observer = () => void
let observers: Observer[] = []

beforeEach(() => {
  observers = []
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(cb: Observer) {
        observers.push(cb)
      }
      observe() {}
      disconnect() {}
    },
  )
  window.matchMedia = ((query: string) => ({
    matches: false,
    media: query,
    addEventListener() {},
    removeEventListener() {},
  })) as unknown as typeof window.matchMedia
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

/** La fila (un `<ul>`) con las medidas que jsdom no calcula. */
function setup(metrics: { scrollWidth: number; clientWidth: number; scrollLeft?: number }) {
  const row = document.createElement('ul')
  row.id = 'row'
  row.setAttribute('aria-roledescription', 'carrusel')
  row.setAttribute('aria-label', 'Obras de «X», 9 obras')
  row.setAttribute('tabindex', '0')
  document.body.append(row)
  const m = { scrollLeft: 0, ...metrics }
  for (const key of ['scrollWidth', 'clientWidth', 'scrollLeft'] as const) {
    Object.defineProperty(row, key, { get: () => m[key], configurable: true })
  }
  const scrollBy = vi.fn((opts: ScrollToOptions) => {
    m.scrollLeft = Math.max(0, Math.min(m.scrollWidth - m.clientWidth, m.scrollLeft + opts.left!))
    fireEvent.scroll(row)
  })
  row.scrollBy = scrollBy as unknown as typeof row.scrollBy
  const view = render(<ShelfCarouselControls targetId="row" label="Obras de «X», 9 obras" />)
  return { row, m, scrollBy, ...view }
}

afterEach(() => document.getElementById('row')?.remove())

describe('ShelfCarouselControls', () => {
  it('AC-car-05: no arrows (and no region attributes) when the works fit', () => {
    const { row, queryByRole } = setup({ scrollWidth: 800, clientWidth: 800 })
    expect(queryByRole('button')).toBeNull()
    expect(row.hasAttribute('aria-roledescription')).toBe(false)
    expect(row.hasAttribute('aria-label')).toBe(false)
    expect(row.hasAttribute('tabindex')).toBe(false)
  })

  it('AC-car-05: arrows appear on overflow, are named, point to the row and the region keeps its attributes', () => {
    const { row, getByRole } = setup({ scrollWidth: 2000, clientWidth: 800 })
    const prev = getByRole('button', { name: 'Obras anteriores' })
    const next = getByRole('button', { name: 'Obras siguientes' })
    expect(prev.getAttribute('aria-controls')).toBe('row')
    expect(next.getAttribute('aria-controls')).toBe('row')
    expect(row.getAttribute('aria-roledescription')).toBe('carrusel')
    expect(row.getAttribute('tabindex')).toBe('0')
    // son controles del carrusel: el editor no los toma por un arrastre (A-43)
    expect(prev.hasAttribute('data-carousel-control')).toBe(true)
  })

  it('AC-car-05: each arrow moves one visible page; "anteriores" is disabled at the start and "siguientes" at the end', () => {
    const { getByRole, scrollBy } = setup({ scrollWidth: 2000, clientWidth: 800 })
    const prev = getByRole('button', { name: 'Obras anteriores' }) as HTMLButtonElement
    const next = getByRole('button', { name: 'Obras siguientes' }) as HTMLButtonElement
    expect(prev.disabled).toBe(true)
    expect(next.disabled).toBe(false)

    fireEvent.click(next)
    expect(scrollBy).toHaveBeenLastCalledWith({ left: 800, behavior: 'smooth' })
    expect(prev.disabled).toBe(false)

    fireEvent.click(next) // 800 → 1200 (tope: 2000 − 800)
    expect(next.disabled).toBe(true)
    expect(prev.disabled).toBe(false)

    fireEvent.click(prev)
    expect(scrollBy).toHaveBeenLastCalledWith({ left: -800, behavior: 'smooth' })
  })

  it('AC-car-05: when the focused arrow gets disabled, the focus moves to the other one', () => {
    const { getByRole } = setup({ scrollWidth: 1000, clientWidth: 800 })
    const prev = getByRole('button', { name: 'Obras anteriores' }) as HTMLButtonElement
    const next = getByRole('button', { name: 'Obras siguientes' }) as HTMLButtonElement
    next.focus()
    fireEvent.click(next)
    expect(next.disabled).toBe(true)
    expect(document.activeElement).toBe(prev)
  })

  it('AC-car-05: the arrows show up when a resize makes the works overflow, and go away when they fit again', () => {
    const { m, queryByRole } = setup({ scrollWidth: 800, clientWidth: 800 })
    expect(queryByRole('button')).toBeNull()
    m.scrollWidth = 1500
    act(() => observers.forEach((cb) => cb()))
    expect(queryByRole('button', { name: 'Obras siguientes' })).not.toBeNull()
    m.scrollWidth = 800
    act(() => observers.forEach((cb) => cb()))
    expect(queryByRole('button')).toBeNull()
  })

  it('AC-car-16: the arrows follow a work moved past the edge (the row gets longer without resizing) and go away when it comes back', async () => {
    const { row, m, queryByRole } = setup({ scrollWidth: 800, clientWidth: 800 })
    const item = document.createElement('li')
    item.setAttribute('data-shelf-item', '1')
    row.append(item)
    expect(queryByRole('button')).toBeNull()
    // el editor corre la obra (su `transform`): la pista se alarga, la fila no cambia de tamaño
    m.scrollWidth = 1100
    await act(async () => {
      item.style.transform = 'translate(300%, 0%)'
      await Promise.resolve()
    })
    expect(queryByRole('button', { name: 'Obras siguientes' })).not.toBeNull()
    expect(row.getAttribute('aria-roledescription')).toBe('carrusel')
    m.scrollWidth = 800
    await act(async () => {
      item.style.transform = 'translate(0%, 0%)'
      await Promise.resolve()
    })
    expect(queryByRole('button')).toBeNull()
    expect(row.hasAttribute('aria-roledescription')).toBe(false)
  })

  it('AC-car-06 D-05: with prefers-reduced-motion the arrows jump instead of animating', () => {
    window.matchMedia = ((query: string) => ({
      matches: query.includes('reduce'),
      media: query,
    })) as unknown as typeof window.matchMedia
    const { getByRole, scrollBy } = setup({ scrollWidth: 2000, clientWidth: 800 })
    fireEvent.click(getByRole('button', { name: 'Obras siguientes' }))
    expect(scrollBy).toHaveBeenCalledWith({ left: 800, behavior: 'auto' })
  })

  it('AC-car-05: the vertical mouse wheel is not hijacked (no wheel listener on the row)', () => {
    const { row } = setup({ scrollWidth: 2000, clientWidth: 800 })
    const wheel = new WheelEvent('wheel', { deltaY: 100, cancelable: true })
    row.dispatchEvent(wheel)
    expect(wheel.defaultPrevented).toBe(false)
  })

  it('AC-car-12: the arrows sit on the plank (below the support line), never in the placement area, ≥ 24 px', () => {
    const layer = readFileSync(path.join(__dirname, 'ShelfCarouselLayer.module.css'), 'utf8')
    const button = readFileSync(path.join(__dirname, 'ShelfCarouselControls.module.css'), 'utf8')
    // la franja de la tabla debajo de la línea de apoyo, medida con el alto del estante
    expect(layer).toMatch(/container-type:\s*size/)
    expect(layer).toMatch(
      /--plank-zone:\s*calc\(var\(--track-share\) \* \(100 - var\(--support-y\)\) \* 1cqh\)/,
    )
    expect(layer).toMatch(/--arrow-size:\s*clamp\(24px, var\(--plank-zone\), 2\.25rem\)/)
    // arranca en la línea de apoyo (100cqh − franja) o más abajo: nunca más arriba
    expect(layer).toMatch(/--arrow-top:\s*calc\(\s*100cqh - var\(--plank-zone\) \+ max\(0px,/)
    expect(button).toMatch(/top:\s*var\(--arrow-top\)/)
    expect(button).toMatch(/width:\s*var\(--arrow-size\)/)
    expect(button).not.toMatch(/bottom:/)
  })

  it('AC-car-12 D-14: with "ver toda la serie" the layer is marked so "siguientes" does not cover it', () => {
    const { container, rerender } = render(
      <ShelfCarouselLayer shelfId={1} rows={4} supportY={0} title="X" count={9} hasMore />,
    )
    const layer = container.querySelector('[data-carousel-layer]') as HTMLElement
    expect(layer.hasAttribute('data-more')).toBe(true)
    expect(layer.style.getPropertyValue('--support-y')).toBe('0')
    rerender(<ShelfCarouselLayer shelfId={1} rows={4} supportY={50} title="X" count={9} />)
    expect(layer.hasAttribute('data-more')).toBe(false)
  })
})
