import { describe, expect, it } from 'vitest'

import { sortStorageWorks } from './storage'

describe('sortStorageWorks', () => {
  it('R-12: year descending, then title; works without year go last', () => {
    const sorted = sortStorageWorks([
      { title: 'b', year: 2020 },
      { title: 'z', year: null },
      { title: 'a', year: 2020 },
      { title: 'c', year: 2022 },
      { title: 'y' },
    ])
    expect(sorted.map((w) => w.title)).toEqual(['c', 'a', 'b', 'y', 'z'])
  })
  it('R-12: does not mutate the input', () => {
    const input = [{ title: 'b' }, { title: 'a' }]
    sortStorageWorks(input)
    expect(input[0]?.title).toBe('b')
  })
})
