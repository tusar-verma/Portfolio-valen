import { describe, expect, it } from 'vitest'

import {
  altFor,
  artSources,
  backgroundUrl,
  cssUrl,
  cx,
  detailSource,
  formatWorkDate,
  itemTransform,
  parseAspect,
  sceneImageSizes,
  pickState,
  seriesHref,
  sizeEntries,
  workHref,
} from './helpers'
import { media, visual } from './test-fixtures'

describe('museum helpers', () => {
  it('AC-pub-05: sizeEntries are sorted by width and stop at maxSize', () => {
    const m = media(1)
    expect(sizeEntries(m).map((e) => e.width)).toEqual([400, 800, 1600])
    expect(sizeEntries(m, 'shelf').map((e) => e.width)).toEqual([400, 800])
    expect(artSources(m, 'thumb')!.src).toBe(m.sizes.thumb!.url)
  })

  it('AC-pub-05: artSources is null for a huge original with no sizes; exact 1600 still fits', () => {
    expect(artSources(media(2, { sizes: {}, width: 1601 }))).toBeNull()
    expect(artSources(media(3, { sizes: {}, width: 1600 }))!.src).toBe('/api/media/file/m3.png')
    expect(artSources(media(4, { sizes: {}, url: null, width: 100 }))).toBeNull()
    expect(artSources(media(5, { sizes: {}, width: null }))).toBeNull()
  })

  it('A-25: altFor trims and falls back', () => {
    expect(altFor(media(1, { alt: '  ' }), 'Título')).toBe('Título')
    expect(altFor(media(1, { alt: 'Algo' }), 'Título')).toBe('Algo')
  })

  it('backgroundUrl picks the largest size, never a heavy original', () => {
    expect(backgroundUrl(media(1))).toContain('1600x1200')
    expect(backgroundUrl(media(2, { sizes: {}, width: 800 }))).toBe('/api/media/file/m2.png')
    expect(backgroundUrl(media(3, { sizes: {}, width: 9000 }))).toBeNull()
  })

  it('cssUrl escapes quotes, backslashes and newlines', () => {
    expect(cssUrl('/a.png')).toBe('url("/a.png")')
    expect(cssUrl('/a"b\\c\nd')).not.toMatch(/["\\\n]b|"b/)
    expect(cssUrl('/x"y')).toBe('url("/x\\22 y")')
  })

  it('V-04: pickState', () => {
    const v = visual(1, [{ name: 'peek' }, { name: 'idle' }])
    expect(pickState(v, 'peek')!.name).toBe('peek')
    expect(pickState(v, 'flee')!.name).toBe('idle')
    expect(pickState(visual(2, [{ name: 'peek' }]), 'flee')!.name).toBe('peek')
    expect(pickState(visual(3, []))).toBeNull()
  })

  it('A-30: sceneImageSizes follows the object width (vw on desktop, vh × aspect on mobile)', () => {
    expect(sceneImageSizes(100, '16/9')).toBe('(max-width: 767px) 178vh, 100vw')
    expect(sceneImageSizes(12, '16/9')).toBe('(max-width: 767px) 22vh, 12vw')
    expect(sceneImageSizes(250, '1/1')).toBe('(max-width: 767px) 100vh, 100vw')
    expect(sceneImageSizes(0, 'raro')).toBe('(max-width: 767px) 2vh, 1vw')
  })

  it('D-01: parseAspect parses ratios and ignores garbage', () => {
    expect(parseAspect('16/9')).toBeCloseTo(16 / 9)
    expect(parseAspect('1/1')).toBe(1)
    expect(parseAspect('3 / 2')).toBeCloseTo(1.5)
    expect(parseAspect('x/y')).toBeCloseTo(16 / 9)
    expect(parseAspect('0/5')).toBeCloseTo(16 / 9)
    expect(parseAspect(null)).toBeCloseTo(16 / 9)
  })

  it('A-11 D-18: itemTransform only moves the work (its size is its own height, not a scale)', () => {
    expect(itemTransform({ offsetX: -3, offsetY: 4 })).toBe('translate(-3%, 4%)')
  })

  it('D-14: hrefs carry ?serie= and ?desde= and escape slugs', () => {
    expect(workHref('mi-obra')).toBe('/obra/mi-obra')
    expect(workHref('mi-obra', 's1')).toBe('/obra/mi-obra?serie=s1')
    expect(seriesHref('s1')).toBe('/serie/s1')
    expect(seriesHref('s1', 'sala')).toBe('/serie/s1?desde=sala')
    expect(workHref('a b&c', 'x y')).toBe('/obra/a%20b%26c?serie=x%20y')
  })

  it('cx joins the truthy class names', () => {
    expect(cx('a', false, null, undefined, 'b')).toBe('a b')
  })

  it('AC-work-06: formatWorkDate writes circa, month and plain year', () => {
    expect(formatWorkDate({ year: 2023, circa: true })).toBe('c. 2023')
    expect(formatWorkDate({ year: 2024, month: 3 })).toBe('marzo de 2024')
    expect(formatWorkDate({ year: 2025 })).toBe('2025')
    expect(formatWorkDate({ year: 2025, month: 13 })).toBe('2025')
    expect(formatWorkDate({ year: null })).toBeNull()
  })

  it('AC-work-13: detailSource prefers detail, then shelf, then a light original', () => {
    expect(detailSource(media(1))).toContain('1600x1200')
    expect(detailSource(media(1, { sizes: { shelf: media(1).sizes.shelf } }))).toContain('800x600')
    expect(detailSource(media(1, { sizes: {}, width: 1000 }))).toBe('/api/media/file/m1.png')
    expect(detailSource(media(1, { sizes: {}, width: 5000 }))).toBeNull()
  })
})
