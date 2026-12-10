/**
 * Borrador local del modo edición (spec `edit-mode.md`, "Borrador local"; decisión tomada 5).
 *
 * El layout presente se guarda en `localStorage` con la clave `edit:area:{id}:v{layoutVersion}`:
 * cubre lo que la guarda de cambios no puede frenar (atrás/adelante del navegador, un cierre
 * inesperado). Solo vale para la MISMA versión: si la sala cambió desde entonces, se descarta.
 *
 * Nunca lanza: sin `localStorage` (modo privado, cuota llena) el editor sigue sin borrador.
 */

import type { EditLayout } from './reducer'

/** Lo mínimo de `Storage` que se usa (para probar en Node con uno de mentira). */
export type DraftStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem' | 'key' | 'length'>

export interface LocalDraft {
  /** `Date.now()` del último guardado. */
  savedAt: number
  layout: EditLayout
}

const PREFIX = 'edit:area:'

export function draftKey(areaId: number, version: number): string {
  return `${PREFIX}${areaId}:v${version}`
}

/** `localStorage` si existe y se puede escribir; si no, `null`. */
export function getDraftStorage(): DraftStorage | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null
    const probe = `${PREFIX}probe`
    window.localStorage.setItem(probe, '1')
    window.localStorage.removeItem(probe)
    return window.localStorage
  } catch {
    return null
  }
}

/** Guarda el borrador. `false` si no se pudo (cuota, modo privado). */
export function writeDraft(
  storage: DraftStorage,
  areaId: number,
  version: number,
  layout: EditLayout,
  now = Date.now(),
): boolean {
  try {
    const value: LocalDraft = { savedAt: now, layout }
    storage.setItem(draftKey(areaId, version), JSON.stringify(value))
    return true
  } catch {
    return false
  }
}

/** El borrador de esta versión, o `null`. Uno roto se borra. */
export function readDraft(
  storage: DraftStorage,
  areaId: number,
  version: number,
): LocalDraft | null {
  const key = draftKey(areaId, version)
  try {
    const raw = storage.getItem(key)
    if (raw === null) return null
    const parsed = JSON.parse(raw) as Partial<LocalDraft>
    if (typeof parsed.savedAt !== 'number' || !Array.isArray(parsed.layout)) {
      storage.removeItem(key)
      return null
    }
    return { savedAt: parsed.savedAt, layout: parsed.layout }
  } catch {
    try {
      storage.removeItem(key)
    } catch {
      // sin almacenamiento: nada que limpiar
    }
    return null
  }
}

export function clearDraft(storage: DraftStorage, areaId: number, version: number): void {
  try {
    storage.removeItem(draftKey(areaId, version))
  } catch {
    // sin almacenamiento: nada que limpiar
  }
}

/** Lo que hay en `localStorage` para esta sala al abrirla (solo lectura). */
export interface DraftInspection {
  /** Borrador de esta versión con cambios respecto de lo guardado: se ofrece recuperarlo. */
  offer: LocalDraft | null
  /** Hay un borrador de esta versión igual a lo guardado (no hay nada que ofrecer; se borra). */
  redundant: boolean
  /** Cuántos borradores de OTRAS versiones hay (se borran y se avisa). */
  stale: number
}

/**
 * Mira los borradores de la sala sin tocar nada (se puede llamar dos veces, como hace React en modo
 * estricto con los inicializadores). `sameAsSaved` compara un layout con lo guardado.
 */
export function inspectDrafts(
  storage: DraftStorage | null,
  areaId: number,
  version: number,
  sameAsSaved: (layout: EditLayout) => boolean,
): DraftInspection {
  if (!storage) return { offer: null, redundant: false, stale: 0 }
  const found = peekDraft(storage, areaId, version)
  let stale = 0
  try {
    const mine = `${PREFIX}${areaId}:v`
    const keep = draftKey(areaId, version)
    for (let i = 0; i < storage.length; i++) {
      const key = storage.key(i)
      if (key && key.startsWith(mine) && key !== keep) stale += 1
    }
  } catch {
    stale = 0
  }
  const redundant = !!found && sameAsSaved(found.layout)
  return { offer: found && !redundant ? found : null, redundant, stale }
}

/** Como `readDraft`, pero sin borrar uno roto. */
function peekDraft(storage: DraftStorage, areaId: number, version: number): LocalDraft | null {
  try {
    const raw = storage.getItem(draftKey(areaId, version))
    if (raw === null) return null
    const parsed = JSON.parse(raw) as Partial<LocalDraft>
    if (typeof parsed.savedAt !== 'number' || !Array.isArray(parsed.layout)) return null
    return { savedAt: parsed.savedAt, layout: parsed.layout }
  } catch {
    return null
  }
}

/**
 * Borra los borradores de OTRAS versiones de esta sala (la sala cambió desde entonces) y devuelve
 * cuántos borró, para avisar.
 */
export function purgeStaleDrafts(storage: DraftStorage, areaId: number, version: number): number {
  try {
    const mine = `${PREFIX}${areaId}:v`
    const keep = draftKey(areaId, version)
    const stale: string[] = []
    for (let i = 0; i < storage.length; i++) {
      const key = storage.key(i)
      if (key && key.startsWith(mine) && key !== keep) stale.push(key)
    }
    stale.forEach((key) => storage.removeItem(key))
    return stale.length
  } catch {
    return 0
  }
}
