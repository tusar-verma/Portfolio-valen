/**
 * Tema visual (spec `theme.md`): tokens, presets, contraste WCAG y resolución del global `theme`.
 * Módulo PURO: sin Payload, sin React, sin Next.
 *
 * Nada de texto libre llega al CSS: solo claves conocidas con hex `#rrggbb` válidos (sin inyección).
 */

import { DomainError } from './errors'

/** Los 12 colores que el tema personalizado puede cambiar. */
export const THEME_TOKENS = [
  'wall',
  'wallInk',
  'wallInkMuted',
  'wallAccent',
  'wallLink',
  'floor',
  'frame',
  'plaque',
  'plaqueInk',
  'plaqueInkMuted',
  'plaqueAccent',
  'spot',
] as const

export type ThemeToken = (typeof THEME_TOKENS)[number]
export type ThemeColors = Record<ThemeToken, string>

export const PRESET_KEYS = ['clasico', 'nocturno', 'bordo'] as const
export type PresetKey = (typeof PRESET_KEYS)[number]
export type ThemeChoice = PresetKey | 'personalizado'

/** Lista cerrada de fuentes (spec "Fuentes"). `variable` es la variable CSS que expone `next/font`. */
export const FONTS = {
  cormorant: {
    label: 'Cormorant Garamond',
    role: 'display',
    variable: '--font-cormorant',
    fallback: 'Georgia, serif',
  },
  fraunces: {
    label: 'Fraunces',
    role: 'display',
    variable: '--font-fraunces',
    fallback: 'Georgia, serif',
  },
  playfair: {
    label: 'Playfair Display',
    role: 'display',
    variable: '--font-playfair',
    fallback: 'Georgia, serif',
  },
  inter: {
    label: 'Inter',
    role: 'text',
    variable: '--font-inter',
    fallback: 'system-ui, sans-serif',
  },
  'source-sans': {
    label: 'Source Sans 3',
    role: 'text',
    variable: '--font-source-sans',
    fallback: 'system-ui, sans-serif',
  },
  lora: {
    label: 'Lora',
    role: 'text',
    variable: '--font-lora',
    fallback: 'Georgia, serif',
  },
} as const

export type FontKey = keyof typeof FONTS
export type DisplayFontKey = 'cormorant' | 'fraunces' | 'playfair'
export type TextFontKey = 'inter' | 'source-sans' | 'lora'

export const DISPLAY_FONTS: readonly DisplayFontKey[] = ['cormorant', 'fraunces', 'playfair']
export const TEXT_FONTS: readonly TextFontKey[] = ['inter', 'source-sans', 'lora']

/** Valor de `--font-display` / `--font-text` para una fuente de la lista. */
export function fontStack(key: FontKey): string {
  return `var(${FONTS[key].variable}), ${FONTS[key].fallback}`
}

export interface ThemePreset {
  label: string
  colors: ThemeColors
  fontDisplay: DisplayFontKey
  fontText: TextFontKey
}

export const PRESETS: Record<PresetKey, ThemePreset> = {
  clasico: {
    label: 'Clásico',
    colors: {
      wall: '#efe6d6',
      wallInk: '#2b2119',
      wallInkMuted: '#5c4a3a',
      wallAccent: '#9a6b2f',
      wallLink: '#7f5522',
      floor: '#7a5a3e',
      frame: '#5b4330',
      plaque: '#faf6ee',
      plaqueInk: '#2b2119',
      plaqueInkMuted: '#5c4a3a',
      plaqueAccent: '#7f5522',
      spot: '#fff4dc',
    },
    fontDisplay: 'cormorant',
    fontText: 'inter',
  },
  nocturno: {
    label: 'Nocturno',
    colors: {
      wall: '#1f3340',
      wallInk: '#efe7d8',
      wallInkMuted: '#c2c9cc',
      wallAccent: '#d1ad6d',
      wallLink: '#d1ad6d',
      floor: '#2a1f19',
      frame: '#b08d57',
      plaque: '#efe7d8',
      plaqueInk: '#1f2a30',
      plaqueInkMuted: '#4a5560',
      plaqueAccent: '#7a5a1f',
      spot: '#f3d9a0',
    },
    fontDisplay: 'fraunces',
    fontText: 'inter',
  },
  bordo: {
    label: 'Bordó',
    colors: {
      wall: '#5a1e2a',
      wallInk: '#f4e9dc',
      wallInkMuted: '#e0c9bf',
      wallAccent: '#e3c27f',
      wallLink: '#e3c27f',
      floor: '#2b1a14',
      frame: '#c2a066',
      plaque: '#f7efe2',
      plaqueInk: '#3a1520',
      plaqueInkMuted: '#6b3a44',
      plaqueAccent: '#8a2a3a',
      spot: '#ffe2b0',
    },
    fontDisplay: 'cormorant',
    fontText: 'inter',
  },
}

const HEX = /^#[0-9a-fA-F]{6}$/

/** `#rrggbb` (sin alfa, sin nombres CSS). */
export function isHexColor(value: unknown): value is string {
  return typeof value === 'string' && HEX.test(value)
}

function luminance(hex: string): number {
  if (!isHexColor(hex)) throw new Error(`Color inválido: ${hex}`)
  const channel = (i: number) => {
    const c = parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16) / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  }
  return 0.2126 * channel(0) + 0.7152 * channel(1) + 0.0722 * channel(2)
}

/** Contraste WCAG entre dos colores hex (simétrico, de 1 a 21). */
export function contrastRatio(hexA: string, hexB: string): number {
  const a = luminance(hexA)
  const b = luminance(hexB)
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)
}

/** `color-scheme` según la luminancia de la pared (scrollbars y controles nativos). */
export function colorSchemeFor(wall: string): 'light' | 'dark' {
  // 0,179 es donde el contraste contra blanco y contra negro se igualan.
  return luminance(wall) < 0.179 ? 'dark' : 'light'
}

export interface ContrastPairDef {
  id: string
  fg: ThemeToken
  bg: ThemeToken
  min: number
  /** `error` bloquea el guardado; `warning` solo avisa. */
  level: 'error' | 'warning'
  label: string
}

/** Pares que se validan, en el orden de la tabla de la spec. */
export const CONTRAST_PAIRS: readonly ContrastPairDef[] = [
  {
    id: 'wall-ink',
    fg: 'wallInk',
    bg: 'wall',
    min: 4.5,
    level: 'error',
    label: 'texto sobre pared',
  },
  {
    id: 'wall-ink-muted',
    fg: 'wallInkMuted',
    bg: 'wall',
    min: 4.5,
    level: 'error',
    label: 'texto secundario sobre pared',
  },
  {
    id: 'wall-link',
    fg: 'wallLink',
    bg: 'wall',
    min: 4.5,
    level: 'error',
    label: 'links sobre pared',
  },
  {
    id: 'wall-accent',
    fg: 'wallAccent',
    bg: 'wall',
    min: 3,
    level: 'error',
    label: 'acento de pared (títulos grandes) sobre pared',
  },
  {
    id: 'plaque-ink',
    fg: 'plaqueInk',
    bg: 'plaque',
    min: 4.5,
    level: 'error',
    label: 'texto de cartela sobre cartela',
  },
  {
    id: 'plaque-ink-muted',
    fg: 'plaqueInkMuted',
    bg: 'plaque',
    min: 4.5,
    level: 'error',
    label: 'texto secundario de cartela sobre cartela',
  },
  {
    id: 'plaque-accent',
    fg: 'plaqueAccent',
    bg: 'plaque',
    min: 4.5,
    level: 'error',
    label: 'links de cartela sobre cartela',
  },
  {
    id: 'frame-wall',
    fg: 'frame',
    bg: 'wall',
    min: 3,
    level: 'warning',
    label: 'marco sobre pared',
  },
]

export interface ContrastResult {
  id: string
  label: string
  fg: ThemeToken
  bg: ThemeToken
  ratio: number
  min: number
  level: 'error' | 'warning'
  pass: boolean
  message: string
}

export interface ContrastReport {
  /** Todos los pares, en orden (para el informe en vivo del admin). */
  pairs: ContrastResult[]
  /** Pares de error que no llegan al mínimo: no dejan guardar. */
  errors: ContrastResult[]
  /** Pares de aviso que no llegan al mínimo: dejan guardar. */
  warnings: ContrastResult[]
}

/** Español: coma decimal, hasta 2 decimales, truncado (4,499 nunca se muestra como "4,5"). */
export function formatRatio(ratio: number): string {
  return String(Math.floor(ratio * 100) / 100).replace('.', ',')
}

/** Evalúa todos los pares con colores ya resueltos y válidos. */
export function checkThemeContrast(colors: ThemeColors): ContrastReport {
  const pairs = CONTRAST_PAIRS.map((def): ContrastResult => {
    const ratio = contrastRatio(colors[def.fg], colors[def.bg])
    const pass = ratio >= def.min
    const message =
      def.level === 'warning'
        ? 'el marco se pierde contra la pared'
        : `${def.label} ${formatRatio(ratio)}:1 (mínimo ${formatRatio(def.min)}:1)`
    return { ...def, ratio, pass, message }
  })
  return {
    pairs,
    errors: pairs.filter((p) => !p.pass && p.level === 'error'),
    warnings: pairs.filter((p) => !p.pass && p.level === 'warning'),
  }
}

/** Lanza `THEME_CONTRAST` si algún par de error no llega al mínimo (decisión del dueño 1). */
export function assertThemeContrast(colors: ThemeColors): void {
  const { errors } = checkThemeContrast(colors)
  if (errors.length === 0) return
  throw new DomainError(
    'THEME_CONTRAST',
    `Contraste insuficiente: ${errors.map((e) => e.message).join('; ')}`,
    { pairs: errors.map((e) => ({ id: e.id, ratio: e.ratio, min: e.min })) },
  )
}

/** `wallInkMuted` → `--color-wall-ink-muted`. */
export function tokenToCssVar(token: ThemeToken): string {
  return `--color-${token.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}`
}

const isPresetKey = (v: unknown): v is PresetKey =>
  typeof v === 'string' && (PRESET_KEYS as readonly string[]).includes(v)
const isDisplayFont = (v: unknown): v is DisplayFontKey =>
  typeof v === 'string' && (DISPLAY_FONTS as readonly string[]).includes(v)
const isTextFont = (v: unknown): v is TextFontKey =>
  typeof v === 'string' && (TEXT_FONTS as readonly string[]).includes(v)

const asRecord = (v: unknown): Record<string, unknown> =>
  v !== null && typeof v === 'object' ? (v as Record<string, unknown>) : {}

/**
 * Variables CSS inline del tema personalizado. Solo claves conocidas con hex válido
 * y fuentes de la lista cerrada; cualquier otra cosa se descarta.
 */
export function themeToCssVars(input: {
  colors?: unknown
  fonts?: { display?: unknown; text?: unknown } | null
}): Record<string, string> {
  const vars: Record<string, string> = {}
  const colors = asRecord(input.colors)
  for (const token of THEME_TOKENS) {
    const value = colors[token]
    if (isHexColor(value)) vars[tokenToCssVar(token)] = value.toLowerCase()
  }
  if (isDisplayFont(input.fonts?.display)) vars['--font-display'] = fontStack(input.fonts.display)
  if (isTextFont(input.fonts?.text)) vars['--font-text'] = fontStack(input.fonts.text)
  return vars
}

export interface ResolvedTheme {
  preset: ThemeChoice
  /** Colores finales (siempre completos y válidos). */
  colors: ThemeColors
  fonts: { display: DisplayFontKey; text: TextFontKey }
  /** Variables inline: solo con `personalizado`; con un preset, `null` (lo pinta `themes.css`). */
  vars: Record<string, string> | null
  colorScheme: 'light' | 'dark'
  /** `themeColor` del viewport (barra del navegador en el celular). */
  themeColor: string
}

/** Del documento del global `theme` al tema final. Sin global o con datos rotos → Clásico. */
export function resolveTheme(doc: unknown): ResolvedTheme {
  const root = asRecord(doc)
  const choice: ThemeChoice =
    root.preset === 'personalizado'
      ? 'personalizado'
      : isPresetKey(root.preset)
        ? root.preset
        : 'clasico'

  const custom = asRecord(root.custom)
  const baseKey: PresetKey =
    choice === 'personalizado' && isPresetKey(custom.basePreset)
      ? custom.basePreset
      : choice === 'personalizado'
        ? 'clasico'
        : (choice as PresetKey)
  const base = PRESETS[baseKey]

  if (choice !== 'personalizado') {
    return {
      preset: choice,
      colors: base.colors,
      fonts: { display: base.fontDisplay, text: base.fontText },
      vars: null,
      colorScheme: colorSchemeFor(base.colors.wall),
      themeColor: base.colors.wall,
    }
  }

  const given = asRecord(custom.colors)
  const colors = { ...base.colors }
  for (const token of THEME_TOKENS) {
    const value = given[token]
    if (isHexColor(value)) colors[token] = value.toLowerCase()
  }
  const fonts = {
    display: isDisplayFont(custom.fontDisplay) ? custom.fontDisplay : base.fontDisplay,
    text: isTextFont(custom.fontText) ? custom.fontText : base.fontText,
  }
  return {
    preset: choice,
    colors,
    fonts,
    // Siempre las 14 variables: lo heredado del preset base también viaja inline.
    vars: themeToCssVars({ colors, fonts }),
    colorScheme: colorSchemeFor(colors.wall),
    themeColor: colors.wall,
  }
}
