import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn() }),
  usePathname: () => '/area/pintura',
}))

import { media, visual } from '@/components/museum/lib/test-fixtures'

import { initEditState } from '../EditModeProvider/reducer'
import { CAROUSEL_NOTE, moveItem, parseMaxVisible } from '../SeriesControls'
import { NO_WARNINGS } from '../lib/useRoomWarnings'
import { editShelf, editState } from '../lib/test-fixtures'
import { installMemoryStorage, mockMatchMedia, renderEditor } from '../lib/test-render'
import { ShelfPanel, TEXT_OVERFLOW_NOTE, overlapText, panelSide, tooNarrowNote } from './ShelfPanel'

beforeEach(() => {
  installMemoryStorage()
  mockMatchMedia(true)
})
afterEach(cleanup)

const panel = () => document.querySelector<HTMLElement>('[data-shelf-panel]')!
const select = (c: HTMLElement, id: number) =>
  fireEvent.click(c.querySelector(`[data-edit-shelf="${id}"]`)!)
const shownWorks = (c: HTMLElement, id: number) =>
  [...c.querySelectorAll<HTMLElement>(`[data-edit-shelf="${id}"] [data-shelf-item]`)].map(
    (e) => e.dataset.shelfItem,
  )

function withShelfTypes() {
  const state = editState()
  const drawn = visual(70, [{ name: 'idle' }], {
    name: 'Estante de madera',
    category: 'shelf',
    shelfParts: { left: media(71), middle: media(72), right: media(73), supportLineY: 40 },
  })
  state.catalog.visuals = { 70: drawn }
  state.catalog.shelfTypes = [drawn]
  return state
}

describe('ShelfPanel', () => {
  it('opens for the selected shelf with its title, status and links (admin in a new tab)', () => {
    const { container } = renderEditor()
    expect(document.querySelector('[data-shelf-panel]')).toBeNull()
    select(container, 2)
    const p = panel()
    expect(p.getAttribute('aria-label')).toBe('Estante «Boceto»')
    expect(within(p).getByText('Borrador')).toBeTruthy()
    // R-16: la página de un borrador es 404 (también en modo edición): sin "Ver en el museo"
    expect(within(p).queryByRole('link', { name: 'Ver en el museo' })).toBeNull()
    const admin = within(p).getByRole('link', { name: 'Editar ficha completa' })
    expect(admin.getAttribute('href')).toBe('/admin/collections/works/20')
    expect(admin.getAttribute('target')).toBe('_blank')
    const text = within(p).getByRole('link', { name: 'Editar el texto en el admin' })
    expect(text.getAttribute('href')).toBe('/admin/collections/shelves/2')
    expect(text.getAttribute('target')).toBe('_blank')
  })

  it('AC-edit-25: a published work shelf links to its page', () => {
    const { container } = renderEditor()
    select(container, 1)
    expect(
      within(panel()).getByRole('link', { name: 'Ver en el museo' }).getAttribute('href'),
    ).toBe('/obra/obra-10')
  })

  it('AC-edit-25: a series shelf links to the series (with ?desde) and to its admin page', () => {
    const { container } = renderEditor()
    select(container, 3)
    expect(
      within(panel()).getByRole('link', { name: 'Ver en el museo' }).getAttribute('href'),
    ).toBe('/serie/colores?desde=pintura')
    expect(
      within(panel()).getByRole('link', { name: 'Editar ficha completa' }).getAttribute('href'),
    ).toBe('/admin/collections/series/5')
  })

  it('AC-edit-31: the type selector lists the area default + the shelf visual objects; choosing one redraws live', () => {
    const { container } = renderEditor(withShelfTypes())
    select(container, 1)
    const selector = within(panel()).getByRole('combobox', { name: 'Tipo de estante' })
    expect([...(selector as HTMLSelectElement).options].map((o) => o.textContent)).toEqual([
      'Por defecto del área',
      'Estante de madera',
    ])
    const frame = () => container.querySelector('[data-edit-shelf="1"] [data-shelf-source]')!
    expect(frame().getAttribute('data-shelf-source')).toBe('code')
    fireEvent.change(selector, { target: { value: '70' } })
    expect(frame().getAttribute('data-shelf-source')).toBe('drawn')
    fireEvent.change(selector, { target: { value: '' } })
    expect(frame().getAttribute('data-shelf-source')).toBe('code')
  })

  it('label: placement and span go through the reducer (rejected with the reason if they collide)', () => {
    const state = editState()
    state.shelves[0]!.text = { ...state.shelves[0]!.text, hasContent: true }
    const { container } = renderEditor(state)
    select(container, 1)
    const where = within(panel()).getByLabelText('Ubicación')
    fireEvent.change(where, { target: { value: 'right' } })
    expect(container.querySelector('[data-text-for="1"]')).not.toBeNull()
    const span = within(panel()).getByLabelText('Ancho (columnas)')
    // a la derecha, 8 columnas: pisa al estante 2 (x = 12)
    fireEvent.change(span, { target: { value: '8' } })
    fireEvent.blur(span)
    expect(screen.getByRole('alert').textContent).toBe(
      'El texto de este estante pisa al estante «Boceto».',
    )
    fireEvent.change(span, { target: { value: '4' } })
    fireEvent.keyDown(span, { key: 'Enter' })
    expect((within(panel()).getByLabelText('Ancho (columnas)') as HTMLInputElement).value).toBe('4')
  })

  it('AC-edit-32 D-14: "Obras visibles" and the order change the preview like applyMaxVisible', () => {
    const { container } = renderEditor()
    select(container, 3)
    expect(shownWorks(container, 3)).toEqual(['51', '52', '53'])
    const n = within(panel()).getByLabelText('Obras visibles')
    fireEvent.change(n, { target: { value: '2' } })
    fireEvent.blur(n)
    expect(shownWorks(container, 3)).toEqual(['51', '52'])
    expect(container.querySelector('[data-edit-shelf="3"]')!.textContent).toContain(
      'ver toda la serie (3)',
    )
    // las primeras N "se ven"; la última "en la serie, no en el estante"
    const rows = [...panel().querySelectorAll<HTMLElement>('[data-order-work]')]
    expect(rows.map((r) => r.hasAttribute('data-shown'))).toEqual([true, true, false])
    expect(within(rows[1]).getByText('Borrador')).toBeTruthy()
    // ↓ / ↑ reordenan sin arrastre
    fireEvent.click(within(panel()).getByRole('button', { name: 'Subir «Tres»' }))
    expect(shownWorks(container, 3)).toEqual(['51', '53'])
    fireEvent.click(within(panel()).getByRole('button', { name: 'Bajar «Uno»' }))
    expect(shownWorks(container, 3)).toEqual(['53', '51'])
    // vacío = todas
    fireEvent.change(within(panel()).getByLabelText('Obras visibles'), { target: { value: '' } })
    fireEvent.keyDown(within(panel()).getByLabelText('Obras visibles'), { key: 'Enter' })
    expect(shownWorks(container, 3)).toEqual(['53', '51', '52'])
  })

  it('AC-edit-32: the list can be reordered by dragging too (one history step)', () => {
    const { container } = renderEditor()
    select(container, 3)
    const rows = () => [...panel().querySelectorAll<HTMLElement>('[data-order-work]')]
    fireEvent.dragStart(rows()[2]!)
    fireEvent.dragOver(rows()[0]!)
    fireEvent.drop(rows()[0]!)
    expect(shownWorks(container, 3)).toEqual(['53', '51', '52'])
  })

  it('AC-edit-32: an invalid "Obras visibles" is rejected with the reason', () => {
    const { container } = renderEditor()
    select(container, 3)
    const n = within(panel()).getByLabelText('Obras visibles')
    fireEvent.change(n, { target: { value: '1.5' } })
    fireEvent.blur(n)
    expect(screen.getByRole('alert').textContent).toMatch(/^Obras visibles: un número entero/)
    expect(parseMaxVisible(' 3 ')).toBe(3)
    expect(parseMaxVisible('')).toBeNull()
    expect(parseMaxVisible('0')).toBeUndefined()
    expect(moveItem([1, 2, 3], 0, 2)).toEqual([2, 3, 1])
    const same = [1, 2]
    expect(moveItem(same, 0, 5)).toBe(same)
  })

  it('F-06: "Quitar estante" takes it out of the room (can be undone) and says it stays unplaced', () => {
    const { container } = renderEditor()
    select(container, 1)
    fireEvent.click(within(panel()).getByRole('button', { name: 'Quitar estante' }))
    expect(container.querySelector('[data-edit-shelf="1"]')).toBeNull()
    expect(document.querySelector('[data-shelf-panel]')).toBeNull()
    expect(
      screen.getByText('Al guardar, «Paisaje» queda sin ubicar (sigue publicada).'),
    ).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Deshacer' }))
    expect(container.querySelector('[data-edit-shelf="1"]')).not.toBeNull()
  })

  it('AC-edit-37 D-18: the panel says the minimum width, and warns when a saved shelf is narrower than its work', () => {
    const state = editState()
    state.shelves[0] = editShelf(1, { x: 0, y: 0, w: 2, h: 4 })
    const { container } = renderEditor(state)
    select(container, 1)
    expect(panel().querySelector('[data-min-width]')!.textContent).toBe(
      'Ancho mínimo del estante: 3 columnas (el de la obra).',
    )
    expect(panel().querySelector('[data-too-narrow-warning]')!.textContent).toBe(tooNarrowNote(3))
  })

  it('the panel can move to the other side (it never changes the room width)', () => {
    const { container } = renderEditor()
    select(container, 1)
    expect(panel().dataset.side).toBe('right')
    fireEvent.click(within(panel()).getByRole('button', { name: 'Pasar el panel a la izquierda' }))
    expect(panel().dataset.side).toBe('left')
  })

  it('the panel starts on the side opposite to the shelf (so it does not cover it)', () => {
    const { container } = renderEditor()
    select(container, 2)
    expect(panel().dataset.side).toBe('left')
    expect(panelSide({ x: 0, w: 12 })).toBe('right')
    expect(panelSide({ x: 12, w: 6 })).toBe('left')
  })
})

describe('ShelfPanel · measured warnings (D-16, D-17, D-18)', () => {
  const base = initEditState(editState())

  it('AC-edit-36 D-18: an overlapping work is named with what it steps on; nothing is blocked', () => {
    const shelf = base.history.present[0]!
    render(
      <ShelfPanel
        shelf={shelf}
        view={{
          id: 1,
          kind: 'work',
          grid: shelf.grid,
          shelfType: null,
          text: null,
          work: { ...base.catalog.works[10]!, scale: 2, offsetX: 0, offsetY: 0 },
        }}
        state={base}
        dispatch={vi.fn()}
        warnings={{
          ...NO_WARNINGS,
          overlaps: {
            1: [
              { work: 10, kind: 'shelf', target: 2 },
              { work: 10, kind: 'text', target: 1 },
            ],
          },
        }}
        onPreviewScale={vi.fn()}
      />,
    )
    const notes = [...document.querySelectorAll('[data-overlap-warning]')].map((n) => n.textContent)
    expect(notes).toEqual([
      '«Paisaje» pisa el estante «Boceto».',
      '«Paisaje» pisa la cartela de este estante.',
    ])
    expect(overlapText('A', 'text', 'B', false)).toBe('«A» pisa la cartela de «B».')
  })

  it('AC-edit-34 D-16: a text that does not fit is warned in the panel', () => {
    const shelf = base.history.present[0]!
    render(
      <ShelfPanel
        shelf={shelf}
        view={null}
        state={base}
        dispatch={vi.fn()}
        warnings={{ ...NO_WARNINGS, textOverflow: [1] }}
        onPreviewScale={vi.fn()}
      />,
    )
    expect(screen.getByText(TEXT_OVERFLOW_NOTE)).toBeTruthy()
  })

  it('D-17 D-18: when the works of a series do not fit across, the panel says the carousel shows them', () => {
    const shelf = base.history.present[2]!
    render(
      <ShelfPanel
        shelf={shelf}
        view={null}
        state={base}
        dispatch={vi.fn()}
        warnings={{ ...NO_WARNINGS, overflowing: [3] }}
        onPreviewScale={vi.fn()}
      />,
    )
    expect(screen.getByText(CAROUSEL_NOTE)).toBeTruthy()
  })
})
