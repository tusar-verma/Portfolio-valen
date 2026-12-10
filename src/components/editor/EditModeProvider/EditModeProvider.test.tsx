import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn() }),
  usePathname: () => '/area/pintura',
}))

import { editState } from '../lib/test-fixtures'
import { installMemoryStorage, mockMatchMedia, renderEditor } from '../lib/test-render'
import { draftKey } from './localDraft'
import { DRAFT_DELAY_MS, STALE_DRAFT_NOTICE, useEditMode } from './EditModeProvider'

let storage: Storage

beforeEach(() => {
  storage = installMemoryStorage()
  mockMatchMedia(true)
})
afterEach(cleanup)

const KEY = draftKey(1, 3)
const bar = () => screen.getByRole('toolbar', { name: 'Modo edición' })
const shelfEl = (c: HTMLElement, id: number) =>
  c.querySelector<HTMLElement>(`[data-edit-shelf="${id}"]`)!

function moveFirstShelf(c: HTMLElement) {
  const el = shelfEl(c, 1)
  el.focus()
  fireEvent.keyDown(el, { key: 'Enter' })
  fireEvent.keyDown(el, { key: 'ArrowDown' })
}

/** Un borrador guardado como lo deja el editor: el estante 1 bajado a la fila 20. */
function storedDraft(version = 3, savedAt = Date.UTC(2026, 11, 8, 15, 30)) {
  const layout = editState().shelves.map((s) =>
    s.id === 1 ? { ...s, grid: { ...s.grid, y: 20 } } : s,
  )
  storage.setItem(draftKey(1, version), JSON.stringify({ savedAt, layout }))
}

describe('EditModeProvider · local draft (decision 5, AC-edit-16)', () => {
  it('AC-edit-16: an unsaved change is written to localStorage under the area and version key', async () => {
    const { container } = renderEditor()
    moveFirstShelf(container)
    await waitFor(() => expect(storage.getItem(KEY)).not.toBeNull(), {
      timeout: DRAFT_DELAY_MS * 4,
    })
    const draft = JSON.parse(storage.getItem(KEY)!)
    expect(typeof draft.savedAt).toBe('number')
    expect(draft.layout.find((s: { id: number }) => s.id === 1).grid.y).toBe(1)
  })

  it('AC-edit-41 AC-edit-16: dropping the draft to reload ("Recargar la sala") is not undone by the pending delayed write', async () => {
    function Drop() {
      const { dropLocalDraft } = useEditMode()
      return (
        <button type="button" onClick={dropLocalDraft}>
          soltar borrador
        </button>
      )
    }
    const { container } = renderEditor(editState(), { extra: <Drop /> })
    moveFirstShelf(container)
    // antes de que venza el retardo del último cambio
    fireEvent.click(screen.getByRole('button', { name: 'soltar borrador' }))
    await new Promise((r) => setTimeout(r, DRAFT_DELAY_MS * 2))
    expect(storage.getItem(KEY)).toBeNull()
  })

  it('AC-edit-16: discarding back to clean removes the draft', async () => {
    const { container } = renderEditor()
    moveFirstShelf(container)
    await waitFor(() => expect(storage.getItem(KEY)).not.toBeNull(), {
      timeout: DRAFT_DELAY_MS * 4,
    })
    fireEvent.click(within(bar()).getByRole('button', { name: 'Descartar' }))
    await waitFor(() => expect(storage.getItem(KEY)).toBeNull(), { timeout: DRAFT_DELAY_MS * 4 })
  })

  it('AC-edit-16: a draft of the same version is offered; Recuperar pushes it as one undoable step', () => {
    storedDraft()
    const { container } = renderEditor()
    const offer = screen.getByRole('group', { name: 'Borrador local' })
    expect(offer.textContent).toContain('Tenés cambios sin guardar de')
    expect(screen.queryByText('Cambios sin guardar')).toBeNull()
    fireEvent.click(within(offer).getByRole('button', { name: 'Recuperar' }))
    expect(screen.queryByRole('group', { name: 'Borrador local' })).toBeNull()
    expect(screen.getByText('Cambios sin guardar')).toBeTruthy()
    expect(shelfEl(container, 1).getAttribute('aria-label')).toContain('fila 21')
    fireEvent.click(within(bar()).getByRole('button', { name: 'Deshacer' }))
    expect(screen.queryByText('Cambios sin guardar')).toBeNull()
  })

  it('AC-edit-16: Descartar on the offer removes the draft and keeps the saved room', () => {
    storedDraft()
    renderEditor()
    const offer = screen.getByRole('group', { name: 'Borrador local' })
    fireEvent.click(within(offer).getByRole('button', { name: 'Descartar' }))
    expect(storage.getItem(KEY)).toBeNull()
    expect(screen.queryByText('Cambios sin guardar')).toBeNull()
  })

  it('AC-edit-16: drafts of another version are dropped with a notice', () => {
    storedDraft(2)
    renderEditor()
    expect(storage.getItem(draftKey(1, 2))).toBeNull()
    expect(screen.getByText(STALE_DRAFT_NOTICE)).toBeTruthy()
    expect(screen.queryByRole('group', { name: 'Borrador local' })).toBeNull()
  })

  it('AC-edit-16: a draft equal to the saved room is not offered and is removed', () => {
    storage.setItem(KEY, JSON.stringify({ savedAt: 1, layout: editState().shelves }))
    renderEditor()
    expect(screen.queryByRole('group', { name: 'Borrador local' })).toBeNull()
    expect(storage.getItem(KEY)).toBeNull()
  })

  it('AC-edit-16: without localStorage the editor works the same', async () => {
    Object.defineProperty(window, 'localStorage', { value: undefined, configurable: true })
    const { container } = renderEditor()
    moveFirstShelf(container)
    expect(screen.getByText('Cambios sin guardar')).toBeTruthy()
    await act(() => new Promise((r) => setTimeout(r, DRAFT_DELAY_MS + 50)))
    expect(screen.getByText('Cambios sin guardar')).toBeTruthy()
  })
})

describe('EditModeProvider', () => {
  it('useEditMode outside the provider is a programming error', () => {
    function Lost() {
      useEditMode()
      return null
    }
    vi.spyOn(console, 'error').mockImplementation(() => {})
    expect(() => render(<Lost />)).toThrow(/EditModeProvider/)
  })

  it('D-15: before hydration knows the width, the room is drawn like the public one', () => {
    // sin matchMedia no se puede saber: cuenta como pantalla ancha (jsdom); con matchMedia falso,
    // la sala no tiene estantes editables
    mockMatchMedia(false)
    const { container } = renderEditor()
    expect(container.querySelector('[data-edit-shelf]')).toBeNull()
    expect(container.querySelector('[data-shelf-id="1"]')).not.toBeNull()
  })
})
