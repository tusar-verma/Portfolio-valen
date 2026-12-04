import type { AreaRef, Id, SeriesRef, WorkRef } from './types'

/*
 * Qué ve un visitante sin sesión (R-16, R-17). La capa de acceso de Payload arma el equivalente
 * como Where: status = published AND (area.status = active OR id IN worksInPublishedSeries(...)).
 */

/** R-16: un área solo se ve si está activa. */
export function isAreaVisible(area: AreaRef): boolean {
  return area.status === 'active'
}

/** R-16: una serie solo se ve si está publicada. */
export function isSeriesVisible(series: Pick<SeriesRef, 'status'>): boolean {
  return series.status === 'published'
}

/** IDs únicos (en orden de aparición) de las obras de series publicadas. */
export function worksInPublishedSeries(series: SeriesRef[]): Id[] {
  const ids = new Set<Id>()
  for (const s of series) {
    if (!isSeriesVisible(s)) continue
    for (const id of s.works) ids.add(id)
  }
  return [...ids]
}

export interface WorkVisibilityInput {
  work: WorkRef
  area: AreaRef
  /** Series (de cualquier estado) que contienen la obra. */
  seriesOfWork: SeriesRef[]
}

export interface WorkVisibility {
  visible: boolean
  /** Si se puede enlazar a la sala del área (R-17: sin link cuando entra por una serie). */
  linkToArea: boolean
}

export function isWorkVisible({ work, area, seriesOfWork }: WorkVisibilityInput): WorkVisibility {
  // R-16: borrador y archivada nunca se ven
  if (work.status !== 'published') return { visible: false, linkToArea: false }
  if (isAreaVisible(area)) return { visible: true, linkToArea: true }
  // R-17: área no activa, pero visible si está en una serie publicada
  const viaSeries = seriesOfWork.some((s) => isSeriesVisible(s) && s.works.includes(work.id))
  return { visible: viaSeries, linkToArea: false }
}
