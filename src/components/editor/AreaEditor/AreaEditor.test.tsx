import { cleanup, fireEvent, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn() }),
  usePathname: () => '/area/pintura',
}))

import { editState } from '../lib/test-fixtures'
import { installMemoryStorage, mockMatchMedia, renderEditor } from '../lib/test-render'

beforeEach(() => {
  installMemoryStorage()
  mockMatchMedia(true)
})
afterEach(cleanup)

const shelfEl = (c: HTMLElement, id: number) =>
  c.querySelector<HTMLElement>(`[data-edit-shelf="${id}"]`)
const badges = (el: Element | null) =>
  [...(el?.querySelectorAll('[data-status-badge]') ?? [])].map((b) => b.textContent)
const toggleVisitor = () =>
  fireEvent.click(screen.getByRole('button', { name: 'Ver como visitante' }))
const live = (c: HTMLElement) => c.querySelector('[aria-live="polite"]')!.textContent
const alertText = () => screen.getByRole('alert').textContent

/** Selecciona un estante con el teclado, como lo haría la editora. */
function select(c: HTMLElement, id: number) {
  const el = shelfEl(c, id)!
  el.focus()
  fireEvent.keyDown(el, { key: 'Enter' })
  return el
}

describe('AreaEditor · same renderers (A-43)', () => {
  it('A-43: draws the room with the public grid and renderers, wrapping each shelf', () => {
    const { container } = renderEditor()
    expect(screen.getByRole('heading', { level: 1, name: 'Pintura' })).toBeTruthy()
    for (const id of [1, 2, 3]) {
      const cell = container.querySelector(`[data-shelf-id="${id}"] > [data-kind]`)
      expect(cell?.querySelector(`[data-edit-shelf="${id}"] [data-shelf-source]`)).not.toBeNull()
    }
  })

  it('AC-edit-23 D-03: each shelf is a focusable group with its position in the label', () => {
    const { container } = renderEditor()
    const el = shelfEl(container, 1)!
    expect(el.getAttribute('tabindex')).toBe('0')
    expect(el.getAttribute('role')).toBe('group')
    expect(el.getAttribute('aria-roledescription')).toBe('estante')
    expect(el.getAttribute('aria-label')).toBe('«Paisaje», columna 1, fila 1, 6 × 4')
    // el contenido no navega ni suma paradas de Tab
    expect(el.querySelector('[inert]')).not.toBeNull()
    // orden del DOM = orden de lectura (D-03)
    const order = [...container.querySelectorAll<HTMLElement>('[data-edit-shelf]')].map(
      (e) => e.dataset.editShelf,
    )
    expect(order).toEqual(['1', '2', '3'])
  })
})

describe('AreaEditor · badges "no publicado" (R-16, AC-edit-15)', () => {
  it('AC-edit-15: a work shelf in draft carries "Borrador"; a published one carries nothing', () => {
    const { container } = renderEditor()
    expect(badges(shelfEl(container, 2))).toEqual(['Borrador'])
    expect(badges(shelfEl(container, 1))).toEqual([])
    expect(shelfEl(container, 2)!.getAttribute('aria-label')).toContain(', borrador')
  })

  it('AC-edit-15: a draft work inside a series carries its badge, in its place', () => {
    const { container } = renderEditor()
    const series = shelfEl(container, 3)!
    expect(badges(series)).toEqual(['Borrador'])
    // la obra en borrador sigue en su lugar (51, 52, 53)
    const items = [...series.querySelectorAll<HTMLElement>('[data-shelf-item]')].map(
      (e) => e.dataset.shelfItem,
    )
    expect(items).toEqual(['51', '52', '53'])
    expect(series.getAttribute('aria-label')).toContain('obras no publicadas: «Dos» (borrador)')
  })

  it('AC-edit-15: a series that is not published carries its badge', () => {
    const state = editState()
    state.catalog.series[5]!.status = 'archived'
    const { container } = renderEditor(state)
    expect(badges(shelfEl(container, 3))[0]).toBe('Archivada')
  })

  it('AC-edit-05 AC-edit-15: a disabled room shows the banner', () => {
    const state = editState()
    state.area.status = 'disabled'
    renderEditor(state)
    expect(screen.getByText('Esta sala no está abierta al público (deshabilitada).')).toBeTruthy()
  })

  it('AC-edit-15: "Ver como visitante" hides badges, banner, outlines and what the public does not see', () => {
    const state = editState()
    state.area.status = 'archived'
    state.catalog.area.status = 'active' // que la proyección del visitante deje ver la sala
    const { container } = renderEditor(state)
    toggleVisitor()
    expect(container.querySelector('[data-status-badge]:not([data-edit-bar] *)')).toBeNull()
    expect(screen.queryByText(/no está abierta al público/)).toBeNull()
    expect(container.querySelector('[data-edit-shelf]')).toBeNull()
    // R-16: el estante de la obra en borrador no se dibuja; la serie, sin la obra en borrador
    expect(container.querySelector('[data-shelf-id="2"]')).toBeNull()
    const items = [
      ...container.querySelectorAll<HTMLElement>('[data-shelf-id="3"] [data-shelf-item]'),
    ].map((e) => e.dataset.shelfItem)
    expect(items).toEqual(['51', '53'])
    // y vuelve
    toggleVisitor()
    expect(badges(shelfEl(container, 2))).toEqual(['Borrador'])
  })

  it('AC-edit-15: unsaved changes stay applied while viewing as a visitor', () => {
    const { container } = renderEditor()
    const el = select(container, 1)
    fireEvent.keyDown(el, { key: 'ArrowDown' })
    toggleVisitor()
    const cell = container.querySelector<HTMLElement>('[data-shelf-id="1"] > [data-kind]')!
    expect(cell.style.getPropertyValue('--grid-row')).toBe('2 / span 4')
  })
})

describe('AreaEditor · selection (edit-mode.md, Selección)', () => {
  it('AC-edit-25: a click on a shelf selects it and does not navigate', () => {
    const { container } = renderEditor()
    const link = container.querySelector<HTMLElement>('[data-edit-shelf="1"] a[href]')!
    const notCancelled = fireEvent.click(link)
    expect(notCancelled).toBe(false)
    expect(shelfEl(container, 1)!.getAttribute('aria-current')).toBe('true')
    expect(shelfEl(container, 1)!.hasAttribute('data-selected')).toBe(true)
  })

  it('a click on an empty spot of the room deselects; Esc too', () => {
    const { container } = renderEditor()
    fireEvent.click(shelfEl(container, 1)!)
    fireEvent.click(container.querySelector('[data-edit-room]')!)
    expect(shelfEl(container, 1)!.hasAttribute('data-selected')).toBe(false)
    const el = select(container, 2)
    expect(el.hasAttribute('data-selected')).toBe(true)
    fireEvent.keyDown(el, { key: 'Escape' })
    expect(el.hasAttribute('data-selected')).toBe(false)
  })
})

describe('AreaEditor · keyboard (AC-edit-23)', () => {
  it('AC-edit-23: arrows move the selected shelf one cell and the live region announces it', () => {
    const { container } = renderEditor()
    const el = select(container, 1)
    fireEvent.keyDown(el, { key: 'ArrowDown' })
    expect(shelfEl(container, 1)!.getAttribute('aria-label')).toBe(
      '«Paisaje», columna 1, fila 2, 6 × 4',
    )
    expect(live(container)).toContain('«Paisaje», columna 1, fila 2, 6 × 4')
    // el foco sigue al estante
    expect(document.activeElement).toBe(shelfEl(container, 1))
  })

  it('AC-edit-23: Shift+arrows resize', () => {
    const { container } = renderEditor()
    const el = select(container, 1)
    fireEvent.keyDown(el, { key: 'ArrowRight', shiftKey: true })
    fireEvent.keyDown(el, { key: 'ArrowDown', shiftKey: true })
    expect(shelfEl(container, 1)!.getAttribute('aria-label')).toContain('7 × 5')
  })

  it('AC-edit-11 AC-edit-23: a rejected move keeps the shelf and announces the reason', () => {
    const { container } = renderEditor()
    const el = select(container, 1)
    fireEvent.keyDown(el, { key: 'ArrowLeft' })
    expect(shelfEl(container, 1)!.getAttribute('aria-label')).toContain('columna 1,')
    expect(alertText()).toContain('24 columnas')
  })

  it('AC-edit-23: Delete removes the selected shelf; Ctrl+Z brings it back; Ctrl+Y redoes', () => {
    const { container } = renderEditor()
    const el = select(container, 1)
    fireEvent.keyDown(el, { key: 'Delete' })
    expect(shelfEl(container, 1)).toBeNull()
    expect(live(container)).toContain('Al guardar, «Paisaje» queda sin ubicar')
    fireEvent.keyDown(document.body, { key: 'z', ctrlKey: true })
    expect(shelfEl(container, 1)).not.toBeNull()
    fireEvent.keyDown(document.body, { key: 'y', ctrlKey: true })
    expect(shelfEl(container, 1)).toBeNull()
    fireEvent.keyDown(document.body, { key: 'z', metaKey: true })
    fireEvent.keyDown(document.body, { key: 'Z', metaKey: true, shiftKey: true })
    expect(shelfEl(container, 1)).toBeNull()
  })

  it('AC-edit-23: Ctrl+S is taken by the editor (no browser dialog)', () => {
    const { container } = renderEditor()
    const notCancelled = fireEvent.keyDown(document.body, { key: 's', ctrlKey: true })
    expect(notCancelled).toBe(false)
    expect(live(container)).toContain('Guardar todavía no está disponible.')
  })

  it('AC-edit-23: shortcuts do not act while typing in a field', () => {
    const { container } = renderEditor(editState(), {
      extra: <input aria-label="campo" type="text" />,
    })
    select(container, 1)
    const input = screen.getByLabelText('campo')
    input.focus()
    fireEvent.keyDown(input, { key: 'ArrowDown' })
    fireEvent.keyDown(input, { key: 'Delete' })
    expect(shelfEl(container, 1)!.getAttribute('aria-label')).toContain('fila 1,')
  })

  it('AC-edit-23: "Ver como visitante" does not edit (arrows and undo do nothing)', () => {
    const { container } = renderEditor()
    const el = select(container, 1)
    fireEvent.keyDown(el, { key: 'ArrowDown' })
    toggleVisitor()
    fireEvent.keyDown(document.body, { key: 'z', ctrlKey: true })
    toggleVisitor()
    expect(shelfEl(container, 1)!.getAttribute('aria-label')).toContain('fila 2,')
    expect(within(container).getByText('Cambios sin guardar')).toBeTruthy()
  })
})
