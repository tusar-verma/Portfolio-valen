import { describe, expect, it } from 'vitest'

import { tag, tagsForChange } from './cache-tags'

describe('tagsForChange', () => {
  it('A-15: work change invalidates its tag, the lists and its room', () => {
    expect(
      tagsForChange({
        collection: 'works',
        doc: { id: 7, area: 2 },
        previousDoc: { id: 7, area: 2 },
      }),
    ).toEqual(['work:7', 'works', 'storage', 'area:2'])
  })
  it('A-15: work that changes area invalidates both rooms (populated relation too)', () => {
    const tags = tagsForChange({
      collection: 'works',
      doc: { id: 7, area: { id: 3 } },
      previousDoc: { id: 7, area: 2 },
    })
    expect(tags).toContain('area:3')
    expect(tags).toContain('area:2')
  })
  it('A-15: new work without previousDoc and without area still works', () => {
    expect(tagsForChange({ collection: 'works', doc: { id: 1 } })).toEqual([
      'work:1',
      'works',
      'storage',
    ])
  })
  it('A-15: shelf invalidates its area and the previous one', () => {
    expect(
      tagsForChange({
        collection: 'shelves',
        doc: { id: 1, area: 4 },
        previousDoc: { id: 1, area: 5 },
      }),
    ).toEqual(['area:4', 'area:5'])
  })
  it('A-15: shelf with null area adds nothing', () => {
    expect(tagsForChange({ collection: 'shelves', doc: { id: 1, area: null } })).toEqual([])
  })
  it('A-15: series invalidates itself and the series list', () => {
    expect(tagsForChange({ collection: 'series', doc: { id: 9 } })).toEqual([
      'series:9',
      'series-list',
    ])
  })
  it('A-15: area invalidates itself, the areas list and the hall (doors)', () => {
    expect(tagsForChange({ collection: 'areas', doc: { id: 2 } })).toEqual([
      'area:2',
      'areas',
      'hall',
    ])
  })
  it('A-15: tags collection invalidates the tags list', () => {
    expect(tagsForChange({ collection: 'tags', doc: { id: 1 } })).toEqual(['tags'])
  })
  it('AC-pub-04: visual object and media invalidate their own tag and the list tag', () => {
    expect(tagsForChange({ collection: 'visual-objects', doc: { id: 5 } })).toEqual([
      'visual:5',
      'visual',
    ])
    expect(tagsForChange({ collection: 'media', doc: { id: 6 } })).toEqual(['media:6', 'media'])
  })
  it('A-15: delete uses previousDoc when doc has no id', () => {
    expect(tagsForChange({ collection: 'series', doc: null, previousDoc: { id: 3 } })).toEqual([
      'series:3',
      'series-list',
    ])
  })
  it('A-15: documents without id only produce list tags', () => {
    expect(tagsForChange({ collection: 'areas', doc: {} })).toEqual(['areas', 'hall'])
    expect(tagsForChange({ collection: 'works', doc: { id: null } })).toEqual(['works', 'storage'])
    expect(tagsForChange({ collection: 'series' })).toEqual(['series-list'])
    expect(tagsForChange({ collection: 'visual-objects' })).toEqual(['visual'])
    expect(tagsForChange({ collection: 'media' })).toEqual(['media'])
  })
  it('A-15: relation objects without id are ignored', () => {
    expect(tagsForChange({ collection: 'shelves', doc: { area: {} } })).toEqual([])
  })
  it('A-15: ids may be strings', () => {
    expect(tagsForChange({ collection: 'media', doc: { id: 'abc' } })).toEqual([
      'media:abc',
      'media',
    ])
  })
  it('AC-pub-04: globals invalidate their own name', () => {
    for (const g of ['hall', 'entrance', 'mascot', 'storage', 'site', 'theme']) {
      expect(tagsForChange({ global: g })).toEqual([g])
    }
  })
  it('mascot.md: a sound (audio) invalidates the mascot global, the only one that uses it', () => {
    expect(tagsForChange({ collection: 'audio', doc: { id: 3 } })).toEqual(['mascot'])
  })

  it('A-15: unknown collections produce nothing', () => {
    expect(tagsForChange({ collection: 'users', doc: { id: 1 } })).toEqual([])
    expect(tagsForChange({})).toEqual([])
  })
  it('A-15: builders format tags', () => {
    expect(tag.area(1)).toBe('area:1')
    expect(tag.work(1)).toBe('work:1')
    expect(tag.series(1)).toBe('series:1')
    expect(tag.visual(1)).toBe('visual:1')
    expect(tag.media(1)).toBe('media:1')
  })
})
