import { cleanup, render } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'

import { SeriesShelf } from './SeriesShelf'
import { seriesShelf, work } from '../lib/test-fixtures'

afterEach(cleanup)

const hrefs = (c: HTMLElement) => [...c.querySelectorAll('a')].map((a) => a.getAttribute('href'))

describe('SeriesShelf', () => {
  it('AC-area-05 / D-14: with more works than maxVisible, shows the given ones and "ver toda la serie (N)"', () => {
    const shelf = seriesShelf(
      1,
      { x: 0, y: 0, w: 12, h: 4 },
      { works: [work(1), work(2), work(3)], total: 5, hasMore: true },
    )
    const { container, getByText } = render(<SeriesShelf shelf={shelf} areaSlug="sala-a" />)
    expect(container.querySelectorAll('[data-shelf-item]')).toHaveLength(3)
    expect(getByText('ver toda la serie (5)').getAttribute('href')).toBe(
      '/serie/serie-1?desde=sala-a',
    )
  })

  it('AC-area-05: without hasMore there is no "ver toda la serie" link', () => {
    const { queryByText } = render(
      <SeriesShelf shelf={seriesShelf(1, { x: 0, y: 0, w: 12, h: 4 })} areaSlug="sala-a" />,
    )
    expect(queryByText(/ver toda la serie/)).toBeNull()
  })

  it('AC-area-14 / D-14: the title links to /serie/[slug]?desde=[area]', () => {
    const { getByRole } = render(
      <SeriesShelf shelf={seriesShelf(2, { x: 0, y: 0, w: 12, h: 4 })} areaSlug="sala-b" />,
    )
    expect(getByRole('heading', { level: 3 }).querySelector('a')!.getAttribute('href')).toBe(
      '/serie/serie-2?desde=sala-b',
    )
  })

  it('D-14: each work links to /obra/[slug]?serie=[slug]', () => {
    const { container } = render(
      <SeriesShelf
        shelf={seriesShelf(3, { x: 0, y: 0, w: 12, h: 4 }, { works: [work(7), work(8)], total: 2 })}
        areaSlug="sala-c"
      />,
    )
    expect(hrefs(container).filter((h) => h!.startsWith('/obra/'))).toEqual([
      '/obra/obra-7?serie=serie-3',
      '/obra/obra-8?serie=serie-3',
    ])
  })

  it('D-14: on mobile the works scroll sideways inside the shelf (scroll mode)', () => {
    const { container } = render(
      <SeriesShelf shelf={seriesShelf(4, { x: 0, y: 0, w: 12, h: 4 })} areaSlug="s" />,
    )
    expect(container.querySelector('[data-mode="scroll"]')).not.toBeNull()
  })

  it('A-11 D-18: per-work scale (own height) and offsets reach the shelf items', () => {
    const { container } = render(
      <SeriesShelf
        shelf={seriesShelf(
          5,
          { x: 0, y: 0, w: 12, h: 4 },
          { works: [work(1, { scale: 2, offsetX: 5 })], total: 1 },
        )}
        areaSlug="s"
      />,
    )
    const item = container.querySelector<HTMLElement>('[data-shelf-item]')!
    expect(item.style.transform).toBe('translate(5%, 0%)')
    expect(item.style.getPropertyValue('--work-rows')).toBe('6.5')
  })

  it('D-18: the image sizes follow the own width of each work, not a share of the shelf', () => {
    const { container } = render(
      <SeriesShelf
        shelf={seriesShelf(
          7,
          { x: 0, y: 0, w: 24, h: 4 },
          { works: [work(1), work(2, { scale: 2 })], total: 2 },
        )}
        areaSlug="s"
      />,
    )
    const sizes = [...container.querySelectorAll('img')].map((i) => i.getAttribute('sizes'))
    // 4:3 (media de prueba 2400×1800): 3,25 filas → 14vw; 6,5 filas → 28vw
    expect(sizes).toEqual(['(max-width: 767px) 44vw, 14vw', '(max-width: 767px) 87vw, 28vw'])
  })

  it('a work without an image is still a link, named by its title', () => {
    const { getByRole } = render(
      <SeriesShelf
        shelf={seriesShelf(
          6,
          { x: 0, y: 0, w: 12, h: 4 },
          { works: [work(1, { image: null })], total: 1 },
        )}
        areaSlug="s"
      />,
    )
    expect(getByRole('link', { name: 'Obra 1' }).getAttribute('href')).toBe(
      '/obra/obra-1?serie=serie-6',
    )
  })
})
