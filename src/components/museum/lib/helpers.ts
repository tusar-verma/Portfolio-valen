/** Funciones puras de los componentes del museo: srcset, estados, URLs, escala/offset, proporción. */

import type { MediaView, VisualStateView, VisualView } from '@/server/queries/shared'

/** Ancho máximo de `detail` (A-22'): por encima, el original no entra nunca en un `srcset`. */
export const DETAIL_WIDTH = 1600

const SIZE_ORDER = ['thumb', 'shelf', 'detail'] as const
export type ArtSizeName = (typeof SIZE_ORDER)[number]

/**
 * Tamaños de Payload existentes hasta `maxSize` (por defecto `detail`), de menor a mayor ancho.
 * Nunca incluye el original. La sala usa `maxSize: 'shelf'` (nunca `detail`, page-area).
 */
export function sizeEntries(
  media: MediaView,
  maxSize: ArtSizeName = 'detail',
): Array<{ url: string; width: number }> {
  const out: Array<{ url: string; width: number }> = []
  for (const name of SIZE_ORDER.slice(0, SIZE_ORDER.indexOf(maxSize) + 1)) {
    const s = media.sizes[name]
    if (s?.url && s.width) out.push({ url: s.url, width: s.width })
  }
  return out.sort((a, b) => a.width - b.width)
}

/**
 * AC-pub-05: `srcset` con los tamaños (`thumb` 400w, `shelf` 800w, `detail` 1600w). Sin tamaños, el
 * original solo vale si mide ≤ 1600 px; si no, `null` (no se baja un archivo de 28 MB).
 */
export function artSources(
  media: MediaView,
  maxSize: ArtSizeName = 'detail',
): { src: string; srcSet: string | null } | null {
  const entries = sizeEntries(media, maxSize)
  if (entries.length > 0) {
    const preferred =
      (maxSize !== 'thumb' ? media.sizes.shelf?.url : undefined) ?? entries[entries.length - 1].url
    return { src: preferred, srcSet: entries.map((e) => `${e.url} ${e.width}w`).join(', ') }
  }
  if (media.url && (media.width ?? Number.POSITIVE_INFINITY) <= DETAIL_WIDTH) {
    return { src: media.url, srcSet: null }
  }
  return null
}

/** Texto alternativo (A-25): el del medio; si falta, el de reemplazo (título de la obra). */
export function altFor(media: MediaView, fallback: string): string {
  return media.alt?.trim() || fallback
}

/** URL para usar como `background-image`: el tamaño más grande que existe (nunca el original pesado). */
export function backgroundUrl(media: MediaView): string | null {
  const entries = sizeEntries(media)
  if (entries.length > 0) return entries[entries.length - 1].url
  const fits = (media.width ?? Number.POSITIVE_INFINITY) <= DETAIL_WIDTH
  return media.url && fits ? media.url : null
}

/** `url("…")` seguro para CSS: sin comillas, barras ni saltos de línea que rompan la cadena. */
export function cssUrl(url: string): string {
  const safe = url.replace(/[\\"\n\r\f]/g, (c) => '\\' + c.charCodeAt(0).toString(16) + ' ')
  return `url("${safe}")`
}

/** V-04: el estado pedido; si no existe, `idle`; si tampoco, el primero. `null` si no hay estados. */
export function pickState(visual: VisualView, wanted = 'idle'): VisualStateView | null {
  const byName = (name: string) => visual.states.find((s) => s.name === name)
  return byName(wanted) ?? byName('idle') ?? visual.states[0] ?? null
}

/** Convierte `scene.aspect` (`'16/9'`) en número; cualquier cosa rara cae a 16/9. */
export function parseAspect(aspect: string | null | undefined): number {
  const m = /^(\d+(?:\.\d+)?)\s*\/\s*(\d+(?:\.\d+)?)$/.exec(aspect ?? '')
  const ratio = m ? Number(m[1]) / Number(m[2]) : NaN
  return Number.isFinite(ratio) && ratio > 0 ? ratio : 16 / 9
}

/**
 * `sizes` de una imagen de escena según el ancho que ocupa (A-30: `width` en % del lienzo).
 * Escritorio: el lienzo mide el ancho de la ventana → `width` vw.
 * Celular (< 768 px): el lienzo mide el alto de la pantalla y su ancho sale de la proporción
 * (D-02'), así que el objeto mide `width% × aspect × 100vh`.
 * Sin esto el navegador elige el tamaño más chico y un fondo a todo el ancho se ve borroso.
 */
export function sceneImageSizes(widthPercent: number, aspect: string | null | undefined): string {
  const w = Math.min(Math.max(widthPercent, 1), 100)
  const mobileVh = Math.ceil(w * parseAspect(aspect))
  return `(max-width: 767px) ${mobileVh}vh, ${Math.ceil(w)}vw`
}

/**
 * A-11 / V-07: corrimiento `offsetX/Y` (% de la propia obra) de un item de estante. La escala ya no
 * va en el `transform`: desde D-18 es el tamaño propio de la obra (alto real en filas, `workRows`),
 * así ocupa su lugar en la fila y el desborde del estante se puede medir.
 */
export function itemTransform(item: { offsetX: number; offsetY: number }): string {
  return `translate(${item.offsetX}%, ${item.offsetY}%)`
}

/** D-14: link a una obra; desde una serie lleva `?serie=` (flechas anterior/siguiente). */
export function workHref(workSlug: string, seriesSlug?: string | null): string {
  const base = `/obra/${encodeURIComponent(workSlug)}`
  return seriesSlug ? `${base}?serie=${encodeURIComponent(seriesSlug)}` : base
}

/** D-14: link a una serie; desde una sala lleva `?desde=` (a dónde vuelve "← volver"). */
export function seriesHref(seriesSlug: string, areaSlug?: string | null): string {
  const base = `/serie/${encodeURIComponent(seriesSlug)}`
  return areaSlug ? `${base}?desde=${encodeURIComponent(areaSlug)}` : base
}

/** Texto plano de una cadena de clases (omite falsos). */
export function cx(...names: Array<string | false | null | undefined>): string {
  return names.filter(Boolean).join(' ')
}

const MONTHS = [
  'enero',
  'febrero',
  'marzo',
  'abril',
  'mayo',
  'junio',
  'julio',
  'agosto',
  'septiembre',
  'octubre',
  'noviembre',
  'diciembre',
]

/** Fecha de la cartela: "c. 2023" (circa), "marzo de 2024" (con mes) o "2025". Sin año → `null`. */
export function formatWorkDate(date: {
  year: number | null
  month?: number | null
  circa?: boolean
}): string | null {
  if (!date.year) return null
  const month = date.month && date.month >= 1 && date.month <= 12 ? MONTHS[date.month - 1] : null
  const base = month ? `${month} de ${date.year}` : String(date.year)
  return date.circa ? `c. ${base}` : base
}

/** Imagen para la pantalla completa: `detail`; si no hay, `shelf`; si no, el original solo si es liviano. */
export function detailSource(media: MediaView): string | null {
  const url = media.sizes.detail?.url ?? media.sizes.shelf?.url
  if (url) return url
  return media.url && (media.width ?? Number.POSITIVE_INFINITY) <= DETAIL_WIDTH ? media.url : null
}
