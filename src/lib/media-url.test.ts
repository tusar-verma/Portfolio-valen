/**
 * URL pública de un archivo de R2 (A-20, A-22'). Regresión de la revisión de subidas (2026-12-10):
 * `generateFileURL` armaba la URL sin codificar el nombre → un espacio rompía el `srcset` y un `#`
 * daba 404 (el resto de la clave se leía como fragmento).
 */

import { describe, expect, it } from 'vitest'

import { mediaFileURL } from './media-url'

const BASE = 'https://media.example'

/** Lo que hace el navegador con un `srcset`: entradas separadas por coma, URL y descriptor. */
function parseSrcSet(srcSet: string): Array<{ url: string; descriptor: string }> {
  return srcSet.split(/,\s+/).map((entry) => {
    const parts = entry.trim().split(/\s+/)
    if (parts.length !== 2) throw new Error(`entrada inválida: «${entry}»`)
    return { url: parts[0]!, descriptor: parts[1]! }
  })
}

describe('mediaFileURL (A-20, AC-flow-44)', () => {
  it("AC-flow-44 A-22': joins the base, the object folder (prefix/_objectKey) and the filename", () => {
    expect(mediaFileURL(BASE, { filename: 'foto.jpg', prefix: 'abc-123' })).toBe(
      `${BASE}/abc-123/foto.jpg`,
    )
    expect(mediaFileURL(BASE, { filename: 'foto.jpg', prefix: 'obras/abc-123' })).toBe(
      `${BASE}/obras/abc-123/foto.jpg`,
    )
    expect(mediaFileURL(BASE, { filename: 'foto.jpg' })).toBe(`${BASE}/foto.jpg`)
    expect(mediaFileURL(BASE, { filename: 'foto.jpg', prefix: '' })).toBe(`${BASE}/foto.jpg`)
  })

  it("AC-flow-44 A-22': encodes every path segment (space, #, %, ?) so the key reaches R2 intact", () => {
    const url = mediaFileURL(BASE, { filename: 'mi foto #1 100%?.jpg', prefix: 'key 1' })
    expect(url).toBe(`${BASE}/key%201/mi%20foto%20%231%20100%25%3F.jpg`)
    const parsed = new URL(url)
    expect(parsed.hash).toBe('')
    expect(parsed.search).toBe('')
    expect(decodeURIComponent(parsed.pathname)).toBe('/key 1/mi foto #1 100%?.jpg')
  })

  it('AC-flow-44 AC-pub-05: a srcset built from those URLs parses into one URL per size', () => {
    const names = ['mi foto-400x300.webp', 'mi foto-800x600.webp', 'a, b #2-1600x1200.webp']
    const srcSet = names
      .map((filename, i) => `${mediaFileURL(BASE, { filename, prefix: 'k' })} ${400 * 2 ** i}w`)
      .join(', ')
    const entries = parseSrcSet(srcSet)
    expect(entries.map((e) => e.descriptor)).toEqual(['400w', '800w', '1600w'])
    expect(entries.map((e) => decodeURIComponent(new URL(e.url).pathname))).toEqual(
      names.map((n) => `/k/${n}`),
    )
  })
})
