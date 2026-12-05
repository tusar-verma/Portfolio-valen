import { cleanup, render } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'

import { ShelfFrame } from './ShelfFrame'
import { media, visual } from '../lib/test-fixtures'

afterEach(cleanup)

const entry = (key: number, over: { scale?: number; offsetX?: number; offsetY?: number } = {}) => ({
  key,
  scale: over.scale ?? 1,
  offsetX: over.offsetX ?? 0,
  offsetY: over.offsetY ?? 0,
  node: <span>obra {key}</span>,
})

function shelfType(supportLineY: number | null = 62) {
  return visual(1, [{ name: 'idle' }], {
    category: 'shelf',
    shelfParts: {
      left: media(11),
      middle: media(12),
      right: media(13),
      supportLineY,
    },
  })
}

describe('ShelfFrame', () => {
  it('AC-pub-09 / V-07: three parts, with the middle repeated along X', () => {
    const { container } = render(<ShelfFrame shelfType={shelfType()} entries={[entry(1)]} />)
    const track = container.querySelector('[data-part="track"]')!
    const [left, middle, right] = [...track.children] as HTMLElement[]
    expect(left.tagName).toBe('IMG')
    expect(left.getAttribute('src')).toBe(
      media(11).sizes.shelf!.url.replace('-800x600.webp', '-800x600.webp'),
    )
    expect(middle.dataset.part).toBe('middle')
    expect(middle.style.backgroundImage).toContain('m12-1600x1200.webp')
    expect(right.tagName).toBe('IMG')
    expect(right.getAttribute('src')).toContain('m13')
    expect(container.firstElementChild!.getAttribute('data-shelf-source')).toBe('drawn')
  })

  it('AC-pub-09 / V-07: works rest on supportLineY', () => {
    const { container } = render(<ShelfFrame shelfType={shelfType(62)} entries={[entry(1)]} />)
    const root = container.firstElementChild as HTMLElement
    expect(root.style.getPropertyValue('--support-y')).toBe('62')
  })

  it('AC-pub-09 / V-07: a drawn shelf without supportLineY rests at the middle of the piece', () => {
    const { container } = render(<ShelfFrame shelfType={shelfType(null)} entries={[entry(1)]} />)
    expect((container.firstElementChild as HTMLElement).style.getPropertyValue('--support-y')).toBe(
      '50',
    )
  })

  it('AC-pub-09 / A-11: scale and offset of each item are applied', () => {
    const { container } = render(
      <ShelfFrame
        shelfType={shelfType()}
        entries={[entry(1, { scale: 1.5, offsetX: 10, offsetY: -5 }), entry(2)]}
      />,
    )
    const items = container.querySelectorAll<HTMLElement>('[data-shelf-item]')
    expect(items).toHaveLength(2)
    expect(items[0].style.transform).toBe('translate(10%, -5%) scale(1.5)')
    expect(items[1].style.transform).toBe('translate(0%, 0%) scale(1)')
  })

  it('AC-pub-09 / V-07: without a shelf type the code plank (tokens) is drawn and works rest on its top edge', () => {
    const { container } = render(<ShelfFrame shelfType={null} entries={[entry(1)]} />)
    const root = container.firstElementChild as HTMLElement
    expect(root.dataset.shelfSource).toBe('code')
    expect(container.querySelector('[data-part="plank"]')).not.toBeNull()
    expect(root.style.getPropertyValue('--support-y')).toBe('0')
  })

  it('a shelf type with no usable part falls back to the code plank', () => {
    const empty = visual(2, [{ name: 'idle' }], {
      category: 'shelf',
      shelfParts: { left: null, middle: null, right: null, supportLineY: 40 },
    })
    const { container } = render(<ShelfFrame shelfType={empty} entries={[]} />)
    expect((container.firstElementChild as HTMLElement).dataset.shelfSource).toBe('code')
  })

  it('serie shelves can scroll sideways on mobile (mode scroll)', () => {
    const { container } = render(<ShelfFrame shelfType={null} entries={[entry(1)]} mode="scroll" />)
    expect((container.firstElementChild as HTMLElement).dataset.mode).toBe('scroll')
  })

  it('the decorative track is hidden from assistive technology; the works are a list', () => {
    const { container } = render(<ShelfFrame shelfType={shelfType()} entries={[entry(1)]} />)
    expect(container.querySelector('[data-part="track"]')!.getAttribute('aria-hidden')).toBe('true')
    expect(container.querySelector('ul > li')).not.toBeNull()
  })
})
