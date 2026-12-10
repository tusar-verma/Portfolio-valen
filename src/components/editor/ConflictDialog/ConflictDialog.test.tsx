import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn() }),
  usePathname: () => '/area/pintura',
}))

import { EditModeProvider, useEditMode, type SaveLayout } from '../EditModeProvider'
import { editState } from '../lib/test-fixtures'
import { installMemoryStorage, mockMatchMedia } from '../lib/test-render'
import { ConflictDialog } from './ConflictDialog'

/** Un cambio y Guardar, sin la barra (que trae su propio diálogo). */
function Harness() {
  const { dispatch, save } = useEditMode()
  return (
    <>
      <button
        type="button"
        onClick={() => dispatch({ type: 'MOVE_RESIZE', id: 1, grid: { x: 1, y: 0, w: 6, h: 4 } })}
      >
        mover
      </button>
      <button type="button" onClick={() => void save()}>
        guardar
      </button>
    </>
  )
}

const conflict: SaveLayout = vi.fn().mockResolvedValue({
  ok: false,
  code: 'CONFLICT',
  message: 'x',
  currentVersion: 4,
})

beforeEach(() => {
  installMemoryStorage()
  mockMatchMedia(true)
})
afterEach(() => cleanup())

describe("ConflictDialog (A-44', decisión 6)", () => {
  it("A-44': Recargar la sala drops the local draft and reloads without the unsaved guard asking", async () => {
    let askedOnUnload: boolean | null = null
    const onReload = vi.fn(() => {
      const event = new Event('beforeunload', { cancelable: true })
      window.dispatchEvent(event)
      askedOnUnload = event.defaultPrevented
    })
    vi.spyOn(console, 'info').mockImplementation(() => {})
    render(
      <EditModeProvider initial={editState()} onSave={conflict}>
        <Harness />
        <ConflictDialog onReload={onReload} />
      </EditModeProvider>,
    )
    fireEvent.click(screen.getByText('mover'))
    localStorage.setItem('edit:area:1:v3', JSON.stringify({ savedAt: 1, layout: [] }))
    await act(async () => fireEvent.click(screen.getByText('guardar')))
    const dialog = document.querySelector<HTMLDialogElement>('[data-conflict-dialog]')!
    expect(dialog.hasAttribute('open')).toBe(true)
    fireEvent.click(within(dialog).getByRole('button', { name: 'Recargar la sala' }))
    expect(onReload).toHaveBeenCalledTimes(1)
    expect(askedOnUnload).toBe(false)
    expect(localStorage.getItem('edit:area:1:v3')).toBeNull()
  })

  it("A-44': Esc is Cancelar; the note in the bar can still reload", async () => {
    const onReload = vi.fn()
    vi.spyOn(console, 'info').mockImplementation(() => {})
    render(
      <EditModeProvider initial={editState()} onSave={conflict}>
        <Harness />
        <ConflictDialog onReload={onReload} />
      </EditModeProvider>,
    )
    fireEvent.click(screen.getByText('mover'))
    await act(async () => fireEvent.click(screen.getByText('guardar')))
    const dialog = document.querySelector<HTMLDialogElement>('[data-conflict-dialog]')!
    fireEvent(dialog, new Event('cancel', { cancelable: true }))
    expect(dialog.hasAttribute('open')).toBe(false)
    const note = document.querySelector<HTMLElement>('[data-conflict-note]')!
    fireEvent.click(within(note).getByRole('button', { name: 'Recargar la sala' }))
    expect(onReload).toHaveBeenCalledTimes(1)
  })

  it('without a conflict nothing shows', () => {
    render(
      <EditModeProvider initial={editState()}>
        <ConflictDialog />
      </EditModeProvider>,
    )
    expect(document.querySelector('[data-conflict-dialog]')!.hasAttribute('open')).toBe(false)
    expect(document.querySelector('[data-conflict-note]')).toBeNull()
  })
})
