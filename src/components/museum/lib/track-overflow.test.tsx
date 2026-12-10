import { describe, expect, it } from 'vitest'

import { REFLOW_ATTR, refreshTrackOverflow } from './track-overflow'

describe('refreshTrackOverflow', () => {
  // AC-car-16 (2026-12-10): Chromium no recalcula el desborde desplazable de la fila cuando cambia
  // solo el `transform` de una obra (la flecha del teclado la corre más allá del borde y la fila no
  // se alarga). Un layout de la fila lo recalcula: el atributo cambia su padding mientras se mide.
  it('AC-car-16: lays the row out with the reflow attribute on, then removes it', () => {
    const row = document.createElement('ul')
    const seen: boolean[] = []
    Object.defineProperty(row, 'scrollWidth', {
      get: () => {
        seen.push(row.hasAttribute(REFLOW_ATTR))
        return 0
      },
    })
    refreshTrackOverflow(row)
    expect(seen).toEqual([true])
    expect(row.hasAttribute(REFLOW_ATTR)).toBe(false)
  })

  it('AC-car-16: does not touch the style attribute (the carousel observer listens to it)', () => {
    const row = document.createElement('ul')
    row.setAttribute('style', '--x: 1')
    refreshTrackOverflow(row)
    expect(row.getAttribute('style')).toBe('--x: 1')
  })
})
