/**
 * Reducer puro del modo edición (spec `edit-mode.md`, "Reducer"; A-42, A-31, AC-dom-09).
 *
 * - El layout editable (`EditLayout` = la lista de `EditShelf`) vive en un historial de
 *   `src/domain/history.ts`: una entrada por gesto, 100 pasos (decisión 3).
 * - Antes de empujar un estado, el estante que cambió se valida con el dominio (límites de la grilla
 *   y choques con estantes y cartelas). Si no vale, el estado no cambia y queda el mensaje del
 *   `DomainError`. El servidor vuelve a validar todo al guardar (P3.T5).
 * - D-18 / AC-dom-68: un estante no puede quedar más angosto que su obra más ancha. Se mira solo
 *   cuando el gesto lo empeora (achicar el estante o agrandar una obra): un estante guardado que ya
 *   era angosto no bloquea los demás gestos.
 * - `dirty` no se guarda: se deriva de `layoutDiff(baseline, present)`.
 * - `SELECT` y `TOGGLE_VISITOR` no entran al historial.
 * - P4.T4 (spec `content-flows.md`): `CONTENT_APPLIED` toma el `state` que devuelve una acción de
 *   contenido como punto de partida nuevo y **reinicia el historial** (decisión 13); el modo
 *   "ubicar" (`PLACE_START` / `PLACE_CANCEL`) tampoco entra al historial (AC-flow-24).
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
import { clampOffset, clampScale } from '@/domain/work-size'
import type { GridRect, ShelfItem } from '@/domain/types'
import type { AreaEditState } from '@/server/queries/area-edit'
import {
  assertViewFits,
  projectShelf,
  shelfMinColumns,
  type EditShelf,
} from '@/server/queries/project-shelf'

export type EditLayout = EditShelf[]

export type SaveStatus = 'idle' | 'saving' | 'error' | 'conflict'

/**
 * Botón de un mensaje que dispara un flujo de contenido (P4.T4): "Ubicar de nuevo" (F-06 → F-03/F-05)
 * y "Deshacer archivado" (F-07, decisión 11). Son datos: el que los ejecuta es `ContentFlows`.
 */
export type MessageAction =
  | { type: 'place'; kind: 'work' | 'series'; id: number; title: string; label: string }
  | { type: 'undo-archive'; workId: number; title: string; grid: GridRect | null; label: string }

export interface EditMessage {
  /** Cambia en cada mensaje: la región viva repite aunque el texto sea el mismo. */
  id: number
  tone: 'info' | 'error'
  text: string
  /** Links que acompañan al mensaje (p. ej. lo que quedó sin ubicar, en el admin). */
  links?: { href: string; label: string }[]
  /** Botones de flujos de contenido (solo se dibujan si el editor tiene `ContentFlows`). */
  actions?: MessageAction[]
}

/**
 * Modo "ubicar" (F-03, F-05, F-08): qué se ubica y con qué tamaño (el fantasma). `restore` = la obra
 * está archivada y se restaura al ubicarla (F-08).
 */
export interface PlacingTarget {
  kind: 'work' | 'series'
  id: number
  title: string
  size: { w: number; h: number }
  restore: boolean
}

/** R-11: lo que quedó sin estante al guardar (lo devuelve `saveAreaLayout`). */
export interface UnplacedItem {
  kind: 'work' | 'series'
  id: number
  title: string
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
  save: {
    status: SaveStatus
    code?: string
    currentVersion?: number
    /** Mientras guarda: el layout que se mandó (lo editado después no se pisa al terminar). */
    sent?: EditLayout
  }
  message: EditMessage | null
  /** Modo "ubicar" activo (no entra al historial; mientras dura, el layout no se edita). */
  placing: PlacingTarget | null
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
  /**
   * AC-edit-39 / D-18: reacomodo de obras que quedaron fuera del área de las obras después de un
   * gesto (escala, estante más angosto). Lo despacha el `ItemAdjuster` midiendo; corrige el presente
   * sin sumar un paso (un "deshacer" vuelve atrás el gesto y el reacomodo juntos).
   */
  | { type: 'FIT_ITEMS'; id: number; items: { work: number; offsetX: number; offsetY: number }[] }
  | { type: 'REMOVE_SHELF'; id: number }
  | { type: 'UNDO' }
  | { type: 'REDO' }
  | { type: 'DISCARD' }
  | { type: 'RESTORE_DRAFT'; layout: EditLayout }
  | { type: 'SELECT'; id: number | null }
  | { type: 'TOGGLE_VISITOR' }
  | { type: 'SAVE_START' }
  | { type: 'SAVE_OK'; state: AreaEditState; unplaced?: UnplacedItem[] }
  | { type: 'SAVE_FAIL'; code: string; message: string }
  | { type: 'SAVE_CONFLICT'; currentVersion: number }
  | { type: 'NOTIFY'; tone: EditMessage['tone']; text: string }
  /**
   * P4.T4 / AC-flow-24: una acción de contenido terminó (o se recargó la sala tras un conflicto).
   * `state` es el punto de partida nuevo: reemplaza `baseline`, reinicia el historial y selecciona
   * `select` si está en la sala. La versión la trae `state` (el cliente nunca la calcula, A-44').
   */
  | {
      type: 'CONTENT_APPLIED'
      state: AreaEditState
      select?: number | null
      text: string
      tone?: EditMessage['tone']
      actions?: MessageAction[]
    }
  | { type: 'PLACE_START'; target: PlacingTarget }
  | { type: 'PLACE_CANCEL' }

/** Límite del historial (decisión 3: 100 pasos, uno por gesto). */
export const HISTORY_LIMIT = 100

// A-11 / D-18: rangos y recortes de escala y corrimiento (viven en el dominio)
export {
  clampOffset,
  clampScale,
  OFFSET_LIMIT,
  OFFSET_STEP,
  SCALE_MAX,
  SCALE_MIN,
  SCALE_STEP,
} from '@/domain/work-size'

let messageSeq = 0

function message(
  tone: EditMessage['tone'],
  text: string,
  links?: EditMessage['links'],
  actions?: MessageAction[],
): EditMessage {
  messageSeq += 1
  return {
    id: messageSeq,
    tone,
    text,
    ...(links && links.length > 0 ? { links } : {}),
    ...(actions && actions.length > 0 ? { actions } : {}),
  }
}

/** "«A»", "«A» y «B»", "«A», «B» y «C»". */
function titles(list: string[]): string {
  const quoted = list.map((t) => `«${t}»`)
  return quoted.length <= 1
    ? (quoted[0] ?? '')
    : `${quoted.slice(0, -1).join(', ')} y ${quoted[quoted.length - 1]}`
}

/**
 * Mensaje de "Guardado" (spec `edit-mode.md`, "Al guardar"): si se quitaron estantes, nombra lo que
 * quedó sin ubicar (R-11, F-06) con un link a su ficha del admin y, desde P4.T4 (AC-flow-32), el
 * botón "Ubicar de nuevo" (modo ubicar en esta sala, sin navegar).
 */
function savedMessage(unplaced: UnplacedItem[] = []): EditMessage {
  if (unplaced.length === 0) return message('info', 'Guardado.')
  const verb = unplaced.length === 1 ? 'quedó' : 'quedaron'
  return message(
    'info',
    `Guardado. ${titles(unplaced.map((u) => u.title))} ${verb} sin ubicar.`,
    unplaced.map((u) => ({
      href: `/admin/collections/${u.kind === 'work' ? 'works' : 'series'}/${u.id}`,
      label: `Abrir «${u.title}» en el admin`,
    })),
    unplaced.map((u) => ({
      type: 'place' as const,
      kind: u.kind,
      id: u.id,
      title: u.title,
      label: placeAgainLabel(u.title, unplaced.length),
    })),
  )
}

/** "Ubicar de nuevo" (uno solo) o "Ubicar de nuevo «X»" (varios: cada botón con su nombre). */
export function placeAgainLabel(title: string, count: number): string {
  return count === 1 ? 'Ubicar de nuevo' : `Ubicar de nuevo «${title}»`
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
    placing: null,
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

/**
 * D-18 / AC-dom-68: el motivo por el que `next` (el estante después del gesto) es más angosto que su
 * obra más ancha, o `null`. Solo si el gesto empeora las cosas respecto de `before`: achica el
 * estante o agranda el mínimo (escala). `label` nombra lo que no entra.
 */
function tooNarrow(
  before: EditShelf,
  next: EditShelf,
  catalog: EditState['catalog'],
  label: string,
): string | null {
  const view = projectShelf(next, catalog, 'editor')
  if (!view) return null
  const prev = projectShelf(before, catalog, 'editor')
  const worse =
    next.grid.w < before.grid.w || (prev !== null && shelfMinColumns(view) > shelfMinColumns(prev))
  if (!worse) return null
  try {
    assertViewFits(view, next.grid.w, label)
    return null
  } catch (error) {
    if (!isDomainError(error)) throw error
    return error.message
  }
}

/** D-18: agrandar una obra que ya no entraría en su estante (escala o "Restablecer" a 1). */
function itemTooNarrow(
  state: EditState,
  id: number,
  work: number,
  next: EditLayout,
): string | null {
  const before = findShelf(state, id)
  const after = next.find((s) => s.id === id)
  if (!before || !after) return null
  const title = state.catalog.works[work]?.title
  return tooNarrow(before, after, state.catalog, title ? `«${title}»` : 'La obra')
}

/** Rechazo de un gesto: el estado no cambia y queda el motivo. */
const reject = (state: EditState, text: string): EditState => ({
  ...state,
  message: message('error', text),
})

const sameJson = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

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
      // D-18: el estante no se achica por debajo de su obra
      const narrow = tooNarrow(
        shelf,
        { ...shelf, grid: action.grid },
        state.catalog,
        `«${shelfLabel(shelf, state.catalog)}»`,
      )
      if (narrow) return reject(state, narrow)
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
      // el orden nuevo manda: se arman los items en ese orden (conservando su ajuste) y se
      // reconcilian con la serie (AC-dom-13: orden del estante, nada ajeno)
      return commit(
        state,
        updateShelf(present(state), action.id, (s) => {
          const byWork = new Map(s.items.map((i) => [i.work, i]))
          const ordered = action.works.map(
            (work) => byWork.get(work) ?? { work, scale: 1, offsetX: 0, offsetY: 0 },
          )
          return { ...s, items: reconcileItems(series.works, ordered) }
        }),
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
      const narrow = itemTooNarrow(state, action.id, action.work, next)
      if (narrow) return reject(state, narrow)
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
      const narrow = itemTooNarrow(state, action.id, action.work, next)
      if (narrow) return reject(state, narrow)
      return commit(state, next)
    }

    case 'FIT_ITEMS': {
      // AC-edit-39: corrige el presente, no empuja historial
      if (!findShelf(state, action.id)) return state
      const next = updateShelf(present(state), action.id, (s) => ({
        ...s,
        items: action.items.reduce(
          (items, fit) =>
            withItem(items, fit.work, (item) => ({
              ...item,
              offsetX: clampOffset(fit.offsetX),
              offsetY: clampOffset(fit.offsetY),
            })),
          s.items,
        ),
      }))
      if (sameJson(next, present(state))) return state
      return { ...state, history: { ...state.history, present: next } }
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
      return { ...state, save: { status: 'saving', sent: present(state) } }

    case 'SAVE_OK': {
      // A-44': lo que devuelve el servidor es el nuevo punto de partida; el historial se conserva.
      // Si se siguió editando mientras guardaba, lo presente no se pisa (queda "con cambios").
      const { area, catalog, shelves } = action.state
      const untouched = state.save.sent === undefined || state.save.sent === present(state)
      return keepSelection({
        ...state,
        area,
        catalog,
        baseline: shelves,
        history: untouched ? { ...state.history, present: shelves } : state.history,
        save: { status: 'idle' },
        message: savedMessage(action.unplaced),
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

    case 'CONTENT_APPLIED': {
      // AC-flow-24 / decisión 13: punto de partida nuevo; deshacer no deshace una creación
      const { area, catalog, shelves } = action.state
      const select =
        action.select != null && shelves.some((s) => s.id === action.select) ? action.select : null
      return {
        ...state,
        area,
        catalog,
        baseline: shelves,
        history: createHistory(shelves, HISTORY_LIMIT),
        selection: select,
        save: { status: 'idle' },
        placing: null,
        message: message(action.tone ?? 'info', action.text, undefined, action.actions),
      }
    }

    case 'PLACE_START':
      // F-03 / F-08: no entra al historial; suelta la selección (el layout no se edita mientras dura)
      return { ...state, placing: action.target, selection: null, viewAsVisitor: false }

    case 'PLACE_CANCEL':
      return state.placing ? { ...state, placing: null } : state

    default: {
      const exhaustive: never = action
      return exhaustive
    }
  }
}

/**
 * Sin tocar el estado: el motivo por el que el dominio rechazaría `action`, o `null` si se acepta
 * (o no cambia nada). Lo usa el `GridEditor` para marcar en vivo una posición inválida mientras se
 * arrastra y para volver atrás react-grid-layout cuando se suelta en un lugar inválido (AC-edit-21).
 */
export function rejection(state: EditState, action: EditAction): string | null {
  const next = editReducer(state, action)
  if (next.history !== state.history) return null
  return next.message && next.message !== state.message && next.message.tone === 'error'
    ? next.message.text
    : null
}
