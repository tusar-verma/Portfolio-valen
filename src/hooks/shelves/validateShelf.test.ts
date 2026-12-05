import { describe, expect, it } from 'vitest'

import { toTextSpec } from './validateShelf'

const para = (text: string) => ({
  root: { children: [{ type: 'paragraph', children: text ? [{ type: 'text', text }] : [] }] },
})

describe('toTextSpec', () => {
  it('AC-dom-09: modo auto sin descripción corta → no hay cartela', () => {
    expect(toTextSpec({ mode: 'auto', anchor: 'right' }, null)).toBeNull()
    expect(toTextSpec(undefined, '')).toBeNull()
  })
  it('AC-dom-09: modo auto con descripción → conserva anchor, span y freeGrid', () => {
    expect(toTextSpec({ anchor: 'free', span: 3, freeGrid: { x: 1 } }, 'Hola')).toEqual({
      anchor: 'free',
      span: 3,
      freeGrid: { x: 1 },
    })
  })
  it('AC-dom-09: modo custom depende del richText, no de la descripción corta', () => {
    expect(toTextSpec({ mode: 'custom', custom: para('') }, 'Hola')).toBeNull()
    expect(
      toTextSpec({ mode: 'custom', custom: para('Algo'), anchor: 'left' }, null),
    ).toMatchObject({ anchor: 'left' })
  })
})
