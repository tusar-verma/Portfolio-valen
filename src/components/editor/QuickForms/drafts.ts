/**
 * Borradores de los formularios rápidos (P4.T4, spec `content-flows.md` F-01, F-02, F-04; A-25,
 * decisiones 4, 5, 7): qué falta para poder confirmar (el motivo en texto visible) y la entrada de
 * cada acción. Puras: se prueban en `drafts.test.ts`.
 *
 * Los borradores viven en memoria en `ContentFlows`: con `CONFLICT` el formulario se cierra sin
 * perder lo escrito ni las fotos subidas (spec, "Conflictos").
 */

import type { UploadedMedia } from '@/lib/upload'
import type { ContentStatus } from '@/domain/types'
import type { NewWorkInput, SeriesWorkInput } from '@/server/content/input'

export type PhotoStatus = 'checking' | 'queued' | 'uploading' | 'processing' | 'done' | 'error'

/** Una foto elegida: su subida (`src/lib/upload.ts`) y, al terminar, su `media`. */
export interface PhotoItem {
  key: string
  name: string
  status: PhotoStatus
  loaded: number
  total: number
  /** Aviso de peso (25 MB foto / 3 MB animación): no bloquea. */
  warning?: string
  error?: string
  /** Para reintentar (no está si el archivo se rechazó por tipo o tamaño). */
  file?: File
  media?: UploadedMedia
}

export interface WorkDraft {
  title: string
  photos: PhotoItem[]
  /** Tal cual se tipeó (vacío = sin año). */
  year: string
  circa: boolean
  technique: string
  shortDescription: string
  /** Decisión 5: "Todavía no mostrar (borrador)". */
  draft: boolean
}

export const emptyWorkDraft = (): WorkDraft => ({
  title: '',
  photos: [],
  year: '',
  circa: false,
  technique: '',
  shortDescription: '',
  draft: false,
})

/** Una obra de la lista de una serie: una que ya existe o una nueva (decisión 7, R-08). */
export type SeriesEntry =
  | {
      key: string
      kind: 'existing'
      id: number
      title: string
      status: ContentStatus
      areaName?: string | null
    }
  | { key: string; kind: 'new'; title: string; areaId: number; photos: PhotoItem[] }

export interface SeriesDraft {
  title: string
  shortDescription: string
  works: SeriesEntry[]
}

export const emptySeriesDraft = (): SeriesDraft => ({ title: '', shortDescription: '', works: [] })

const PENDING: ReadonlySet<PhotoStatus> = new Set(['checking', 'queued', 'uploading', 'processing'])

/** Hay fotos subiendo (o esperando turno). */
export const isUploading = (photos: PhotoItem[]) => photos.some((p) => PENDING.has(p.status))

/** Los `media` ya subidos, en el orden elegido (la primera es la de la cartela y el estante). */
export const uploadedIds = (photos: PhotoItem[]) =>
  photos.flatMap((p) => (p.status === 'done' && p.media ? [p.media.id] : []))

/** D-18: proporción de la primera foto subida (para el ancho del estante nuevo). */
export function firstAspect(photos: PhotoItem[]): number | null {
  const first = photos.find((p) => p.status === 'done' && p.media)?.media
  return first && first.width > 0 && first.height > 0 ? first.width / first.height : null
}

export const MISSING_TITLE = 'Falta el título.'
export const MISSING_PHOTO = 'Falta al menos una foto.'
export const WAIT_UPLOADS = 'Esperá a que terminen de subir las fotos.'
export const BAD_YEAR = 'El año tiene que ser un número entero entre 0 y 9999.'
export const MISSING_WORKS = 'Falta al menos una obra.'

/** El año tipeado: `null` vacío, `undefined` inválido. */
export function parseYear(raw: string): number | null | undefined {
  const t = raw.trim()
  if (t === '') return null
  if (!/^\d{1,4}$/.test(t)) return undefined
  return Number(t)
}

/** AC-flow-28 / A-25: por qué no se puede crear todavía (vacío = se puede). */
export function workBlockers(d: WorkDraft): string[] {
  const out: string[] = []
  if (d.title.trim() === '') out.push(MISSING_TITLE)
  if (uploadedIds(d.photos).length === 0) out.push(MISSING_PHOTO)
  if (isUploading(d.photos)) out.push(WAIT_UPLOADS)
  if (parseYear(d.year) === undefined) out.push(BAD_YEAR)
  return out
}

/** La entrada `work` de `createWorkAt` (sin los campos vacíos). */
export function toNewWork(d: WorkDraft): NewWorkInput {
  const year = parseYear(d.year) ?? null
  const technique = d.technique.trim()
  const short = d.shortDescription.trim()
  return {
    title: d.title.trim(),
    images: uploadedIds(d.photos),
    ...(year !== null || d.circa ? { date: { year, circa: d.circa } } : {}),
    ...(technique ? { technique } : {}),
    ...(short ? { shortDescription: short } : {}),
    ...(d.draft ? { draft: true } : {}),
  }
}

/** Nombre de una obra de la lista (las nuevas sin título: "Obra nueva"). */
export const entryTitle = (e: SeriesEntry) =>
  e.kind === 'existing' ? e.title : e.title.trim() || 'Obra nueva'

/** AC-flow-29 / AC-flow-30: lo que falta en la lista de obras (las nuevas: título y foto). */
export function worksBlockers(works: SeriesEntry[], requireOne: boolean): string[] {
  const out: string[] = []
  if (requireOne && works.length === 0) out.push(MISSING_WORKS)
  const fresh = works.filter((w) => w.kind === 'new')
  if (fresh.some((w) => w.title.trim() === '')) out.push('Falta el título de una obra nueva.')
  if (fresh.some((w) => uploadedIds(w.photos).length === 0))
    out.push('Falta al menos una foto en una obra nueva.')
  if (fresh.some((w) => isUploading(w.photos))) out.push(WAIT_UPLOADS)
  return out
}

export function seriesBlockers(d: SeriesDraft): string[] {
  return [...(d.title.trim() === '' ? [MISSING_TITLE] : []), ...worksBlockers(d.works, true)]
}

/** `works` de `createSeriesAt` / `updateSeriesWorks`, en el orden de la lista (R-07). */
export function toSeriesWorks(works: SeriesEntry[]): SeriesWorkInput[] {
  return works.map((w) =>
    w.kind === 'existing'
      ? { id: w.id }
      : { new: { title: w.title.trim(), images: uploadedIds(w.photos), areaId: w.areaId } },
  )
}

/** Todas las fotos de una lista de obras nuevas (para borrar al cancelar). */
export const entryPhotos = (works: SeriesEntry[]) =>
  works.flatMap((w) => (w.kind === 'new' ? w.photos : []))

let seq = 0
/** Clave local (filas y fotos): estable mientras vive el formulario. */
export function newKey(prefix: string): string {
  seq += 1
  return `${prefix}-${seq}`
}

/**
 * Lo que devuelve confirmar un formulario: `closed` = el editor ya lo cerró (conflicto: la sala se
 * recargó y lo escrito quedó guardado en memoria; o el estante ya existía y se seleccionó).
 */
export type SubmitOutcome =
  { ok: true; id?: number } | { ok: false; message: string; closed: boolean }
