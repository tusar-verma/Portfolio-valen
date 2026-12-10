import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => '/area/pintura',
}))

import type { SaveLayout } from '../EditModeProvider'
import { renderContentEditor } from '../lib/content-test-render'
import { editState } from '../lib/test-fixtures'
import { installMemoryStorage, mockMatchMedia } from '../lib/test-render'
import { DIRTY_GATE_TEXT } from '../ContentFlows/DirtyGate'

/** La grilla de verdad (jsdom no mide): 1280 px → columna de 53,3 px y fila de 40 px. */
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

const COL = 1280 / 24
const ROW = 40
const canvas = (c: HTMLElement) => c.querySelector<HTMLElement>('[data-grid-editor] > div')!
/** El puntero en la celda (col, row) del lienzo (jsdom: el lienzo está en 0,0). */
const hover = (c: HTMLElement, col: number, row: number) =>
  fireEvent.mouseMove(canvas(c), { clientX: col * COL + 5, clientY: row * ROW + 5 })
const clickCell = (c: HTMLElement, col: number, row: number) =>
  fireEvent.click(canvas(c), { clientX: col * COL + 5, clientY: row * ROW + 5 })
const ghost = (c: HTMLElement) => c.querySelector<HTMLElement>('[data-add-ghost]')
const menu = () => document.querySelector<HTMLElement>('[data-add-menu]')
const gate = () => document.querySelector<HTMLElement>('[data-dirty-gate]')
const bar = (name: string | RegExp) => screen.getByRole('button', { name })

/** Deja la sala con cambios sin guardar: baja el estante 1 una fila con el teclado. */
function makeDirty(c: HTMLElement) {
  const el = c.querySelector<HTMLElement>('[data-edit-shelf="1"]')!
  fireEvent.click(el)
  fireEvent.keyDown(el, { key: 'ArrowDown' })
  fireEvent.keyDown(el, { key: 'Escape' })
  expect(screen.getByText('Cambios sin guardar')).toBeTruthy()
}

describe('"+ acá" (AddHere, decision 2)', () => {
  it('AC-flow-26: over empty cells the ghost (with its cartela) follows the pointer snapped to the grid', async () => {
    const { container } = renderContentEditor()
    await waitFor(() => expect(ghost(container)).toBeNull())
    hover(container, 20, 12)
    // centrado en la celda del puntero: x = 20 − 3, y = 12 − 2
    expect(ghost(container)?.dataset.addGhost).toBe('17,10,6,4')
    expect(ghost(container)?.hasAttribute('data-invalid')).toBe(false)
    expect(ghost(container)?.textContent).toBe('Agregar aquí')
    // la cartela debajo (2 filas)
    expect(ghost(container)?.parentElement?.children).toHaveLength(2)
    hover(container, 21, 12)
    expect(ghost(container)?.dataset.addGhost).toBe('18,10,6,4')
    fireEvent.mouseLeave(canvas(container))
    expect(ghost(container)).toBeNull()
  })

  it('AC-flow-26: where it does not fit (over a shelf or its cartela rows) it is marked and the click opens nothing', () => {
    const { container } = renderContentEditor()
    // (0,8) es el estante de la serie
    hover(container, 3, 10)
    expect(ghost(container)?.hasAttribute('data-invalid')).toBe(true)
    expect(ghost(container)?.textContent).toBe('No entra aquí')
    clickCell(container, 3, 10)
    expect(menu()).toBeNull()
    // sobre un estante no hay fantasma
    fireEvent.mouseMove(container.querySelector('[data-shelf-id="2"]')!, {
      clientX: 700,
      clientY: 10,
    })
    expect(ghost(container)).toBeNull()
  })

  it('AC-flow-26: where it fits, the click opens the menu with the four options', () => {
    const { container } = renderContentEditor()
    hover(container, 20, 12)
    clickCell(container, 20, 12)
    const m = menu()!
    expect(m).not.toBeNull()
    expect(
      within(m)
        .getAllByRole('button')
        .map((b) => b.textContent),
    ).toEqual([
      'Obra nueva',
      'Serie nueva',
      'Serie que ya existe',
      'Obra sin ubicar de esta sala',
      'Cancelar',
    ])
    expect(document.activeElement?.textContent).toBe('Obra nueva')
    fireEvent.click(within(m).getByRole('button', { name: 'Cancelar' }))
    expect(menu()).toBeNull()
  })

  it('AC-flow-26: "Agregar…" in the bar does the same from the keyboard, on the first free visible spot', async () => {
    const { container, api } = renderContentEditor()
    fireEvent.click(bar('Agregar…'))
    expect(menu()).not.toBeNull()
    // primer lugar libre desde la fila 0, con la cartela del estante nuevo: (6, 0)
    expect(ghost(container)?.dataset.addGhost).toBe('6,0,6,4')
    fireEvent.click(within(menu()!).getByRole('button', { name: 'Obra nueva' }))
    expect(menu()).toBeNull()
    expect(document.querySelector('[data-work-quick-form]')).not.toBeNull()
    // completar y crear: va al lugar elegido
    fireEvent.change(screen.getByLabelText(/^Título/), { target: { value: 'Mar' } })
    const input = document.querySelector<HTMLInputElement>('[data-photo-field] input[type=file]')!
    await act(async () => {
      fireEvent.change(input, {
        target: { files: [new File(['x'], 'mar.jpg', { type: 'image/jpeg' })] },
      })
    })
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Crear' })).toHaveProperty('disabled', false),
    )
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Crear' }))
    })
    expect(api.createWorkAt).toHaveBeenCalledWith(
      expect.objectContaining({
        room: { areaId: 1, expectedVersion: 3 },
        grid: { x: 6, y: 0, w: 6, h: 4 },
      }),
    )
  })

  it('AC-flow-26: "Serie nueva" from a spot where 12 columns do not fit goes to the first free spot from that row', async () => {
    const { container, api } = renderContentEditor()
    hover(container, 9, 2)
    // (6,0) 6×4: libre
    expect(ghost(container)?.dataset.addGhost).toBe('6,0,6,4')
    clickCell(container, 9, 2)
    fireEvent.click(within(menu()!).getByRole('button', { name: 'Serie nueva' }))
    fireEvent.change(screen.getByLabelText(/^Título/), { target: { value: 'Azules' } })
    api.searchWorks.mockResolvedValue({
      ok: true,
      data: {
        works: [
          {
            id: 77,
            title: 'Ola',
            status: 'published',
            area: { id: 2, name: 'Dibujo' },
            thumbUrl: null,
            aspect: 1,
          },
        ],
      },
    })
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'ola' } })
    fireEvent.click(await screen.findByRole('option', { name: /Ola/ }))
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Crear' }))
    })
    // 12 × 4 en (6,0) pisa el estante de x=12: primer lugar libre desde la fila 0
    expect(api.createSeriesAt.mock.calls[0]![0].grid).toEqual({ x: 12, y: 4, w: 12, h: 4 })
  })
})

describe('unsaved changes before a content flow (decision 12)', () => {
  const savedState = () => {
    const s = editState()
    s.area.layoutVersion = 4
    s.shelves[0]!.grid = { x: 0, y: 1, w: 6, h: 4 }
    return s
  }

  it('AC-flow-25: with unsaved changes "Agregar…" opens "Tenés cambios sin guardar…"; Cancelar does nothing', () => {
    const onSave = vi.fn<SaveLayout>()
    const { container } = renderContentEditor({ onSave })
    makeDirty(container)
    fireEvent.click(bar('Agregar…'))
    expect(gate()?.textContent).toContain(DIRTY_GATE_TEXT)
    expect(menu()).toBeNull()
    fireEvent.click(within(gate()!).getByRole('button', { name: 'Cancelar' }))
    expect(gate()).toBeNull()
    expect(menu()).toBeNull()
    expect(onSave).not.toHaveBeenCalled()
    expect(screen.getByText('Cambios sin guardar')).toBeTruthy()
  })

  it('AC-flow-25: "Guardar y seguir" saves and only then opens the flow (with the new version)', async () => {
    const onSave = vi.fn<SaveLayout>().mockResolvedValue({ ok: true, state: savedState() })
    const { container, api } = renderContentEditor({ onSave })
    makeDirty(container)
    fireEvent.click(bar('Agregar…'))
    await act(async () => {
      fireEvent.click(within(gate()!).getByRole('button', { name: 'Guardar y seguir' }))
    })
    expect(onSave).toHaveBeenCalledTimes(1)
    await waitFor(() => expect(menu()).not.toBeNull())
    expect(gate()).toBeNull()
    // la acción usa la versión que dejó el guardado (A-44': nunca la calcula el cliente)
    api.listUnplaced.mockResolvedValue({
      ok: true,
      data: { works: [], series: [{ id: 8, title: 'Grises', status: 'published' }] },
    })
    fireEvent.click(within(menu()!).getByRole('button', { name: 'Serie que ya existe' }))
    await waitFor(() => expect(document.querySelector('[data-unplaced-series="8"]')).not.toBeNull())
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Ubicar «Grises»' }))
    })
    expect(api.placeSeries).toHaveBeenCalledWith(
      expect.objectContaining({ room: { areaId: 1, expectedVersion: 4 }, seriesId: 8 }),
    )
  })

  it('AC-flow-25: if the save fails nothing opens and the error stays in the bar', async () => {
    const onSave = vi.fn<SaveLayout>().mockResolvedValue({
      ok: false,
      code: 'GRID_OVERLAP',
      message: 'El estante se pisa con otro.',
    })
    const { container } = renderContentEditor({ onSave })
    makeDirty(container)
    fireEvent.click(bar('Agregar…'))
    await act(async () => {
      fireEvent.click(within(gate()!).getByRole('button', { name: 'Guardar y seguir' }))
    })
    expect(gate()).toBeNull()
    expect(menu()).toBeNull()
    expect(screen.getByRole('alert').textContent).toContain('El estante se pisa con otro.')
  })

  it('AC-flow-25: "+ acá", "Ubicar", "Archivar…" and "Obras de la serie…" all ask first', async () => {
    const onSave = vi.fn<SaveLayout>()
    const { container } = renderContentEditor({ onSave })
    makeDirty(container)
    const close = () => fireEvent.click(within(gate()!).getByRole('button', { name: 'Cancelar' }))
    // "+ acá"
    hover(container, 20, 12)
    clickCell(container, 20, 12)
    expect(gate()).not.toBeNull()
    close()
    // la bandeja ("Ubicar")
    fireEvent.click(bar(/^Sin ubicar/))
    expect(gate()).not.toBeNull()
    close()
    // Archivar obra… (estante de obra) y Obras de la serie… (estante de serie)
    fireEvent.click(container.querySelector('[data-edit-shelf="2"]')!)
    fireEvent.click(screen.getByRole('button', { name: 'Archivar obra…' }))
    expect(gate()).not.toBeNull()
    close()
    fireEvent.click(container.querySelector('[data-edit-shelf="3"]')!)
    fireEvent.click(screen.getByRole('button', { name: 'Obras de la serie…' }))
    expect(gate()).not.toBeNull()
    close()
    expect(onSave).not.toHaveBeenCalled()
  })
})
