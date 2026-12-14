/**
 * Borrador local del editor de la entrada (spec `entrance-editor.md`, "Historial y borrador"): la
 * escena que se está editando, en `localStorage` con la clave `edit:entrance:v{layoutVersion}`. Solo
 * vale para la misma versión; los de otra versión se borran (con aviso). Nunca lanza.
 */

import type { EntranceDoc } from '@/domain/scene'
import { parseEntranceDoc } from '@/server/entrance/save-input'

import type { DraftStorage } from '../EditModeProvider/localDraft'

const PREFIX = 'edit:entrance:v'

export const entranceDraftKey = (version: number) => `${PREFIX}${version}`

export interface EntranceDraft {
  savedAt: number
  doc: EntranceDoc
}

export function writeEntranceDraft(
  storage: DraftStorage,
  version: number,
  doc: EntranceDoc,
  now = Date.now(),
): boolean {
  try {
    storage.setItem(entranceDraftKey(version), JSON.stringify({ savedAt: now, doc }))
    return true
  } catch {
    return false
  }
}

/** El borrador de esta versión (con una escena bien formada), o null. Uno roto se borra. */
export function readEntranceDraft(storage: DraftStorage, version: number): EntranceDraft | null {
  const key = entranceDraftKey(version)
  try {
    const raw = storage.getItem(key)
    if (!raw) return null
    const value = JSON.parse(raw) as { savedAt?: unknown; doc?: unknown }
    const doc = parseEntranceDoc(value.doc)
    if (!doc || typeof value.savedAt !== 'number') {
      storage.removeItem(key)
      return null
    }
    return { savedAt: value.savedAt, doc }
  } catch {
    try {
      storage.removeItem(key)
    } catch {
      // nada
    }
    return null
  }
}

export function clearEntranceDraft(storage: DraftStorage, version: number): void {
  try {
    storage.removeItem(entranceDraftKey(version))
  } catch {
    // nada
  }
}

/** Borra los borradores de otras versiones; devuelve cuántos. */
export function purgeOtherEntranceDrafts(storage: DraftStorage, version: number): number {
  const stale: string[] = []
  try {
    for (let i = 0; i < storage.length; i++) {
      const key = storage.key(i)
      if (key?.startsWith(PREFIX) && key !== entranceDraftKey(version)) stale.push(key)
    }
    for (const key of stale) storage.removeItem(key)
  } catch {
    return 0
  }
  return stale.length
}
