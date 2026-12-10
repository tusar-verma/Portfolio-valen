import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => '/area/pintura',
}))

import { fakeContentApi, renderContentEditor } from '../lib/content-test-render'
import { installMemoryStorage, mockMatchMedia } from '../lib/test-render'
import { placingText } from './PlacingBanner'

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
  window.history.replaceState(null, '', '/area/pintura')
})
afterEach(cleanup)

const COL = 1280 / 24
const ROW = 40
const canvas = (c: HTMLElement) => c.querySelector<HTMLElement>('[data-grid-editor] > div')!
const at = (col: number, row: number) => ({ clientX: col * COL + 5, clientY: row * ROW + 5 })
const banner = () => document.querySelector<HTMLElement>('[data-placing-banner]')
const ghost = (c: HTMLElement) => c.querySelector<HTMLElement>('[data-add-ghost]')

const unplaced = () =>
  fakeContentApi({
    listUnplaced: async () => ({
      ok: true,
      data: {
        works: [{ id: 40, title: 'Mar', thumbUrl: null, aspect: 1, series: [] }],
        series: [],
      },
    }),
  })

/** Entra al modo ubicar desde la bandeja ("Sin ubicar" → Ubicar «Mar»). */
async function placeFromTray(c: HTMLElement) {
  await waitFor(() => expect(screen.getByRole('button', { name: 'Sin ubicar (1)' })).toBeTruthy())
  fireEvent.click(screen.getByRole('button', { name: 'Sin ubicar (1)' }))
  await waitFor(() => expect(document.querySelector('[data-unplaced-work="40"]')).not.toBeNull())
  fireEvent.click(screen.getByRole('button', { name: 'Ubicar «Mar»' }))
  await waitFor(() => expect(banner()).not.toBeNull())
  return c
}

describe('placing mode (PlacingBanner, F-03 / F-08)', () => {
  it('AC-flow-27: the banner names the work; a click on a valid spot calls placeWork with that grid', async () => {
    const api = unplaced()
    const { container } = renderContentEditor({ api })
    await placeFromTray(container)
    expect(within(banner()!).getByRole('status').textContent).toBe(placingText('Mar', false))
    // el fantasma con el tamaño de la obra y su nombre
    fireEvent.mouseMove(canvas(container), at(20, 12))
    expect(ghost(container)?.dataset.addGhost).toBe('17,10,6,4')
    expect(ghost(container)?.textContent).toBe('Ubicar «Mar» aquí')
    // un lugar inválido no hace nada
    fireEvent.click(canvas(container), at(3, 10))
    expect(api.placeWork).not.toHaveBeenCalled()
    await act(async () => {
      fireEvent.click(canvas(container), at(20, 12))
    })
    expect(api.placeWork).toHaveBeenCalledWith({
      room: { areaId: 1, expectedVersion: 3 },
      grid: { x: 17, y: 10, w: 6, h: 4 },
      workId: 40,
    })
    // el estado que devolvió la acción: banner fuera, estante nuevo elegido
    expect(banner()).toBeNull()
    expect(container.querySelector('[data-edit-shelf="9"]')?.getAttribute('aria-current')).toBe(
      'true',
    )
    expect(screen.getByText('Ubicaste «Mar».')).toBeTruthy()
  })

  it('AC-flow-27: "Primer lugar libre" uses findFreeSpot from the visible row', async () => {
    const api = unplaced()
    const { container } = renderContentEditor({ api })
    await placeFromTray(container)
    await act(async () => {
      fireEvent.click(within(banner()!).getByRole('button', { name: 'Primer lugar libre' }))
    })
    expect(api.placeWork.mock.calls[0]![0].grid).toEqual({ x: 6, y: 0, w: 6, h: 4 })
  })

  it('AC-flow-27: Esc and Cancelar leave without writing; the layout is locked meanwhile', async () => {
    const api = unplaced()
    const { container } = renderContentEditor({ api })
    await placeFromTray(container)
    // clic en un estante: no lo elige
    fireEvent.click(container.querySelector('[data-edit-shelf="1"]')!)
    expect(container.querySelector('[data-shelf-panel]')).toBeNull()
    fireEvent.keyDown(document.body, { key: 'Escape' })
    expect(banner()).toBeNull()
    await placeFromTray(container)
    fireEvent.click(within(banner()!).getByRole('button', { name: 'Cancelar' }))
    expect(banner()).toBeNull()
    expect(api.placeWork).not.toHaveBeenCalled()
    expect(api.restoreWork).not.toHaveBeenCalled()
  })

  it('AC-flow-27 R-04: a work that already has its shelf is selected instead of entering placing mode', async () => {
    window.history.replaceState(null, '', '/area/pintura?ubicar=obra:20')
    const api = fakeContentApi({
      loadPlacementTarget: async () => ({
        ok: true,
        data: {
          id: 20,
          title: 'Boceto',
          status: 'draft',
          area: { id: 1, slug: 'pintura', name: 'Pintura' },
          thumbUrl: null,
          aspect: 1,
          shelfId: 2,
        },
      }),
    })
    const { container } = renderContentEditor({ api })
    await waitFor(() => expect(screen.getByText('«Boceto» ya está en esta sala.')).toBeTruthy())
    expect(banner()).toBeNull()
    expect(container.querySelector('[data-edit-shelf="2"]')?.getAttribute('aria-current')).toBe(
      'true',
    )
    // el parámetro sale de la URL (recargar no repite)
    expect(window.location.search).toBe('')
  })

  it('AC-flow-34 (in-room side): ?ubicar=obra:{id}&restaurar=1 enters restore mode; the click calls restoreWork with that place', async () => {
    window.history.replaceState(null, '', '/area/pintura?ubicar=obra:44&restaurar=1&x=1')
    const api = fakeContentApi({
      loadPlacementTarget: async () => ({
        ok: true,
        data: {
          id: 44,
          title: 'Niebla',
          status: 'archived',
          area: { id: 1, slug: 'pintura', name: 'Pintura' },
          thumbUrl: null,
          aspect: 1,
          shelfId: null,
        },
      }),
    })
    const { container } = renderContentEditor({ api })
    await waitFor(() => expect(banner()).not.toBeNull())
    expect(api.loadPlacementTarget).toHaveBeenCalledWith({ workId: 44 })
    expect(window.location.pathname + window.location.search).toBe('/area/pintura?x=1')
    expect(within(banner()!).getByRole('status').textContent).toBe(placingText('Niebla', true))
    await act(async () => {
      fireEvent.click(canvas(container), at(20, 12))
    })
    expect(api.restoreWork).toHaveBeenCalledWith({
      workId: 44,
      place: { room: { areaId: 1, expectedVersion: 3 }, grid: { x: 17, y: 10, w: 6, h: 4 } },
    })
    expect(api.placeWork).not.toHaveBeenCalled()
  })

  it('F-08 decision 11: "Restaurar sin ubicar" restores with place null; the success is a normal message (not an alert)', async () => {
    window.history.replaceState(null, '', '/area/pintura?ubicar=obra:44&restaurar=1')
    const api = fakeContentApi({
      // sin lugar no hay sala: la acción no trae `state` y el editor recarga la sala
      restoreWork: vi.fn(async () => ({ ok: true as const, data: { shelfId: null }, state: null })),
      loadPlacementTarget: async () => ({
        ok: true,
        data: {
          id: 44,
          title: 'Niebla',
          status: 'archived',
          area: { id: 1, slug: 'pintura', name: 'Pintura' },
          thumbUrl: null,
          aspect: 1,
          shelfId: null,
        },
      }),
    })
    renderContentEditor({ api })
    await waitFor(() => expect(banner()).not.toBeNull())
    await act(async () => {
      fireEvent.click(within(banner()!).getByRole('button', { name: 'Restaurar sin ubicar' }))
    })
    expect(api.restoreWork).toHaveBeenCalledWith({ workId: 44, place: null })
    expect(banner()).toBeNull()
    // P4.T6: antes el aviso de éxito salía como error (`role="alert"`)
    await waitFor(() =>
      expect(document.querySelector('[data-edit-bar] [aria-live="polite"]')?.textContent).toContain(
        'Restauraste «Niebla». Quedó sin ubicar',
      ),
    )
    expect(document.querySelector('[data-edit-bar] [role="alert"]')?.textContent ?? '').toBe('')
  })

  it('D-15: below 1024 px the ?ubicar= parameter stays in the URL until the editor appears', async () => {
    window.history.replaceState(null, '', '/area/pintura?ubicar=obra:40')
    const media = mockMatchMedia(false)
    const api = fakeContentApi()
    renderContentEditor({ api })
    await act(async () => {})
    expect(window.location.search).toBe('?ubicar=obra:40')
    expect(api.loadPlacementTarget).not.toHaveBeenCalled()
    act(() => media.setWide(true))
    await waitFor(() => expect(banner()).not.toBeNull())
    expect(window.location.search).toBe('')
  })

  it("a placing conflict reloads the room and says so (A-44')", async () => {
    const api = unplaced()
    api.placeWork.mockResolvedValue({
      ok: false,
      code: 'CONFLICT',
      message: 'La sala cambió.',
      details: { currentVersion: 6 },
    })
    const { container } = renderContentEditor({ api })
    await placeFromTray(container)
    await act(async () => {
      fireEvent.click(canvas(container), at(20, 12))
    })
    expect(api.loadRoomEditState).toHaveBeenCalledWith({ areaId: 1 })
    expect(banner()).toBeNull()
    expect(screen.getByRole('alert').textContent).toContain('La sala cambió desde que la abriste')
    // la sala recargada (versión 7) es la base de la próxima acción
    expect(container.querySelector('[data-edit-shelf="9"]')).not.toBeNull()
  })
})
