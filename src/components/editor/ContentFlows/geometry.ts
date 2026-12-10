/**
 * Cuentas puras de los flujos de contenido en la grilla (P4.T4, spec `content-flows.md`, "+ acá" y
 * "Modo ubicar"; A-30, A-31, D-18). Sin React: se prueban en `geometry.test.ts`.
 *
 * - `occupiedOf`: celdas ocupadas por los estantes de la sala y sus cartelas dibujadas (AC-dom-09).
 * - `ghostAt`: el fantasma del estante nuevo encajado en la grilla bajo el puntero, y si entra.
 * - `fitGrid`: dónde va un estante de cierto tamaño pedido en un lugar (ahí si entra; si no, el
 *   primer lugar libre desde esa fila).
 * - `visibleRow`: la fila de la grilla que se ve arriba (A-30: "desde la fila visible").
 * - `parsePlaceParam` / `withoutPlaceParam`: las entradas `?ubicar=obra:{id}[&restaurar=1]` y
 *   `?archivar=obra:{id}` (P4.T5).
 */

import { findFreeSpot, GRID_COLUMNS, occupiedCells, occupiedRects, overlaps } from '@/domain/grid'
import type { GridRect } from '@/domain/types'
import type { EditShelf } from '@/server/queries/project-shelf'

export type Size = { w: number; h: number }

/**
 * La cartela de un estante nuevo: arranca `auto` + `below` (como `createShelf`). Si la obra o la
 * serie tiene descripción corta ocupa 2 filas debajo; el editor no lo sabe de antemano y la cuenta
 * siempre (más prudente: nunca ofrece un lugar donde el servidor diría `GRID_OVERLAP`).
 */
export const NEW_SHELF_TEXT = { anchor: 'below' as const }

/** A-31 / AC-dom-09: celdas de los estantes y de las cartelas que se dibujan. */
export function occupiedOf(layout: EditShelf[]): GridRect[] {
  return occupiedCells(
    layout.map((s) => ({
      grid: s.grid,
      text: s.text.hasContent
        ? { anchor: s.text.anchor, span: s.text.span, freeGrid: s.text.freeGrid }
        : null,
    })),
  )
}

/** El estante en `grid` (con la cartela de un estante nuevo) no pisa nada de `occupied`. */
export function fitsAt(grid: GridRect, occupied: GridRect[]): boolean {
  if (grid.x < 0 || grid.y < 0 || grid.x + grid.w > GRID_COLUMNS) return false
  const cells = occupiedRects(grid, NEW_SHELF_TEXT)
  const mine = cells.text ? [cells.shelf, cells.text] : [cells.shelf]
  return !occupied.some((o) => mine.some((m) => overlaps(m, o)))
}

/** El ancho nunca pasa de 24 ni baja de 1. */
const clampSize = (size: Size): Size => ({
  w: Math.min(GRID_COLUMNS, Math.max(1, Math.round(size.w))),
  h: Math.max(1, Math.round(size.h)),
})

/**
 * AC-flow-26: el fantasma de `size` centrado en la celda del puntero (`col`, `row`), corrido para no
 * salirse de las 24 columnas ni por arriba. `valid` = no pisa estantes ni cartelas.
 */
export function ghostAt(
  cell: { col: number; row: number },
  size: Size,
  occupied: GridRect[],
): { grid: GridRect; valid: boolean } {
  const { w, h } = clampSize(size)
  const x = Math.min(GRID_COLUMNS - w, Math.max(0, Math.floor(cell.col) - Math.floor(w / 2)))
  const y = Math.max(0, Math.floor(cell.row) - Math.floor(h / 2))
  const grid = { x, y, w, h }
  return { grid, valid: fitsAt(grid, occupied) }
}

/**
 * Dónde va un estante de `size` pedido en `at` (el lugar del fantasma): ahí mismo si entra (corrido
 * a la izquierda si se pasa de las 24 columnas); si no, el primer lugar libre desde esa fila (A-30).
 * Lo usa el menú de "+ acá" cuando la opción elegida tiene otro tamaño (serie 12 × 4, obra ancha).
 */
export function fitGrid(at: { x: number; y: number }, size: Size, occupied: GridRect[]): GridRect {
  const { w, h } = clampSize(size)
  const here = { x: Math.min(Math.max(0, at.x), GRID_COLUMNS - w), y: Math.max(0, at.y), w, h }
  if (fitsAt(here, occupied)) return here
  return findFreeSpot(occupied, { w, h }, here.y, NEW_SHELF_TEXT)
}

/** A-30: primer lugar libre desde la fila `fromY` (con la cartela del estante nuevo). */
export function firstFree(occupied: GridRect[], size: Size, fromY: number): GridRect {
  return findFreeSpot(occupied, clampSize(size), fromY, NEW_SHELF_TEXT)
}

/**
 * La primera fila de la grilla que se ve entera debajo de la barra: `gridTop` es el borde de arriba
 * de la grilla respecto de la ventana, `barBottom` el de abajo de la barra fija, `rowHeight` el alto
 * de una fila en px. Con la grilla entera a la vista, 0.
 */
export function visibleRow(gridTop: number, barBottom: number, rowHeight: number): number {
  if (!(rowHeight > 0) || !Number.isFinite(gridTop)) return 0
  return Math.max(0, Math.ceil((barBottom - gridTop) / rowHeight))
}

// ------------------------------------------------------------------ entrada desde fuera (P4.T5)

/** Los parámetros que deja `/editar/ubicar` (spec, "Entradas desde fuera de la sala") y la barra de la obra. */
export const PLACE_PARAM = 'ubicar'
export const RESTORE_PARAM = 'restaurar'
/** F-07 desde la página de la obra en modo edición: abre "Archivar…" en su sala. */
export const ARCHIVE_PARAM = 'archivar'

export interface EntrySignal {
  action: 'place' | 'archive'
  workId: number
  restore: boolean
}

const workRef = (value: string | null): number | null => {
  const m = /^obra:(\d+)$/.exec(value ?? '')
  const id = m ? Number(m[1]) : NaN
  return Number.isSafeInteger(id) && id >= 1 ? id : null
}

/**
 * `?ubicar=obra:12[&restaurar=1]` → modo ubicar (F-03/F-08); `?archivar=obra:12` → diálogo de
 * archivar (F-07). Otra cosa → `null`.
 */
export function parsePlaceParam(search: string): EntrySignal | null {
  const params = new URLSearchParams(search)
  const place = workRef(params.get(PLACE_PARAM))
  if (place !== null)
    return { action: 'place', workId: place, restore: params.get(RESTORE_PARAM) === '1' }
  const archive = workRef(params.get(ARCHIVE_PARAM))
  return archive !== null ? { action: 'archive', workId: archive, restore: false } : null
}

/** La misma URL sin `ubicar`, `restaurar` ni `archivar` (recargar no repite la acción). */
export function withoutPlaceParam(url: { pathname: string; search: string; hash: string }): string {
  const params = new URLSearchParams(url.search)
  params.delete(PLACE_PARAM)
  params.delete(RESTORE_PARAM)
  params.delete(ARCHIVE_PARAM)
  const rest = params.toString()
  return `${url.pathname}${rest ? `?${rest}` : ''}${url.hash}`
}
