import { cleanup, render } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { getBlock, register, registeredKinds, renderBlock } from './blockRegistry'
import { ShelfGrid } from '../ShelfGrid'
import { seriesShelf, workShelf } from './test-fixtures'
import type { ShelfView } from '@/server/queries/area'

afterEach(cleanup)

describe('blockRegistry', () => {
  it('AC-pub-08 / A-45: work and series are registered', () => {
    expect(registeredKinds().sort()).toEqual(['series', 'work'])
    expect(getBlock('work')).toBeDefined()
    expect(getBlock('series')).toBeDefined()
  })

  it('AC-pub-08: renderBlock draws a work shelf with its link', () => {
    const { container } = render(
      renderBlock({
        shelf: workShelf(1, { x: 0, y: 0, w: 6, h: 4 }),
        areaSlug: 'sala',
        priority: false,
      })!,
    )
    expect(container.querySelector('a')!.getAttribute('href')).toBe('/obra/obra-1')
  })

  it('AC-pub-08: an unknown kind does not break the grid and logs [blockRegistry] unknown kind', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const weird = {
      id: 9,
      kind: 'poster',
      grid: { x: 0, y: 0, w: 6, h: 4 },
      text: null,
    } as unknown as ShelfView
    const shelves = [
      weird,
      workShelf(1, { x: 0, y: 4, w: 6, h: 4 }),
      seriesShelf(2, { x: 6, y: 4, w: 6, h: 4 }),
    ]
    const { container } = render(<ShelfGrid shelves={shelves} areaSlug="sala" />)
    expect(container.querySelectorAll('[data-shelf-id]')).toHaveLength(2)
    expect(warn).toHaveBeenCalledWith('[blockRegistry] unknown kind=poster')
    warn.mockRestore()
  })

  it('AC-pub-08: renderBlock returns null for an unknown kind', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const shelf = { id: 1, kind: 'x', grid: { x: 0, y: 0, w: 1, h: 1 } } as unknown as ShelfView
    expect(renderBlock({ shelf, areaSlug: 'a', priority: false })).toBeNull()
    warn.mockRestore()
  })

  it('A-45: a new kind is one register(...) call away (and can be replaced)', () => {
    const Renderer = vi.fn(() => <p>custom</p>)
    register({ kind: 'work', Renderer })
    const { container } = render(
      renderBlock({
        shelf: workShelf(1, { x: 0, y: 0, w: 6, h: 4 }),
        areaSlug: 'a',
        priority: true,
      })!,
    )
    expect(container.textContent).toBe('custom')
    expect(Renderer).toHaveBeenCalled()
  })
})
