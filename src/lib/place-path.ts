/**
 * Entradas "desde fuera de la sala" para ubicar o restaurar una obra (spec `content-flows.md`,
 * "Entradas desde fuera de la sala"; AC-flow-33…36).
 *
 * Puro: sin Next ni Payload. Lo usan la ruta `GET /editar/ubicar`, los botones del admin y la
 * barra de la página de la obra.
 *
 * Contrato con el editor de la sala (P4.T4): la ruta redirige a
 * `/area/{slug}?ubicar=obra:{id}[&restaurar=1]`.
 */

import { DEFAULT_RETURN_PATH, safeReturnPath } from './edit-path'

/** Estado de una obra (`works.status`). */
export type WorkStatus = 'draft' | 'published' | 'archived'

/** Id de obra válido: entero positivo en decimal (nada de `1e3`, `0x10`, `-1`, `1.5`). */
export function parseWorkId(value: string | null | undefined): number | null {
  if (typeof value !== 'string' || !/^[1-9]\d{0,9}$/.test(value)) return null
  return Number(value)
}

/** Link a la ruta de entrada (`/editar/ubicar`). `restore`: la obra está archivada. */
export function placeEnterHref(workId: number, restore: boolean): string {
  return `/editar/ubicar?obra=${workId}${restore ? '&restaurar=1' : ''}`
}

/** Login del admin que vuelve a `/editar/ubicar` con los mismos parámetros (sin sesión, A-50). */
export function placeLoginHref(workId: number, restore: boolean): string {
  return `/admin/login?redirect=${encodeURIComponent(placeEnterHref(workId, restore))}`
}

/**
 * Adónde aterriza la editora: la sala del área de la obra con la señal que lee el editor.
 * Pasa por `safeReturnPath`: un slug raro nunca arma una redirección abierta.
 */
export function placeLandingHref(areaSlug: string, workId: number, restore: boolean): string {
  const path = `/area/${encodeURIComponent(areaSlug)}?ubicar=obra:${workId}${restore ? '&restaurar=1' : ''}`
  return safeReturnPath(path)
}

/**
 * Qué hacer con una obra leída para `/editar/ubicar`: la sala donde aterrizar, o `/museo` si no se
 * puede (obra sin área o sin slug). El área cerrada igual se abre: la editora la ve (R-16).
 *
 * `restore` se decide por el estado real: una obra archivada siempre entra restaurando, y una que
 * no lo está nunca (el servidor rechazaría `restoreWork`).
 */
export function placeDestination(target: {
  id: number
  status: WorkStatus
  area: { slug: string } | null
}): string {
  if (!target.area || target.area.slug === '') return DEFAULT_RETURN_PATH
  return placeLandingHref(target.area.slug, target.id, target.status === 'archived')
}

export interface PlaceAction {
  label: string
  href: string
}

/**
 * Botones de la ficha de una obra guardada: ubicar/restaurar en su sala y "Ver en el museo"
 * (admin, AC-flow-33; la ficha no sabe si hay estante, no pasa `hasShelf`) y los de la barra de su
 * página en modo edición (AC-flow-35: con estante propio dice "Ver en su sala"). "Ver en el museo"
 * lo agrega quien lo necesita (depende del slug, no de esto).
 */
export function placeActions(work: {
  id: number
  status: WorkStatus
  hasShelf?: boolean
}): PlaceAction[] {
  const archived = work.status === 'archived'
  const href = placeEnterHref(work.id, archived)
  if (archived) return [{ label: 'Restaurar y ubicar', href }]
  return [{ label: work.hasShelf ? 'Ver en su sala' : 'Ubicar en su sala', href }]
}

/** Link "Restaurar" del depósito en modo edición (AC-flow-33…36): siempre `restaurar=1`. */
export function restoreHref(workId: number): string {
  return placeEnterHref(workId, true)
}

/**
 * Link "Archivar…" de la barra de la página de la obra en modo edición (F-07, AC-flow-35): la sala
 * del área de la obra con la señal `?archivar=obra:{id}`, que abre el `ArchiveDialog` con su estante
 * elegido (P4.T4). Draft Mode ya está activo (la barra solo existe en modo edición), así que va
 * directo a la sala, sin pasar por `/editar/…`. `null` sin slug.
 */
export function archiveHref(areaSlug: string, workId: number): string | null {
  if (areaSlug === '') return null
  return safeReturnPath(`/area/${encodeURIComponent(areaSlug)}?archivar=obra:${workId}`)
}

/**
 * "Ver en el museo" de una obra (admin, AC-flow-33): `/obra/{slug}` solo si está publicada. La
 * página de la obra es pública y cacheada: una obra en borrador o archivada da 404 también con
 * Draft Mode (R-16), así que el link no se ofrece. `null` si no corresponde.
 */
export function workMuseumHref(work: { slug: string; status: WorkStatus }): string | null {
  if (work.status !== 'published' || work.slug === '') return null
  return `/obra/${encodeURIComponent(work.slug)}`
}
