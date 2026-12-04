import { describe, expect, it } from 'vitest'
import { slugify, uniqueSlug } from './slug'

describe('slugify', () => {
  it('A-12: strips accents and lowercases', () => {
    expect(slugify('Árbol de Ñandú')).toBe('arbol-de-nandu')
    expect(slugify('Pingüino')).toBe('pinguino')
  })
  it('A-12: collapses and trims dashes', () => {
    expect(slugify('  Hola,   mundo!! ')).toBe('hola-mundo')
  })
  it('A-12: falls back to sin-titulo when empty', () => {
    expect(slugify('***')).toBe('sin-titulo')
    expect(slugify('')).toBe('sin-titulo')
  })
})

describe('uniqueSlug', () => {
  it('A-12: returns base when free', () => {
    expect(uniqueSlug('obra', ['otra'])).toBe('obra')
  })
  it('A-12: appends -2, -3 when taken', () => {
    expect(uniqueSlug('obra', ['obra'])).toBe('obra-2')
    expect(uniqueSlug('obra', new Set(['obra', 'obra-2']))).toBe('obra-3')
  })
})
