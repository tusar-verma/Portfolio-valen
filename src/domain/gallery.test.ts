import { describe, expect, it } from 'vitest'
import { sortGallery } from './gallery'
import type { ImageRole } from './types'

const img = (n: number, role: ImageRole) => ({ n, role })

describe('gallery', () => {
  it('AC-dom-60 D-13: orders principal, detalle, proceso, ambiente; manual order within a role', () => {
    const input = [
      img(1, 'ambiente'),
      img(2, 'detalle'),
      img(3, 'principal'),
      img(4, 'detalle'),
      img(5, 'proceso'),
      img(6, 'principal'),
    ]
    expect(sortGallery(input).map((i) => i.n)).toEqual([3, 6, 2, 4, 5, 1])
  })

  it('D-13: does not mutate the input', () => {
    const input = [img(1, 'proceso'), img(2, 'principal')]
    sortGallery(input)
    expect(input.map((i) => i.n)).toEqual([1, 2])
  })
})
