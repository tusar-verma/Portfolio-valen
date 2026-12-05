/**
 * Etiquetas de caché de cada página pública (A-15, `docs/specs/public-shared.md`).
 * Módulo PURO: sin imports de Next ni de Payload. Cada función recibe lo que la consulta ya leyó
 * (ids) y devuelve la lista de etiquetas con la que la página llama a `cacheTag(...)`.
 *
 * Una página etiqueta lo que LEE, incluso lo que el visitante no ve: un estante de serie cuya
 * serie está en borrador igual etiqueta `series:{id}`, porque publicarla solo emite esa etiqueta.
 */

import { tag } from './cache-tags'

/** Límite de etiquetas por `cacheTag` de Next. */
export const MAX_TAGS = 128

/** Familias que se pueden colapsar a su etiqueta de lista. */
const FAMILIES: Array<{ prefix: string; list: string }> = [
  { prefix: 'work:', list: 'works' },
  { prefix: 'series:', list: 'series-list' },
  { prefix: 'media:', list: 'media' },
  { prefix: 'visual:', list: 'visual' },
  { prefix: 'area:', list: 'areas' },
]

/** Ids que una página dibujó: objetos visuales y medios. */
export interface RenderedAssets {
  visualIds?: ReadonlyArray<number>
  mediaIds?: ReadonlyArray<number>
}

/**
 * Deja las etiquetas únicas y, si pasan de `limit`, reemplaza familias enteras por su etiqueta de
 * lista (la más numerosa primero) hasta entrar. Nunca devuelve más de `limit` (AC-pub-03).
 */
export function compactTags(tags: ReadonlyArray<string>, limit = MAX_TAGS): string[] {
  let out = [...new Set(tags)]
  if (out.length <= limit) return out
  const countOf = (prefix: string) => out.filter((t) => t.startsWith(prefix)).length
  const families = [...FAMILIES].sort((a, b) => countOf(b.prefix) - countOf(a.prefix))
  for (const { prefix, list } of families) {
    if (out.length <= limit) break
    if (countOf(prefix) === 0) continue
    out = [...new Set([...out.filter((t) => !t.startsWith(prefix)), list])]
  }
  // Inalcanzable en la práctica (las etiquetas fijas son pocas); garantiza el tope igual.
  return out.slice(0, limit)
}

function uniqueIds(ids: ReadonlyArray<number> | undefined): number[] {
  return [...new Set(ids ?? [])]
}

function assetTags({ visualIds, mediaIds }: RenderedAssets): string[] {
  return [...uniqueIds(visualIds).map(tag.visual), ...uniqueIds(mediaIds).map(tag.media)]
}

/** `/`: la entrada. */
export function entrancePageTags(assets: RenderedAssets): string[] {
  return compactTags(['entrance', 'site', ...assetTags(assets)])
}

/** `/museo`: la sala principal (las puertas salen de las áreas y del depósito). */
export function hallPageTags(assets: RenderedAssets): string[] {
  return compactTags(['hall', 'areas', 'storage', 'site', ...assetTags(assets)])
}

export interface AreaPageInput extends RenderedAssets {
  areaId: number
  /** Series de los estantes del área (también las que el visitante no ve). */
  seriesIds?: ReadonlyArray<number>
  /** Obras de los estantes y de esas series (también las que el visitante no ve). */
  workIds?: ReadonlyArray<number>
}

/** `/area/[slug]`: `areas` por la búsqueda por slug. */
export function areaPageTags(input: AreaPageInput): string[] {
  return compactTags([
    tag.area(input.areaId),
    'areas',
    ...uniqueIds(input.seriesIds).map(tag.series),
    // R-17 / cross-área: una obra de otra área dentro de una serie no emite `area:{esta}`
    ...uniqueIds(input.workIds).map(tag.work),
    ...assetTags(input),
  ])
}

/** `/area/[slug]` que da 404: se invalida cuando aparece o se activa un área. */
export function areaNotFoundTags(): string[] {
  return ['areas']
}

export interface WorkPageInput {
  workId: number
  /** Área de la obra: su estado decide la visibilidad y `linkToArea`. */
  areaId: number | null
  seriesIds?: ReadonlyArray<number>
  mediaIds?: ReadonlyArray<number>
}

/** `/obra/[slug]`: `works` por la búsqueda por slug y `series-list` por R-17. */
export function workPageTags(input: WorkPageInput): string[] {
  return compactTags([
    tag.work(input.workId),
    'works',
    ...(input.areaId === null ? [] : [tag.area(input.areaId)]),
    ...uniqueIds(input.seriesIds).map(tag.series),
    'series-list',
    ...uniqueIds(input.mediaIds).map(tag.media),
  ])
}

/** `/obra/[slug]` que da 404: lo cambian obras, series (R-17) y áreas. */
export function workNotFoundTags(): string[] {
  return ['works', 'series-list', 'areas']
}

/** Flechas de `?serie=`: las vecinas pueden archivarse o cambiar de slug. `null` = serie inválida. */
export function seriesNavTags(seriesId: number | null): string[] {
  return [...(seriesId === null ? [] : [tag.series(seriesId)]), 'series-list', 'works']
}

export interface SeriesPageInput {
  seriesId: number
  mediaIds?: ReadonlyArray<number>
}

/** `/serie/[slug]`: `works` porque editar una obra no emite `series:{id}`. */
export function seriesPageTags(input: SeriesPageInput): string[] {
  return compactTags([
    tag.series(input.seriesId),
    'series-list',
    'works',
    ...uniqueIds(input.mediaIds).map(tag.media),
  ])
}

/** `/serie/[slug]` que da 404. */
export function seriesNotFoundTags(): string[] {
  return ['series-list']
}

/** `/deposito`. */
export function storagePageTags(mediaIds: ReadonlyArray<number> = []): string[] {
  return compactTags(['storage', 'works', ...uniqueIds(mediaIds).map(tag.media)])
}

/** `/deposito` deshabilitado (404): lo cambia el global. */
export function storageDisabledTags(): string[] {
  return ['storage']
}
