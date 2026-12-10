import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import type { SearchHit } from '../ContentFlows/api'
import { fakeContentApi, imageFile, type FakeApi } from '../lib/content-test-render'
import {
  MISSING_TITLE,
  MISSING_WORKS,
  toSeriesWorks,
  type SeriesDraft,
  type SubmitOutcome,
} from './drafts'
import { SeriesQuickForm } from './SeriesQuickForm'

afterEach(cleanup)

const hit = (id: number, title: string, over: Partial<SearchHit> = {}): SearchHit => ({
  id,
  title,
  status: 'published',
  area: { id: 2, name: 'Dibujo' },
  thumbUrl: null,
  aspect: 1,
  ...over,
})

function renderForm(api: FakeApi) {
  const onSubmit = vi
    .fn<(d: SeriesDraft) => Promise<SubmitOutcome>>()
    .mockResolvedValue({ ok: true, id: 60 })
  render(
    <SeriesQuickForm
      api={api}
      uploadMode="server"
      areaId={1}
      onSubmit={onSubmit}
      onCancel={vi.fn()}
    />,
  )
  return onSubmit
}

const seriesTitle = () => screen.getByLabelText(/^Título\s*\*$/)
const create = () => screen.getByRole('button', { name: 'Crear' }) as HTMLButtonElement
const order = () =>
  [...document.querySelectorAll<HTMLElement>('[data-series-entry]')].map(
    (e) => e.querySelector('span:nth-of-type(3)')?.textContent?.split(' · ')[0],
  )
const search = (q: string) =>
  fireEvent.change(screen.getByRole('combobox'), { target: { value: q } })

describe('SeriesQuickForm (F-02)', () => {
  it('AC-flow-29 R-08: the search (combobox) adds works of any area, announces the results and never repeats them', async () => {
    const api = fakeContentApi()
    api.searchWorks.mockImplementation(async ({ exclude }) => ({
      ok: true,
      data: {
        works: [hit(77, 'Ola'), hit(78, 'Olivo', { status: 'draft' })].filter(
          (h) => !exclude?.includes(h.id),
        ),
      },
    }))
    renderForm(api)
    const box = screen.getByRole('combobox')
    expect(box.getAttribute('aria-expanded')).toBe('false')
    search('ol')
    await waitFor(() => expect(screen.getAllByRole('option')).toHaveLength(2))
    expect(box.getAttribute('aria-expanded')).toBe('true')
    expect(document.querySelector('[data-search-count]')?.textContent).toBe('2 obras')
    // la borrador con su badge (decisión 8)
    expect(within(screen.getByRole('option', { name: /Olivo/ })).getByText('Borrador')).toBeTruthy()
    // teclado: ↓ y Enter agregan la segunda
    fireEvent.keyDown(box, { key: 'ArrowDown' })
    fireEvent.keyDown(box, { key: 'Enter' })
    expect(document.querySelector('[data-series-entry="78"]')).not.toBeNull()
    search('ol')
    await waitFor(() => expect(screen.getAllByRole('option')).toHaveLength(1))
    expect(api.searchWorks).toHaveBeenLastCalledWith({ q: 'ol', exclude: [78], limit: 10 })
    fireEvent.click(screen.getByRole('option', { name: /Ola/ }))
    expect(document.querySelectorAll('[data-series-entry]')).toHaveLength(2)
    expect(document.querySelector('[data-series-entry="77"]')?.textContent).toContain('Dibujo')
  })

  it('AC-flow-29 decision 7: "Obra nueva" adds a row with title, photos and the area of this room by default', async () => {
    const api = fakeContentApi()
    renderForm(api)
    fireEvent.click(screen.getByRole('button', { name: 'Obra nueva' }))
    const row = document.querySelector<HTMLElement>('[data-new-work]')!
    const area = within(row).getByLabelText('Área') as HTMLSelectElement
    await waitFor(() => expect(area.options).toHaveLength(2))
    expect(area.value).toBe('1')
    fireEvent.change(area, { target: { value: '2' } })
    fireEvent.change(within(row).getByLabelText(/Título de la obra nueva/), {
      target: { value: 'Barco' },
    })
    expect(within(row).getByText(/Fotos de «Barco»/)).toBeTruthy()
    const input = row.querySelector<HTMLInputElement>('input[type=file]')!
    await act(async () => {
      fireEvent.change(input, { target: { files: [imageFile('barco.jpg')] } })
    })
    await waitFor(() =>
      expect(row.querySelector('[data-photo="barco.jpg"]')?.getAttribute('data-status')).toBe(
        'done',
      ),
    )
    fireEvent.change(seriesTitle(), { target: { value: 'Mares' } })
    await waitFor(() => expect(create().disabled).toBe(false))
  })

  it('AC-flow-29: reorder with ↑/↓ (and the live region says where it went); × removes', async () => {
    const api = fakeContentApi()
    api.searchWorks.mockImplementation(async ({ q }) => ({
      ok: true,
      data: { works: [hit(q === 'a' ? 1 : q === 'b' ? 2 : 3, q.toUpperCase())] },
    }))
    const onSubmit = renderForm(api)
    for (const q of ['a', 'b', 'c']) {
      search(q)
      await waitFor(() => expect(screen.getAllByRole('option')).toHaveLength(1))
      fireEvent.click(screen.getByRole('option'))
    }
    expect(order()).toEqual(['A', 'B', 'C'])
    expect(
      screen.getByRole('list', { name: 'Obras de la serie, en el orden de la serie' }),
    ).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Bajar «A»' }))
    expect(order()).toEqual(['B', 'A', 'C'])
    expect(document.querySelector('[data-order-announce]')?.textContent).toBe(
      '«A» ahora es la 2 de 3.',
    )
    fireEvent.click(screen.getByRole('button', { name: 'Subir «C»' }))
    expect(order()).toEqual(['B', 'C', 'A'])
    fireEvent.click(screen.getByRole('button', { name: 'Quitar «B» de la lista' }))
    expect(order()).toEqual(['C', 'A'])
    fireEvent.change(seriesTitle(), { target: { value: 'Letras' } })
    await act(async () => {
      fireEvent.click(create())
    })
    expect(toSeriesWorks(onSubmit.mock.calls[0]![0].works)).toEqual([{ id: 3 }, { id: 1 }])
  })

  it('AC-flow-29: Crear needs a title and at least one work (the reason is visible)', async () => {
    const api = fakeContentApi()
    api.searchWorks.mockResolvedValue({ ok: true, data: { works: [hit(77, 'Ola')] } })
    renderForm(api)
    const why = () => document.querySelector('[data-blockers]')?.textContent ?? ''
    expect(create().disabled).toBe(true)
    expect(why()).toContain(MISSING_TITLE)
    expect(why()).toContain(MISSING_WORKS)
    fireEvent.change(seriesTitle(), { target: { value: 'Mares' } })
    expect(create().disabled).toBe(true)
    search('ola')
    await waitFor(() => expect(screen.getAllByRole('option')).toHaveLength(1))
    fireEvent.click(screen.getByRole('option'))
    expect(create().disabled).toBe(false)
    // una obra nueva sin título ni foto vuelve a bloquear
    fireEvent.click(screen.getByRole('button', { name: 'Obra nueva' }))
    expect(create().disabled).toBe(true)
    expect(why()).toContain('Falta el título de una obra nueva.')
  })
})
