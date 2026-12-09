import fs from 'node:fs'
import path from 'node:path'

import { describe, expect, it } from 'vitest'

/**
 * AC-theme-14: ningún archivo de `src/components/museum/**` ni del modo edición
 * (`src/components/editor/**`, que se dibuja sobre el museo) escribe un color o una fuente a mano.
 * Todo sale de los tokens (`var(--…)`, theme.md).
 */
// Este archivo vive en museum/lib/: se escanea todo museum/ y editor/ (css y tsx de cada componente).
const root = path.join(__dirname, '..', '..')
const roots = [path.join(root, 'museum'), path.join(root, 'editor')]

function files(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const full = path.join(dir, e.name)
    return e.isDirectory() ? files(full) : [full]
  })
}

const scanned = roots
  .flatMap(files)
  .filter((f) => /\.(tsx|css)$/.test(f) && !/\.test\.tsx$/.test(f))

const HEX = /#[0-9a-fA-F]{3,8}\b/
const FUNCTIONAL = /\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch)\(/i
const FONT_FAMILY = /font-family\s*:\s*(?!\s*var\()/i
const NAMED =
  /(?:^|[\s:])(?:color|background(?:-color)?|border(?:-color)?|outline-color)\s*:\s*(?:white|black|red|green|blue|gray|grey|transparent\b(?!))/i
const strip = (src: string) =>
  src
    // los comentarios pueden nombrar colores sin usarlos
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:])\/\/.*$/gm, '$1')

describe('no color or font literals in the museum components', () => {
  it('AC-theme-14: finds the component files to scan', () => {
    expect(scanned.length).toBeGreaterThan(10)
    expect(scanned.some((f) => f.endsWith('.css'))).toBe(true)
    expect(scanned.some((f) => f.endsWith('.tsx'))).toBe(true)
    expect(scanned.some((f) => f.includes(`${path.sep}editor${path.sep}`))).toBe(true)
  })

  it.each(scanned.map((f) => [path.relative(root, f), f]))(
    'AC-theme-14: %s has no #hex, rgb()/hsl() or font-family literals',
    (_name, file) => {
      const src = strip(fs.readFileSync(file, 'utf8'))
      expect(src).not.toMatch(HEX)
      expect(src).not.toMatch(FUNCTIONAL)
      expect(src).not.toMatch(FONT_FAMILY)
      expect(src).not.toMatch(NAMED)
    },
  )

  it('AC-theme-14: the detector itself catches literals', () => {
    expect('a { color: #fff }').toMatch(HEX)
    expect('a { color: rgb(0 0 0) }').toMatch(FUNCTIONAL)
    expect('a { font-family: Georgia, serif }').toMatch(FONT_FAMILY)
    expect('a { font-family: var(--font-text) }').not.toMatch(FONT_FAMILY)
    expect('a { background: white }').toMatch(NAMED)
    expect(
      'a { color: var(--ctx-ink); box-shadow: 0 0 4px color-mix(in srgb, var(--color-spot) 60%, transparent) }',
    ).not.toMatch(FUNCTIONAL)
  })
})
