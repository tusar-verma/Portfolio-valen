/**
 * Dónde puede ir una obra dentro de su estante (A-11, D-18; precisado el 2026-12-09 tras la prueba
 * del dueño). Función pura, en píxeles medidos y % de la propia obra.
 *
 * **Área de las obras** (`placementArea`): a lo ancho, la caja del estante (la celda de la grilla);
 * abajo, la **línea de apoyo** (las obras se apoyan sobre el estante o flotan arriba, nunca pisan la
 * tabla); arriba, el borde de arriba de la caja del estante. Cada píxel de la obra queda adentro.
 * Excepción (D-18, "sobresale hacia arriba"): una obra más alta que el área no entra entera; se
 * queda apoyada en la línea (sin corrimiento vertical) y sobresale por arriba, con el aviso "Obra
 * encimada" si pisa otro estante o una cartela.
 *
 * El corrimiento se sigue guardando en % de la caja de la obra (`translate(x%, y%)` en el público,
 * A-11): acá se pasa el área a un rango de % (`offsetRange`) para el arrastre (Motion
 * `dragConstraints`, en px), el teclado y el reacomodo después de cambiar la escala o el estante.
 */

import { OFFSET_STEP, clampOffset, type Box } from './work-size'

/** A-11: paso de las flechas, en filas de la sala (Shift: `OFFSET_KEY_STEP_SHIFT_ROWS`). */
export const OFFSET_KEY_STEP_ROWS = 0.25
export const OFFSET_KEY_STEP_SHIFT_ROWS = 1

export interface Offset {
  offsetX: number
  offsetY: number
}

/** Rango de corrimiento permitido, en % de la caja de la obra. */
export interface OffsetRange {
  minX: number
  maxX: number
  minY: number
  maxY: number
}

/** Corrimiento en px que permite Motion desde donde está la obra (`dragConstraints`). */
export interface DragBounds {
  left: number
  right: number
  top: number
  bottom: number
}

const width = (b: Box) => b.right - b.left
const height = (b: Box) => b.bottom - b.top
const fix = (n: number) => Number(n.toFixed(2)) + 0

/** Redondeo al paso hacia adentro del rango (el borde redondeado nunca deja la obra afuera). */
const ceilStep = (v: number) => fix(Math.ceil(v / OFFSET_STEP - 1e-6) * OFFSET_STEP)
const floorStep = (v: number) => fix(Math.floor(v / OFFSET_STEP + 1e-6) * OFFSET_STEP)

/**
 * D-18 / A-11: el área de las obras de un estante: su caja a lo ancho y desde arriba, hasta la
 * línea de apoyo (`supportLine`, la misma coordenada vertical que la caja).
 */
export function placementArea(shelf: Box, supportLine: number): Box {
  const bottom = Math.min(shelf.bottom, Math.max(shelf.top, supportLine))
  return { left: shelf.left, top: shelf.top, right: shelf.right, bottom }
}

/** Tamaño en px de la caja a la que se refiere el % (`translate(x%, y%)` de la obra). */
export interface Size {
  width: number
  height: number
}

const sizeOf = (b: Box): Size => ({ width: width(b), height: height(b) })

/**
 * La caja de la obra sin corrimiento, a partir de la dibujada con `offset`. `size` es la caja a la
 * que se refiere el % (por defecto, la misma): lo dibujado puede ser más grande que esa caja (el
 * marco por código de la obra sobresale por arriba de su `<li>`).
 */
export function restBox(drawn: Box, offset: Offset, size: Size = sizeOf(drawn)): Box {
  const dx = (offset.offsetX / 100) * size.width
  const dy = (offset.offsetY / 100) * size.height
  return {
    left: drawn.left - dx,
    right: drawn.right - dx,
    top: drawn.top - dy,
    bottom: drawn.bottom - dy,
  }
}

/**
 * A-11 / D-18: corrimientos (en % de `size`, la caja de la obra) que dejan cada píxel visible de
 * la obra (`rest`, sin corrimiento, marco incluido) adentro de `area`. Más alta que el área:
 * apoyada en la línea (vertical fijo). Más ancha (un estante guardado angosto, AC-dom-68): centrada.
 * Sin caja medida: solo el corrimiento 0.
 */
export function offsetRange(rest: Box, area: Box, size: Size = sizeOf(rest)): OffsetRange {
  const w = size.width
  const h = size.height
  if (!(w > 0) || !(h > 0) || !(width(rest) > 0) || !(height(rest) > 0)) {
    return { minX: 0, maxX: 0, minY: 0, maxY: 0 }
  }
  let left = area.left - rest.left
  let right = area.right - rest.right
  if (left > right) left = right = (left + right) / 2
  const bottom = area.bottom - rest.bottom
  // D-18: no entra a lo alto → se apoya en la línea y sobresale por arriba
  const top = Math.min(area.top - rest.top, bottom)
  const pct = (px: number, s: number) => (px / s) * 100
  const minX = ceilStep(pct(left, w))
  const maxX = floorStep(pct(right, w))
  const minY = ceilStep(pct(top, h))
  const maxY = floorStep(pct(bottom, h))
  // un rango de un solo punto puede invertirse al redondear hacia adentro
  return {
    minX: Math.min(minX, maxX),
    maxX: Math.max(minX, maxX),
    minY: Math.min(minY, maxY),
    maxY: Math.max(minY, maxY),
  }
}

const within = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v))

/** A-11: el corrimiento dentro del rango, en pasos de `OFFSET_STEP`. */
export function clampToRange(offset: Offset, range: OffsetRange): Offset {
  return {
    offsetX: fix(within(clampOffset(offset.offsetX), range.minX, range.maxX)),
    offsetY: fix(within(clampOffset(offset.offsetY), range.minY, range.maxY)),
  }
}

/**
 * Motion `dragConstraints` (px, relativos a donde arranca el arrastre): lo que la obra se puede
 * correr desde `offset` sin salir del rango. `size` es la caja de la obra en px.
 */
export function dragBounds(offset: Offset, range: OffsetRange, size: Size): DragBounds {
  const px = (pct: number, s: number) => fix((pct / 100) * s)
  return {
    left: Math.min(0, px(range.minX - offset.offsetX, size.width)),
    right: Math.max(0, px(range.maxX - offset.offsetX, size.width)),
    top: Math.min(0, px(range.minY - offset.offsetY, size.height)),
    bottom: Math.max(0, px(range.maxY - offset.offsetY, size.height)),
  }
}

/**
 * A-11: el corrimiento al soltar después de arrastrar `delta` px sobre una caja de `size` px: el
 * punto donde se soltó, dentro del rango. Sin caja medida, no cambia.
 */
export function dropOffset(
  offset: Offset,
  delta: { x: number; y: number },
  size: Size,
  range: OffsetRange,
): Offset {
  if (!(size.width > 0) || !(size.height > 0)) return offset
  return clampToRange(
    {
      offsetX: offset.offsetX + (delta.x / size.width) * 100,
      offsetY: offset.offsetY + (delta.y / size.height) * 100,
    },
    range,
  )
}

/**
 * A-11: un paso de teclado. `rows` es el paso en filas de la sala y `rowPx` lo que mide una fila:
 * el paso es igual en px para una obra chica y una grande (antes era 1 % de la obra: una chica casi
 * no se movía). Siempre dentro del rango.
 */
export function nudgeOffset(
  offset: Offset,
  axis: 'x' | 'y',
  direction: 1 | -1,
  rows: number,
  rowPx: number,
  size: Size,
  range: OffsetRange,
): Offset {
  return dropOffset(
    offset,
    axis === 'x' ? { x: direction * rows * rowPx, y: 0 } : { x: 0, y: direction * rows * rowPx },
    size,
    range,
  )
}

/** ¿El corrimiento ya está dentro del rango? (con la tolerancia de un paso de redondeo) */
export function isWithinRange(offset: Offset, range: OffsetRange): boolean {
  const e = OFFSET_STEP / 2
  return (
    offset.offsetX >= range.minX - e &&
    offset.offsetX <= range.maxX + e &&
    offset.offsetY >= range.minY - e &&
    offset.offsetY <= range.maxY + e
  )
}
