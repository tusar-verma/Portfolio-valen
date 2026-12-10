import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => '/area/pintura',
}))

import type { SaveLayout } from '../EditModeProvider'
import { fakeContentApi, renderContentEditor } from '../lib/content-test-render'
import { editState } from '../lib/test-fixtures'
import { installMemoryStorage, mockMatchMedia } from '../lib/test-render'
import { alsoIn } from './UnplacedTray'

beforeEach(() => {
  installMemoryStorage()
  mockMatchMedia(true)
  window.history.replaceState(null, '', '/area/pintura')
})
afterEach(cleanup)

const tray = () => document.querySelector<HTMLElement>('[data-unplaced-tray]')
const banner = () => document.querySelector<HTMLElement>('[data-placing-banner]')

const withUnplaced = () =>
  fakeContentApi({
    listUnplaced: async () => ({
      ok: true,
      data: {
        works: [
          { id: 40, title: 'Mar', thumbUrl: '/m/40.jpg', aspect: 1, series: [] },
          {
            id: 41,
            title: 'Río',
            thumbUrl: null,
            aspect: 1,
            series: [
              { id: 5, title: 'Colores' },
              { id: 6, title: 'Agua' },
            ],
          },
        ],
        series: [
          { id: 8, title: 'Grises', status: 'published' },
          { id: 9, title: 'Esbozos', status: 'draft' },
        ],
      },
    }),
  })

describe('"Sin ubicar (N)" tray (R-11, decisions 1 and 14)', () => {
  it('AC-flow-32: the bar shows the count from listUnplaced; the tray lists works (with "también en «Serie»") and series', async () => {
    const api = withUnplaced()
    renderContentEditor({ api })
    await waitFor(() => expect(screen.getByRole('button', { name: 'Sin ubicar (3)' })).toBeTruthy())
    expect(api.listUnplaced).toHaveBeenCalledWith({ areaId: 1 })
    fireEvent.click(screen.getByRole('button', { name: 'Sin ubicar (3)' }))
    await waitFor(() => expect(tray()?.querySelector('[data-unplaced-work="40"]')).not.toBeNull())
    const t = tray()!
    expect(within(t).getByRole('heading', { name: 'Sin ubicar' })).toBeTruthy()
    expect(t.querySelector('[data-unplaced-work="40"] img')?.getAttribute('src')).toBe('/m/40.jpg')
    expect(t.querySelector('[data-unplaced-work="41"]')?.textContent).toContain(
      'también en «Colores» y «Agua»',
    )
    expect(t.querySelector('[data-unplaced-series="8"]')?.textContent).toContain('Grises')
    // R-11: la bandeja no cuenta ni lista las series en borrador (eso es del selector de F-05)
    expect(t.querySelector('[data-unplaced-series="9"]')).toBeNull()
    // se vuelve a leer al abrir
    expect(api.listUnplaced).toHaveBeenCalledTimes(2)
  })

  it('AC-flow-32: "Ubicar" enters placing mode (work with its known size; series 12 × 4)', async () => {
    const api = withUnplaced()
    renderContentEditor({ api })
    await waitFor(() => expect(screen.getByRole('button', { name: 'Sin ubicar (3)' })).toBeTruthy())
    fireEvent.click(screen.getByRole('button', { name: 'Sin ubicar (3)' }))
    await waitFor(() => expect(tray()?.querySelector('[data-unplaced-series="8"]')).not.toBeNull())
    fireEvent.click(within(tray()!).getByRole('button', { name: 'Ubicar «Grises»' }))
    expect(tray()).toBeNull()
    await waitFor(() => expect(banner()?.textContent).toContain('Elegí dónde va «Grises»'))
    // sin leer la obra otra vez
    expect(api.loadPlacementTarget).not.toHaveBeenCalled()
  })

  it('AC-flow-32 F-06: after saving with a removed shelf, the message offers "Ubicar de nuevo" besides "Abrir en el admin"', async () => {
    const saved = editState()
    saved.area.layoutVersion = 4
    saved.shelves = saved.shelves.filter((s) => s.id !== 1)
    const onSave = vi.fn<SaveLayout>().mockResolvedValue({
      ok: true,
      state: saved,
      unplaced: [{ kind: 'work', id: 10, title: 'Paisaje' }],
    })
    const api = fakeContentApi()
    const { container } = renderContentEditor({ api, onSave })
    const el = container.querySelector<HTMLElement>('[data-edit-shelf="1"]')!
    fireEvent.click(el)
    fireEvent.keyDown(el, { key: 'Delete' })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Guardar' }))
    })
    expect(screen.getByRole('link', { name: 'Abrir «Paisaje» en el admin' })).toBeTruthy()
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Ubicar de nuevo' }))
    })
    expect(api.loadPlacementTarget).toHaveBeenCalledWith({ workId: 10 })
    await waitFor(() => expect(banner()).not.toBeNull())
  })

  it('AC-flow-18 F-05: the "Serie que ya existe" picker also lists draft series, with their badge', async () => {
    const api = withUnplaced()
    renderContentEditor({ api })
    await waitFor(() => expect(screen.getByRole('button', { name: 'Sin ubicar (3)' })).toBeTruthy())
    fireEvent.click(screen.getByRole('button', { name: 'Agregar…' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Serie que ya existe' }))
    await waitFor(() => expect(tray()?.querySelector('[data-unplaced-series="9"]')).not.toBeNull())
    expect(tray()!.querySelector('[data-unplaced-series="9"]')?.textContent).toContain('Borrador')
    expect(tray()!.querySelector('[data-unplaced-series="8"]')?.textContent).not.toContain(
      'Borrador',
    )
    expect(tray()!.querySelector('[data-unplaced-work="40"]')).toBeNull()
  })

  it('alsoIn names the series (decision 14)', () => {
    expect(alsoIn([])).toBeNull()
    expect(alsoIn([{ title: 'A' }])).toBe('también en «A»')
    expect(alsoIn([{ title: 'A' }, { title: 'B' }, { title: 'C' }])).toBe(
      'también en «A», «B» y «C»',
    )
  })
})
