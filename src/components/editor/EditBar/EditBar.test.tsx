import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const nav = vi.hoisted(() => ({ push: vi.fn(), pathname: '/area/pintura' }))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: nav.push }),
  usePathname: () => nav.pathname,
}))

import { editState } from '../lib/test-fixtures'
import { installMemoryStorage, mockMatchMedia, renderEditor } from '../lib/test-render'
import type { SaveLayout } from '../EditModeProvider'
import { EditStatusBar } from './EditBar'

const bar = () => screen.getByRole('toolbar', { name: 'Modo edición' })
const button = (name: string) => within(bar()).getByRole('button', { name })
const shelfEl = (c: HTMLElement, id: number) =>
  c.querySelector<HTMLElement>(`[data-edit-shelf="${id}"]`)!

/** Mueve el estante 1 una celda a la derecha con el teclado (un cambio sin guardar). */
function moveFirstShelf(c: HTMLElement) {
  const el = shelfEl(c, 1)
  el.focus()
  fireEvent.keyDown(el, { key: 'Enter' })
  fireEvent.keyDown(el, { key: 'ArrowRight' })
}

beforeEach(() => {
  installMemoryStorage()
  mockMatchMedia(true)
  nav.pathname = '/area/pintura'
})
afterEach(() => {
  cleanup()
  localStorage.clear()
  nav.push.mockReset()
})

describe('EditBar (A-41)', () => {
  it('A-41: shows the room name, the actions and an admin link in a new tab', () => {
    renderEditor()
    expect(bar().textContent).toContain('Modo edición')
    expect(bar().textContent).toContain('Pintura')
    for (const name of [
      'Deshacer',
      'Rehacer',
      'Guardar',
      'Descartar',
      'Ver como visitante',
      'Salir',
    ]) {
      expect(button(name)).toBeTruthy()
    }
    const admin = within(bar()).getByRole('link', { name: 'Abrir en el admin' })
    expect(admin.getAttribute('href')).toBe('/admin/collections/areas/1')
    expect(admin.getAttribute('target')).toBe('_blank')
  })

  it('R-16: a room that is not active carries its badge in the bar', () => {
    const state = editState()
    state.area.status = 'disabled'
    renderEditor(state)
    expect(within(bar()).getByText('Sala deshabilitada')).toBeTruthy()
  })

  it("A-41': Salir is a POST form to /editar/salir with the current page", () => {
    renderEditor()
    const form = button('Salir').closest('form')!
    expect(form.getAttribute('method')).toBe('post')
    expect(form.getAttribute('action')).toBe('/editar/salir')
    const input = form.querySelector<HTMLInputElement>('input[name="a"]')!
    expect(input.type).toBe('hidden')
    expect(input.value).toBe('/area/pintura')
  })

  it('AC-edit-12: without changes Guardar and Descartar are disabled and there is no dirty sign', () => {
    renderEditor(editState(), { onSave: vi.fn() })
    expect((button('Guardar') as HTMLButtonElement).disabled).toBe(true)
    expect((button('Descartar') as HTMLButtonElement).disabled).toBe(true)
    expect((button('Deshacer') as HTMLButtonElement).disabled).toBe(true)
    expect(screen.queryByText('Cambios sin guardar')).toBeNull()
  })

  it('AC-edit-12: a change enables Guardar/Descartar and shows "Cambios sin guardar"', () => {
    const { container } = renderEditor(editState(), { onSave: vi.fn() })
    moveFirstShelf(container)
    expect((button('Guardar') as HTMLButtonElement).disabled).toBe(false)
    expect((button('Descartar') as HTMLButtonElement).disabled).toBe(false)
    expect(screen.getByText('Cambios sin guardar')).toBeTruthy()
  })

  it('AC-edit-12: Descartar goes back to the saved layout and can be undone', () => {
    const { container } = renderEditor(editState(), { onSave: vi.fn() })
    moveFirstShelf(container)
    fireEvent.click(button('Descartar'))
    expect(screen.queryByText('Cambios sin guardar')).toBeNull()
    expect(shelfEl(container, 1).getAttribute('aria-label')).toContain('columna 1,')
    fireEvent.click(button('Deshacer'))
    expect(screen.getByText('Cambios sin guardar')).toBeTruthy()
    expect(shelfEl(container, 1).getAttribute('aria-label')).toContain('columna 2,')
  })

  it('AC-edit-12: without a save action (until P3.T5) Guardar stays disabled', () => {
    const { container } = renderEditor()
    moveFirstShelf(container)
    expect((button('Guardar') as HTMLButtonElement).disabled).toBe(true)
  })

  it('A-42: undo and redo follow the history', () => {
    const { container } = renderEditor()
    moveFirstShelf(container)
    fireEvent.click(button('Deshacer'))
    expect((button('Rehacer') as HTMLButtonElement).disabled).toBe(false)
    expect((button('Deshacer') as HTMLButtonElement).disabled).toBe(true)
    fireEvent.click(button('Rehacer'))
    expect(shelfEl(container, 1).getAttribute('aria-label')).toContain('columna 2,')
  })

  it('R-16: "Ver como visitante" is a toggle with aria-pressed', () => {
    renderEditor()
    const toggle = button('Ver como visitante')
    expect(toggle.getAttribute('aria-pressed')).toBe('false')
    fireEvent.click(toggle)
    expect(toggle.getAttribute('aria-pressed')).toBe('true')
  })

  it('AC-edit-42: a save error shows in role="alert" and keeps the editor state', async () => {
    const onSave: SaveLayout = vi.fn().mockResolvedValue({
      ok: false,
      code: 'UNAUTHORIZED',
      message: 'Tu sesión venció. Iniciá sesión en el admin (pestaña nueva) y volvé a Guardar.',
    })
    const { container } = renderEditor(editState(), { onSave })
    moveFirstShelf(container)
    await act(async () => {
      fireEvent.click(button('Guardar'))
    })
    expect(onSave).toHaveBeenCalledWith({
      areaId: 1,
      expectedVersion: 3,
      shelves: expect.any(Array),
    })
    const alert = screen.getByRole('alert')
    expect(alert.textContent).toContain('Tu sesión venció')
    // los cambios siguen ahí
    expect(screen.getByText('Cambios sin guardar')).toBeTruthy()
    expect(shelfEl(container, 1).getAttribute('aria-label')).toContain('columna 2,')
    expect((button('Guardar') as HTMLButtonElement).disabled).toBe(false)
  })

  it('AC-edit-42: a domain error or a thrown error also land in the alert', async () => {
    const onSave: SaveLayout = vi
      .fn()
      .mockResolvedValueOnce({ ok: false, code: 'GRID_OVERLAP', message: 'Se pisan.' })
      .mockRejectedValueOnce(new Error('red'))
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const { container } = renderEditor(editState(), { onSave })
    moveFirstShelf(container)
    await act(async () => fireEvent.click(button('Guardar')))
    expect(screen.getByRole('alert').textContent).toContain('Se pisan.')
    await act(async () => fireEvent.click(button('Guardar')))
    expect(screen.getByRole('alert').textContent).toContain('No se pudo guardar')
  })

  it("A-44': a successful save shows Guardado and the room is clean again", async () => {
    const saved = editState()
    saved.area.layoutVersion = 4
    saved.shelves[0]!.grid = { x: 1, y: 0, w: 6, h: 4 }
    const onSave: SaveLayout = vi.fn().mockResolvedValue({ ok: true, state: saved })
    const { container } = renderEditor(editState(), { onSave })
    moveFirstShelf(container)
    await act(async () => fireEvent.click(button('Guardar')))
    expect(screen.queryByText('Cambios sin guardar')).toBeNull()
    expect(screen.getByText('Guardado.')).toBeTruthy()
  })

  it('shows "Guardando…" while the save is running', async () => {
    let resolve: (v: Awaited<ReturnType<SaveLayout>>) => void = () => {}
    const onSave: SaveLayout = vi.fn(
      () => new Promise<Awaited<ReturnType<SaveLayout>>>((r) => (resolve = r)),
    )
    const { container } = renderEditor(editState(), { onSave })
    moveFirstShelf(container)
    fireEvent.click(button('Guardar'))
    await waitFor(() => expect(button('Guardando…')).toBeTruthy())
    expect((button('Guardando…') as HTMLButtonElement).disabled).toBe(true)
    await act(async () => resolve({ ok: true, state: editState() }))
  })

  it("A-44': CONFLICT opens the dialog (focus on Cancelar); Cancelar keeps the changes and blocks Guardar", async () => {
    const onSave: SaveLayout = vi.fn().mockResolvedValue({
      ok: false,
      code: 'CONFLICT',
      message: 'Esta sala cambió.',
      currentVersion: 5,
    })
    const { container } = renderEditor(editState(), { onSave })
    moveFirstShelf(container)
    await act(async () => fireEvent.click(button('Guardar')))
    const dialog = document.querySelector<HTMLDialogElement>('[data-conflict-dialog]')!
    expect(dialog.hasAttribute('open')).toBe(true)
    expect(dialog.textContent).toContain(
      'Esta sala cambió en otra pestaña o en el admin desde que la abriste.',
    )
    expect(within(dialog).getByRole('button', { name: 'Recargar la sala' })).toBeTruthy()
    expect(document.activeElement?.textContent).toBe('Cancelar')
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancelar' }))
    expect(dialog.hasAttribute('open')).toBe(false)
    // los cambios siguen; Guardar queda bloqueado hasta recargar, con el aviso en la barra
    expect(screen.getByText('Cambios sin guardar')).toBeTruthy()
    expect((button('Guardar') as HTMLButtonElement).disabled).toBe(true)
    const note = container.querySelector('[data-conflict-note]')!
    expect(
      within(note as HTMLElement).getByRole('button', { name: 'Recargar la sala' }),
    ).toBeTruthy()
    // Ctrl+S tampoco guarda: lo dice en la región viva
    fireEvent.keyDown(document.body, { key: 's', ctrlKey: true })
    expect(onSave).toHaveBeenCalledTimes(1)
    expect(container.querySelector('[aria-live="polite"]')!.textContent).toContain(
      'recargala para poder guardar',
    )
  })

  it('AC-edit-33: R-11 the success message names what was left unplaced, with admin links in a new tab', async () => {
    const saved = editState()
    saved.area.layoutVersion = 4
    const onSave: SaveLayout = vi.fn().mockResolvedValue({
      ok: true,
      state: saved,
      unplaced: [{ kind: 'work', id: 10, title: 'Paisaje' }],
    })
    const { container } = renderEditor(editState(), { onSave })
    moveFirstShelf(container)
    await act(async () => fireEvent.click(button('Guardar')))
    const live = container.querySelector('[aria-live="polite"]') as HTMLElement
    expect(live.textContent).toContain('Guardado. «Paisaje» quedó sin ubicar.')
    const link = within(live).getByRole('link', { name: 'Abrir «Paisaje» en el admin' })
    expect(link.getAttribute('href')).toBe('/admin/collections/works/10')
    expect(link.getAttribute('target')).toBe('_blank')
  })

  it('Ctrl+S saves when there are changes (and the browser dialog is prevented)', async () => {
    const onSave: SaveLayout = vi.fn().mockResolvedValue({ ok: true, state: editState() })
    const { container } = renderEditor(editState(), { onSave })
    moveFirstShelf(container)
    let event!: boolean
    await act(async () => {
      event = fireEvent.keyDown(document.body, { key: 's', ctrlKey: true })
    })
    expect(event).toBe(false)
    expect(onSave).toHaveBeenCalledTimes(1)
  })

  it('AC-edit-13: after a successful save the unsaved guard stops asking and the local draft is gone', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    try {
      const saved = editState()
      saved.area.layoutVersion = 4
      saved.shelves[0]!.grid = { x: 1, y: 0, w: 6, h: 4 }
      const onSave: SaveLayout = vi.fn().mockResolvedValue({ ok: true, state: saved })
      const { container } = renderEditor(editState(), { onSave })
      moveFirstShelf(container)
      await act(async () => vi.advanceTimersByTime(600))
      expect(localStorage.getItem('edit:area:1:v3')).not.toBeNull()
      const before = new Event('beforeunload', { cancelable: true })
      window.dispatchEvent(before)
      expect(before.defaultPrevented).toBe(true)
      await act(async () => fireEvent.click(button('Guardar')))
      await act(async () => vi.advanceTimersByTime(600))
      expect(localStorage.getItem('edit:area:1:v3')).toBeNull()
      expect(localStorage.getItem('edit:area:1:v4')).toBeNull()
      const after = new Event('beforeunload', { cancelable: true })
      window.dispatchEvent(after)
      expect(after.defaultPrevented).toBe(false)
      // el link interno ya no abre el diálogo de "cambios sin guardar"
      fireEvent.click(screen.getByText('Museo'))
      expect(document.querySelector('[data-unsaved-dialog]')!.hasAttribute('open')).toBe(false)
    } finally {
      vi.useRealTimers()
    }
  })

  it('messages (moves, rejections) go to an aria-live="polite" region', () => {
    const { container } = renderEditor()
    moveFirstShelf(container)
    const live = container.querySelector('[aria-live="polite"]')!
    expect(live.textContent).toContain('«Paisaje», columna 2, fila 1, 6 × 4')
  })
})

describe('EditBar · D-15 (AC-edit-14)', () => {
  it('AC-edit-14: below 1024 px only "Editá desde una computadora" and Salir; changes survive', () => {
    const media = mockMatchMedia(true)
    const { container } = renderEditor()
    moveFirstShelf(container)
    act(() => media.setWide(false))
    expect(bar().textContent).toContain('Editá desde una computadora')
    expect(within(bar()).queryByRole('button', { name: 'Guardar' })).toBeNull()
    expect(button('Salir')).toBeTruthy()
    // la sala se ve como la pública, sin estantes editables
    expect(container.querySelector('[data-edit-shelf]')).toBeNull()
    act(() => media.setWide(true))
    expect(screen.getByText('Cambios sin guardar')).toBeTruthy()
    expect(shelfEl(container, 1).getAttribute('aria-label')).toContain('columna 2,')
  })
})

describe('EditStatusBar', () => {
  it('decision 7: other pages show the navigation-only bar with Salir', () => {
    nav.pathname = '/obra/x'
    render(<EditStatusBar kind="navigation" skipAreaPages />)
    expect(bar().textContent).toContain('Esta página todavía no se edita acá.')
    const form = button('Salir').closest('form')!
    expect(form.getAttribute('action')).toBe('/editar/salir')
    expect(form.querySelector<HTMLInputElement>('input[name="a"]')!.value).toBe('/obra/x')
  })

  it('AC-edit-06: an expired session says "Tu sesión venció" and links to the admin login', () => {
    render(<EditStatusBar kind="expired" />)
    expect(bar().textContent).toContain('Tu sesión venció')
    const login = within(bar()).getByRole('link', { name: 'Iniciá sesión en el admin' })
    expect(login.getAttribute('target')).toBe('_blank')
  })

  it('in the layout it does not draw itself on room pages (they bring their own bar)', () => {
    nav.pathname = '/area/pintura'
    const { container } = render(<EditStatusBar kind="navigation" skipAreaPages />)
    expect(container.innerHTML).toBe('')
  })
})
