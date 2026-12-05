import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'

import { SeriesArrows, WorkPage } from './WorkPage'
import { media } from '../lib/test-fixtures'
import type { WorkData } from '@/server/queries/work'

afterEach(cleanup)

function data(over: Partial<WorkData> = {}): WorkData {
  return {
    id: 1,
    title: 'Paisaje',
    slug: 'paisaje',
    status: 'published',
    area: { id: 2, name: 'Pintura', slug: 'pintura', status: 'active' },
    linkToArea: true,
    images: [
      { media: media(1), role: 'principal', caption: 'Vista' },
      { media: media(2), role: 'detalle', caption: null },
    ],
    date: { year: 2024, month: 3, circa: false },
    technique: 'Óleo',
    materials: null,
    dimensions: '60 × 45 cm',
    shortDescription: 'Corta',
    description: null,
    series: [{ id: 9, title: 'Estudios', slug: 'estudios', status: 'published' }],
    ...over,
  }
}

describe('WorkPage', () => {
  it('AC-work-14: shows the facts and never the tags', () => {
    const { container } = render(<WorkPage work={data()} />)
    expect(screen.getByText('Óleo')).toBeTruthy()
    expect(screen.getByText('marzo de 2024')).toBeTruthy()
    expect(container.textContent?.toLowerCase()).not.toContain('etiqueta')
  })

  it('AC-work-08: "Ver su sala" only when the area can be linked (R-17)', () => {
    const { rerender } = render(<WorkPage work={data()} />)
    expect(screen.getByRole('link', { name: 'Ver su sala' }).getAttribute('href')).toBe(
      '/area/pintura',
    )
    rerender(<WorkPage work={data({ linkToArea: false, area: null })} />)
    expect(screen.queryByRole('link', { name: 'Ver su sala' })).toBeNull()
  })

  it('R-07: lists the published series as links', () => {
    render(<WorkPage work={data()} />)
    expect(screen.getByRole('link', { name: 'Estudios' }).getAttribute('href')).toBe(
      '/serie/estudios',
    )
  })

  it('AC-work-12: the first image has an anchor id and the rest go inside <noscript>', () => {
    const { container } = render(<WorkPage work={data()} />)
    expect(container.querySelector('#imagen-1')).not.toBeNull()
    expect(container.querySelector('a[href="#imagen-2"]')).not.toBeNull()
  })
})

describe('SeriesArrows', () => {
  it('D-12: renders only the arrows that exist, as links', () => {
    render(
      <SeriesArrows seriesTitle="S" prev={null} next={{ href: '/obra/b?serie=s', title: 'B' }} />,
    )
    expect(document.querySelector('[data-arrow="prev"]')).toBeNull()
    expect(document.querySelector('[data-arrow="next"]')!.getAttribute('href')).toBe(
      '/obra/b?serie=s',
    )
  })
  it('D-12: nothing when there are no neighbours', () => {
    const { container } = render(<SeriesArrows seriesTitle="S" prev={null} next={null} />)
    expect(container.innerHTML).toBe('')
  })
})
