/**
 * Borrador local del editor de plano (spec `plan-editor.md`, "Historial, borrador y guarda"): el
 * museo que se está editando, en `localStorage` con la clave `edit:museum:v{layoutVersion}`. Solo
 * vale para la misma versión; los de otra versión se borran (con aviso). Nunca lanza.
 */

import { parseMuseumShape } from '@/server/museum/shape'
import type { MuseumGraph } from '@/domain/museum/types'

import type { DraftStorage } from '../EditModeProvider/localDraft'

const PREFIX = 'edit:museum:v'

export const museumDraftKey = (version: number) => `${PREFIX}${version}`

export interface MuseumDraft {
  savedAt: number
  graph: MuseumGraph
}

export function writeMuseumDraft(
  storage: DraftStorage,
  version: number,
  graph: MuseumGraph,
  now = Date.now(),
): boolean {
  try {
    storage.setItem(museumDraftKey(version), JSON.stringify({ savedAt: now, graph }))
    return true
  } catch {
    return false
  }
}

/** El borrador de esta versión (con un grafo bien formado), o null. Uno roto se borra. */
export function readMuseumDraft(storage: DraftStorage, version: number): MuseumDraft | null {
  const key = museumDraftKey(version)
  try {
    const raw = storage.getItem(key)
    if (!raw) return null
    const value = JSON.parse(raw) as { savedAt?: unknown; graph?: unknown }
    const shape = parseMuseumShape(value.graph)
    if (!shape.ok || typeof value.savedAt !== 'number') {
      storage.removeItem(key)
      return null
    }
    return { savedAt: value.savedAt, graph: shape.graph }
  } catch {
    try {
      storage.removeItem(key)
    } catch {
      // nada
    }
    return null
  }
}

export function clearMuseumDraft(storage: DraftStorage, version: number): void {
  try {
    storage.removeItem(museumDraftKey(version))
  } catch {
    // nada
  }
}

/** Borra los borradores de otras versiones; devuelve cuántos. */
export function purgeOtherMuseumDrafts(storage: DraftStorage, version: number): number {
  const stale: string[] = []
  try {
    for (let i = 0; i < storage.length; i++) {
      const key = storage.key(i)
      if (key?.startsWith(PREFIX) && key !== museumDraftKey(version)) stale.push(key)
    }
    for (const key of stale) storage.removeItem(key)
  } catch {
    return 0
  }
  return stale.length
}
