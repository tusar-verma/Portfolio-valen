import { afterEach, describe, expect, it } from 'vitest'

import { measureRoom } from './useRoomWarnings'

/** Arma un nodo con una caja fija (jsdom no mide). */
function boxed(html: string, rects: Record<string, [number, number, number, number]>) {
  const root = document.createElement('div')
  root.innerHTML = html
  for (const [selector, [left, top, right, bottom]] of Object.entries(rects)) {
    const el = root.querySelector<HTMLElement>(selector)!
    el.getBoundingClientRect = () =>
      ({ left, top, right, bottom, width: right - left, height: bottom - top }) as DOMRect
  }
  document.body.append(root)
  return root
}

afterEach(() => {
  document.body.innerHTML = ''
})

describe('measureRoom (D-16, D-17, D-18)', () => {
  it('AC-edit-36 D-18: a work that sticks out over another shelf or a text is reported; its own shelf is not', () => {
    const root = boxed(
      `<div data-shelf-id="1"><div data-shelf-source><ul><li data-shelf-item="10"></li></ul></div></div>
       <div data-shelf-id="2"><div data-shelf-source><ul><li data-shelf-item="20"></li></ul></div></div>
       <div data-text-for="2"><aside></aside></div>`,
      {
        '[data-shelf-id="1"]': [0, 0, 100, 100],
        '[data-shelf-id="2"]': [0, 160, 100, 260],
        '[data-shelf-item="10"]': [10, 20, 60, 90],
        // la obra 20 es alta: sale por arriba del estante 2 y pisa al 1 y a la cartela
        '[data-shelf-item="20"]': [10, 50, 60, 250],
        '[data-text-for="2"]': [40, 100, 100, 150],
      },
    )
    expect(measureRoom(root).overlaps).toEqual({
      2: [
        { work: 20, kind: 'shelf', target: 1 },
        { work: 20, kind: 'text', target: 2 },
      ],
    })
  })

  it('AC-edit-34 D-16: a text whose content is taller than its box is reported', () => {
    const root = boxed(
      `<div data-text-for="4"><aside style="color: red"></aside></div>
       <div data-text-for="5"><aside></aside></div>`,
      {},
    )
    const [long, short] = [...root.querySelectorAll<HTMLElement>('[data-text-for]')]
    // natural (sin el recorte por renglones) vs. lugar de la caja
    Object.defineProperty(long!.firstElementChild, 'scrollHeight', { value: 120 })
    Object.defineProperty(long, 'clientHeight', { value: 80 })
    Object.defineProperty(short!.firstElementChild, 'scrollHeight', { value: 60 })
    Object.defineProperty(short, 'clientHeight', { value: 80 })
    expect(measureRoom(root).textOverflow).toEqual([4])
    // el estilo de la cartela queda como estaba (el recorte vuelve)
    expect(long!.firstElementChild!.getAttribute('style')).toBe('color: red')
    expect(short!.firstElementChild!.hasAttribute('style')).toBe(false)
  })

  it('D-17 D-18 AC-car-16: a row of works longer than its shelf is reported (carousel: works that do not fit or one pushed past the edge)', () => {
    const root = boxed(`<div data-shelf-id="3"><div data-shelf-source><ul></ul></div></div>`, {})
    const ul = root.querySelector('ul')!
    Object.defineProperty(ul, 'scrollWidth', { value: 900 })
    Object.defineProperty(ul, 'clientWidth', { value: 600 })
    expect(measureRoom(root).overflowing).toEqual([3])
  })

  it('AC-car-13: in a carousel, a work scrolled out of view does not "overlap" the shelf next to it', () => {
    const root = boxed(
      `<div data-shelf-id="1"><div data-shelf-source><ul>
         <li data-shelf-item="10"></li><li data-shelf-item="11"></li><li data-shelf-item="12"></li>
       </ul></div></div>
       <div data-shelf-id="2"><div data-shelf-source><ul><li data-shelf-item="20"></li></ul></div></div>`,
      {
        '[data-shelf-id="1"]': [0, 0, 600, 100],
        '[data-shelf-source] > ul': [0, 0, 600, 100],
        '[data-shelf-id="2"]': [600, 0, 900, 100],
        '[data-shelf-item="10"]': [10, 20, 110, 90],
        // fuera de la vista, en la pista (detrás del estante 2)
        '[data-shelf-item="11"]': [650, 20, 750, 90],
        // a medias: lo que se ve no pisa nada
        '[data-shelf-item="12"]': [550, 20, 650, 90],
        '[data-shelf-item="20"]': [650, 20, 750, 90],
      },
    )
    const ul = root.querySelector('ul')!
    Object.defineProperty(ul, 'scrollWidth', { value: 1200 })
    Object.defineProperty(ul, 'clientWidth', { value: 600 })
    const warnings = measureRoom(root)
    expect(warnings.overflowing).toEqual([1])
    expect(warnings.overlaps).toEqual({})
  })
})
