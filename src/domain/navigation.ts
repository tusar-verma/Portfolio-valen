/** Anterior/siguiente dentro de una serie (D-12). Función pura. */

import { visibleWorksOfSeries } from './series'
import type { Id, SeriesRef, WorkRef } from './types'
import { isSeriesVisible } from './visibility'

export interface Neighbors {
  prev: Id | null
  next: Id | null
}

const NONE: Neighbors = { prev: null, next: null }

/** D-12: anterior/siguiente dentro de la serie, sin dar la vuelta. Fuera de la lista = sin flechas. */
export function seriesNeighbors(input: { seriesWorks: Id[]; current: Id }): Neighbors {
  const { seriesWorks, current } = input
  const index = seriesWorks.indexOf(current)
  if (index === -1) return NONE
  return { prev: seriesWorks[index - 1] ?? null, next: seriesWorks[index + 1] ?? null }
}

/** D-12: sin serie (o serie no visible) no hay flechas; salta obras no visibles. */
export function neighborsFromSeries(
  series: SeriesRef | null,
  works: WorkRef[],
  current: Id,
): Neighbors {
  if (!series || !isSeriesVisible(series)) return NONE
  return seriesNeighbors({ seriesWorks: visibleWorksOfSeries(series, works), current })
}
