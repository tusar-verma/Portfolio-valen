import { readFileSync } from 'node:fs'
import path from 'node:path'

import { cleanup, render } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'

import { cellStyle, MOBILE_MAX_ASPECT, ShelfGrid, ShelfTextCell, textLines } from './ShelfGrid'
import { seriesShelf, text, workShelf } from '../lib/test-fixtures'

afterEach(cleanup)

const order = (c: HTMLElement) =>
  [...c.querySelectorAll<HTMLElement>('[data-shelf-id]')].map((e) => Number(e.dataset.shelfId))
const shelfCell = (c: HTMLElement, id: number) =>
  c.querySelector<HTMLElement>(`[data-shelf-id="${id}"] > [data-kind]`)!

describe('ShelfGrid', () => {
  it('AC-pub-07 / D-03: the DOM follows readingOrder (y, then x), whatever the input order', () => {
    const shelves = [
      workShelf(1, { x: 12, y: 4, w: 6, h: 4 }),
      workShelf(2, { x: 0, y: 4, w: 6, h: 4 }),
      workShelf(3, { x: 18, y: 0, w: 6, h: 4 }),
      seriesShelf(4, { x: 0, y: 0, w: 12, h: 4 }),
    ]
    const { container } = render(<ShelfGrid shelves={shelves} areaSlug="sala" />)
    expect(order(container)).toEqual([4, 3, 2, 1])
  })

  it('AC-pub-07 / A-31: each shelf has its grid-column and grid-row in the 24-column grid', () => {
    const { container } = render(
      <ShelfGrid shelves={[workShelf(1, { x: 6, y: 2, w: 8, h: 5 })]} areaSlug="sala" />,
    )
    const cell = shelfCell(container, 1)
    expect(cell.style.getPropertyValue('--grid-column')).toBe('7 / span 8')
    expect(cell.style.getPropertyValue('--grid-row')).toBe('3 / span 5')
    expect(container.querySelector('[data-columns]')!.getAttribute('data-columns')).toBe('24')
  })

  it('AC-pub-07: cellStyle also gives the mobile aspect (w/24 of the width, h/32 of it)', () => {
    expect(cellStyle({ x: 0, y: 0, w: 6, h: 4 }).valueOf()).toMatchObject({
      '--cell-aspect': '2',
    })
  })

  it('AC-area-mobile: a wide shelf keeps a usable height on mobile (aspect capped at 2.5)', () => {
    // 24 columnas × 4 filas es 8:1 en escritorio; en celular sería una tira de ~45 px
    expect(cellStyle({ x: 0, y: 0, w: 24, h: 4 }).valueOf()).toMatchObject({
      '--cell-aspect': String(MOBILE_MAX_ASPECT),
    })
  })

  it('D-03: on mobile order is shelf → its text → next shelf (text follows its shelf in the DOM)', () => {
    const shelves = [
      workShelf(1, { x: 0, y: 0, w: 6, h: 4 }, { text: text({ shortDescription: 'uno' }) }),
      workShelf(2, { x: 0, y: 8, w: 6, h: 4 }, { text: text({ shortDescription: 'dos' }) }),
    ]
    const { container } = render(<ShelfGrid shelves={shelves} areaSlug="sala" />)
    const flat = [...container.querySelectorAll<HTMLElement>('[data-kind], [data-text-for]')].map(
      (e) =>
        e.dataset.kind ? `shelf:${e.parentElement!.dataset.shelfId}` : `text:${e.dataset.textFor}`,
    )
    expect(flat).toEqual(['shelf:1', 'text:1', 'shelf:2', 'text:2'])
  })

  it('AC-pub-10: the text cell comes from textRect (right of the shelf here)', () => {
    const shelves = [
      workShelf(
        1,
        { x: 0, y: 2, w: 8, h: 4 },
        { text: text({ shortDescription: 'x', anchor: 'right', span: 6 }) },
      ),
    ]
    const { container } = render(<ShelfGrid shelves={shelves} areaSlug="sala" />)
    const cell = container.querySelector<HTMLElement>('[data-text-for="1"]')!
    expect(cell.style.getPropertyValue('--grid-column')).toBe('9 / span 6')
    expect(cell.style.getPropertyValue('--grid-row')).toBe('3 / span 4')
  })

  it('a shelf without text has no plaque cell', () => {
    const { container } = render(
      <ShelfGrid shelves={[workShelf(1, { x: 0, y: 0, w: 6, h: 4 })]} areaSlug="sala" />,
    )
    expect(container.querySelector('[data-text-for]')).toBeNull()
  })

  it('only the first shelves get priority images', () => {
    const shelves = [0, 1, 2].map((i) => workShelf(i + 1, { x: 0, y: i * 4, w: 6, h: 4 }))
    const { container } = render(<ShelfGrid shelves={shelves} areaSlug="sala" priorityCount={1} />)
    const loading = [...container.querySelectorAll('img[data-frame]')].map((i) =>
      i.getAttribute('loading'),
    )
    expect(loading).toEqual(['eager', 'lazy', 'lazy'])
  })

  it('an empty room renders an empty grid, not an error', () => {
    const { container } = render(<ShelfGrid shelves={[]} areaSlug="sala" />)
    expect(order(container)).toEqual([])
  })

  it('AC-edit-34 / D-16: the public grid has fixed rows and the text box clips what does not fit', () => {
    const css = readFileSync(path.join(__dirname, 'ShelfGrid.module.css'), 'utf8')
    expect(css).toMatch(/grid-auto-rows:\s*var\(--row-unit\);/)
    expect(css).not.toMatch(/minmax\(var\(--row-unit\), auto\)/)
    const text = /\.text \{[^}]*overflow:\s*hidden[^}]*\}/.exec(css)
    expect(text).not.toBeNull()
  })

  it('AC-edit-34 D-16: a text that does not fit ends in "…" on its last whole line, padding intact (public and editor)', () => {
    const css = readFileSync(path.join(__dirname, 'ShelfGrid.module.css'), 'utf8')
    // renglón = media fila; relleno de la caja + de la cartela = un renglón → 2h − 1 renglones
    expect(css).toMatch(/--text-line: calc\(var\(--row-unit\) \/ 2\);/)
    expect(css).toMatch(/--text-pad: calc\(var\(--row-unit\) \/ 8\);/)
    for (const selector of ['  .text > aside {', '.text[data-placed] > aside {']) {
      const start = css.indexOf(selector)
      expect(start, selector).toBeGreaterThan(-1)
      const rule = css.slice(start, css.indexOf('}', start))
      expect(rule).toMatch(/-webkit-line-clamp: var\(--text-lines\);/)
      expect(rule).toMatch(/line-clamp: var\(--text-lines\);/)
      expect(rule).toMatch(/display: -webkit-box;/)
      expect(rule).toMatch(/padding-block: var\(--text-pad\);/)
      expect(rule).toMatch(/line-height: var\(--text-line\);/)
    }
    expect(textLines(2)).toBe(3)
    expect(textLines(4)).toBe(7)
    expect(textLines(0)).toBe(1)
    // la caja de 2 filas (debajo del estante) lleva 3 renglones; el editor, los mismos
    const shelf = workShelf(
      1,
      { x: 0, y: 0, w: 4, h: 4 },
      { text: text({ shortDescription: 'Una descripción larga' }) },
    )
    const { container } = render(<ShelfGrid shelves={[shelf]} areaSlug="pintura" />)
    const cell = container.querySelector<HTMLElement>('[data-text-for="1"]')!
    expect(cell.style.getPropertyValue('--text-lines')).toBe('3')
    const placed = render(
      <ShelfTextCell shelfId={1} text={shelf.text!} rows={4} placed style={{ top: 0 }} />,
    ).container.querySelector<HTMLElement>('[data-text-for="1"]')!
    expect(placed.style.getPropertyValue('--text-lines')).toBe('7')
  })
})
