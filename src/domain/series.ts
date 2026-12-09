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
 * A-11 / D-14 (AC-dom-13, cambiado 2026-12-08): un item por obra de `workIds` (las de la serie o la
 * propia del estante). Primero las que ya tenían item, **en el orden de `items`** (el orden del
 * estante, que elige la artista); después las que no tenían, en el orden de `workIds` (el de la
 * serie), con escala 1 y offset 0. Conserva escala/offset, descarta los items de obras que ya no
 * están y, si un item aparece dos veces, se queda con el primero. No decide visibilidad: eso es
 * `visibleWorksOfSeries`.
 */
export function reconcileItems(workIds: Id[], items: ShelfItem[]): ShelfItem[] {
  const members = new Set(workIds)
  const kept: ShelfItem[] = []
  const seen = new Set<Id>()
  for (const item of items) {
    if (!members.has(item.work) || seen.has(item.work)) continue
    seen.add(item.work)
    kept.push(item)
  }
  const added = workIds
    .filter((work) => !seen.has(work))
    .map((work) => ({ work, scale: 1, offsetX: 0, offsetY: 0 }))
  return [...kept, ...added]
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
