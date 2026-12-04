import { describe, expect, it } from 'vitest'

import {
  areaNotFoundTags,
  areaPageTags,
  compactTags,
  entrancePageTags,
  hallPageTags,
  MAX_TAGS,
  seriesNavTags,
  seriesNotFoundTags,
  seriesPageTags,
  storageDisabledTags,
  storagePageTags,
  workNotFoundTags,
  workPageTags,
} from './page-tags'

const range = (n: number, from = 1) => Array.from({ length: n }, (_, i) => from + i)

describe('compactTags', () => {
  it('AC-pub-03: leaves short lists alone and removes duplicates', () => {
    expect(compactTags(['a', 'b', 'a'])).toEqual(['a', 'b'])
  })

  it('AC-pub-03: collapses the biggest family to its list tag until it fits', () => {
    const tags = [
      'area:1',
      ...range(200).map((i) => `media:${i}`),
      ...range(5).map((i) => `work:${i}`),
    ]
    const out = compactTags(tags)
    expect(out.length).toBeLessThanOrEqual(MAX_TAGS)
    expect(out).toContain('media')
    expect(out.some((t) => t.startsWith('media:'))).toBe(false)
    // lo que cabe no se toca
    expect(out).toContain('work:1')
    expect(out).toContain('area:1')
  })

  it('AC-pub-03: collapses several families when one is not enough', () => {
    const tags = [
      ...range(100).map((i) => `work:${i}`),
      ...range(100).map((i) => `media:${i}`),
      ...range(100).map((i) => `visual:${i}`),
      'hall',
    ]
    const out = compactTags(tags, 128)
    expect(out.length).toBeLessThanOrEqual(128)
    expect(out).toContain('hall')
    const families = ['works', 'media', 'visual'].filter((l) => out.includes(l))
    expect(families.length).toBeGreaterThanOrEqual(1)
  })

  it('AC-pub-03: skips families that are not present and never exceeds the limit', () => {
    const out = compactTags(
      range(10).map((i) => `work:${i}`),
      3,
    )
    expect(out).toEqual(['works'])
    // tope duro cuando ni colapsando alcanza (etiquetas fijas de más)
    const fixed = range(10).map((i) => `custom-${i}`)
    expect(compactTags(fixed, 4)).toHaveLength(4)
  })

  it('AC-pub-03: collapses areas and series families too', () => {
    const tags = [...range(40).map((i) => `area:${i}`), ...range(40).map((i) => `series:${i}`)]
    const out = compactTags(tags, 45)
    expect(out.length).toBeLessThanOrEqual(45)
    expect(out.some((t) => t === 'areas' || t === 'series-list')).toBe(true)
  })
})

describe('page tags', () => {
  it('AC-entrance-02: entrance tags the global, the site and what it draws', () => {
    expect(entrancePageTags({ visualIds: [3, 3, 4], mediaIds: [9] })).toEqual([
      'entrance',
      'site',
      'visual:3',
      'visual:4',
      'media:9',
    ])
    expect(entrancePageTags({})).toEqual(['entrance', 'site'])
  })

  it('AC-hall-04: hall tags hall, areas, storage, site and drawn visuals/media', () => {
    expect(hallPageTags({ visualIds: [1], mediaIds: [2] })).toEqual([
      'hall',
      'areas',
      'storage',
      'site',
      'visual:1',
      'media:2',
    ])
  })

  it('AC-area-07: area tags itself, the slug list, series, works, visuals and media', () => {
    const tags = areaPageTags({
      areaId: 2,
      seriesIds: [5],
      workIds: [7, 8],
      visualIds: [1],
      mediaIds: [4],
    })
    expect(tags).toEqual(['area:2', 'areas', 'series:5', 'work:7', 'work:8', 'visual:1', 'media:4'])
    expect(areaPageTags({ areaId: 2 })).toEqual(['area:2', 'areas'])
  })

  it('AC-area-07: never more than 128 tags', () => {
    const tags = areaPageTags({
      areaId: 1,
      workIds: range(300),
      mediaIds: range(300),
      seriesIds: range(10),
    })
    expect(tags.length).toBeLessThanOrEqual(128)
    expect(tags).toContain('area:1')
  })

  it('AC-area-07: a 404 area is invalidated by the areas list', () => {
    expect(areaNotFoundTags()).toEqual(['areas'])
  })

  it('AC-work-10: work tags itself, the slug lists, its room, its series and media', () => {
    expect(workPageTags({ workId: 3, areaId: 2, seriesIds: [5, 6], mediaIds: [8] })).toEqual([
      'work:3',
      'works',
      'area:2',
      'series:5',
      'series:6',
      'series-list',
      'media:8',
    ])
    expect(workPageTags({ workId: 3, areaId: null })).toEqual(['work:3', 'works', 'series-list'])
  })

  it('AC-work-10: a 404 work depends on works, series (R-17) and areas', () => {
    expect(workNotFoundTags()).toEqual(['works', 'series-list', 'areas'])
  })

  it('AC-work-10: series navigation tags (valid and invalid series)', () => {
    expect(seriesNavTags(4)).toEqual(['series:4', 'series-list', 'works'])
    expect(seriesNavTags(null)).toEqual(['series-list', 'works'])
  })

  it('AC-series-05: series tags itself, the list, works and media', () => {
    expect(seriesPageTags({ seriesId: 4, mediaIds: [1, 1, 2] })).toEqual([
      'series:4',
      'series-list',
      'works',
      'media:1',
      'media:2',
    ])
    expect(seriesPageTags({ seriesId: 4 })).toEqual(['series:4', 'series-list', 'works'])
    expect(seriesNotFoundTags()).toEqual(['series-list'])
  })

  it('AC-storage-05: storage tags storage, works and media', () => {
    expect(storagePageTags([3, 4])).toEqual(['storage', 'works', 'media:3', 'media:4'])
    expect(storagePageTags()).toEqual(['storage', 'works'])
    expect(storageDisabledTags()).toEqual(['storage'])
  })
})
