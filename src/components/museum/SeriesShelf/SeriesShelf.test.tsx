import { cleanup, render } from '@testing-library/react'
import { renderToStaticMarkup } from 'react-dom/server'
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
    expect(item.style.getPropertyValue('--work-rows')).toBe('5.6')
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
    // 4:3 (media de prueba 2400×1800): 2,8 filas → 12vw; 5,6 filas → 24vw
    expect(sizes).toEqual(['(max-width: 767px) 38vw, 12vw', '(max-width: 767px) 75vw, 24vw'])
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

  it('AC-car-02 D-14 D-17: the carousel row holds only the works maxVisible leaves, and "ver toda la serie" keeps N = total', () => {
    const shelf = seriesShelf(
      8,
      { x: 0, y: 0, w: 12, h: 4 },
      { works: [work(1), work(2)], total: 7, hasMore: true },
    )
    const { getByText } = render(<SeriesShelf shelf={shelf} areaSlug="s" />)
    // lo que manda el servidor: con JS las flechas sacan estos atributos si las obras entran
    const host = document.createElement('div')
    host.innerHTML = renderToStaticMarkup(<SeriesShelf shelf={shelf} areaSlug="s" />)
    const row = host.querySelector<HTMLElement>('ul[aria-roledescription="carrusel"]')!
    expect(row.querySelectorAll('[data-shelf-item]')).toHaveLength(2)
    expect(row.getAttribute('aria-label')).toBe('Obras de «Serie 8», 2 obras')
    expect(row.getAttribute('tabindex')).toBe('0')
    expect(getByText('ver toda la serie (7)')).not.toBeNull()
  })

  it('AC-car-02: a single-work shelf (WorkShelf) is never a carousel', async () => {
    const { WorkShelf } = await import('../WorkShelf')
    expect(WorkShelf).toBeDefined()
    const css = await import('node:fs').then((fs) =>
      fs.readFileSync(`${__dirname}/../WorkShelf/WorkShelf.tsx`, 'utf8'),
    )
    expect(css).not.toMatch(/carousel/)
    expect(css).not.toMatch(/mode="scroll"/)
  })

  it('AC-car-03 D-18: --row-headroom is what the tallest work (with its offset) sticks out above the shelf', () => {
    const grid = { x: 0, y: 0, w: 12, h: 4 }
    const flat = render(
      <SeriesShelf shelf={seriesShelf(9, grid, { works: [work(1), work(2)] })} areaSlug="s" />,
    )
    const flatRow = flat.container.querySelector<HTMLElement>('ul')!
    expect(flatRow.style.getPropertyValue('--row-headroom')).toBe('0')
    expect(flatRow.hasAttribute('data-overhang')).toBe(false)
    flat.unmount()
    // escala 2 = 5,6 filas en un área de 2,8 (4 filas, tabla por código): sobresale 2,8 filas
    const tall = render(
      <SeriesShelf
        shelf={seriesShelf(10, grid, { works: [work(1), work(2, { scale: 2 })] })}
        areaSlug="s"
      />,
    )
    const tallRow = tall.container.querySelector<HTMLElement>('ul')!
    expect(Number(tallRow.style.getPropertyValue('--row-headroom'))).toBeCloseTo(2.8)
    expect(tallRow.hasAttribute('data-overhang')).toBe(true)
  })
})
