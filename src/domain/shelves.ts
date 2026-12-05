/** Validación de estantes: kind↔contenido (R-02, R-05), área de la obra (R-03), unicidad (R-04, R-06), límites y superposición (A-31). */

import { DomainError } from './errors'
import { assertNoOverlap, assertWithinBounds } from './grid'
import type { ShelfRef, WorkRef } from './types'

/** R-02 / R-05: coherencia entre `kind` y las referencias. */
export function validateShelfContent(shelf: ShelfRef): void {
  if (shelf.kind === 'work') {
    // R-02
    if (shelf.work == null || shelf.series != null) {
      throw new DomainError(
        'R-02_VIOLATION',
        'Un estante de obra necesita una obra y no puede tener serie.',
        { work: shelf.work ?? null, series: shelf.series ?? null },
      )
    }
  } else if (shelf.series == null || shelf.work != null) {
    // R-05
    throw new DomainError(
      'R-05_VIOLATION',
      'Un estante de serie necesita una serie y no puede tener obra.',
      { work: shelf.work ?? null, series: shelf.series ?? null },
    )
  }
}

/** R-03: el estante de una obra vive en el área de la obra. Las series van en cualquier área. */
export function validateShelfArea(shelf: ShelfRef, work: WorkRef | null): void {
  if (shelf.kind !== 'work') return
  if (!work || work.area !== shelf.area) {
    // R-03
    throw new DomainError(
      'R-03_VIOLATION',
      'La obra pertenece a otra sala: no se puede ubicar acá.',
      {
        shelfArea: shelf.area,
        workArea: work?.area ?? null,
      },
    )
  }
}

/** R-04: una obra, un estante. R-06: una serie, un estante por área. */
export function validateUniqueness(shelf: ShelfRef, existing: ShelfRef[]): void {
  const others = existing.filter((e) => shelf.id === undefined || e.id !== shelf.id)
  if (shelf.kind === 'work') {
    // R-04
    const dup = others.find((e) => e.kind === 'work' && e.work === shelf.work)
    if (dup) {
      throw new DomainError('R-04_VIOLATION', 'Esa obra ya tiene un estante.', {
        work: shelf.work,
        shelfId: dup.id ?? null,
      })
    }
  } else {
    // R-06
    const dup = others.find(
      (e) => e.kind === 'series' && e.series === shelf.series && e.area === shelf.area,
    )
    if (dup) {
      throw new DomainError('R-06_VIOLATION', 'Esa serie ya tiene un estante en esta sala.', {
        series: shelf.series,
        area: shelf.area,
        shelfId: dup.id ?? null,
      })
    }
  }
}

export interface ValidateShelfInput {
  shelf: ShelfRef
  work: WorkRef | null
  /** Estantes ya guardados (de cualquier área). */
  existing: ShelfRef[]
  /** Por defecto true; saveAreaLayout valida el layout completo por su cuenta. */
  checkOverlap?: boolean
}

/** Valida un estante completo: contenido, área, unicidad, límites y (opcional) solape. */
export function validateShelf({
  shelf,
  work,
  existing,
  checkOverlap = true,
}: ValidateShelfInput): void {
  validateShelfContent(shelf)
  validateShelfArea(shelf, work)
  validateUniqueness(shelf, existing)
  assertWithinBounds(shelf.grid)
  if (checkOverlap) {
    // A-31: solo cuentan los estantes de la misma área; con sus textos (AC-dom-09)
    assertNoOverlap(
      shelf.grid,
      existing.filter((e) => e.area === shelf.area),
      shelf.id,
      shelf.text,
    )
  }
}
