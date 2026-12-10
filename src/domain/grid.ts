/** Grilla de 24 columnas de los estantes (A-31, A-30, D-03): límites, superposición, orden de lectura, hueco libre. Función pura. */

import { DomainError } from './errors'
import type { GridRect, Id } from './types'

/** A-31: la grilla tiene 24 columnas. */
export const GRID_COLUMNS = 24

/**
 * Cómo se ubica la cartela de un estante (los campos `text.anchor/span/freeGrid` de la colección).
 * Solo se pasa si la cartela se dibuja: sin texto, el estante pasa `text: null` y no ocupa más celdas.
 */
export interface TextSpec {
  anchor?: TextAnchor | null
  span?: number | null
  freeGrid?: Partial<GridRect> | null
}

export interface PlacedRect {
  id?: Id
  grid: GridRect
  /** Cartela dibujada (A-31). Ausente o `null` = no ocupa celdas. */
  text?: TextSpec | null
  /** Nombre para los mensajes de error («Obra X»). */
  label?: string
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

/** Celdas que ocupa un estante: su grilla y, si se dibuja, su cartela (A-31). */
export function occupiedRects(
  grid: GridRect,
  text?: TextSpec | null,
): { shelf: GridRect; text: GridRect | null } {
  return {
    shelf: grid,
    // textRect ya recorta la cartela a las 24 columnas: nunca queda fuera de la grilla
    text: text ? textRect(grid, text.anchor ?? 'below', text.span, text.freeGrid) : null,
  }
}

/**
 * A-31 / AC-dom-08 / AC-dom-09: rechaza si el estante (su grilla + su cartela) pisa a otro estante
 * o a la cartela de otro. `selfId` evita compararse consigo mismo; `text` es la cartela propia.
 * Sin `text` en nadie, solo compara estante contra estante.
 */
export function assertNoOverlap(
  rect: GridRect,
  others: PlacedRect[],
  selfId?: Id,
  text?: TextSpec | null,
): void {
  const mine = occupiedRects(rect, text)
  for (const o of others) {
    if (selfId !== undefined && o.id === selfId) continue
    const theirs = occupiedRects(o.grid, o.text)
    const name = o.label ?? (o.id !== undefined ? `#${o.id}` : 'sin nombre')
    // [qué mío, qué suyo, mensaje]: el primer choque, en este orden, es el que se informa
    const checks: [GridRect | null, GridRect | null, string][] = [
      [
        mine.shelf,
        theirs.shelf,
        o.label
          ? `El estante se pisa con el estante «${name}».`
          : 'El estante se pisa con otro de la misma sala.',
      ],
      [mine.shelf, theirs.text, `El estante pisa el texto del estante «${name}».`],
      [mine.text, theirs.shelf, `El texto de este estante pisa al estante «${name}».`],
      [mine.text, theirs.text, `El texto de este estante pisa el texto del estante «${name}».`],
    ]
    for (const [a, b, message] of checks) {
      if (a && b && overlaps(a, b)) {
        throw new DomainError('GRID_OVERLAP', message, {
          rect,
          conflictId: o.id ?? null,
          mine: a,
          theirs: b,
        })
      }
    }
  }
}

/** D-03 / AC-dom-63: orden de lectura por y y luego x (sort estable, no muta). */
export function readingOrder<T extends { grid: GridRect }>(items: T[]): T[] {
  return [...items].sort((a, b) => a.grid.y - b.grid.y || a.grid.x - b.grid.x)
}

/**
 * Celdas ocupadas de una sala: la grilla de cada estante y, si se dibuja, su cartela (A-31). Es lo
 * que se le pasa a `findFreeSpot` para que un estante nuevo no pise ni estantes ni cartelas.
 */
export function occupiedCells(placed: Array<Pick<PlacedRect, 'grid' | 'text'>>): GridRect[] {
  return placed.flatMap((p) => {
    const { shelf, text } = occupiedRects(p.grid, p.text)
    return text ? [shelf, text] : [shelf]
  })
}

/**
 * A-30 / AC-dom-64 / AC-flow-19: primer hueco libre recorriendo filas de arriba abajo y x de
 * izquierda a derecha, **desde la fila `fromY`** (la fila visible arriba en el editor; por defecto
 * 0). Siempre existe uno (debajo de todo). `text` es la cartela del estante nuevo: si se pasa, sus
 * celdas también tienen que estar libres. Un ancho fuera de [1, 24] lanza GRID_OUT_OF_BOUNDS.
 */
export function findFreeSpot(
  occupied: GridRect[],
  size: { w: number; h: number },
  fromY = 0,
  text?: TextSpec | null,
): GridRect {
  assertWithinBounds({ x: 0, y: 0, ...size })
  const start = Math.max(0, Math.floor(Number.isFinite(fromY) ? fromY : 0))
  const bottom = Math.max(
    start,
    occupied.reduce((max, o) => Math.max(max, o.y + o.h), 0),
  )
  for (let y = start; y <= bottom; y++) {
    for (let x = 0; x + size.w <= GRID_COLUMNS; x++) {
      const candidate = { x, y, ...size }
      const cells = occupiedRects(candidate, text)
      const mine = cells.text ? [cells.shelf, cells.text] : [cells.shelf]
      if (!occupied.some((o) => mine.some((m) => overlaps(m, o)))) return candidate
    }
  }
  /* c8 ignore next 2 -- inalcanzable: y = bottom siempre está libre */
  return { x: 0, y: bottom, ...size }
}

/** Valida un layout completo (límites y ningún par que se pise), para saveAreaLayout. */
export function assertLayoutValid(items: PlacedRect[]): void {
  items.forEach((item, i) => {
    assertWithinBounds(item.grid)
    assertNoOverlap(item.grid, items.slice(0, i), undefined, item.text)
  })
}

/** Dónde se ubica la cartela respecto del estante (campo `text.anchor`). */
export type TextAnchor = 'left' | 'right' | 'below' | 'free'

const DEFAULT_SIDE_SPAN = 5
const DEFAULT_BELOW_ROWS = 2

const clampInt = (value: number | null | undefined, min: number, max: number, fallback: number) => {
  const n = value === null || value === undefined || !Number.isFinite(value) ? fallback : value
  return Math.min(Math.max(Math.floor(n), min), Math.max(min, max))
}

/**
 * AC-pub-10 / A-31: celdas de la cartela de un estante dentro de las 24 columnas. Función pura.
 * - `left` / `right`: al costado, mismas filas que el estante; `span` (por defecto 5) se recorta al
 *   espacio libre. Sin lugar (< 1 columna) cae a `below` con el ancho del estante.
 * - `below`: debajo del estante, `span` por defecto = ancho del estante, 2 filas.
 * - `free`: la celda de `freeGrid`; lo que falta sale del estante (x = 0, y = su fila, 6 × 2).
 */
export function textRect(
  shelf: GridRect,
  placement: TextAnchor,
  span?: number | null,
  freeGrid?: Partial<GridRect> | null,
): GridRect {
  const below = (useSpan = true): GridRect => {
    const w = clampInt(useSpan ? span : null, 1, GRID_COLUMNS - shelf.x, shelf.w)
    return { x: shelf.x, y: shelf.y + shelf.h, w, h: DEFAULT_BELOW_ROWS }
  }
  if (placement === 'left') {
    if (shelf.x < 1) return below(false)
    const w = clampInt(span, 1, shelf.x, Math.min(DEFAULT_SIDE_SPAN, shelf.x))
    return { x: shelf.x - w, y: shelf.y, w, h: shelf.h }
  }
  if (placement === 'right') {
    const room = GRID_COLUMNS - (shelf.x + shelf.w)
    if (room < 1) return below(false)
    const w = clampInt(span, 1, room, Math.min(DEFAULT_SIDE_SPAN, room))
    return { x: shelf.x + shelf.w, y: shelf.y, w, h: shelf.h }
  }
  if (placement === 'free') {
    const x = clampInt(freeGrid?.x, 0, GRID_COLUMNS - 1, 0)
    const w = clampInt(freeGrid?.w, 1, GRID_COLUMNS - x, Math.min(6, GRID_COLUMNS - x))
    return {
      x,
      y: clampInt(freeGrid?.y, 0, Number.MAX_SAFE_INTEGER, shelf.y),
      w,
      h: clampInt(freeGrid?.h, 1, Number.MAX_SAFE_INTEGER, DEFAULT_BELOW_ROWS),
    }
  }
  return below()
}
