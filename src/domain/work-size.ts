import { DomainError } from './errors'

/**
 * Tamaño propio de una obra en la sala (D-18, decisión del dueño 2026-12-08). Función pura.
 *
 * Antes cada obra ocupaba una fracción de su estante y crecía con él. Ahora el tamaño es de la obra:
 * alto = `escala × WORK_BASE_ROWS` filas de la sala (la fila es `--row-unit` = ancho de la sala /
 * `ROW_UNIT_DIVISOR`), con el ancho que dé la proporción de su imagen. Agrandar el estante no la
 * cambia. Acá viven la cuenta del alto, el recorte de escala y corrimiento (A-11), el `sizes` de la
 * imagen y la detección de choques de cajas dibujadas (el aviso del editor cuando una obra alta
 * pisa otro estante o una cartela).
 */

/** D-18: alto de una obra con escala 1, en filas. Es lo que medía en un estante de 4 filas (seed). */
export const WORK_BASE_ROWS = 3.25

/** Filas por ancho de sala: la misma cuenta que `--row-unit-divisor` en `tokens.css` (test). */
export const ROW_UNIT_DIVISOR = 32

/** Columnas de la grilla (A-31). */
const COLUMNS = 24

/**
 * Proporción máxima (ancho:alto) de un estante en celular (page-area.md): un estante muy ancho no
 * queda como una tira finita. La usa `ShelfGrid` (aspecto de la celda) y `workImageSizes`.
 */
export const MOBILE_MAX_ASPECT = 2.5

/** A-11: escala de una obra (tamaño propio, D-18). */
export const SCALE_MIN = 0.2
export const SCALE_MAX = 3
export const SCALE_STEP = 0.05
/** A-11: corrimiento en % de la caja de la obra. */
export const OFFSET_LIMIT = 100
export const OFFSET_STEP = 0.5

const roundTo = (value: number, step: number) => Math.round(value / step) * step
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))

/** A-11: escala en [0,2; 3] en pasos de 0,05 (sin errores de coma flotante). No numérica → 1. */
export function clampScale(value: number): number {
  if (!Number.isFinite(value)) return 1
  return Number(clamp(roundTo(value, SCALE_STEP), SCALE_MIN, SCALE_MAX).toFixed(2))
}

/** A-11: un paso de escala (+1 o -1 × 0,05), dentro del rango. */
export function stepScale(value: number, direction: 1 | -1): number {
  return clampScale(clampScale(value) + direction * SCALE_STEP)
}

/** A-11: corrimiento en [-100; 100] % en pasos de 0,5. No numérico → 0. */
export function clampOffset(value: number): number {
  if (!Number.isFinite(value)) return 0
  return clamp(roundTo(value, OFFSET_STEP), -OFFSET_LIMIT, OFFSET_LIMIT)
}

/**
 * Marco por código de la obra (`ArtImage`, borde de `--space-2` = 8 px por lado, `content-box`: se
 * suma afuera de la imagen) en columnas, en el peor caso (1024 px, el ancho mínimo del editor,
 * D-15: una columna = 42,7 px → 16 px = 0,375). El ancho dibujado es `alto × proporción + 16 px`.
 */
export const FRAME_ALLOWANCE_COLUMNS = 0.375

const safeAspect = (aspect: number) => (Number.isFinite(aspect) && aspect > 0 ? aspect : 1)

/**
 * D-18: ancho de una obra en columnas de la grilla. Una columna es ancho/24 y una fila ancho/32, así
 * que una columna mide 4/3 de fila: `filas × proporción × 24/32`. Proporción inválida → cuadrada.
 */
export function workColumns(scale: number, aspect: number): number {
  return (workRows(scale) * safeAspect(aspect) * COLUMNS) / ROW_UNIT_DIVISOR
}

export interface WorkFootprint {
  scale: number
  /** Ancho / alto de su imagen. */
  aspect: number
}

/**
 * D-18 (precisado el 2026-12-08, AC-dom-68): un estante no puede ser más angosto que su obra más
 * ancha (en una serie basta una obra: si no entran todas a lo ancho, es el carrusel de P3.T7).
 * Columnas enteras, redondeadas para arriba, entre 1 y 24. No cuenta `offsetX`: correr la obra es un
 * ajuste a propósito (como hacerla sobresalir hacia arriba) y no debe agrandar el estante.
 */
export function minShelfColumns(works: WorkFootprint[]): number {
  let widest = 0
  for (const w of works) {
    const aspect = safeAspect(w.aspect)
    const cols = workColumns(w.scale, aspect) + FRAME_ALLOWANCE_COLUMNS
    widest = Math.max(widest, cols)
  }
  return clamp(Math.ceil(widest - 1e-6), 1, COLUMNS)
}

/** AC-dom-68: `SHELF_TOO_NARROW` si el estante (`width` columnas) es más angosto que su obra. */
export function assertShelfFits(width: number, works: WorkFootprint[], label: string): void {
  const min = minShelfColumns(works)
  if (width < min) {
    throw new DomainError(
      'SHELF_TOO_NARROW',
      `${label} no entra en un estante de ${width} columnas: necesita al menos ${min}.`,
      { width, min },
    )
  }
}

/** D-18: alto de la obra en filas de la sala (la escala se recorta al rango). */
export function workRows(scale: number): number {
  return Number((clampScale(scale) * WORK_BASE_ROWS).toFixed(4))
}

/**
 * A-11: corrimiento nuevo después de arrastrar `deltaPx` sobre una caja de `boxPx` (el % es de la
 * propia caja, como `itemTransform`). Sin caja medida, no cambia.
 */
export function offsetFromDrag(currentPercent: number, deltaPx: number, boxPx: number): number {
  if (!(boxPx > 0)) return currentPercent
  return clampOffset(currentPercent + (deltaPx / boxPx) * 100)
}

/**
 * D-18: cuántas filas sobresale una obra por encima de su estante. `availableRows` es lo que hay
 * entre la línea de apoyo y el borde de arriba del estante. `offsetY` negativo la sube.
 * Lo usa el carrusel (P3.T7) para que la fila desplazable no recorte las obras altas.
 */
export function overhangRows(
  item: { scale: number; offsetY: number },
  availableRows: number,
): number {
  const rows = workRows(item.scale)
  const top = rows * (1 - clampOffset(item.offsetY) / 100)
  return Math.max(0, Number((top - availableRows).toFixed(4)))
}

/**
 * D-18 / page-area "Rendimiento": `sizes` de la imagen de una obra según su ancho propio.
 * - Escritorio: ancho = filas × proporción; una fila es 1/32 del ancho de la sala (≈ la pantalla).
 * - Celular (< 768 px, D-03): el estante ocupa todo el ancho con su aspecto (tope 2,5:1); la unidad
 *   es el alto de esa celda / sus filas.
 * Nunca más de 100vw; una proporción desconocida cuenta como cuadrada.
 */
export function workImageSizes(
  rows: number,
  aspect: number,
  grid: { w: number; h: number },
): string {
  const ratio = Number.isFinite(aspect) && aspect > 0 ? aspect : 1
  const widthRows = rows * ratio
  const desktop = (widthRows / ROW_UNIT_DIVISOR) * 100
  const cellAspect = Math.min((grid.w / COLUMNS) * (ROW_UNIT_DIVISOR / grid.h), MOBILE_MAX_ASPECT)
  const mobileUnit = 100 / cellAspect / grid.h
  const mobile = widthRows * mobileUnit
  const vw = (n: number) => `${Math.min(100, Math.ceil(n - 1e-9))}vw`
  return `(max-width: 767px) ${vw(mobile)}, ${vw(desktop)}`
}

/** Una caja dibujada en pantalla (px), como la de `getBoundingClientRect`. */
export interface Box {
  left: number
  top: number
  right: number
  bottom: number
}

/**
 * D-18: las cajas de `others` que pisa `box`. Tocarse en el borde no cuenta, y tampoco un solape
 * menor que `tolerance` px (redondeos del navegador). El editor lo usa para avisar, sin bloquear.
 */
export function findOverlaps<T extends Box>(box: Box, others: T[], tolerance = 1): T[] {
  return others.filter(
    (o) =>
      Math.min(box.right, o.right) - Math.max(box.left, o.left) > tolerance &&
      Math.min(box.bottom, o.bottom) - Math.max(box.top, o.top) > tolerance,
  )
}
