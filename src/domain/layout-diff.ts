/** Diferencia entre el layout guardado y el editado: crear, mover, borrar (A-42). Pura; la usa `saveAreaLayout` (Fase 3). */

import type { GridRect, Id, ShelfRef } from './types'

/** Estante editable: `extra` agrupa campos opcionales comparables (maxVisible, texto…). */
export type EditableShelf = ShelfRef & { extra?: Record<string, unknown> }
export type SavedShelf = EditableShelf & { id: Id }

export interface ShelfChanges {
  grid?: GridRect
  extra?: Record<string, unknown>
}

export interface LayoutDiff {
  create: EditableShelf[]
  update: { id: Id; changes: ShelfChanges }[]
  remove: Id[]
}

function deepEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false
  if (Array.isArray(a) !== Array.isArray(b)) return false
  const ka = Object.keys(a)
  const kb = Object.keys(b)
  return (
    ka.length === kb.length &&
    ka.every(
      (k) =>
        Object.hasOwn(b, k) &&
        deepEqual((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k]),
    )
  )
}

/** A-42 / AC-dom-65: diferencias entre el layout guardado y el editado (crear, mover, borrar). */
export function layoutDiff(saved: SavedShelf[], edited: EditableShelf[]): LayoutDiff {
  const savedById = new Map(saved.map((s) => [s.id, s]))
  const diff: LayoutDiff = { create: [], update: [], remove: [] }
  const keptIds = new Set<Id>()

  for (const item of edited) {
    const before = item.id === undefined ? undefined : savedById.get(item.id)
    if (!before || item.id === undefined) {
      diff.create.push(item)
      continue
    }
    keptIds.add(item.id)
    const changes: ShelfChanges = {}
    if (!deepEqual(before.grid, item.grid)) changes.grid = item.grid
    if (!deepEqual(before.extra, item.extra)) changes.extra = item.extra
    if (Object.keys(changes).length > 0) diff.update.push({ id: item.id, changes })
  }
  diff.remove = saved.filter((s) => !keptIds.has(s.id)).map((s) => s.id)
  return diff
}
