import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => '/area/pintura',
}))

import { fakeContentApi, renderContentEditor } from '../lib/content-test-render'
import { installMemoryStorage, mockMatchMedia } from '../lib/test-render'
import { archiveText } from './ArchiveDialog'

beforeEach(() => {
  installMemoryStorage()
  mockMatchMedia(true)
  window.history.replaceState(null, '', '/area/pintura')
})
afterEach(cleanup)

const dialog = () => document.querySelector<HTMLElement>('[data-archive-dialog]')
const archiveBtn = () =>
  within(dialog()!).getByRole('button', { name: 'Archivar' }) as HTMLButtonElement

function open(api = fakeContentApi()) {
  const utils = renderContentEditor({ api })
  fireEvent.click(utils.container.querySelector('[data-edit-shelf="1"]')!)
  fireEvent.click(screen.getByRole('button', { name: 'Archivar obra…' }))
  return utils
}

describe('ArchiveDialog (F-07)', () => {
  it('AC-flow-31: initial focus on Cancelar; Archivar disabled until choosing storage yes/no (no default)', () => {
    open()
    const d = dialog()!
    expect(within(d).getByText(archiveText('Paisaje'))).toBeTruthy()
    expect(document.activeElement?.textContent).toBe('Cancelar')
    // decisión 10: la elección es obligatoria y se anuncia (radiogroup, aria-required válido)
    const group = within(d).getByRole('radiogroup', { name: 'Depósito' })
    expect(group.getAttribute('aria-required')).toBe('true')
    const radios = within(d).getAllByRole('radio') as HTMLInputElement[]
    expect(radios.map((r) => r.checked)).toEqual([false, false])
    expect(archiveBtn().disabled).toBe(true)
    fireEvent.click(within(d).getByLabelText('No mostrarla'))
    expect(archiveBtn().disabled).toBe(false)
    fireEvent.click(within(d).getByRole('button', { name: 'Cancelar' }))
    expect(dialog()).toBeNull()
  })

  it('AC-flow-31 R-12: on success the shelf leaves the grid and the message offers "Deshacer archivado" (same place, decision 11)', async () => {
    const api = fakeContentApi()
    const { container } = open(api)
    fireEvent.click(within(dialog()!).getByLabelText('Mostrarla en el depósito'))
    await act(async () => {
      fireEvent.click(archiveBtn())
    })
    expect(api.archiveWork).toHaveBeenCalledWith({
      workId: 10,
      showInStorage: true,
      room: { areaId: 1, expectedVersion: 3 },
    })
    expect(dialog()).toBeNull()
    expect(container.querySelector('[data-edit-shelf="1"]')).toBeNull()
    expect(screen.getByText(/Archivaste «Paisaje»: salió de la sala\./)).toBeTruthy()
    const undo = screen.getByRole('button', { name: 'Deshacer archivado' })
    await act(async () => {
      fireEvent.click(undo)
    })
    expect(api.restoreWork).toHaveBeenCalledWith({
      workId: 10,
      place: { room: { areaId: 1, expectedVersion: 3 }, grid: { x: 0, y: 0, w: 6, h: 4 } },
    })
    expect(screen.getByText('Restauraste «Paisaje».')).toBeTruthy()
  })

  it('AC-flow-31: a failure stays in the dialog (role="alert")', async () => {
    const api = fakeContentApi({
      archiveWork: async () => ({ ok: false, code: 'INTERNAL', message: 'No se pudo completar.' }),
    })
    open(api)
    fireEvent.click(within(dialog()!).getByLabelText('No mostrarla'))
    await act(async () => {
      fireEvent.click(archiveBtn())
    })
    expect(within(dialog()!).getByRole('alert').textContent).toBe('No se pudo completar.')
  })

  it('work page entry: ?archivar=obra:{id} selects its shelf and opens the dialog', async () => {
    window.history.replaceState(null, '', '/area/pintura?archivar=obra:20')
    const { container } = renderContentEditor()
    await waitFor(() => expect(dialog()).not.toBeNull())
    expect(within(dialog()!).getByText(archiveText('Boceto'))).toBeTruthy()
    expect(container.querySelector('[data-edit-shelf="2"]')?.getAttribute('aria-current')).toBe(
      'true',
    )
    expect(window.location.search).toBe('')
  })
})
