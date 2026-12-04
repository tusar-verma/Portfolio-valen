/** Dónde se usa un objeto visual o un medio, y qué medios quedan huérfanos (R-13, R-18). Pura: las consultas viven en `src/server/queries/usages.ts`. */

import { DomainError } from './errors'
import type { Id } from './types'

/** Un lugar donde se usa un objeto visual o un medio. */
export interface Usage {
  kind: 'area' | 'shelf' | 'work' | 'series' | 'visual-object' | 'global'
  id?: Id
  label: string
  field: string
}

function describe(usages: Usage[]): string {
  return usages.map((u) => `${u.label} (${u.field})`).join(', ')
}

/** R-18: un objeto visual en uso no se borra ni se archiva. */
export function assertVisualObjectRemovable(visualObjectId: Id, usages: Usage[]): void {
  if (usages.length === 0) return
  // R-18
  throw new DomainError(
    'R-18_VIOLATION',
    `No se puede borrar ni archivar: el objeto visual está en uso en ${describe(usages)}.`,
    { visualObjectId, usages },
  )
}

/** Un medio usado por una obra u objeto visual no se borra. */
export function assertMediaRemovable(mediaId: Id, usages: Usage[]): void {
  if (usages.length === 0) return
  throw new DomainError(
    'MEDIA_IN_USE',
    `No se puede borrar el medio: está en uso en ${describe(usages)}.`,
    { mediaId, usages },
  )
}

/** R-13: medios candidatos que nadie más usa. */
export function orphanedMedia(input: { candidates: Id[]; usedElsewhere: Set<Id> | Id[] }): Id[] {
  // R-13
  const used = new Set(input.usedElsewhere)
  return [...new Set(input.candidates)].filter((id) => !used.has(id))
}
