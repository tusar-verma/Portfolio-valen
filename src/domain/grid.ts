/** Grilla de 24 columnas de los estantes (A-31, A-30, D-03): límites, superposición, orden de lectura, hueco libre. Función pura. */

import { DomainError } from './errors'
import type { GridRect, Id } from './types'

/** A-31: la grilla tiene 24 columnas. */
export const GRID_COLUMNS = 24

export interface PlacedRect {
  id?: Id
  grid: GridRect
}

/** A-31 / AC-dom-07: x, y ≥ 0, w, h ≥ 1, enteros, y x + w ≤ 24. */
export function assertWithinBounds(rect: GridRect): void {
  const { x, y, w, h } = rect
  const ok =
    [x, y, w, h].every(Number.isInteger) &&
    x >= 0 &&
    y >= 0 &&
    w >= 1 &&
    h >= 1 &&
    x + w <= GRID_COLUMNS
  if (!ok) {
    throw new DomainError(
      'GRID_OUT_OF_BOUNDS',
      `El estante no entra en la grilla de ${GRID_COLUMNS} columnas (x=${x}, y=${y}, ancho=${w}, alto=${h}).`,
      { rect },
    )
  }
}

/** Dos rectángulos se pisan si comparten área; tocarse en el borde no cuenta. */
export function overlaps(a: GridRect, b: GridRect): boolean {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h
}

/** A-31 / AC-dom-08: rechaza si pisa a otro; `selfId` evita compararse consigo mismo. */
export function assertNoOverlap(rect: GridRect, others: PlacedRect[], selfId?: Id): void {
  const conflict = others.find(
    (o) => (selfId === undefined || o.id !== selfId) && overlaps(rect, o.grid),
  )
  if (conflict) {
    throw new DomainError('GRID_OVERLAP', 'El estante se pisa con otro de la misma sala.', {
      rect,
      conflictId: conflict.id ?? null,
    })
  }
}

/** D-03 / AC-dom-63: orden de lectura por y y luego x (sort estable, no muta). */
export function readingOrder<T extends { grid: GridRect }>(items: T[]): T[] {
  return [...items].sort((a, b) => a.grid.y - b.grid.y || a.grid.x - b.grid.x)
}

/**
 * A-30 / AC-dom-64: primer hueco libre recorriendo filas de arriba abajo y x de izquierda a derecha.
 * Siempre existe uno (debajo de todo). Un ancho fuera de [1, 24] lanza GRID_OUT_OF_BOUNDS.
 */
export function findFreeSpot(occupied: GridRect[], size: { w: number; h: number }): GridRect {
  assertWithinBounds({ x: 0, y: 0, ...size })
  const bottom = occupied.reduce((max, o) => Math.max(max, o.y + o.h), 0)
  for (let y = 0; y <= bottom; y++) {
    for (let x = 0; x + size.w <= GRID_COLUMNS; x++) {
      const candidate = { x, y, ...size }
      if (!occupied.some((o) => overlaps(candidate, o))) return candidate
    }
  }
  /* c8 ignore next 2 -- inalcanzable: y = bottom siempre está libre */
  return { x: 0, y: bottom, ...size }
}

/** Valida un layout completo (límites y ningún par que se pise), para saveAreaLayout. */
export function assertLayoutValid(items: PlacedRect[]): void {
  items.forEach((item, i) => {
    assertWithinBounds(item.grid)
    assertNoOverlap(item.grid, items.slice(0, i))
  })
}
