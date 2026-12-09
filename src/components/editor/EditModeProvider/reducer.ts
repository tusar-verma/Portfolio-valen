/**
 * Reducer puro del modo edición (spec `edit-mode.md`, "Reducer"; A-42, A-31, AC-dom-09).
 *
 * - El layout editable (`EditLayout` = la lista de `EditShelf`) vive en un historial de
 *   `src/domain/history.ts`: una entrada por gesto, 100 pasos (decisión 3).
 * - Antes de empujar un estado, el estante que cambió se valida con el dominio (límites de la grilla
 *   y choques con estantes y cartelas). Si no vale, el estado no cambia y queda el mensaje del
 *   `DomainError`. El servidor vuelve a validar todo al guardar (P3.T5).
 * - `dirty` no se guarda: se deriva de `layoutDiff(baseline, present)`.
 * - `SELECT` y `TOGGLE_VISITOR` no entran al historial.
 *
 * Sin React ni Payload: se prueba en `reducer.test.ts`.
 */

import { assertNoOverlap, assertWithinBounds, textRect, type PlacedRect } from '@/domain/grid'
import { isDomainError } from '@/domain/errors'
import { createHistory, push, redo, undo, type History } from '@/domain/history'
import {
  layoutDiff,
  type EditableShelf,
  type LayoutDiff,
  type SavedShelf,
} from '@/domain/layout-diff'
import { reconcileItems } from '@/domain/series'
import type { GridRect, ShelfItem } from '@/domain/types'
import type { AreaEditState } from '@/server/queries/area-edit'
import type { EditShelf } from '@/server/queries/project-shelf'

export type EditLayout = EditShelf[]

export type SaveStatus = 'idle' | 'saving' | 'error' | 'conflict'

export interface EditMessage {
  /** Cambia en cada mensaje: la región viva repite aunque el texto sea el mismo. */
  id: number
  tone: 'info' | 'error'
  text: string
}

export interface EditState {
  area: AreaEditState['area']
  catalog: AreaEditState['catalog']
  /** Lo guardado (lo que devolvió el servidor al cargar o al guardar). */
  baseline: EditLayout
  history: History<EditLayout>
  /** Id del estante seleccionado. */
  selection: number | null
  viewAsVisitor: boolean
  save: { status: SaveStatus; code?: string; currentVersion?: number }
  message: EditMessage | null
}

export type TextAnchor = EditShelf['text']['anchor']

export type EditAction =
  | { type: 'MOVE_RESIZE'; id: number; grid: GridRect }
  | { type: 'MOVE_TEXT'; id: number; freeGrid: GridRect }
  | { type: 'SET_TEXT'; id: number; anchor?: TextAnchor; span?: number | null }
  | { type: 'SET_SHELF_TYPE'; id: number; shelfType: number | null }
  | { type: 'SET_MAX_VISIBLE'; id: number; n: number | null }
  | { type: 'REORDER_ITEMS'; id: number; works: number[] }
  | {
      type: 'ADJUST_ITEM'
      id: number
      work: number
      scale?: number
      offsetX?: number
      offsetY?: number
    }
  | { type: 'RESET_ITEM'; id: number; work: number }
  | { type: 'REMOVE_SHELF'; id: number }
  | { type: 'UNDO' }
  | { type: 'REDO' }
  | { type: 'DISCARD' }
  | { type: 'RESTORE_DRAFT'; layout: EditLayout }
  | { type: 'SELECT'; id: number | null }
  | { type: 'TOGGLE_VISITOR' }
  | { type: 'SAVE_START' }
  | { type: 'SAVE_OK'; state: AreaEditState }
  | { type: 'SAVE_FAIL'; code: string; message: string }
  | { type: 'SAVE_CONFLICT'; currentVersion: number }
  | { type: 'NOTIFY'; tone: EditMessage['tone']; text: string }

/** Límite del historial (decisión 3: 100 pasos, uno por gesto). */
export const HISTORY_LIMIT = 100

/** A-11: escala de una obra en su estante. */
export const SCALE_MIN = 0.2
export const SCALE_MAX = 3
export const SCALE_STEP = 0.05
/** A-11: corrimiento en % de la caja de la obra. */
export const OFFSET_LIMIT = 100
export const OFFSET_STEP = 0.5

let messageSeq = 0

function message(tone: EditMessage['tone'], text: string): EditMessage {
  messageSeq += 1
  return { id: messageSeq, tone, text }
}

/** Estado inicial; `notice` es un aviso para mostrar al abrir (p. ej. borradores viejos descartados). */
export function initEditState(initial: AreaEditState, notice?: string): EditState {
  return {
    area: initial.area,
    catalog: initial.catalog,
    baseline: initial.shelves,
    history: createHistory(initial.shelves, HISTORY_LIMIT),
    selection: null,
    viewAsVisitor: false,
    save: { status: 'idle' },
    message: notice ? message('info', notice) : null,
  }
}

export const present = (state: EditState): EditLayout => state.history.present

/** Título de la obra o la serie del estante (para mensajes y `aria-label`). */
export function shelfLabel(shelf: EditShelf, catalog: EditState['catalog']): string {
  const title =
    shelf.kind === 'work'
      ? shelf.work !== null && catalog.works[shelf.work]?.title
      : shelf.series !== null && catalog.series[shelf.series]?.title
  return title || `Estante ${shelf.id}`
}

/** "«Título», columna 3, fila 10, 6 × 4" (columnas y filas contadas desde 1). */
export function describePosition(label: string, grid: GridRect): string {
  return `«${label}», columna ${grid.x + 1}, fila ${grid.y + 1}, ${grid.w} × ${grid.h}`
}

// ------------------------------------------------------------ diff y dirty

/**
 * Lo que se compara (y en P3.T5 se manda): grilla y los campos editables. La caja libre solo cuenta
 * con la cartela en `free`: ir a libre y volver no deja cambios fantasma.
 */
export function toSavedShelf(areaId: number, shelf: EditShelf): SavedShelf {
  return {
    id: shelf.id,
    area: areaId,
    kind: shelf.kind,
    work: shelf.work,
    series: shelf.series,
    grid: shelf.grid,
    extra: {
      shelfType: shelf.shelfType,
      maxVisible: shelf.maxVisible,
      items: shelf.items,
      text: {
        anchor: shelf.text.anchor,
        span: shelf.text.span,
        freeGrid: shelf.text.anchor === 'free' ? shelf.text.freeGrid : null,
      },
    },
  }
}

/** A-42: diferencias entre un layout guardado y uno editado. */
export function diffLayouts(areaId: number, baseline: EditLayout, edited: EditLayout): LayoutDiff {
  const saved = baseline.map((s) => toSavedShelf(areaId, s))
  const next: EditableShelf[] = edited.map((s) => toSavedShelf(areaId, s))
  return layoutDiff(saved, next)
}

/** A-42: diferencias entre lo guardado y lo presente. */
export function layoutChanges(state: EditState): LayoutDiff {
  return diffLayouts(state.area.id, state.baseline, present(state))
}

/** AC-edit-12: `dirty` = `layoutDiff(baseline, present)` tiene algo. */
export function isLayoutDirty(areaId: number, baseline: EditLayout, edited: EditLayout): boolean {
  const diff = diffLayouts(areaId, baseline, edited)
  return diff.create.length + diff.update.length + diff.remove.length > 0
}

export function isDirty(state: EditState): boolean {
  return isLayoutDirty(state.area.id, state.baseline, present(state))
}

// ------------------------------------------------------------ validación

/** Cartela que ocupa celdas: solo si se dibuja (AC-dom-09). */
function placed(shelf: EditShelf, catalog: EditState['catalog']): PlacedRect {
  return {
    id: shelf.id,
    grid: shelf.grid,
    label: shelfLabel(shelf, catalog),
    text: shelf.text.hasContent
      ? { anchor: shelf.text.anchor, span: shelf.text.span, freeGrid: shelf.text.freeGrid }
      : null,
  }
}

/**
 * A-31 / AC-dom-09: el estante `id` (su grilla y su cartela) contra los demás. Se valida solo lo que
 * cambió: si lo guardado ya traía un choque entre otros dos estantes, no bloquea toda la sala (el
 * servidor valida el layout entero al guardar).
 */
function assertShelfValid(layout: EditLayout, id: number, catalog: EditState['catalog']): void {
  const mine = layout.find((s) => s.id === id)
  if (!mine) return
  assertWithinBounds(mine.grid)
  const me = placed(mine, catalog)
  assertNoOverlap(
    me.grid,
    layout.filter((s) => s.id !== id).map((s) => placed(s, catalog)),
    undefined,
    me.text,
  )
}

// ------------------------------------------------------------ helpers

const sameJson = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

const roundTo = (value: number, step: number) => Math.round(value / step) * step
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))

/** A-11: escala en [0,2; 3] en pasos de 0,05 (sin errores de coma flotante). */
export function clampScale(value: number): number {
  return Number(clamp(roundTo(value, SCALE_STEP), SCALE_MIN, SCALE_MAX).toFixed(2))
}

/** A-11: corrimiento en [-100; 100] % en pasos de 0,5. */
export function clampOffset(value: number): number {
  return clamp(roundTo(value, OFFSET_STEP), -OFFSET_LIMIT, OFFSET_LIMIT)
}

function updateShelf(
  layout: EditLayout,
  id: number,
  fn: (shelf: EditShelf) => EditShelf,
): EditLayout {
  return layout.map((s) => (s.id === id ? fn(s) : s))
}

/**
 * Empuja `next` como un paso del historial si cambió algo y, si hay `validate`, si el estante pasa
 * el dominio. Si no pasa, deja el estado igual con el mensaje del `DomainError`.
 */
function commit(
  state: EditState,
  next: EditLayout,
  opts: { validate?: number; ok?: string } = {},
): EditState {
  if (sameJson(next, present(state))) return state
  if (opts.validate !== undefined) {
    try {
      assertShelfValid(next, opts.validate, state.catalog)
    } catch (error) {
      if (!isDomainError(error)) throw error
      return { ...state, message: message('error', error.message) }
    }
  }
  return {
    ...state,
    history: push(state.history, next),
    // seguir editando después de un error de guardado vuelve a habilitar Guardar (no tras un conflicto)
    save: state.save.status === 'error' ? { status: 'idle' } : state.save,
    message: opts.ok ? message('info', opts.ok) : null,
  }
}

/** La selección sobrevive a deshacer/rehacer solo si el estante sigue en la sala. */
function keepSelection(state: EditState): EditState {
  const { selection } = state
  return selection !== null && !present(state).some((s) => s.id === selection)
    ? { ...state, selection: null }
    : state
}

function findShelf(state: EditState, id: number): EditShelf | undefined {
  return present(state).find((s) => s.id === id)
}

function withItem(items: ShelfItem[], work: number, fn: (item: ShelfItem) => ShelfItem) {
  const current = items.find((i) => i.work === work) ?? { work, scale: 1, offsetX: 0, offsetY: 0 }
  const next = fn(current)
  return items.some((i) => i.work === work)
    ? items.map((i) => (i.work === work ? next : i))
    : [...items, next]
}

// ------------------------------------------------------------ reducer

export function editReducer(state: EditState, action: EditAction): EditState {
  switch (action.type) {
    case 'MOVE_RESIZE': {
      const shelf = findShelf(state, action.id)
      if (!shelf) return state
      const next = updateShelf(present(state), action.id, (s) => ({ ...s, grid: action.grid }))
      return commit(state, next, {
        validate: action.id,
        ok: describePosition(shelfLabel(shelf, state.catalog), action.grid),
      })
    }

    case 'MOVE_TEXT': {
      const next = updateShelf(present(state), action.id, (s) => ({
        ...s,
        text: { ...s.text, anchor: 'free', freeGrid: action.freeGrid },
      }))
      return commit(state, next, { validate: action.id })
    }

    case 'SET_TEXT': {
      const next = updateShelf(present(state), action.id, (s) => {
        const anchor = action.anchor ?? s.text.anchor
        const span = action.span === undefined ? s.text.span : action.span
        // al pasar a libre, la caja arranca donde se dibuja hoy la cartela: no se mueve nada
        const freeGrid =
          anchor === 'free' && s.text.anchor !== 'free'
            ? textRect(s.grid, s.text.anchor, s.text.span, s.text.freeGrid)
            : s.text.freeGrid
        return { ...s, text: { ...s.text, anchor, span, freeGrid } }
      })
      return commit(state, next, { validate: action.id })
    }

    case 'SET_SHELF_TYPE': {
      const next = updateShelf(present(state), action.id, (s) => ({
        ...s,
        shelfType: action.shelfType,
      }))
      return commit(state, next)
    }

    case 'SET_MAX_VISIBLE': {
      const shelf = findShelf(state, action.id)
      if (!shelf || shelf.kind !== 'series') return state
      const n = action.n
      if (n !== null && (!Number.isInteger(n) || n < 1)) {
        return {
          ...state,
          message: message(
            'error',
            'Obras visibles: un número entero de 1 en adelante, o vacío para todas.',
          ),
        }
      }
      return commit(
        state,
        updateShelf(present(state), action.id, (s) => ({ ...s, maxVisible: n })),
      )
    }

    case 'REORDER_ITEMS': {
      // D-14: el orden de las obras de una serie en su estante; qué obras hay lo dice la serie
      const shelf = findShelf(state, action.id)
      const series = shelf?.series != null ? state.catalog.series[shelf.series] : undefined
      if (!shelf || shelf.kind !== 'series' || !series) return state
      const sameSet =
        action.works.length === series.works.length &&
        new Set(action.works).size === action.works.length &&
        action.works.every((w) => series.works.includes(w))
      if (!sameSet) return state
      return commit(
        state,
        updateShelf(present(state), action.id, (s) => ({
          ...s,
          items: reconcileItems(action.works, s.items),
        })),
      )
    }

    case 'ADJUST_ITEM': {
      // A-11
      const next = updateShelf(present(state), action.id, (s) => ({
        ...s,
        items: withItem(s.items, action.work, (item) => ({
          work: item.work,
          scale: action.scale === undefined ? item.scale : clampScale(action.scale),
          offsetX: action.offsetX === undefined ? item.offsetX : clampOffset(action.offsetX),
          offsetY: action.offsetY === undefined ? item.offsetY : clampOffset(action.offsetY),
        })),
      }))
      return commit(state, next)
    }

    case 'RESET_ITEM': {
      const next = updateShelf(present(state), action.id, (s) => ({
        ...s,
        items: withItem(s.items, action.work, () => ({
          work: action.work,
          scale: 1,
          offsetX: 0,
          offsetY: 0,
        })),
      }))
      return commit(state, next)
    }

    case 'REMOVE_SHELF': {
      // F-06 / R-11: sale de la grilla; al guardar se borra el estante, nunca la obra ni la serie
      const shelf = findShelf(state, action.id)
      if (!shelf) return state
      const status =
        shelf.kind === 'work'
          ? shelf.work !== null && state.catalog.works[shelf.work]?.status
          : shelf.series !== null && state.catalog.series[shelf.series]?.status
      const label = shelfLabel(shelf, state.catalog)
      const after = status === 'published' ? 'sigue publicada' : 'no se borra'
      const next = commit(
        state,
        present(state).filter((s) => s.id !== action.id),
        { ok: `Al guardar, «${label}» queda sin ubicar (${after}).` },
      )
      return keepSelection(next)
    }

    case 'UNDO':
    case 'REDO': {
      const history = action.type === 'UNDO' ? undo(state.history) : redo(state.history)
      if (history === state.history) return state
      const text = action.type === 'UNDO' ? 'Se deshizo el último cambio.' : 'Se rehízo el cambio.'
      return keepSelection({ ...state, history, message: message('info', text) })
    }

    case 'DISCARD': {
      // decisión 4: volver a lo guardado es un paso más (se puede deshacer), sin confirmación
      if (!isDirty(state)) return state
      const next = commit(state, state.baseline, {
        ok: 'Se descartaron los cambios sin guardar (se puede deshacer).',
      })
      return keepSelection(next)
    }

    case 'RESTORE_DRAFT':
      // decisión 5: recuperar el borrador local es un paso del historial
      return keepSelection(
        commit(state, action.layout, { ok: 'Se recuperaron los cambios sin guardar.' }),
      )

    case 'SELECT':
      if (action.id !== null && !findShelf(state, action.id)) return state
      return state.selection === action.id ? state : { ...state, selection: action.id }

    case 'TOGGLE_VISITOR':
      // R-16: "ver como visitante" no edita; suelta la selección
      return { ...state, viewAsVisitor: !state.viewAsVisitor, selection: null }

    case 'SAVE_START':
      return { ...state, save: { status: 'saving' } }

    case 'SAVE_OK': {
      // A-44': lo que devuelve el servidor es el nuevo punto de partida; el historial se conserva
      const { area, catalog, shelves } = action.state
      return keepSelection({
        ...state,
        area,
        catalog,
        baseline: shelves,
        history: { ...state.history, present: shelves },
        save: { status: 'idle' },
        message: message('info', 'Guardado.'),
      })
    }

    case 'SAVE_FAIL':
      return {
        ...state,
        save: { status: 'error', code: action.code },
        message: message('error', action.message),
      }

    case 'SAVE_CONFLICT':
      return { ...state, save: { status: 'conflict', currentVersion: action.currentVersion } }

    case 'NOTIFY':
      return { ...state, message: message(action.tone, action.text) }

    default: {
      const exhaustive: never = action
      return exhaustive
    }
  }
}
