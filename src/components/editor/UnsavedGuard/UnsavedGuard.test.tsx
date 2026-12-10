import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const nav = vi.hoisted(() => ({ push: vi.fn() }))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: nav.push }),
  usePathname: () => '/area/pintura',
}))

import { editState } from '../lib/test-fixtures'
import { installMemoryStorage, mockMatchMedia, renderEditor } from '../lib/test-render'
import { UnsavedGuard, useLeaveGuard } from './UnsavedGuard'

/** jsdom no navega: se frena la navegación por defecto para que no ensucie la consola. */
const stopJsdomNavigation = (e: Event) => e.preventDefault()

beforeEach(() => {
  installMemoryStorage()
  mockMatchMedia(true)
  document.addEventListener('click', stopJsdomNavigation)
})
afterEach(() => {
  cleanup()
  nav.push.mockReset()
  document.removeEventListener('click', stopJsdomNavigation)
})

const dialog = () => document.querySelector<HTMLDialogElement>('[data-unsaved-dialog]')!
const isOpen = () => dialog().hasAttribute('open')

function Page({ dirty, onSave }: { dirty: boolean; onSave?: () => Promise<boolean> }) {
  return (
    <UnsavedGuard dirty={dirty} onSaveAndContinue={onSave}>
      <a href="/museo">Museo</a>
      <a href="#contenido">Saltar</a>
      <a href="/admin/collections/areas/1" target="_blank" rel="noreferrer">
        Admin
      </a>
      <div data-edit-shelf="1">
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- solo importa el clic */}
        <a href="/obra/x">Obra</a>
      </div>
      <LeaveButton />
    </UnsavedGuard>
  )
}

function LeaveButton() {
  const requestLeave = useLeaveGuard()
  return (
    <button type="button" onClick={() => requestLeave(() => nav.push('/salido'))}>
      Irse
    </button>
  )
}

describe('UnsavedGuard (AC-edit-13)', () => {
  it('AC-edit-13: without changes nothing asks', () => {
    render(<Page dirty={false} />)
    fireEvent.click(screen.getByText('Museo'))
    expect(isOpen()).toBe(false)
    fireEvent.click(screen.getByText('Irse'))
    expect(nav.push).toHaveBeenCalledWith('/salido')
    const event = new Event('beforeunload', { cancelable: true })
    window.dispatchEvent(event)
    expect(event.defaultPrevented).toBe(false)
  })

  it('AC-edit-13: with changes an internal link opens the dialog; Cancelar does not navigate', () => {
    render(<Page dirty />)
    const link = screen.getByText('Museo')
    link.focus()
    const notCancelled = fireEvent.click(link)
    expect(notCancelled).toBe(false)
    expect(isOpen()).toBe(true)
    expect(dialog().textContent).toContain('Tenés cambios sin guardar. ¿Salir igual?')
    // el foco inicial va a la acción segura
    expect(document.activeElement?.textContent).toBe('Cancelar')
    fireEvent.click(within(dialog()).getByText('Cancelar'))
    expect(isOpen()).toBe(false)
    expect(nav.push).not.toHaveBeenCalled()
    // el foco vuelve al link
    expect(document.activeElement).toBe(link)
  })

  it('AC-edit-13: "Salir sin guardar" navigates with the router', () => {
    render(<Page dirty />)
    fireEvent.click(screen.getByText('Museo'))
    fireEvent.click(within(dialog()).getByText('Salir sin guardar'))
    expect(nav.push).toHaveBeenCalledWith('/museo')
    expect(isOpen()).toBe(false)
  })

  it('AC-edit-13: Esc on the dialog is Cancelar', () => {
    render(<Page dirty />)
    fireEvent.click(screen.getByText('Museo'))
    fireEvent(dialog(), new Event('cancel', { cancelable: true }))
    expect(isOpen()).toBe(false)
    expect(nav.push).not.toHaveBeenCalled()
  })

  it('AC-edit-13: hash links, new tabs and links inside an editor shelf are not guarded', () => {
    render(<Page dirty />)
    fireEvent.click(screen.getByText('Saltar'))
    fireEvent.click(screen.getByText('Admin'))
    fireEvent.click(screen.getByText('Obra'))
    expect(isOpen()).toBe(false)
  })

  it('AC-edit-13: beforeunload is registered only while there are changes', () => {
    const { rerender } = render(<Page dirty />)
    const event = new Event('beforeunload', { cancelable: true })
    window.dispatchEvent(event)
    expect(event.defaultPrevented).toBe(true)
    rerender(<Page dirty={false} />)
    const after = new Event('beforeunload', { cancelable: true })
    window.dispatchEvent(after)
    expect(after.defaultPrevented).toBe(false)
  })

  it('AC-edit-13: "Guardar y seguir" saves first and only leaves if it worked', async () => {
    const onSave = vi.fn().mockResolvedValueOnce(false).mockResolvedValueOnce(true)
    render(<Page dirty onSave={onSave} />)
    fireEvent.click(screen.getByText('Museo'))
    await act(async () => fireEvent.click(within(dialog()).getByText('Guardar y seguir')))
    expect(nav.push).not.toHaveBeenCalled()
    expect(isOpen()).toBe(false)
    fireEvent.click(screen.getByText('Museo'))
    await act(async () => fireEvent.click(within(dialog()).getByText('Guardar y seguir')))
    expect(nav.push).toHaveBeenCalledWith('/museo')
  })

  it('AC-edit-13: without a save action there is no "Guardar y seguir"', () => {
    render(<Page dirty />)
    fireEvent.click(screen.getByText('Museo'))
    expect(within(dialog()).queryByText('Guardar y seguir')).toBeNull()
  })

  it('AC-edit-13: in the editor, "Salir" asks before posting the form when there are changes', () => {
    const submit = vi.spyOn(HTMLFormElement.prototype, 'submit').mockImplementation(() => {})
    const { container } = renderEditor(editState())
    const exit = screen.getByRole('button', { name: 'Salir' })
    // sin cambios, el formulario se envía enseguida, sin preguntar
    fireEvent.submit(exit.closest('form')!)
    expect(isOpen()).toBe(false)
    expect(submit).toHaveBeenCalledTimes(1)
    // con cambios, pregunta
    const shelf = container.querySelector<HTMLElement>('[data-edit-shelf="1"]')!
    shelf.focus()
    fireEvent.keyDown(shelf, { key: 'Enter' })
    fireEvent.keyDown(shelf, { key: 'ArrowDown' })
    expect(fireEvent.submit(exit.closest('form')!)).toBe(false)
    expect(isOpen()).toBe(true)
    expect(submit).toHaveBeenCalledTimes(1)
    // al confirmar, el formulario se envía y `beforeunload` no vuelve a preguntar
    submit.mockImplementation(() => {
      const event = new Event('beforeunload', { cancelable: true })
      window.dispatchEvent(event)
      expect(event.defaultPrevented).toBe(false)
    })
    fireEvent.click(within(dialog()).getByText('Salir sin guardar'))
    expect(submit).toHaveBeenCalledTimes(2)
    submit.mockRestore()
  })
})
