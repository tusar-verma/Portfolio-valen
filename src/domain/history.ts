/** Pila inmutable de deshacer/rehacer (A-42). Pura; la usa el modo edición (Fase 3). */

/** Historial inmutable para deshacer/rehacer (A-42). */
export interface History<T> {
  readonly past: readonly T[]
  readonly present: T
  readonly future: readonly T[]
  readonly limit: number
}

export function createHistory<T>(initial: T, limit = 100): History<T> {
  return { past: [], present: initial, future: [], limit }
}

/** Un cambio nuevo borra el rehacer y recorta el pasado al límite. */
export function push<T>(h: History<T>, state: T): History<T> {
  const past = [...h.past, h.present].slice(-h.limit)
  return { ...h, past, present: state, future: [] }
}

export const canUndo = <T>(h: History<T>): boolean => h.past.length > 0
export const canRedo = <T>(h: History<T>): boolean => h.future.length > 0
export const present = <T>(h: History<T>): T => h.present

export function undo<T>(h: History<T>): History<T> {
  if (!canUndo(h)) return h
  return {
    ...h,
    past: h.past.slice(0, -1),
    present: h.past[h.past.length - 1] as T,
    future: [h.present, ...h.future],
  }
}

export function redo<T>(h: History<T>): History<T> {
  if (!canRedo(h)) return h
  return {
    ...h,
    past: [...h.past, h.present],
    present: h.future[0] as T,
    future: h.future.slice(1),
  }
}
