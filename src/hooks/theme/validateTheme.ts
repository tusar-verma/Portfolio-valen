/** Hook `beforeChange` del global `theme`: contraste mínimo del tema personalizado (spec `theme.md`). */

import type { GlobalBeforeChangeHook } from 'payload'

import { assertThemeContrast, checkThemeContrast, resolveTheme } from '@/domain/theme'
import { withDomainErrors } from '../toPayloadError'

type Doc = Record<string, unknown>
const rec = (v: unknown): Doc => (v !== null && typeof v === 'object' ? (v as Doc) : {})

/**
 * Lo que quedaría guardado: en una actualización parcial por API, lo que no viene sale del documento
 * actual. Desde el admin siempre viene el formulario completo.
 */
export function mergeThemeDoc(data: unknown, originalDoc: unknown): Doc {
  const incoming = rec(data)
  const current = rec(originalDoc)
  const incomingCustom = rec(incoming.custom)
  const currentCustom = rec(current.custom)
  return {
    preset: incoming.preset ?? current.preset,
    custom: {
      ...currentCustom,
      ...incomingCustom,
      colors: { ...rec(currentCustom.colors), ...rec(incomingCustom.colors) },
    },
  }
}

export const validateTheme: GlobalBeforeChangeHook = ({ data, originalDoc }) =>
  withDomainErrors(() => {
    const theme = resolveTheme(mergeThemeDoc(data, originalDoc))
    // Los presets están probados por test: solo se valida el personalizado.
    if (theme.preset !== 'personalizado') return data
    assertThemeContrast(theme.colors)
    // R: `frame / wall` < 3:1 no bloquea; se ve en el informe del admin y queda en el log.
    const { warnings } = checkThemeContrast(theme.colors)
    if (warnings.length > 0) {
      console.warn(`[theme] warnings=${warnings.map((w) => w.id).join(',')}`)
    }
    return data
  })
