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

/** La caja de la obra sin corrimiento, a partir de la dibujada con `offset` (% de su caja). */
export function restBox(drawn: Box, offset: Offset): Box {
  const { width: w, height: h } = sizeOf(drawn)
  const dx = (offset.offsetX / 100) * w
  const dy = (offset.offsetY / 100) * h
  return {
    left: drawn.left - dx,
    right: drawn.right - dx,
    top: drawn.top - dy,
    bottom: drawn.bottom - dy,
  }
}

/**
 * A-11 / D-18: corrimientos (en % de la caja de la obra) que dejan cada píxel de la obra (`rest`,
 * sin corrimiento; el marco va adentro de la caja) dentro de `area`. Más alta que el área: apoyada
 * en la línea (vertical fijo). Más ancha (un estante guardado angosto, AC-dom-68): centrada. Sin
 * caja medida: solo el corrimiento 0.
 */
export function offsetRange(rest: Box, area: Box): OffsetRange {
  const w = width(rest)
  const h = height(rest)
  if (!(w > 0) || !(h > 0)) {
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

/*
 * D-17/D-18 precisadas el 2026-12-09 ("largo automático", decisión del dueño) y el 2026-12-10
 * ("carrusel controlado", decisión del dueño). En un estante de SERIE (los de obra nunca), el área
 * de las obras a lo ancho es la PISTA de la fila, no la caja visible del estante. La pista arranca
 * en el borde izquierdo de la fila (sin desplazar) y mide lo que ocupan las obras en su lugar
 * natural, más lo que alguna se haya corrido más allá del final: no tiene un final fijo (correr una
 * obra más allá la alarga, traerla de vuelta la acorta; el `translate` de la obra estira el
 * desplazamiento de la fila). Desde el 2026-12-10 vale aunque las obras entren: la artista puede
 * llevar una obra más allá del borde derecho y así CREA el carrusel (con el tamaño de estante que
 * quiera); traerla adentro lo saca. Hay carrusel cuando la pista es más larga que la fila visible.
 * Antes el área era la caja visible y el reacomodo (`FIT_ITEMS`) traía TODAS las obras de la serie
 * a la página visible al mover una sola (bug del dueño, 2026-12-09).
 */

/** Bordes horizontales de la fila visible (px), para el arrastre y el desplazamiento automático. */
export interface Span {
  left: number
  right: number
}

/** Holgura de redondeo del navegador al comparar anchos (px). */
const OVERFLOW_EPSILON = 1

/**
 * D-17 (precisada el 2026-12-10): ¿hay carrusel? Sí si la pista (`trackWidth`, lo que se desplaza la
 * fila: el `scrollWidth`, que ya suma las obras corridas más allá del final) es más larga que la
 * fila visible, sea porque las obras no entran o porque la artista corrió una más allá del borde.
 */
export function trackOverflows(trackWidth: number, visibleWidth: number): boolean {
  return visibleWidth > 0 && trackWidth > visibleWidth + OVERFLOW_EPSILON
}

/**
 * D-17/D-18 (largo automático): las dos áreas de un estante de serie a partir del área de la fila
 * visible (`row`, `placementArea` de la caja) y el principio de la pista.
 * - `range`: dónde puede quedar la obra (teclado, reacomodo, soltar): desde el principio de la
 *   pista, sin final a la derecha; el alto, el de siempre.
 * - `drag`: mientras se arrastra, la obra no sale de la fila visible; para ir más allá, la fila se
 *   desplaza sola (`autoScrollTick`) y el corrimiento suma lo desplazado.
 */
export function carouselAreas(row: Box, trackLeft: number): { range: Box; drag: Box } {
  return { range: { ...row, left: trackLeft, right: Infinity }, drag: row }
}

/*
 * Desplazamiento automático controlado (AC-car-14, dueño 2026-12-10). Antes avanzaba hasta 20 px
 * POR CUADRO (1200 px/s a 60 Hz, el doble a 120 Hz) apenas el puntero tocaba la franja: la pista
 * crecía sin control y volver era igual de brusco. Ahora:
 * - va en px por SEGUNDO (con el tiempo entre cuadros), igual a cualquier frecuencia de pantalla;
 * - la velocidad sube con la profundidad del puntero en la franja, en rampa cuadrática (control
 *   fino cerca del borde de adentro): de `AUTO_SCROLL_MIN_SPEED` a `AUTO_SCROLL_MAX_SPEED`;
 * - arranca recién después de `AUTO_SCROLL_DELAY` ms en la franja (pasar por el borde o soltar una
 *   obra junto al borde no desplaza nada); salir de la franja lo frena en el acto;
 * - un cuadro largo (pestaña en segundo plano) cuenta como mucho `AUTO_SCROLL_MAX_FRAME` ms;
 * - devuelve px enteros y guarda la fracción (el navegador redondea `scrollLeft`: a 40 px/s un
 *   cuadro es menos de 1 px).
 */

/** Ancho (px) junto a cada borde de la fila donde arrastrar desplaza el carrusel solo. */
export const AUTO_SCROLL_EDGE = 48
/** Velocidad apenas adentro de la franja (px/s). */
export const AUTO_SCROLL_MIN_SPEED = 40
/** Tope (px/s), con el puntero en el borde o más afuera: unos 2 a 3 obras chicas por segundo. */
export const AUTO_SCROLL_MAX_SPEED = 320
/** Tiempo (ms) en la franja antes de que la fila empiece a desplazarse. */
export const AUTO_SCROLL_DELAY = 300
/** Lo más que cuenta un cuadro (ms): sin saltos después de una pausa. */
export const AUTO_SCROLL_MAX_FRAME = 50

/**
 * AC-car-14: velocidad (px/s) del desplazamiento automático con el puntero en `pointerX`: 0 lejos
 * de los bordes; en la franja, más rápido cuanto más adentro (rampa cuadrática), con tope en el
 * borde y más afuera. Positivo = hacia el final.
 */
export function autoScrollSpeed(pointerX: number, visible: Span): number {
  const depthRight = pointerX - (visible.right - AUTO_SCROLL_EDGE)
  const depthLeft = visible.left + AUTO_SCROLL_EDGE - pointerX
  const speed = (depth: number) => {
    const t = Math.min(AUTO_SCROLL_EDGE, depth) / AUTO_SCROLL_EDGE
    return fix(AUTO_SCROLL_MIN_SPEED + (AUTO_SCROLL_MAX_SPEED - AUTO_SCROLL_MIN_SPEED) * t * t)
  }
  if (depthRight > 0) return speed(depthRight)
  if (depthLeft > 0) return -speed(depthLeft)
  return 0
}

/** Estado del desplazamiento automático entre cuadros. */
export interface AutoScrollState {
  /** Desde cuándo (ms) el puntero está en la franja (`null`: afuera). */
  since: number | null
  /** Hora (ms) del cuadro anterior. */
  last: number | null
  /** Fracción de px que quedó sin desplazar. */
  carry: number
  /** Borde en el que está: 1 el final, −1 el principio, 0 ninguno. */
  dir: -1 | 0 | 1
}

export const AUTO_SCROLL_IDLE: AutoScrollState = { since: null, last: null, carry: 0, dir: 0 }

/**
 * AC-car-14: un cuadro del desplazamiento automático (`now` en ms, el de `requestAnimationFrame`):
 * cuántos px enteros desplazar la fila (`delta`, positivo = hacia el final) y el estado siguiente.
 */
export function autoScrollTick(
  state: AutoScrollState,
  pointerX: number,
  visible: Span,
  now: number,
): { state: AutoScrollState; delta: number } {
  const speed = autoScrollSpeed(pointerX, visible)
  if (speed === 0) return { state: { ...AUTO_SCROLL_IDLE, last: now }, delta: 0 }
  const dir = speed > 0 ? 1 : -1
  const since = state.dir === dir && state.since !== null ? state.since : now
  if (now - since < AUTO_SCROLL_DELAY) {
    return { state: { since, last: now, carry: 0, dir }, delta: 0 }
  }
  const dt = Math.min(AUTO_SCROLL_MAX_FRAME, Math.max(0, now - (state.last ?? now)))
  const carry = state.carry + (speed * dt) / 1000
  const delta = Math.trunc(carry) + 0
  return { state: { since, last: now, carry: carry - delta, dir }, delta }
}

/**
 * Lo que hay que desplazar la fila para que se vea la obra `box` (después de correrla con el
 * teclado más allá de la página visible). 0 si ya se ve; si es más ancha que la vista, se alinea
 * su principio.
 */
export function revealScroll(box: Span, visible: Span): number {
  if (box.left < visible.left || box.right - box.left > visible.right - visible.left)
    return fix(box.left - visible.left)
  if (box.right > visible.right) return fix(box.right - visible.right)
  return 0
}
