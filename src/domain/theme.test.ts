import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

import { isDomainError } from './errors'
import {
  FONTS,
  PRESET_KEYS,
  PRESETS,
  THEME_TOKENS,
  assertThemeContrast,
  checkThemeContrast,
  colorSchemeFor,
  contrastRatio,
  fontStack,
  formatRatio,
  isHexColor,
  resolveTheme,
  themeToCssVars,
  tokenToCssVar,
  type ThemeColors,
} from './theme'

const close = (a: number, b: number) => expect(Math.abs(a - b)).toBeLessThanOrEqual(0.01)

describe('contrastRatio', () => {
  it('AC-theme-01: wall-ink over wall of Clásico is about 12.71, symmetric, 21 for black/white', () => {
    close(contrastRatio('#2b2119', '#efe6d6'), 12.71)
    expect(contrastRatio('#efe6d6', '#2b2119')).toBe(contrastRatio('#2b2119', '#efe6d6'))
    expect(contrastRatio('#000000', '#ffffff')).toBeCloseTo(21, 5)
    expect(contrastRatio('#FFF000', '#fff000')).toBe(1)
  })

  it('rejects colors that are not 6-digit hex', () => {
    expect(() => contrastRatio('red', '#ffffff')).toThrow()
  })
})

describe('isHexColor', () => {
  it('accepts #rrggbb only', () => {
    expect(isHexColor('#1f3340')).toBe(true)
    expect(isHexColor('#ABCDEF')).toBe(true)
    for (const bad of ['red', '#fff', '#1f334', '#1f33400', '1f3340', '#gggggg', '', null, 5]) {
      expect(isHexColor(bad)).toBe(false)
    }
  })
})

describe('presets', () => {
  const PAIR_TABLE: Record<(typeof PRESET_KEYS)[number], number[]> = {
    // wall-ink, wall-ink-muted, wall-link, wall-accent, plaque-ink, plaque-ink-muted, plaque-accent, frame
    clasico: [12.71, 6.8, 5.26, 3.75, 14.6, 7.81, 6.04, 7.4],
    nocturno: [10.64, 7.8, 6.17, 6.17, 11.93, 6.19, 5.16, 4.23],
    bordo: [10.6, 8.03, 7.43, 7.43, 14.07, 7.95, 7.44, 5.15],
  }

  it.each(PRESET_KEYS)('AC-theme-02: %s passes every error pair and matches the table', (key) => {
    const report = checkThemeContrast(PRESETS[key].colors)
    expect(report.errors).toEqual([])
    expect(report.warnings).toEqual([])
    const ratios = [...report.pairs].map((p) => p.ratio)
    PAIR_TABLE[key].forEach((expected, i) => close(ratios[i], expected))
  })

  it('has the 12 tokens in every preset', () => {
    expect(THEME_TOKENS).toHaveLength(12)
    for (const key of PRESET_KEYS) {
      expect(Object.keys(PRESETS[key].colors).sort()).toEqual([...THEME_TOKENS].sort())
    }
  })
})

describe('checkThemeContrast', () => {
  const base = PRESETS.clasico.colors

  it('AC-theme-03: text pair below 4.5 is an error', () => {
    const colors: ThemeColors = { ...base, plaqueInk: '#8a8a8a', plaque: '#faf6ee' }
    const { errors, warnings } = checkThemeContrast(colors)
    expect(errors.map((e) => e.id)).toEqual(['plaque-ink'])
    expect(errors[0].ratio).toBeLessThan(4.5)
    expect(warnings).toEqual([])
  })

  it('AC-theme-03: wall-accent needs only 3, and below that is an error', () => {
    // 3.75 in Clásico passes at min 3 (and would fail at 4.5).
    expect(checkThemeContrast(base).errors).toEqual([])
    const colors: ThemeColors = { ...base, wallAccent: '#c9b99a' }
    expect(checkThemeContrast(colors).errors.map((e) => e.id)).toEqual(['wall-accent'])
  })

  it('AC-theme-03: frame against wall below 3 is only a warning', () => {
    const colors: ThemeColors = { ...base, frame: '#e8dfcf' }
    const { errors, warnings } = checkThemeContrast(colors)
    expect(errors).toEqual([])
    expect(warnings.map((w) => w.id)).toEqual(['frame-wall'])
    expect(warnings[0].message).toContain('el marco se pierde contra la pared')
  })
})

describe('assertThemeContrast', () => {
  it('AC-theme-03: throws THEME_CONTRAST with a Spanish message and the pairs', () => {
    const colors: ThemeColors = { ...PRESETS.clasico.colors, plaqueInk: '#8a8a8a' }
    try {
      assertThemeContrast(colors)
      expect.unreachable()
    } catch (error) {
      expect(isDomainError(error)).toBe(true)
      if (!isDomainError(error)) return
      expect(error.code).toBe('THEME_CONTRAST')
      expect(error.message).toMatch(
        /^Contraste insuficiente: texto de cartela sobre cartela \d,\d+:1 \(mínimo 4,5:1\)$/,
      )
      expect(error.details.pairs).toHaveLength(1)
    }
  })

  it('joins several failing pairs and passes silently when everything is legible', () => {
    const colors: ThemeColors = {
      ...PRESETS.clasico.colors,
      plaqueInk: '#8a8a8a',
      wallInk: '#aaaaaa',
    }
    expect(() => assertThemeContrast(colors)).toThrow(/; /)
    expect(() => assertThemeContrast(PRESETS.nocturno.colors)).not.toThrow()
  })
})

describe('formatRatio', () => {
  it('uses a comma, truncates (never rounds up past the minimum) and trims zeros', () => {
    expect(formatRatio(3.1)).toBe('3,1')
    expect(formatRatio(4.499)).toBe('4,49')
    expect(formatRatio(12)).toBe('12')
  })
})

describe('resolveTheme', () => {
  it('AC-theme-04: no global resolves to Clásico with no inline vars', () => {
    for (const doc of [null, undefined, {}, { preset: 'raro' }]) {
      const t = resolveTheme(doc)
      expect(t.preset).toBe('clasico')
      expect(t.vars).toBeNull()
      expect(t.colors).toEqual(PRESETS.clasico.colors)
      expect(t.fonts).toEqual({ display: 'cormorant', text: 'inter' })
    }
  })

  it('a preset choice gives its colors and fonts and no inline vars', () => {
    const t = resolveTheme({ preset: 'nocturno' })
    expect(t.preset).toBe('nocturno')
    expect(t.vars).toBeNull()
    expect(t.fonts.display).toBe('fraunces')
    expect(t.themeColor).toBe('#1f3340')
    expect(t.colorScheme).toBe('dark')
  })

  it('AC-theme-04: custom inherits empty or invalid colors and unknown fonts from the base preset', () => {
    const t = resolveTheme({
      preset: 'personalizado',
      custom: {
        basePreset: 'bordo',
        colors: { wall: '#101010', wallInk: '', wallLink: 'red', frame: null },
        fontDisplay: 'comic-sans',
        fontText: 'lora',
      },
    })
    expect(t.preset).toBe('personalizado')
    expect(t.colors.wall).toBe('#101010')
    expect(t.colors.wallInk).toBe(PRESETS.bordo.colors.wallInk)
    expect(t.colors.wallLink).toBe(PRESETS.bordo.colors.wallLink)
    expect(t.colors.frame).toBe(PRESETS.bordo.colors.frame)
    expect(t.fonts).toEqual({ display: 'cormorant', text: 'lora' })
    expect(t.vars?.['--color-wall']).toBe('#101010')
    expect(t.vars?.['--font-text']).toBe(fontStack('lora'))
    expect(t.themeColor).toBe('#101010')
  })

  it('custom with no base preset or custom group falls back to Clásico', () => {
    expect(resolveTheme({ preset: 'personalizado' }).colors).toEqual(PRESETS.clasico.colors)
    expect(resolveTheme({ preset: 'personalizado', custom: { basePreset: 'zzz' } }).colors).toEqual(
      PRESETS.clasico.colors,
    )
    expect(resolveTheme({ preset: 'personalizado', custom: { colors: 'nope' } }).colors).toEqual(
      PRESETS.clasico.colors,
    )
  })

  it('keeps valid custom fonts', () => {
    const t = resolveTheme({
      preset: 'personalizado',
      custom: { fontDisplay: 'playfair', fontText: 'source-sans' },
    })
    expect(t.fonts).toEqual({ display: 'playfair', text: 'source-sans' })
  })

  it('lowercases custom hex values', () => {
    const t = resolveTheme({ preset: 'personalizado', custom: { colors: { wall: '#ABCDEF' } } })
    expect(t.colors.wall).toBe('#abcdef')
  })
})

describe('themeToCssVars', () => {
  it('AC-theme-05: only known keys with valid hex values pass', () => {
    const vars = themeToCssVars({
      colors: {
        wall: '#112233',
        wallInk: 'red;}body{background:red',
        wallLink: '#12345',
        bogus: '#123456',
      },
      fonts: { display: 'fraunces', text: 'comic' },
    })
    expect(vars).toEqual({
      '--color-wall': '#112233',
      '--font-display': fontStack('fraunces'),
    })
  })

  it('emits nothing for empty input', () => {
    expect(themeToCssVars({})).toEqual({})
    expect(themeToCssVars({ colors: null })).toEqual({})
  })

  it('maps token keys to css names', () => {
    expect(tokenToCssVar('wallInkMuted')).toBe('--color-wall-ink-muted')
    expect(tokenToCssVar('spot')).toBe('--color-spot')
  })
})

describe('colorSchemeFor', () => {
  it('AC-theme-06: dark for Nocturno and Bordó, light for Clásico', () => {
    expect(colorSchemeFor(PRESETS.nocturno.colors.wall)).toBe('dark')
    expect(colorSchemeFor(PRESETS.bordo.colors.wall)).toBe('dark')
    expect(colorSchemeFor(PRESETS.clasico.colors.wall)).toBe('light')
  })
})

describe('themes.css parity', () => {
  const css = readFileSync(path.join(process.cwd(), 'src/styles/themes.css'), 'utf8')

  function block(key: string): string {
    const re = new RegExp(`[^{}]*data-theme=['"]${key}['"][^{}]*\\{([^}]*)\\}`)
    const m = css.match(re)
    if (!m) throw new Error(`falta el bloque ${key} en themes.css`)
    return m[1]
  }
  const decl = (body: string, name: string) =>
    body.match(new RegExp(`${name}:\\s*([^;]+);`))?.[1].trim()

  it.each(PRESET_KEYS)('AC-theme-07: block %s has exactly the values of PRESETS', (key) => {
    const body = block(key)
    for (const token of THEME_TOKENS) {
      expect(decl(body, tokenToCssVar(token)), `${key} ${token}`).toBe(PRESETS[key].colors[token])
    }
    expect(decl(body, '--font-display')).toBe(fontStack(PRESETS[key].fontDisplay))
    expect(decl(body, '--font-text')).toBe(fontStack(PRESETS[key].fontText))
    expect(decl(body, 'color-scheme')).toBe(colorSchemeFor(PRESETS[key].colors.wall))
    // El bloque no declara nada más que los tokens, las fuentes y el esquema.
    const names = [...body.matchAll(/(--?[a-z-]+):/g)].map((x) => x[1])
    expect(names).toHaveLength(THEME_TOKENS.length + 3)
  })

  it('Clásico is also :root (the site is never unstyled)', () => {
    expect(css).toMatch(/:root\s*,\s*\[data-theme=['"]clasico['"]\]/)
  })

  it('every font has a stack and a variable', () => {
    for (const key of Object.keys(FONTS) as (keyof typeof FONTS)[]) {
      expect(fontStack(key)).toContain(`var(${FONTS[key].variable})`)
    }
  })
})

describe('light and volume tokens (ajuste aprobado por el dueño 2026-12-05)', () => {
  const read = (f: string) => readFileSync(path.join(process.cwd(), f), 'utf8')
  const tokens = read('src/styles/tokens.css')
  const themes = read('src/styles/themes.css')

  it('AC-theme-15: one fixed light (top-left) and the derived tokens exist in :root', () => {
    expect(tokens).toMatch(/--light-x:\s*-1;/)
    expect(tokens).toMatch(/--light-y:\s*-1;/)
    for (const name of [
      '--shadow-color',
      '--shadow-ink',
      '--spot-ink',
      '--shadow-frame',
      '--shadow-plaque',
      '--filter-cast',
      '--wall-spot',
      '--wall-vignette',
      '--baseboard',
    ]) {
      expect(tokens, name).toContain(`${name}:`)
    }
  })

  it('AC-theme-15: the shadows fall away from the light (offset = -light × reach)', () => {
    expect(tokens).toMatch(/--shadow-dx:\s*calc\(var\(--light-x\) \* -1/)
    expect(tokens).toMatch(/--shadow-dy:\s*calc\(var\(--light-y\) \* -1/)
  })

  it('AC-theme-15: Nocturno and Bordó override the light strengths; no preset defines a new color', () => {
    for (const key of ['nocturno', 'bordo']) {
      const re = new RegExp(`\\[data-theme='${key}'\\]\\s*\\{([^}]*--shadow-strength[^}]*)\\}`)
      const body = themes.match(re)?.[1]
      expect(body, key).toBeDefined()
      expect(body).toMatch(/--spot-strength:/)
      expect(body).not.toMatch(/#[0-9a-f]{3,8}\b/i)
    }
  })

  it('AC-theme-15 / D-05: reduced motion zeroes the tilt but keeps light and shadows', () => {
    const reduced = tokens.match(
      /@media \(prefers-reduced-motion: reduce\) \{\s*:root \{([^}]*)\}/,
    )![1]
    expect(reduced).toMatch(/--tilt-max-y:\s*0deg/)
    expect(reduced).toMatch(/--tilt-max-x:\s*0deg/)
    expect(reduced).not.toMatch(/--shadow|--spot|--light/)
  })
})
