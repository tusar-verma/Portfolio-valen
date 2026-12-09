/**
 * Cuentas puras del `GridEditor` (spec `edit-mode.md`, "GridEditor"; A-07', A-31, D-16):
 * - de los estantes proyectados al layout de react-grid-layout (claves `shelf:{id}` y `text:{id}`);
 * - de vuelta, de un elemento soltado a la grilla del dominio;
 * - la caja en píxeles de una celda (cartelas ancladas, que no son elementos de react-grid-layout);
 * - el alto de la grilla (lo ocupado + 8 filas libres para poder bajar estantes).
 * Sin React: se prueba en `layout.test.ts`.
 */

import type { LayoutItem } from 'react-grid-layout'

import { GRID_COLUMNS, textRect } from '@/domain/grid'
import type { GridRect } from '@/domain/types'
import { ROW_UNIT_DIVISOR } from '@/domain/work-size'
import { shelfMinColumns, type EditShelf, type ShelfView } from '@/server/queries/project-shelf'

/** Filas vacías debajo de lo ocupado (spec: para poder bajar estantes). */
export const ROWS_BELOW = 8

/** Manijas de tamaño del estante seleccionado (spec: e, s, se, w, sw). */
export const SHELF_HANDLES = ['e', 's', 'se', 'w', 'sw'] as const

export const shelfKey = (id: number) => `shelf:${id}`
export const textKey = (id: number) => `text:${id}`

/** `shelf:12` → `{ kind: 'shelf', id: 12 }`; cualquier otra cosa → `null`. */
export function parseKey(key: string): { kind: 'shelf' | 'text'; id: number } | null {
  const m = /^(shelf|text):(\d+)$/.exec(key)
  return m ? { kind: m[1] as 'shelf' | 'text', id: Number(m[2]) } : null
}

/** Un estante editable con lo que se dibuja de él. */
export interface PlacedShelf {
  shelf: EditShelf
  view: ShelfView
}

/** La cartela dibujada de un estante, en celdas (`null` si no se dibuja: AC-dom-09). */
export function drawnTextRect(view: ShelfView, grid: GridRect = view.grid): GridRect | null {
  const t = view.text
  return t ? textRect(grid, t.anchor, t.span, t.freeGrid) : null
}

/**
 * Layout de react-grid-layout: un elemento por estante (arrastrable; redimensionable solo el
 * seleccionado, con sus manijas) y uno por cartela **libre** dibujada (arrastrable y redimensionable
 * por su cuenta). Las ancladas no entran: viajan con su estante (las dibuja la capa de cartelas).
 */
export function toGridLayout(items: PlacedShelf[], selection: number | null): LayoutItem[] {
  const out: LayoutItem[] = []
  for (const { shelf, view } of items) {
    const { x, y, w, h } = shelf.grid
    const selected = shelf.id === selection
    out.push({
      i: shelfKey(shelf.id),
      x,
      y,
      w,
      h,
      // D-18 / AC-edit-37: no más angosto que su obra más ancha. Si lo guardado ya era más angosto,
      // el mínimo es su ancho actual (react-grid-layout no lo agranda solo; el panel lo avisa)
      minW: Math.min(shelfMinColumns(view), w),
      minH: 1,
      isResizable: selected,
      resizeHandles: selected ? [...SHELF_HANDLES] : undefined,
    })
    const rect = view.text?.anchor === 'free' ? drawnTextRect(view, shelf.grid) : null
    if (rect) out.push({ i: textKey(shelf.id), ...rect, minW: 1, minH: 1, isResizable: true })
  }
  return out
}

/** La grilla de un elemento de react-grid-layout (enteros). */
export function rectOf(item: Pick<LayoutItem, 'x' | 'y' | 'w' | 'h'>): GridRect {
  return {
    x: Math.round(item.x),
    y: Math.round(item.y),
    w: Math.round(item.w),
    h: Math.round(item.h),
  }
}

/** Alto de una fila en px: el mismo `--row-unit` que la grilla pública (ancho / 32). */
export const rowHeightFor = (width: number) => width / ROW_UNIT_DIVISOR

/** Caja en px de unas celdas, con el ancho de la grilla (24 columnas, sin márgenes). */
export function cellBox(
  rect: GridRect,
  width: number,
): { left: number; top: number; width: number; height: number } {
  const col = width / GRID_COLUMNS
  const row = rowHeightFor(width)
  return { left: rect.x * col, top: rect.y * row, width: rect.w * col, height: rect.h * row }
}

/** Filas de la grilla del editor: hasta lo más bajo (estantes y cartelas) + `ROWS_BELOW`. */
export function gridRows(items: PlacedShelf[]): number {
  let bottom = 0
  for (const { shelf, view } of items) {
    bottom = Math.max(bottom, shelf.grid.y + shelf.grid.h)
    const text = drawnTextRect(view, shelf.grid)
    if (text) bottom = Math.max(bottom, text.y + text.h)
  }
  return bottom + ROWS_BELOW
}

/** El mismo rectángulo (para no volver a dibujar en cada movimiento del puntero). */
export const sameRect = (a: GridRect | null | undefined, b: GridRect | null | undefined) =>
  !!a && !!b && a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h
