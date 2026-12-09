import { readFileSync } from 'node:fs'
import path from 'node:path'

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

  it('AC-pub-09 AC-area-06 / A-11 D-18: scale sets the own height of each work (rows) and offsets move it', () => {
    const { container } = render(
      <ShelfFrame
        shelfType={shelfType()}
        entries={[entry(1, { scale: 1.5, offsetX: 10, offsetY: -5 }), entry(2)]}
      />,
    )
    const items = container.querySelectorAll<HTMLElement>('[data-shelf-item]')
    expect(items).toHaveLength(2)
    expect(items[0].style.getPropertyValue('--work-rows')).toBe('4.2')
    expect(items[0].style.transform).toBe('translate(10%, -5%)')
    // una obra sin item: escala 1 = 2,8 filas, sin corrimiento
    expect(items[1].style.getPropertyValue('--work-rows')).toBe('2.8')
    expect(items[1].style.transform).toBe('translate(0%, 0%)')
  })

  it('AC-edit-39 D-18: with the image aspect, the work box gets an exact width (frame inside); without it, the content decides', () => {
    const { container } = render(
      <ShelfFrame shelfType={null} entries={[{ ...entry(1), aspect: 1.5 }, entry(2)]} />,
    )
    const [withAspect, without] = container.querySelectorAll<HTMLElement>('[data-shelf-item]')
    expect(withAspect.hasAttribute('data-aspect')).toBe(true)
    expect(withAspect.style.getPropertyValue('--work-aspect')).toBe('1.5')
    expect(without.hasAttribute('data-aspect')).toBe(false)
    expect(without.style.getPropertyValue('--work-aspect')).toBe('')
  })

  it('AC-edit-35 AC-car-01 / D-18: the size of a work does not depend on its shelf', () => {
    const sizes = [2, 4, 9].map((rows) => {
      const { container } = render(
        <ShelfFrame shelfType={null} rows={rows} entries={[entry(1, { scale: 2 })]} />,
      )
      const root = container.firstElementChild as HTMLElement
      expect(root.style.getPropertyValue('--shelf-rows')).toBe(String(rows))
      const size = container.querySelector<HTMLElement>('[data-shelf-item]')!.style
      return size.getPropertyValue('--work-rows')
    })
    expect(sizes).toEqual(['5.6', '5.6', '5.6'])
  })

  it('AC-edit-36 AC-car-01 / D-18: the work unit is shelf height / rows (= --row-unit) and nothing clips a tall work', () => {
    const css = readFileSync(path.join(__dirname, 'ShelfFrame.module.css'), 'utf8')
    expect(css).toMatch(/container-type:\s*size/)
    expect(css).toMatch(/--work-unit:\s*calc\(100cqh \/ var\(--shelf-rows\)\)/)
    expect(css).toMatch(/height:\s*calc\(var\(--work-unit\) \* var\(--work-rows\)\)/)
    // la fila de obras no tiene `top`: crece hacia arriba desde la línea de apoyo
    const items = /\.items \{[^}]*\}/.exec(css)![0]
    expect(items).not.toMatch(/\btop:/)
    // reparto parejo con márgenes automáticos (sin cortar el principio si desborda)
    expect(css).toMatch(/margin-inline-start:\s*auto/)
    // solo el dibujo del estante se recorta a su celda (AC-edit-38), nunca las obras
    const clipped = [...css.matchAll(/([^{}]+)\{[^}]*overflow:\s*hidden/g)].map((m) => m[1]!.trim())
    expect(clipped).toEqual([expect.stringMatching(/\.root\[data-shelf-source='drawn'\] \.track$/)])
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

  it('AC-edit-38 V-07: the drawn shelf is exactly as wide as its cell (end caps shrink, never push it out)', () => {
    const css = readFileSync(path.join(__dirname, 'ShelfFrame.module.css'), 'utf8')
    const rule = (selector: string) =>
      css.slice(css.indexOf(`${selector} {`), css.indexOf('}', css.indexOf(`${selector} {`)))
    // la pista ocupa la celda y nada más
    expect(rule('.track')).toMatch(/inset-inline: 0;/)
    expect(css).toMatch(/\.root\[data-shelf-source='drawn'\] \.track \{\s*overflow: hidden;/)
    // las puntas pueden achicarse (no `flex: none`) y como mucho miden la mitad
    const cap = rule('.cap')
    expect(cap).toMatch(/flex: 0 1 auto;/)
    expect(cap).toMatch(/min-width: 0;/)
    expect(cap).toMatch(/max-width: 50%;/)
    expect(cap).not.toMatch(/flex: none/)
    const { container } = render(
      <ShelfFrame
        shelfType={visual(9, [], {
          category: 'shelf',
          shelfParts: { left: media(1), middle: media(2), right: media(3), supportLineY: 40 },
        })}
        entries={[]}
      />,
    )
    expect(
      [...container.querySelectorAll('img[data-part]')].map((i) => i.getAttribute('data-part')),
    ).toEqual(['left', 'right'])
  })
})
