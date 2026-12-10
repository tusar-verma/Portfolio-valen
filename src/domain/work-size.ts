import { DomainError } from './errors'

/**
 * Tamaño propio de una obra en la sala (D-18, decisión del dueño 2026-12-08). Función pura.
 *
 * Antes cada obra ocupaba una fracción de su estante y crecía con él. Ahora el tamaño es de la obra:
 * alto = `escala × WORK_BASE_ROWS` filas de la sala, marco incluido (la fila es `--row-unit` = ancho de la sala /
 * `ROW_UNIT_DIVISOR`), con el ancho que dé la proporción de su imagen. Agrandar el estante no la
 * cambia. Acá viven la cuenta del alto, el recorte de escala y corrimiento (A-11), el `sizes` de la
 * imagen y la detección de choques de cajas dibujadas (el aviso del editor cuando una obra alta
 * pisa otro estante o una cartela).
 */

/** D-18: alto por defecto de un estante, en filas (lo que mide un estante nuevo). */
export const DEFAULT_SHELF_ROWS = 4

/**
 * V-07: parte del alto del estante que ocupa la pieza del estante (la "pista"): `--track-h` en
 * `ShelfFrame.module.css` (test). La línea de apoyo está dentro de la pista, a `supportLineY` % de
 * su alto contando desde arriba.
 */
export const SHELF_TRACK_SHARE = 0.3

/** V-07: línea de apoyo de la tabla por código (sin tipo de estante): su canto de arriba. */
export const CODE_SUPPORT_LINE_Y = 0

/**
 * D-18 (decisión del dueño 2026-12-09): alto de una obra con escala 1, en filas, **marco incluido**.
 * Es el alto del área de las obras de un estante de 4 filas con la tabla por código: desde el borde
 * de arriba del estante hasta la línea de apoyo = 4 × (1 − 0,3 × (100 − 0) / 100) = **2,8 filas**
 * (112 px a 1280 px). Así una obra de escala 1 entra justa en ese estante. Antes era 3,25 filas sin
 * contar el marco de 16 px fijos (≈ 3,65 filas visibles), y sobresalía.
 */
export const WORK_BASE_ROWS = Number(
  (DEFAULT_SHELF_ROWS * (1 - (SHELF_TRACK_SHARE * (100 - CODE_SUPPORT_LINE_Y)) / 100)).toFixed(4),
)

/**
 * D-18 (2026-12-09): ancho del marco por código de una obra en el estante, en filas por lado
 * (`--art-frame` en `WorkShelf.module.css`, test). Proporcional a la fila (8 px a 1280 px, como
 * antes) y **adentro** de la caja de la obra (`border-box`): todo lo de la obra escala con la sala,
 * así que el corrimiento en % de la obra (A-11) cae en el mismo lugar a cualquier ancho.
 */
export const FRAME_ROWS = 0.2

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
/**
 * A-11: corrimiento en % de la caja de la obra, en pasos de 0,01 (a 1000 px de obra, 0,1 px: la
 * obra queda donde se suelta). El límite real es geométrico (el área de las obras,
 * `work-placement.ts`); `OFFSET_LIMIT` es solo una red de seguridad contra valores absurdos (una obra
 * chica en un estante ancho puede correrse varios miles de % de su propio ancho).
 */
export const OFFSET_LIMIT = 10000
export const OFFSET_STEP = 0.01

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

/** A-11: corrimiento redondeado a 0,01 y dentro de ±`OFFSET_LIMIT`. No numérico → 0. */
export function clampOffset(value: number): number {
  if (!Number.isFinite(value)) return 0
  return Number(clamp(roundTo(value, OFFSET_STEP), -OFFSET_LIMIT, OFFSET_LIMIT).toFixed(2)) + 0
}

const safeAspect = (aspect: number) => (Number.isFinite(aspect) && aspect > 0 ? aspect : 1)

/**
 * D-18: ancho de una obra en columnas de la grilla, marco incluido. Una columna es ancho/24 y una
 * fila ancho/32 (una columna = 4/3 de fila). La imagen mide `filas − 2 marcos` de alto y su ancho
 * sale de la proporción; el marco suma `2 × FRAME_ROWS` a lo ancho. Proporción inválida → cuadrada.
 */
export function workColumns(scale: number, aspect: number): number {
  const rows = workRows(scale)
  const frame = 2 * FRAME_ROWS
  const imageRows = Math.max(0, rows - frame)
  return ((imageRows * safeAspect(aspect) + frame) * COLUMNS) / ROW_UNIT_DIVISOR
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
    widest = Math.max(widest, workColumns(w.scale, w.aspect))
  }
  return clamp(Math.ceil(widest - 1e-6), 1, COLUMNS)
}

/** AC-flow-20 (decisión 3 de `content-flows.md`): ancho de un estante de obra nuevo. */
export const DEFAULT_WORK_SHELF_COLUMNS = 6
/** AC-flow-20: ancho de un estante de serie nuevo (las obras que no entran van en carrusel, D-17). */
export const DEFAULT_SERIES_SHELF_COLUMNS = 12

/**
 * AC-flow-20 / D-18: tamaño de un estante nuevo ("+ acá", modo ubicar). Alto `DEFAULT_SHELF_ROWS`;
 * ancho 6 columnas para una obra, o el mínimo de D-18 si la obra (escala 1, proporción de su primera
 * imagen) es más ancha; 12 para una serie. Nunca más de 24. Proporción desconocida → cuadrada.
 */
export function defaultShelfSize(
  target: { kind: 'work'; aspect: number | null } | { kind: 'series' },
): { w: number; h: number } {
  if (target.kind === 'series') return { w: DEFAULT_SERIES_SHELF_COLUMNS, h: DEFAULT_SHELF_ROWS }
  const min = minShelfColumns([{ scale: 1, aspect: target.aspect ?? 1 }])
  return { w: Math.min(COLUMNS, Math.max(DEFAULT_WORK_SHELF_COLUMNS, min)), h: DEFAULT_SHELF_ROWS }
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
 * D-18: cuántas filas bajan por debajo de la línea de apoyo (`offsetY` positivo baja la obra). Lo usa
 * el carrusel (P3.T7): la fila desplazable recorta también hacia abajo, así que se extiende lo que
 * baja la obra más corrida.
 */
export function sinkRows(item: { scale: number; offsetY: number }): number {
  const sunk = (workRows(item.scale) * Math.max(0, clampOffset(item.offsetY))) / 100
  return Number(sunk.toFixed(4))
}

/**
 * D-18: filas de alto entre la línea de apoyo y el borde de arriba de un estante de `shelfRows`
 * filas (el área de las obras). `supportLineY` es el % de la pieza del estante (V-07). Es el
 * `availableRows` de `overhangRows`.
 */
export function availableRows(shelfRows: number, supportLineY: number): number {
  const belowLine = (SHELF_TRACK_SHARE * (100 - supportLineY)) / 100
  return Number((Math.max(1, shelfRows) * (1 - belowLine)).toFixed(4))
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
