import { describe, expect, it } from 'vitest'

import { guardedHref, type ClickInput, type LinkInput } from './guard'

const click = (over: Partial<ClickInput> = {}): ClickInput => ({
  button: 0,
  metaKey: false,
  ctrlKey: false,
  shiftKey: false,
  altKey: false,
  ...over,
})
const link = (href: string, over: Partial<LinkInput> = {}): LinkInput => ({
  href,
  target: null,
  download: false,
  ...over,
})
const here = 'http://localhost:3000/area/pintura'

describe('guardedHref (AC-edit-13)', () => {
  it('AC-edit-13: an internal link to another page is guarded and returns its path', () => {
    expect(guardedHref(click(), link('/museo'), here)).toBe('/museo')
    expect(guardedHref(click(), link('/obra/x?serie=y#top'), here)).toBe('/obra/x?serie=y#top')
    expect(guardedHref(click(), link('http://localhost:3000/museo'), here)).toBe('/museo')
  })

  it('AC-edit-13: links that keep this tab on the page are not guarded (only the hash changes)', () => {
    expect(guardedHref(click(), link('#contenido'), here)).toBeNull()
    expect(guardedHref(click(), link('/area/pintura#contenido'), here)).toBeNull()
  })

  it('AC-edit-13: new tab, download, other site or a modified click are left to the browser', () => {
    expect(
      guardedHref(click(), link('/admin/collections/areas/1', { target: '_blank' }), here),
    ).toBeNull()
    expect(guardedHref(click(), link('/a.pdf', { download: true }), here)).toBeNull()
    expect(guardedHref(click(), link('https://example.com/'), here)).toBeNull()
    expect(guardedHref(click({ ctrlKey: true }), link('/museo'), here)).toBeNull()
    expect(guardedHref(click({ metaKey: true }), link('/museo'), here)).toBeNull()
    expect(guardedHref(click({ shiftKey: true }), link('/museo'), here)).toBeNull()
    expect(guardedHref(click({ button: 1 }), link('/museo'), here)).toBeNull()
    expect(guardedHref(click(), link('mailto:a@b.c'), here)).toBeNull()
    expect(guardedHref(click(), link(''), here)).toBeNull()
  })

  it('AC-edit-13: target="_self" is still this tab', () => {
    expect(guardedHref(click(), link('/museo', { target: '_self' }), here)).toBe('/museo')
  })
})
