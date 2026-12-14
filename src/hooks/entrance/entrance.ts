/**
 * `entrance.layoutVersion` (A-44', spec `entrance-editor.md`, "El admin también mueve la versión"):
 * un cambio de la escena, los escondites o el interruptor del bichito que NO viene de
 * `saveEntranceScene` (que ya subió la versión con su compare-and-swap) la sube en uno. Así el
 * editor abierto da conflicto en vez de pisar lo que se cambió en el admin.
 */

import type { GlobalBeforeChangeHook } from 'payload'

/** Lo pone `saveEntranceScene` en `context`. */
export const ENTRANCE_SAVE = 'entranceSave'

const WATCHED = ['scene', 'mascotSpots', 'mascotEnabled'] as const

/** Solo lo que importa: los arrays de Payload traen `id`s que cambian al reescribirse. */
function normalize(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(normalize)
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {}
    for (const [k, v] of Object.entries(value as Record<string, unknown>).sort(([a], [b]) =>
      a.localeCompare(b),
    )) {
      if (k === 'id' || v === undefined) continue
      // una relación poblada cuenta por su id
      out[k] =
        k === 'visual' && v && typeof v === 'object' && 'id' in v
          ? (v as { id: unknown }).id
          : normalize(v)
    }
    return out
  }
  return value ?? null
}

export const sameEntranceValue = (a: unknown, b: unknown) =>
  JSON.stringify(normalize(a)) === JSON.stringify(normalize(b))

export const bumpEntranceVersion: GlobalBeforeChangeHook = ({ data, originalDoc, req }) => {
  if (req.context?.[ENTRANCE_SAVE]) return data
  const changed = WATCHED.some(
    (key) => key in data && !sameEntranceValue(data[key], originalDoc?.[key]),
  )
  if (!changed) return { ...data, layoutVersion: Number(originalDoc?.layoutVersion ?? 0) }
  const layoutVersion = Number(originalDoc?.layoutVersion ?? 0) + 1
  console.info(`[entrance] version-bump version=${layoutVersion}`)
  return { ...data, layoutVersion }
}
