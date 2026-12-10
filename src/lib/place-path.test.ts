import { describe, expect, it } from 'vitest'

import {
  archiveHref,
  parseWorkId,
  placeActions,
  placeDestination,
  placeEnterHref,
  placeLandingHref,
  placeLoginHref,
  restoreHref,
  workMuseumHref,
} from './place-path'

describe('place-path (AC-flow-33, AC-flow-34, AC-flow-35)', () => {
  it('AC-flow-34: parseWorkId accepts positive integers only', () => {
    expect(parseWorkId('42')).toBe(42)
    for (const bad of [
      null,
      undefined,
      '',
      '0',
      '-1',
      '1.5',
      '1e3',
      '0x10',
      ' 4',
      '4 ',
      'abc',
      '12345678901',
    ]) {
      expect(parseWorkId(bad)).toBeNull()
    }
  })

  it('AC-flow-34: the landing is the area room with the placing signal', () => {
    expect(placeLandingHref('pintura', 7, false)).toBe('/area/pintura?ubicar=obra:7')
    expect(placeLandingHref('pintura', 7, true)).toBe('/area/pintura?ubicar=obra:7&restaurar=1')
  })

  it('AC-flow-34: the slug is encoded and never opens a redirect', () => {
    expect(placeLandingHref('sala uno', 7, false)).toBe('/area/sala%20uno?ubicar=obra:7')
    expect(placeLandingHref('../editar', 7, false)).toBe('/area/..%2Feditar?ubicar=obra:7')
    expect(placeLandingHref('/\\evil.example', 7, false).startsWith('/area/')).toBe(true)
  })

  it('AC-flow-34: destination follows the real status of the work', () => {
    const area = { slug: 'pintura' }
    expect(placeDestination({ id: 3, status: 'published', area })).toBe(
      '/area/pintura?ubicar=obra:3',
    )
    expect(placeDestination({ id: 3, status: 'draft', area })).toBe('/area/pintura?ubicar=obra:3')
    expect(placeDestination({ id: 3, status: 'archived', area })).toBe(
      '/area/pintura?ubicar=obra:3&restaurar=1',
    )
  })

  it('AC-flow-34: a work without area (or slug) goes to /museo', () => {
    expect(placeDestination({ id: 3, status: 'published', area: null })).toBe('/museo')
    expect(placeDestination({ id: 3, status: 'published', area: { slug: '' } })).toBe('/museo')
  })

  it('AC-flow-34: the login comes back to /editar/ubicar with the same params', () => {
    const href = placeLoginHref(5, true)
    expect(href).toBe(
      `/admin/login?redirect=${encodeURIComponent('/editar/ubicar?obra=5&restaurar=1')}`,
    )
    expect(placeEnterHref(5, false)).toBe('/editar/ubicar?obra=5')
  })

  it('AC-flow-33: published/draft offer "Ubicar en su sala", archived "Restaurar y ubicar"', () => {
    expect(placeActions({ id: 9, status: 'published' })).toEqual([
      { label: 'Ubicar en su sala', href: '/editar/ubicar?obra=9' },
    ])
    expect(placeActions({ id: 9, status: 'draft' })[0].label).toBe('Ubicar en su sala')
    expect(placeActions({ id: 9, status: 'archived' })).toEqual([
      { label: 'Restaurar y ubicar', href: '/editar/ubicar?obra=9&restaurar=1' },
    ])
  })

  it('AC-flow-35: with its own shelf the work page offers "Ver en su sala"', () => {
    expect(placeActions({ id: 9, status: 'published', hasShelf: true })[0].label).toBe(
      'Ver en su sala',
    )
  })

  it('AC-flow-35: the depósito "Restaurar" always carries restaurar=1', () => {
    expect(restoreHref(8)).toBe('/editar/ubicar?obra=8&restaurar=1')
  })

  it('AC-flow-35: "Archivar…" lands in the room of the work with the archive signal', () => {
    expect(archiveHref('sala-1', 7)).toBe('/area/sala-1?archivar=obra:7')
    expect(archiveHref('sala uno', 7)).toBe('/area/sala%20uno?archivar=obra:7')
    expect(archiveHref('', 7)).toBeNull()
    // un slug raro se queda dentro de la sala (nunca una redirección abierta)
    expect(archiveHref('../../admin', 7)).toMatch(/^\/area\//)
  })

  it('AC-flow-33 R-16: "Ver en el museo" only for a published work with slug', () => {
    expect(workMuseumHref({ slug: 'mi obra', status: 'published' })).toBe('/obra/mi%20obra')
    expect(workMuseumHref({ slug: 'x', status: 'draft' })).toBeNull()
    expect(workMuseumHref({ slug: 'x', status: 'archived' })).toBeNull()
    expect(workMuseumHref({ slug: '', status: 'published' })).toBeNull()
  })
})
