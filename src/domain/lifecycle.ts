/**
 * Ciclo de vida de obras y áreas: publicar, archivar, restaurar, cambio de área, borrados definitivos (R-11..R-15, A-14).
 * Cada `plan*` devuelve qué hay que hacer; no toca la base.
 */

import { DomainError } from './errors'
import type { AreaStatus, ContentStatus, Id, SeriesRef, WorkImage, WorkRef } from './types'
import { orphanedMedia } from './usage'

/** F-10: un área nace deshabilitada. */
export const DEFAULT_AREA_STATUS: AreaStatus = 'disabled'
export const DEFAULT_CONTENT_STATUS: ContentStatus = 'draft'

/** Publicar una obra exige al menos una imagen. */
export function assertCanPublishWork(input: { images: WorkImage[] }): void {
  if (input.images.length === 0) {
    throw new DomainError('WORK_PUBLISH_NO_IMAGES', 'No se puede publicar una obra sin imágenes.')
  }
}

/** R-11/R-12: todas las transiciones valen; archivar borra el estante propio, restaurar no crea uno. */
export function planWorkStatusChange(input: {
  from: ContentStatus
  to: ContentStatus
  images: WorkImage[]
}): { deleteOwnShelf: boolean } {
  if (input.from === input.to) return { deleteOwnShelf: false }
  if (input.to === 'published') assertCanPublishWork({ images: input.images })
  // R-12
  return { deleteOwnShelf: input.to === 'archived' }
}

/** A-14: si la obra cambia de área, su estante propio se borra. */
export function planAreaChange(input: { previousArea: Id; nextArea: Id; hasOwnShelf: boolean }): {
  deleteOwnShelf: boolean
} {
  // A-14
  return { deleteOwnShelf: input.previousArea !== input.nextArea && input.hasOwnShelf }
}

/** R-13: borrado definitivo de una obra: la saca de las series y borra solo medios huérfanos. */
export function planHardDeleteWork(input: {
  workId: Id
  seriesContaining: SeriesRef[]
  workMedia: Id[]
  mediaUsedElsewhere: Id[]
}): { seriesToUpdate: { id: Id; works: Id[] }[]; mediaToDelete: Id[] } {
  // R-13
  return {
    seriesToUpdate: input.seriesContaining.map((s) => ({
      id: s.id,
      works: s.works.filter((w) => w !== input.workId),
    })),
    mediaToDelete: orphanedMedia({
      candidates: input.workMedia,
      usedElsewhere: input.mediaUsedElsewhere,
    }),
  }
}

/** R-13: hay que tipear el título exacto para confirmar. */
export function assertTitleConfirmation(title: string, typed: string): void {
  if (typed.trim() !== title.trim()) {
    // R-13
    throw new DomainError('R-13_VIOLATION', 'El título escrito no coincide con el de la obra.', {
      title,
    })
  }
}

/** R-15: un área con obras (de cualquier estado) no se borra; sus estantes sí. */
export function planHardDeleteArea(input: { areaId: Id; worksInArea: Id[]; shelvesInArea: Id[] }): {
  shelvesToDelete: Id[]
} {
  if (input.worksInArea.length > 0) {
    // R-15
    throw new DomainError(
      'R-15_VIOLATION',
      'No se puede borrar el área: todavía tiene obras. Movelas o borralas primero.',
      { areaId: input.areaId, workIds: input.worksInArea },
    )
  }
  return { shelvesToDelete: input.shelvesInArea }
}

/** R-11: obras publicadas sin estante propio ("sin ubicar"). */
export function unplacedWorks(input: { works: WorkRef[]; shelvedWorkIds: Id[] }): Id[] {
  // R-11
  const shelved = new Set(input.shelvedWorkIds)
  return input.works.filter((w) => w.status === 'published' && !shelved.has(w.id)).map((w) => w.id)
}
