import { act, cleanup, fireEvent, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { workRows } from '@/domain/work-size'

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn() }),
  usePathname: () => '/area/pintura',
}))

import { installMemoryStorage, mockMatchMedia, renderEditor } from '../lib/test-render'
import { adjustKey } from './ItemAdjuster'

/**
 * Geometría de mentira (jsdom no dibuja): cada estante mide 1280 × 160 px con la línea de apoyo a
 * 136 px; una fila = 40 px, así que cada obra (cuadrada) mide `--work-rows` × 40 px, centrada y
 * apoyada en la línea, corrida por su `translate(x%, y%)`.
 */
function stubGeometry() {
  const rect = (left: number, top: number, width: number, height: number) =>
    ({
      left,
      top,
      width,
      height,
      right: left + width,
      bottom: top + height,
      x: left,
      y: top,
    }) as DOMRect
  return vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (
    this: HTMLElement,
  ) {
    if (this.matches('[data-edit-shelf]')) return rect(0, 0, 1280, 160)
    if (this.querySelector(':scope > [data-shelf-item]')) return rect(0, 100, 1280, 36)
    if (this.matches('[data-shelf-item]')) {
      const size = Number(this.style.getPropertyValue('--work-rows')) * 40
      const [, x = '0', y = '0'] =
        /translate\((-?[\d.]+)%, (-?[\d.]+)%\)/.exec(this.style.transform) ?? []
      const dx = (Number(x) / 100) * size
      const dy = (Number(y) / 100) * size
      return rect(640 - size / 2 + dx, 136 - size + dy, size, size)
    }
    return rect(0, 0, 0, 0)
  })
}

beforeEach(() => {
  installMemoryStorage()
  mockMatchMedia(true)
  stubGeometry()
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

/** Corrimiento de la obra en px (la caja mide `--work-rows` × 40 px). */
function offsetPx(el: HTMLElement) {
  const size = Number(el.style.getPropertyValue('--work-rows')) * 40
  const [, x, y] = /translate\((-?[\d.]+)%, (-?[\d.]+)%\)/.exec(el.style.transform)!
  return { x: (Number(x) / 100) * size, y: (Number(y) / 100) * size, size }
}

const work = (c: HTMLElement, shelf: number, id: number) =>
  c.querySelector<HTMLElement>(`[data-edit-shelf="${shelf}"] [data-shelf-item="${id}"]`)!
/** Evento de puntero principal (botón izquierdo) en (x, y). */
const pointer = (x: number, y: number) => ({
  clientX: x,
  clientY: y,
  pageX: x,
  pageY: y,
  button: 0,
  buttons: 1,
  isPrimary: true,
  pointerType: 'mouse',
})
const undoButton = () => screen.getByRole('button', { name: 'Deshacer' })

function selectShelf(c: HTMLElement, id: number) {
  fireEvent.click(c.querySelector(`[data-edit-shelf="${id}"]`)!)
}

describe('ItemAdjuster (A-11, D-18)', () => {
  it('AC-edit-30: only the selected shelf shows a handle on each visible work, outside the inert drawing', () => {
    const { container } = renderEditor()
    expect(container.querySelector('[data-adjust-work]')).toBeNull()
    selectShelf(container, 3)
    const handles = [...container.querySelectorAll<HTMLElement>('[data-adjust-work]')]
    expect(handles.map((h) => h.dataset.adjustWork)).toEqual(['51', '52', '53'])
    expect(handles[0].closest('[inert]')).toBeNull()
    expect(handles[0].getAttribute('tabindex')).toBe('0')
    expect(handles[0].getAttribute('aria-label')).toMatch(/^«Uno»: arrastrá o usá las flechas/)
  })

  it('AC-edit-30 AC-edit-39: arrows move the work ¼ row (Shift 1 row) in px, one history step each, and the shelf stays', () => {
    const { container } = renderEditor()
    selectShelf(container, 1)
    const handle = container.querySelector<HTMLElement>('[data-adjust-work="10"]')!
    handle.focus()
    fireEvent.keyDown(handle, { key: 'ArrowRight' })
    expect(offsetPx(work(container, 1, 10)).x).toBeCloseTo(10, 1)
    fireEvent.keyDown(handle, { key: 'ArrowUp', shiftKey: true })
    // 1 fila = 40 px, pero sobre la obra (112 px) solo quedan 24 px de área: llega al borde de arriba
    expect(offsetPx(work(container, 1, 10)).y).toBeCloseTo(-24, 1)
    // la tecla fue de la obra, no del estante
    expect(container.querySelector('[data-edit-shelf="1"]')!.getAttribute('aria-label')).toBe(
      '«Paisaje», columna 1, fila 1, 6 × 4',
    )
    fireEvent.click(undoButton())
    expect(offsetPx(work(container, 1, 10)).y).toBe(0)
    expect(offsetPx(work(container, 1, 10)).x).toBeCloseTo(10, 1)
  })

  it('AC-edit-39 D-18: arrows never take the work out of the placement area (not below the support line, not past the edges)', () => {
    const { container } = renderEditor()
    selectShelf(container, 1)
    const handle = container.querySelector<HTMLElement>('[data-adjust-work="10"]')!
    // la obra está apoyada: hacia abajo no se mueve (no entra al historial)
    fireEvent.keyDown(handle, { key: 'ArrowDown', shiftKey: true })
    expect(undoButton().hasAttribute('disabled')).toBe(true)
    for (let i = 0; i < 30; i++) fireEvent.keyDown(handle, { key: 'ArrowRight', shiftKey: true })
    const { x, size } = offsetPx(work(container, 1, 10))
    // 112 px de obra centrada en 1280: el borde derecho queda en 1280 (±0,1 px)
    expect(640 + size / 2 + x).toBeLessThanOrEqual(1280)
    expect(640 + size / 2 + x).toBeGreaterThan(1279.9)
    for (let i = 0; i < 10; i++) fireEvent.keyDown(handle, { key: 'ArrowUp', shiftKey: true })
    // arriba: el borde de la caja del estante (0 px)
    expect(136 - size + offsetPx(work(container, 1, 10)).y).toBeGreaterThanOrEqual(0)
    expect(136 - size + offsetPx(work(container, 1, 10)).y).toBeLessThan(0.1)
  })

  it('AC-edit-39: the placement area is drawn from the shelf top to the support line, apart from the shelf box', () => {
    const { container } = renderEditor()
    selectShelf(container, 1)
    const area = container.querySelector<HTMLElement>('[data-placement-area="1"]')!
    expect(area.getAttribute('aria-hidden')).toBe('true')
    expect([area.style.left, area.style.top, area.style.width, area.style.height]).toEqual([
      '0px',
      '0px',
      '1280px',
      '136px',
    ])
  })

  it('AC-edit-39 D-18: growing a work at the edge refits it inside the area in the same history step', () => {
    const { container } = renderEditor()
    selectShelf(container, 1)
    const handle = () => container.querySelector<HTMLElement>('[data-adjust-work="10"]')!
    for (let i = 0; i < 30; i++) fireEvent.keyDown(handle(), { key: 'ArrowRight', shiftKey: true })
    fireEvent.keyDown(handle(), { key: '+' })
    const el = work(container, 1, 10)
    expect(el.style.getPropertyValue('--work-rows')).toBe(String(workRows(1.05)))
    const { x, size } = offsetPx(el)
    expect(640 + size / 2 + x).toBeLessThanOrEqual(1280)
    expect(640 + size / 2 + x).toBeGreaterThan(1279.9)
    // un deshacer vuelve atrás la escala y el reacomodo juntos
    fireEvent.click(undoButton())
    expect(work(container, 1, 10).style.getPropertyValue('--work-rows')).toBe('2.8')
  })

  it('AC-edit-39: pressing on a work focuses its handle (the chosen work), not the shelf', () => {
    const { container } = renderEditor()
    selectShelf(container, 3)
    const second = container.querySelector<HTMLElement>('[data-adjust-work="52"]')!
    fireEvent.pointerDown(second)
    expect(document.activeElement).toBe(second)
    expect(container.querySelector('[data-edit-shelf="3"]')!.getAttribute('aria-current')).toBe(
      'true',
    )
  })

  it.each([
    ['pointercancel', () => fireEvent.pointerCancel(window, pointer(2000, -500))],
    [
      'pointerup far outside the shelf',
      () => {
        fireEvent.pointerUp(window, pointer(2000, -500))
        // el clic que cierra el arrastre cae en el ancestro común (la sala): no deselecciona
        fireEvent.click(document.querySelector('[data-edit-room]')!)
      },
    ],
    ['window blur', () => fireEvent.blur(window)],
  ])(
    'AC-edit-39 D-18: a drag that ends with %s leaves the work clamped inside the area, in one step and still selected',
    async (_, end) => {
      const { container } = renderEditor()
      selectShelf(container, 1)
      const handle = container.querySelector<HTMLElement>('[data-adjust-work="10"]')!
      fireEvent.pointerDown(handle, pointer(640, 80))
      // Motion procesa los movimientos de a un cuadro
      for (const [px, py] of [
        [700, 60],
        [1400, -200],
        [2000, -500],
      ]) {
        fireEvent.pointerMove(window, pointer(px, py))
        await act(() => new Promise((r) => setTimeout(r, 40)))
      }
      expect(handle.hasAttribute('data-dragging')).toBe(true)
      await act(async () => end())
      const el = work(container, 1, 10)
      // sin el translate del arrastre: la obra queda pegada arriba a la derecha del área
      expect(el.style.translate).toBe('')
      const { x, y, size } = offsetPx(el)
      expect(640 + size / 2 + x).toBeCloseTo(1280, 0)
      expect(136 - size + y).toBeCloseTo(0, 0)
      expect(handle.hasAttribute('data-dragging')).toBe(false)
      // el estante sigue elegido
      expect(container.querySelector('[data-adjust-work="10"]')).not.toBeNull()
      // un solo paso de historial
      fireEvent.click(undoButton())
      expect(offsetPx(work(container, 1, 10))).toMatchObject({ x: 0, y: 0 })
      expect(undoButton().hasAttribute('disabled')).toBe(true)
    },
  )

  it('AC-edit-30 D-18: + and - change the own size of the work in 0.05 steps', () => {
    const { container } = renderEditor()
    selectShelf(container, 1)
    fireEvent.keyDown(container.querySelector('[data-adjust-work="10"]')!, { key: '+' })
    expect(work(container, 1, 10).style.getPropertyValue('--work-rows')).toBe('2.94')
    fireEvent.keyDown(container.querySelector('[data-adjust-work="10"]')!, { key: '-' })
    fireEvent.keyDown(container.querySelector('[data-adjust-work="10"]')!, { key: '-' })
    expect(work(container, 1, 10).style.getPropertyValue('--work-rows')).toBe('2.66')
  })

  it('AC-edit-30 AC-edit-39: adjustKey keeps the range and scale in [0.2, 3]; unmeasured works do not move', () => {
    const geometry = {
      box: { left: 0, top: 0, width: 130, height: 130 },
      size: { width: 130, height: 130 },
      range: { minX: -10, maxX: 10, minY: -20, maxY: 0 },
    }
    expect(adjustKey('ArrowLeft', true, { scale: 1, offsetX: -5, offsetY: 0 }, geometry)).toEqual({
      offsetX: -10,
    })
    expect(adjustKey('ArrowDown', false, { scale: 1, offsetX: 0, offsetY: -1 }, geometry)).toEqual({
      offsetY: 0,
    })
    expect(adjustKey('ArrowUp', false, { scale: 1, offsetX: 0, offsetY: 0 })).toEqual({
      offsetY: 0,
    })
    expect(adjustKey('+', false, { scale: 3, offsetX: 0, offsetY: 0 })).toEqual({ scale: 3 })
    expect(adjustKey('_', false, { scale: 0.2, offsetX: 0, offsetY: 0 })).toEqual({ scale: 0.2 })
    expect(adjustKey('x', false, { scale: 1, offsetX: 0, offsetY: 0 })).toBeNull()
  })
})

/**
 * D-17/D-18 (carrusel controlado, 2026-12-10): la fila de un estante de serie mide 1280 px de
 * ancho visible y es desplazable (`overflow-x: auto`, que en jsdom va en línea porque no hay CSS);
 * su pista (`scrollWidth`) llega hasta la obra que más a la derecha esté, como en el navegador
 * (el `translate` de la obra estira lo desplazable).
 */
function stubScrollRow() {
  const rows = (el: HTMLElement) => el.tagName === 'UL' && !!el.querySelector('[data-shelf-item]')
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(function (
    this: HTMLElement,
  ) {
    return rows(this) ? 1280 : 0
  })
  vi.spyOn(HTMLElement.prototype, 'scrollWidth', 'get').mockImplementation(function (
    this: HTMLElement,
  ) {
    if (!rows(this)) return 0
    const ends = [...this.querySelectorAll<HTMLElement>('[data-shelf-item]')].map(
      (li) => li.getBoundingClientRect().right,
    )
    const hold = parseFloat(this.style.getPropertyValue('--track-hold')) || 0
    return Math.max(1280, hold, ...ends)
  })
}

const seriesRow = (c: HTMLElement) =>
  c.querySelector<HTMLElement>('[data-edit-shelf="3"] [data-shelf-source] > ul')!

// 80 teclas, cada una re-renderiza el editor entero: ~1,4 s solo, pero en CI (con los demás archivos
// en paralelo) pasó los 5 s por defecto.
const SLOW = { timeout: 20_000 }

describe('ItemAdjuster · carrusel de un estante de serie (D-17/D-18, 2026-12-10)', () => {
  beforeEach(() => stubScrollRow())

  it(
    'AC-car-16: in a series shelf whose works fit, the arrows push a work past the right edge (creating the carousel) and back (removing it)',
    SLOW,
    () => {
      const { container } = renderEditor()
      seriesRow(container).style.overflowX = 'auto'
      selectShelf(container, 3)
      const layer = () => container.querySelector<HTMLElement>('[data-item-adjuster="3"]')!
      expect(layer().hasAttribute('data-carousel')).toBe(false)
      const handle = () => container.querySelector<HTMLElement>('[data-adjust-work="53"]')!
      const before = [51, 52].map((id) => work(container, 3, id).style.transform)
      // 40 filas a la derecha: la obra (112 px, centrada en 640) pasa el borde de 1280 px
      for (let i = 0; i < 40; i++)
        fireEvent.keyDown(handle(), { key: 'ArrowRight', shiftKey: true })
      const pushed = offsetPx(work(container, 3, 53))
      expect(pushed.x).toBeCloseTo(1600, 0)
      expect(640 + pushed.size / 2 + pushed.x).toBeGreaterThan(1280)
      // la pista es más larga que la fila: hay carrusel (las manijas se recortan a la fila)
      expect(layer().hasAttribute('data-carousel')).toBe(true)
      // las otras obras no se tocaron
      expect([51, 52].map((id) => work(container, 3, id).style.transform)).toEqual(before)
      // y de vuelta adentro: sin carrusel
      for (let i = 0; i < 40; i++) fireEvent.keyDown(handle(), { key: 'ArrowLeft', shiftKey: true })
      expect(offsetPx(work(container, 3, 53)).x).toBeCloseTo(0, 0)
      expect(layer().hasAttribute('data-carousel')).toBe(false)
    },
  )

  it(
    'AC-car-16: the left edge stays at the start of the track and a work shelf never becomes a carousel',
    SLOW,
    () => {
      const { container } = renderEditor()
      seriesRow(container).style.overflowX = 'auto'
      selectShelf(container, 3)
      const handle = container.querySelector<HTMLElement>('[data-adjust-work="53"]')!
      for (let i = 0; i < 40; i++) fireEvent.keyDown(handle, { key: 'ArrowLeft', shiftKey: true })
      const left = offsetPx(work(container, 3, 53))
      // el borde izquierdo de la obra queda en el principio de la pista (0 px)
      expect(640 - left.size / 2 + left.x).toBeCloseTo(0, 0)
      // estante de obra: el área es su caja, aunque la fila sea desplazable
      selectShelf(container, 1)
      const own = container.querySelector<HTMLElement>('[data-adjust-work="10"]')!
      for (let i = 0; i < 40; i++) fireEvent.keyDown(own, { key: 'ArrowRight', shiftKey: true })
      const w = offsetPx(work(container, 1, 10))
      expect(640 + w.size / 2 + w.x).toBeLessThanOrEqual(1280)
      expect(640 + w.size / 2 + w.x).toBeGreaterThan(1279.9)
    },
  )

  it('AC-car-15: while dragging, the track holds at least to the end of the view (no runaway when pulling back) and lets go on release', async () => {
    const { container } = renderEditor()
    seriesRow(container).style.overflowX = 'auto'
    selectShelf(container, 3)
    const handle = container.querySelector<HTMLElement>('[data-adjust-work="53"]')!
    fireEvent.pointerDown(handle, pointer(640, 80))
    for (const [px, py] of [
      [600, 80],
      [500, 80],
    ]) {
      fireEvent.pointerMove(window, pointer(px, py))
      await act(() => new Promise((r) => setTimeout(r, 40)))
    }
    expect(handle.hasAttribute('data-dragging')).toBe(true)
    const row = seriesRow(container)
    expect(row.hasAttribute('data-track-hold')).toBe(true)
    // lo visible: desplazado 0 + 1280 px de ancho
    expect(row.style.getPropertyValue('--track-hold')).toBe('1280px')
    await act(async () => fireEvent.pointerUp(window, pointer(500, 80)))
    expect(row.hasAttribute('data-track-hold')).toBe(false)
    expect(row.style.getPropertyValue('--track-hold')).toBe('')
    // la obra quedó donde se soltó (140 px a la izquierda), sola
    expect(offsetPx(work(container, 3, 53)).x).toBeCloseTo(-140, 0)
  })
})

describe('ItemScaleControl (panel, D-18)', () => {
  it('AC-edit-30 D-18: the slider previews live without history and commits one step on release', () => {
    const { container } = renderEditor()
    selectShelf(container, 1)
    const slider = screen.getByLabelText(/Tamaño de «Paisaje»/) as HTMLInputElement
    expect(slider.min).toBe('0.2')
    expect(slider.max).toBe('3')
    expect(slider.step).toBe('0.05')
    fireEvent.change(slider, { target: { value: '2' } })
    expect(work(container, 1, 10).style.getPropertyValue('--work-rows')).toBe('5.6')
    expect(undoButton().hasAttribute('disabled')).toBe(true)
    expect(screen.getByText(/5,6 filas de alto/)).toBeTruthy()
    fireEvent.pointerUp(slider)
    expect(undoButton().hasAttribute('disabled')).toBe(false)
    fireEvent.click(undoButton())
    expect(work(container, 1, 10).style.getPropertyValue('--work-rows')).toBe('2.8')
  })

  it('AC-edit-30: − / + step the size; Restablecer goes back to scale 1 and offset 0', () => {
    const { container } = renderEditor()
    selectShelf(container, 1)
    fireEvent.click(screen.getByRole('button', { name: 'Agrandar «Paisaje»' }))
    fireEvent.click(screen.getByRole('button', { name: 'Agrandar «Paisaje»' }))
    expect(work(container, 1, 10).style.getPropertyValue('--work-rows')).toBe('3.08')
    fireEvent.keyDown(container.querySelector('[data-adjust-work="10"]')!, { key: 'ArrowLeft' })
    expect(work(container, 1, 10).style.transform).not.toBe('translate(0%, 0%)')
    fireEvent.click(screen.getByRole('button', { name: 'Restablecer' }))
    expect(work(container, 1, 10).style.getPropertyValue('--work-rows')).toBe('2.8')
    expect(work(container, 1, 10).style.transform).toBe('translate(0%, 0%)')
    expect(screen.getByRole('button', { name: 'Restablecer' }).hasAttribute('disabled')).toBe(true)
  })

  it('AC-edit-35 D-18: resizing the shelf does not change the size of its works', () => {
    const { container } = renderEditor()
    selectShelf(container, 1)
    const el = container.querySelector<HTMLElement>('[data-edit-shelf="1"]')!
    el.focus()
    fireEvent.keyDown(el, { key: 'ArrowDown', shiftKey: true })
    fireEvent.keyDown(el, { key: 'ArrowRight', shiftKey: true })
    expect(el.getAttribute('aria-label')).toBe('«Paisaje», columna 1, fila 1, 7 × 5')
    expect(work(container, 1, 10).style.getPropertyValue('--work-rows')).toBe('2.8')
  })
})
