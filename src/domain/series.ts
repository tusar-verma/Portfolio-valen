/** Reglas de series: obras visibles (R-12, R-17), `reconcileItems` (A-11), `applyMaxVisible` (D-14) y publicar exige ≥1 obra. */

import { DomainError } from './errors'
import type { Id, SeriesRef, ShelfItem, WorkRef } from './types'

/**
 * Obras visibles de una serie, en el orden de la serie (R-07).
 * R-12: borrador/archivadas se ocultan pero siguen en `series.works` (membresía intacta).
 * R-17: el área de la obra no cuenta; las obras de áreas deshabilitadas siguen visibles.
 * Los ids que no aparecen en `works` se omiten.
 */
export function visibleWorksOfSeries(series: SeriesRef, works: WorkRef[]): Id[] {
  const byId = new Map(works.map((w) => [w.id, w]))
  return series.works.filter((id) => byId.get(id)?.status === 'published')
}

/**
 * A-11: un item por obra de `workIds` (las de la serie o la propia del estante), en ese orden.
 * Conserva escala/offset existentes; las nuevas entran con escala 1 y offset 0; descarta items
 * de obras que ya no están. No decide visibilidad: eso es `visibleWorksOfSeries`.
 */
export function reconcileItems(workIds: Id[], items: ShelfItem[]): ShelfItem[] {
  const byWork = new Map(items.map((i) => [i.work, i]))
  return workIds.map((work) => byWork.get(work) ?? { work, scale: 1, offsetX: 0, offsetY: 0 })
}

export interface MaxVisibleResult {
  shown: ShelfItem[]
  total: number
  hasMore: boolean
}

/**
 * D-14: muestra las primeras N de `items`. null/undefined/0/negativo = sin límite;
 * un N fraccionario se redondea hacia abajo.
 */
export function applyMaxVisible(items: ShelfItem[], maxVisible?: number | null): MaxVisibleResult {
  const total = items.length
  const limit = maxVisible != null && maxVisible >= 1 ? Math.floor(maxVisible) : total
  return { shown: items.slice(0, limit), total, hasMore: total > limit }
}

/** AC-dom-15: una serie sin obras no se publica. */
export function assertCanPublishSeries(series: { works: Id[] }): void {
  if (series.works.length === 0) {
    throw new DomainError(
      'SERIES_PUBLISH_EMPTY',
      'No se puede publicar una serie sin obras. Agregá al menos una obra.',
    )
  }
}
