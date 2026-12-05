/** Puente entre el estado del formulario de Payload y el dominio del tema (sin React). */

import {
  PRESETS,
  THEME_TOKENS,
  resolveTheme,
  type ResolvedTheme,
  type ThemeToken,
} from '@/domain/theme'

/** Lo mínimo que se usa de `FormState`: cada campo tiene un `value`. */
export type FormFieldsLike = Record<string, { value?: unknown } | undefined>

const COLORS_PATH = 'custom.colors'

export const colorPath = (token: ThemeToken) => `${COLORS_PATH}.${token}`

/** Arma el documento `theme` (la forma que entiende `resolveTheme`) desde el formulario. */
export function themeDocFromFields(fields: FormFieldsLike) {
  const colors: Record<string, unknown> = {}
  for (const token of THEME_TOKENS) colors[token] = fields[colorPath(token)]?.value
  return {
    preset: fields['preset']?.value,
    custom: {
      basePreset: fields['custom.basePreset']?.value,
      colors,
      fontDisplay: fields['custom.fontDisplay']?.value,
      fontText: fields['custom.fontText']?.value,
    },
  }
}

/** El tema tal como quedaría con lo que hay en el formulario ahora mismo. */
export function resolveFromFields(fields: FormFieldsLike): ResolvedTheme {
  return resolveTheme(themeDocFromFields({ ...fields, preset: { value: 'personalizado' } }))
}

/** Color del preset base para un token (lo que hereda un campo vacío). */
export function inheritedColor(fields: FormFieldsLike, token: ThemeToken): string {
  const base = fields['custom.basePreset']?.value
  const key = base === 'nocturno' || base === 'bordo' ? base : 'clasico'
  return PRESETS[key].colors[token]
}

/** ¿Algún color de `custom.colors` tiene valor cargado? */
export function hasCustomColors(fields: FormFieldsLike): boolean {
  return THEME_TOKENS.some((t) => {
    const v = fields[colorPath(t)]?.value
    return typeof v === 'string' && v !== ''
  })
}
