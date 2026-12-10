import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => '/area/pintura',
}))

import { fakeContentApi, renderContentEditor } from '../lib/content-test-render'
import { installMemoryStorage, mockMatchMedia } from '../lib/test-render'
import { REMOVE_NOTE, SERIES_ORDER_NOTE } from './SeriesWorksEditor'

beforeEach(() => {
  installMemoryStorage()
  mockMatchMedia(true)
})
afterEach(cleanup)

const dialog = () => document.querySelector<HTMLElement>('[data-series-works-editor]')!
const entries = () =>
  [...dialog().querySelectorAll<HTMLElement>('[data-series-entry]')].map(
    (e) => e.dataset.seriesEntry,
  )

function open(api = fakeContentApi()) {
  const utils = renderContentEditor({ api })
  fireEvent.click(utils.container.querySelector('[data-edit-shelf="3"]')!)
  fireEvent.click(screen.getByRole('button', { name: 'Obras de la serie…' }))
  return utils
}

describe('SeriesWorksEditor (F-04)', () => {
  it('AC-flow-30 decision 9: shows the order of the SERIES, labelled apart from the shelf order of the panel', () => {
    open()
    const d = dialog()
    expect(within(d).getByRole('heading').textContent).toBe('Obras de la serie «Colores»')
    expect(d.querySelector('[data-series-order-note]')?.textContent).toBe(SERIES_ORDER_NOTE)
    expect(within(d).getByRole('list', { name: 'Orden de la serie «Colores»' })).toBeTruthy()
    // el panel sigue con su lista "en el orden del estante": son dos listas distintas
    expect(
      screen.getByRole('list', { name: 'Obras de «Colores» en el orden del estante' }),
    ).toBeTruthy()
    expect(entries()).toEqual(['51', '52', '53'])
    // la borrador con su badge
    expect(
      within(d.querySelector<HTMLElement>('[data-series-entry="52"]')!).getByText('Borrador'),
    ).toBeTruthy()
  })

  it('AC-flow-30 R-10: add (search), remove (with the R-10 note) and reorder without dragging; "Guardar la serie" sends updateSeriesWorks with the room', async () => {
    const api = fakeContentApi()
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
    const { container } = open(api)
    const d = dialog()
    expect(within(d).getByText(REMOVE_NOTE)).toBeTruthy()
    fireEvent.click(within(d).getByRole('button', { name: 'Quitar «Dos» de la serie' }))
    fireEvent.click(within(d).getByRole('button', { name: 'Subir «Tres»' }))
    expect(entries()).toEqual(['53', '51'])
    fireEvent.change(within(d).getByRole('combobox'), { target: { value: 'ola' } })
    await waitFor(() => expect(within(d).getAllByRole('option')).toHaveLength(1))
    expect(api.searchWorks).toHaveBeenLastCalledWith({ q: 'ola', exclude: [53, 51], limit: 10 })
    fireEvent.click(within(d).getByRole('option'))
    expect(entries()).toEqual(['53', '51', '77'])
    await act(async () => {
      fireEvent.click(within(d).getByRole('button', { name: 'Guardar la serie' }))
    })
    expect(api.updateSeriesWorks).toHaveBeenCalledWith({
      seriesId: 5,
      works: [{ id: 53 }, { id: 51 }, { id: 77 }],
      room: { areaId: 1, expectedVersion: 3 },
    })
    expect(document.querySelector('[data-series-works-editor]')).toBeNull()
    expect(screen.getByText('Guardaste las obras de la serie «Colores».')).toBeTruthy()
    // el estante de la serie sigue elegido
    expect(container.querySelector('[data-edit-shelf="3"]')?.getAttribute('aria-current')).toBe(
      'true',
    )
  })

  it('AC-flow-30 decision 8: an error (e.g. SERIES_PUBLISH_EMPTY) stays in the dialog with what was edited', async () => {
    const api = fakeContentApi({
      updateSeriesWorks: async () => ({
        ok: false,
        code: 'SERIES_PUBLISH_EMPTY',
        message: 'Una serie publicada necesita al menos una obra.',
      }),
    })
    open(api)
    const d = dialog()
    for (const t of ['Uno', 'Dos', 'Tres'])
      fireEvent.click(within(d).getByRole('button', { name: `Quitar «${t}» de la serie` }))
    await act(async () => {
      fireEvent.click(within(d).getByRole('button', { name: 'Guardar la serie' }))
    })
    expect(within(d).getByRole('alert').textContent).toBe(
      'Una serie publicada necesita al menos una obra.',
    )
    expect(entries()).toEqual([])
  })
})
