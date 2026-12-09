/**
 * Vista previa de la escala de una obra mientras se mueve el control (spec `edit-mode.md`,
 * ItemAdjuster: "la vista previa es en vivo y la entrada de historial va al soltar"). Pura: aplica
 * una escala candidata sobre el layout presente SIN tocar el historial; `AreaEditor` proyecta ese
 * layout. Al soltar, la escala entra con `ADJUST_ITEM` (un solo paso).
 */

import { clampScale } from '@/domain/work-size'
import type { EditShelf } from '@/server/queries/project-shelf'

export interface ScalePreview {
  shelf: number
  work: number
  scale: number
}

/** El layout con la escala candidata aplicada (o el mismo si no hay vista previa). */
export function withScalePreview(layout: EditShelf[], preview: ScalePreview | null): EditShelf[] {
  if (!preview) return layout
  const scale = clampScale(preview.scale)
  return layout.map((s) => {
    if (s.id !== preview.shelf) return s
    const has = s.items.some((i) => i.work === preview.work)
    const items = has
      ? s.items.map((i) => (i.work === preview.work ? { ...i, scale } : i))
      : [...s.items, { work: preview.work, scale, offsetX: 0, offsetY: 0 }]
    return { ...s, items }
  })
}

/** Alto en filas para mostrar ("3,25 filas"), en castellano. */
export function rowsLabel(rows: number): string {
  const n = Number(rows.toFixed(2))
  return `${n.toLocaleString('es-AR', { maximumFractionDigits: 2 })} ${n === 1 ? 'fila' : 'filas'}`
}
