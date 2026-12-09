import { act, cleanup, screen } from '@testing-library/react'
import type { ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * Lo que pasa al soltar (AC-edit-21/22): react-grid-layout se reemplaza por uno de mentira que
 * guarda sus props, así se llaman `onDrag`/`onDragStop`/`onResizeStop` como lo haría la librería
 * (jsdom no puede arrastrar de verdad; el arrastre real lo cubre `edit-grid.e2e`).
 */
const grid = vi.hoisted(() => ({ props: null as null | Record<string, unknown>, mounts: 0 }))

vi.mock('react-grid-layout', async () => {
  const React = await import('react')
  function FakeGridLayout(props: Record<string, unknown> & { children?: ReactNode }) {
    React.useEffect(() => {
      grid.mounts += 1
    }, [])
    grid.props = props
    return <div data-fake-grid>{props.children}</div>
  }
  return {
    default: FakeGridLayout,
    noCompactor: { type: null, allowOverlap: false, compact: (l: unknown) => l },
    useContainerWidth: () => ({
      width: 1280,
      mounted: true,
      containerRef: { current: null },
      measureWidth: () => {},
    }),
  }
})

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn() }),
  usePathname: () => '/area/pintura',
}))

import { editShelf, editState } from '../lib/test-fixtures'
import { installMemoryStorage, mockMatchMedia, renderEditor } from '../lib/test-render'
import { DRAG_CANCEL } from './GridEditor'

beforeEach(() => {
  installMemoryStorage()
  mockMatchMedia(true)
  grid.props = null
  grid.mounts = 0
})
afterEach(cleanup)

type Item = { i: string; x: number; y: number; w: number; h: number }
type Callback = (layout: Item[], oldItem: Item | null, newItem: Item | null) => void
const call = (name: string, oldItem: Item, newItem: Item) =>
  act(() => (grid.props![name] as Callback)([], oldItem, newItem))
const label = (c: HTMLElement, id: number) =>
  c.querySelector(`[data-edit-shelf="${id}"]`)!.getAttribute('aria-label')

/** Estante 1 con su cartela a la derecha (3 columnas): ocupa (6..9, 0..4). */
function roomWithText() {
  const state = editState()
  state.shelves[0] = editShelf(
    1,
    { x: 0, y: 0, w: 6, h: 4 },
    {
      text: {
        mode: 'auto',
        hasContent: true,
        custom: null,
        anchor: 'right',
        span: 3,
        freeGrid: null,
      },
    },
  )
  return state
}

describe('GridEditor · config and drops', () => {
  it('AC-edit-20 A-07: 24 cols, rowHeight = width/32, no margins or padding, noCompactor + preventCollision', () => {
    renderEditor()
    const p = grid.props!
    expect(p.width).toBe(1280)
    expect(p.gridConfig).toEqual({
      cols: 24,
      rowHeight: 40,
      margin: [0, 0],
      containerPadding: [0, 0],
      maxRows: Infinity,
    })
    expect(p.compactor).toMatchObject({ type: null, allowOverlap: false, preventCollision: true })
    expect(p.dragConfig).toMatchObject({ threshold: 3, bounded: false, cancel: DRAG_CANCEL })
    expect(DRAG_CANCEL).toContain('[data-adjust-work]')
    expect((p.layout as Item[]).map((l) => l.i)).toEqual(['shelf:1', 'shelf:2', 'shelf:3'])
  })

  it('AC-edit-21: dropping a shelf on a valid spot moves it (one history step), without remounting', () => {
    const { container } = renderEditor()
    const before = grid.mounts
    call(
      'onDragStop',
      { i: 'shelf:1', x: 0, y: 0, w: 6, h: 4 },
      { i: 'shelf:1', x: 0, y: 20, w: 6, h: 4 },
    )
    expect(label(container, 1)).toBe('«Paisaje», columna 1, fila 21, 6 × 4')
    expect(screen.getByRole('button', { name: 'Deshacer' }).hasAttribute('disabled')).toBe(false)
    expect(grid.mounts).toBe(before)
  })

  it('AC-edit-21 AC-dom-09: a drop where its anchored text steps on another shelf goes back and says why', () => {
    const { container } = renderEditor(roomWithText())
    const before = grid.mounts
    // a x = 6 la cartela (12..15) pisa al estante 2 (12..18)
    call(
      'onDragStop',
      { i: 'shelf:1', x: 0, y: 0, w: 6, h: 4 },
      { i: 'shelf:1', x: 6, y: 0, w: 6, h: 4 },
    )
    expect(label(container, 1)).toBe('«Paisaje», columna 1, fila 1, 6 × 4')
    expect(screen.getByRole('alert').textContent).toBe(
      'El texto de este estante pisa al estante «Boceto».',
    )
    // react-grid-layout se vuelve a montar con el layout del estado (vuelve atrás)
    expect(grid.mounts).toBe(before + 1)
  })

  it('AC-edit-21: its own anchored text never blocks the shelf (moving onto where the text was is fine)', () => {
    const { container } = renderEditor(roomWithText())
    call(
      'onDragStop',
      { i: 'shelf:1', x: 0, y: 0, w: 6, h: 4 },
      { i: 'shelf:1', x: 3, y: 0, w: 6, h: 4 },
    )
    expect(label(container, 1)).toBe('«Paisaje», columna 4, fila 1, 6 × 4')
  })

  it('AC-edit-21: while dragging, an invalid candidate is marked (and a valid one is not)', () => {
    const { container } = renderEditor(roomWithText())
    const el = () => container.querySelector<HTMLElement>('[data-shelf-id="1"]')!
    call(
      'onDrag',
      { i: 'shelf:1', x: 0, y: 0, w: 6, h: 4 },
      { i: 'shelf:1', x: 6, y: 0, w: 6, h: 4 },
    )
    expect(el().hasAttribute('data-invalid')).toBe(true)
    expect(el().getAttribute('title')).toBe('El texto de este estante pisa al estante «Boceto».')
    call(
      'onDrag',
      { i: 'shelf:1', x: 6, y: 0, w: 6, h: 4 },
      { i: 'shelf:1', x: 0, y: 12, w: 6, h: 4 },
    )
    expect(el().hasAttribute('data-invalid')).toBe(false)
  })

  it('AC-edit-22: the anchored text follows its shelf live while dragging', () => {
    const { container } = renderEditor(roomWithText())
    const text = () => container.querySelector<HTMLElement>('[data-text-for="1"]')!
    expect(text().style.left).toBe('320px')
    call(
      'onDrag',
      { i: 'shelf:1', x: 0, y: 0, w: 6, h: 4 },
      { i: 'shelf:1', x: 0, y: 12, w: 6, h: 4 },
    )
    expect(text().style.top).toBe('480px')
  })

  it('AC-edit-20: resizing with the mouse goes through the same path (and the drag selects the shelf)', () => {
    const { container } = renderEditor()
    call('onResizeStart', { i: 'shelf:2', x: 12, y: 0, w: 6, h: 4 }, null as unknown as Item)
    expect(container.querySelector('[data-edit-shelf="2"]')!.hasAttribute('data-selected')).toBe(
      true,
    )
    call(
      'onResizeStop',
      { i: 'shelf:2', x: 12, y: 0, w: 6, h: 4 },
      { i: 'shelf:2', x: 12, y: 0, w: 9, h: 5 },
    )
    expect(label(container, 2)).toMatch(/columna 13, fila 1, 9 × 5/)
  })

  it('AC-edit-22: a free text is dragged on its own (MOVE_TEXT)', () => {
    const state = editState()
    state.shelves[0] = editShelf(
      1,
      { x: 0, y: 0, w: 6, h: 4 },
      {
        text: {
          mode: 'auto',
          hasContent: true,
          custom: null,
          anchor: 'free',
          span: null,
          freeGrid: { x: 20, y: 0, w: 4, h: 2 },
        },
      },
    )
    renderEditor(state)
    expect((grid.props!.layout as Item[]).map((l) => l.i)).toContain('text:1')
    call(
      'onDragStop',
      { i: 'text:1', x: 20, y: 0, w: 4, h: 2 },
      { i: 'text:1', x: 20, y: 6, w: 4, h: 2 },
    )
    const layout = grid.props!.layout as Item[]
    expect(layout.find((l) => l.i === 'text:1')).toMatchObject({ x: 20, y: 6, w: 4, h: 2 })
  })

  it('D-18: while resizing, the renderer gets the candidate grid (works keep their own size)', () => {
    const { container } = renderEditor()
    call(
      'onResize',
      { i: 'shelf:1', x: 0, y: 0, w: 6, h: 4 },
      { i: 'shelf:1', x: 0, y: 0, w: 6, h: 7 },
    )
    const frame = container.querySelector<HTMLElement>('[data-shelf-id="1"] [data-shelf-source]')!
    expect(frame.style.getPropertyValue('--shelf-rows')).toBe('7')
    const work = container.querySelector<HTMLElement>('[data-shelf-id="1"] [data-shelf-item]')!
    expect(work.style.getPropertyValue('--work-rows')).toBe('3.25')
  })
})
