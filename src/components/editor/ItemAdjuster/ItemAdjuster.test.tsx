import { cleanup, fireEvent, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn() }),
  usePathname: () => '/area/pintura',
}))

import { installMemoryStorage, mockMatchMedia, renderEditor } from '../lib/test-render'
import { adjustKey } from './ItemAdjuster'

beforeEach(() => {
  installMemoryStorage()
  mockMatchMedia(true)
})
afterEach(cleanup)

const work = (c: HTMLElement, shelf: number, id: number) =>
  c.querySelector<HTMLElement>(`[data-edit-shelf="${shelf}"] [data-shelf-item="${id}"]`)!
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

  it('AC-edit-30: arrows move the work 1 % of its box (Shift 10 %), one history step each, and the shelf stays', () => {
    const { container } = renderEditor()
    selectShelf(container, 1)
    const handle = container.querySelector<HTMLElement>('[data-adjust-work="10"]')!
    handle.focus()
    fireEvent.keyDown(handle, { key: 'ArrowRight' })
    expect(work(container, 1, 10).style.transform).toBe('translate(1%, 0%)')
    fireEvent.keyDown(container.querySelector('[data-adjust-work="10"]')!, {
      key: 'ArrowDown',
      shiftKey: true,
    })
    expect(work(container, 1, 10).style.transform).toBe('translate(1%, 10%)')
    // la tecla fue de la obra, no del estante
    expect(container.querySelector('[data-edit-shelf="1"]')!.getAttribute('aria-label')).toBe(
      '«Paisaje», columna 1, fila 1, 6 × 4',
    )
    fireEvent.click(undoButton())
    expect(work(container, 1, 10).style.transform).toBe('translate(1%, 0%)')
  })

  it('AC-edit-30 D-18: + and - change the own size of the work in 0.05 steps', () => {
    const { container } = renderEditor()
    selectShelf(container, 1)
    fireEvent.keyDown(container.querySelector('[data-adjust-work="10"]')!, { key: '+' })
    expect(work(container, 1, 10).style.getPropertyValue('--work-rows')).toBe('3.4125')
    fireEvent.keyDown(container.querySelector('[data-adjust-work="10"]')!, { key: '-' })
    fireEvent.keyDown(container.querySelector('[data-adjust-work="10"]')!, { key: '-' })
    expect(work(container, 1, 10).style.getPropertyValue('--work-rows')).toBe('3.0875')
  })

  it('AC-edit-30: adjustKey clamps offsets to [-100, 100] and scale to [0.2, 3]', () => {
    expect(adjustKey('ArrowLeft', true, { scale: 1, offsetX: -95, offsetY: 0 })).toEqual({
      offsetX: -100,
    })
    expect(adjustKey('ArrowUp', false, { scale: 1, offsetX: 0, offsetY: 4 })).toEqual({
      offsetY: 3,
    })
    expect(adjustKey('+', false, { scale: 3, offsetX: 0, offsetY: 0 })).toEqual({ scale: 3 })
    expect(adjustKey('_', false, { scale: 0.2, offsetX: 0, offsetY: 0 })).toEqual({ scale: 0.2 })
    expect(adjustKey('x', false, { scale: 1, offsetX: 0, offsetY: 0 })).toBeNull()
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
    expect(work(container, 1, 10).style.getPropertyValue('--work-rows')).toBe('6.5')
    expect(undoButton().hasAttribute('disabled')).toBe(true)
    expect(screen.getByText(/6,5 filas de alto/)).toBeTruthy()
    fireEvent.pointerUp(slider)
    expect(undoButton().hasAttribute('disabled')).toBe(false)
    fireEvent.click(undoButton())
    expect(work(container, 1, 10).style.getPropertyValue('--work-rows')).toBe('3.25')
  })

  it('AC-edit-30: − / + step the size; Restablecer goes back to scale 1 and offset 0', () => {
    const { container } = renderEditor()
    selectShelf(container, 1)
    fireEvent.click(screen.getByRole('button', { name: 'Agrandar «Paisaje»' }))
    fireEvent.click(screen.getByRole('button', { name: 'Agrandar «Paisaje»' }))
    expect(work(container, 1, 10).style.getPropertyValue('--work-rows')).toBe('3.575')
    fireEvent.keyDown(container.querySelector('[data-adjust-work="10"]')!, { key: 'ArrowLeft' })
    fireEvent.click(screen.getByRole('button', { name: 'Restablecer' }))
    expect(work(container, 1, 10).style.getPropertyValue('--work-rows')).toBe('3.25')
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
    expect(work(container, 1, 10).style.getPropertyValue('--work-rows')).toBe('3.25')
  })
})
