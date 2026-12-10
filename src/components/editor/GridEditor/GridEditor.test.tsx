import { cleanup, fireEvent, screen } from '@testing-library/react'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn() }),
  usePathname: () => '/area/pintura',
}))

import { editShelf, editState } from '../lib/test-fixtures'
import { installMemoryStorage, mockMatchMedia, renderEditor } from '../lib/test-render'

/**
 * GridEditor con react-grid-layout de verdad (jsdom no mide: se le da un ancho de 1280 px a los
 * contenedores, como la sala pública a 1280).
 */
const original = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'clientWidth')
beforeAll(() => {
  Object.defineProperty(HTMLElement.prototype, 'clientWidth', {
    configurable: true,
    get: () => 1280,
  })
})
afterAll(() => {
  if (original) Object.defineProperty(HTMLElement.prototype, 'clientWidth', original)
})
beforeEach(() => {
  installMemoryStorage()
  mockMatchMedia(true)
})
afterEach(cleanup)

const item = (c: HTMLElement, id: number) =>
  c.querySelector<HTMLElement>(`[data-grid-editor] [data-shelf-id="${id}"]`)!

const withText = (
  anchor: 'left' | 'right' | 'below' | 'free',
  over: Partial<ReturnType<typeof editShelf>['text']> = {},
) => ({
  mode: 'auto' as const,
  hasContent: true,
  custom: null,
  anchor,
  span: null,
  freeGrid: null,
  ...over,
})

describe('GridEditor (react-grid-layout, A-07)', () => {
  it('AC-edit-20: 24 columns, rows of width/32, no margins: each shelf lands on its public cell', () => {
    const { container } = renderEditor()
    expect(container.querySelector('[data-grid-editor]')).not.toBeNull()
    expect(container.querySelector('.react-grid-layout')).not.toBeNull()
    // estante 1: (0,0) 6×4 → 320 × 160 px en el origen
    const one = item(container, 1)
    expect(one.style.width).toBe('320px')
    expect(one.style.height).toBe('160px')
    expect(one.style.transform).toBe('translate(0px,0px)')
    // estante 2: (12,0) → x = 12 × 1280/24 = 640 px
    expect(item(container, 2).style.transform).toBe('translate(640px,0px)')
    // estante 3: (0,8) 12×4 → y = 8 × 40 = 320 px, 640 × 160
    const three = item(container, 3)
    expect(three.style.transform).toBe('translate(0px,320px)')
    expect(three.style.width).toBe('640px')
  })

  it('AC-edit-20 A-43: inside each item, the renderer of blockRegistry wrapped by the editor', () => {
    const { container } = renderEditor()
    for (const id of [1, 2, 3]) {
      const cell = item(container, id).querySelector(':scope > [data-kind]')!
      expect(cell.querySelector(`[data-edit-shelf="${id}"] [data-shelf-source]`)).not.toBeNull()
    }
  })

  it('AC-edit-20: only the selected shelf shows its resize handles (e, s, se, w, sw)', () => {
    const { container } = renderEditor()
    // react-grid-layout dibuja las manijas pero las oculta (`react-resizable-hide`) si no se puede
    for (const id of [1, 2, 3]) {
      expect(item(container, id).classList.contains('react-resizable-hide')).toBe(true)
    }
    const el = container.querySelector<HTMLElement>('[data-edit-shelf="1"]')!
    fireEvent.click(el)
    const handles = [...item(container, 1).querySelectorAll('.react-resizable-handle')].map((h) =>
      [...h.classList].find((c) => c.startsWith('react-resizable-handle-'))!.slice(23),
    )
    expect(handles.sort()).toEqual(['e', 's', 'se', 'sw', 'w'])
    expect(item(container, 1).classList.contains('react-resizable-hide')).toBe(false)
    expect(item(container, 2).classList.contains('react-resizable-hide')).toBe(true)
  })

  it('AC-edit-20: the click that ends a resize (on a handle, outside the drawing) keeps the shelf selected', () => {
    const { container } = renderEditor()
    fireEvent.click(container.querySelector('[data-edit-shelf="1"]')!)
    const handle = item(container, 1).querySelector('.react-resizable-handle-e')!
    fireEvent.click(handle)
    expect(container.querySelector('[data-edit-shelf="1"]')!.hasAttribute('data-selected')).toBe(
      true,
    )
    // un hueco de la sala sí deselecciona
    fireEvent.click(container.querySelector('[data-edit-room]')!)
    expect(container.querySelector('[data-edit-shelf="1"]')!.hasAttribute('data-selected')).toBe(
      false,
    )
  })

  it('AC-edit-22: an anchored text is drawn with its shelf (same cells as the public one); a free text is its own item', () => {
    const state = editState()
    state.shelves[0] = editShelf(
      1,
      { x: 0, y: 0, w: 6, h: 4 },
      { text: withText('right', { span: 3 }) },
    )
    state.shelves[1] = editShelf(
      2,
      { x: 12, y: 0, w: 6, h: 4 },
      { text: withText('free', { freeGrid: { x: 20, y: 0, w: 4, h: 2 } }) },
    )
    state.catalog.works[10]!.shortDescription = 'Texto de la obra'
    state.catalog.works[20]!.shortDescription = 'Texto libre'
    const { container } = renderEditor(state)
    const anchored = container.querySelector<HTMLElement>('[data-text-for="1"]')!
    // derecha del estante: (6,0) 3×4 → 320 px, 0; 160 × 160 (columna = 1280/24)
    expect(anchored.style.left).toBe('320px')
    expect(anchored.style.top).toBe('0px')
    expect(anchored.style.width).toBe('160px')
    expect(anchored.style.height).toBe('160px')
    expect(anchored.closest('.react-grid-item')).toBeNull()
    const free = container.querySelector<HTMLElement>('[data-free-text="2"]')!
    expect(free.classList.contains('react-grid-item')).toBe(true)
    expect(free.style.transform).toMatch(/^translate\(106[67](\.\d+)?px,0px\)$/)
  })

  it('AC-edit-22: a text that is not drawn (no description) occupies nothing in the editor', () => {
    const state = editState()
    for (const w of Object.values(state.catalog.works)) w.shortDescription = null
    const { container } = renderEditor(state)
    expect(container.querySelector('[data-text-for]')).toBeNull()
    expect(container.querySelector('[data-free-text]')).toBeNull()
  })

  it('AC-edit-34 D-16: the text box in the editor clips like the public one (placed text cell)', () => {
    const state = editState()
    state.shelves[0] = editShelf(1, { x: 0, y: 0, w: 6, h: 4 }, { text: withText('below') })
    state.catalog.works[10]!.shortDescription = 'Un descriptor corto'
    const { container } = renderEditor(state)
    const text = container.querySelector<HTMLElement>('[data-text-for="1"]')!
    expect(text.hasAttribute('data-placed')).toBe(true)
    expect(text.style.top).toBe('160px')
    expect(text.style.height).toBe('80px')
  })

  it('AC-edit-23: keyboard editing still works on top of the grid (arrows move, announced)', () => {
    const { container } = renderEditor()
    const el = container.querySelector<HTMLElement>('[data-edit-shelf="1"]')!
    el.focus()
    fireEvent.keyDown(el, { key: 'Enter' })
    fireEvent.keyDown(el, { key: 'ArrowRight' })
    expect(screen.getByText('«Paisaje», columna 2, fila 1, 6 × 4')).toBeTruthy()
    expect(item(container, 1).style.transform).toBe('translate(53px,0px)')
  })
})

describe('GridEditor hook for "+ acá" (P4.T4)', () => {
  const GridEditorDirect = async () => (await import('./GridEditor')).GridEditor

  it('AC-flow-26: without a ghost (Phase 3 editor) nothing follows the pointer', () => {
    const { container } = renderEditor()
    fireEvent.mouseMove(container.querySelector('[data-grid-editor] > div')!, {
      clientX: 1000,
      clientY: 500,
    })
    expect(container.querySelector('[data-add-ghost]')).toBeNull()
  })

  it('AC-flow-26: with a ghost, a click on a free cell calls onEmptyCell(rect); locked turns dragging off', async () => {
    const { render } = await import('@testing-library/react')
    const { initEditState } = await import('../EditModeProvider/reducer')
    const GridEditor = await GridEditorDirect()
    const { projectShelf } = await import('@/server/queries/project-shelf')
    const s = initEditState(editState())
    const items = s.history.present.flatMap((shelf) => {
      const view = projectShelf(shelf, s.catalog, 'editor')
      return view ? [{ shelf, view }] : []
    })
    const onEmptyCell = vi.fn()
    const { container } = render(
      <GridEditor
        items={items}
        areaSlug="pintura"
        state={s}
        dispatch={vi.fn()}
        wrapShelf={(_v, node) => node}
        locked
        ghost={{ size: { w: 6, h: 4 }, label: '+ acá', occupied: [], onEmptyCell }}
      />,
    )
    const canvas = container.querySelector<HTMLElement>('[data-grid-editor] > div')!
    fireEvent.click(canvas, { clientX: 20 * (1280 / 24) + 5, clientY: 12 * 40 + 5 })
    expect(onEmptyCell).toHaveBeenCalledWith({ x: 17, y: 10, w: 6, h: 4 })
    // modo ubicar: react-grid-layout sin arrastre
    expect(container.querySelector('.react-draggable')).toBeNull()
  })
})
