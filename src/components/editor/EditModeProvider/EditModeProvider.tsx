'use client'

/**
 * Estado del modo edición de una sala (spec `edit-mode.md`, "Capa de edición"; A-42, D-15).
 *
 * - `useReducer` con el reducer puro (`reducer.ts`): historial, validación con el dominio, `dirty`.
 * - D-15: `wide` = `matchMedia('(min-width: 1024px)')`; `null` antes de hidratar (se ve la sala
 *   pública, sin manijas, así no hay salto). Los cambios sin guardar viven en memoria: achicar y
 *   agrandar la ventana no los pierde.
 * - Borrador local (decisión 5): con ~500 ms de retardo, el layout presente va a `localStorage`; al
 *   abrir, si hay uno de la misma versión se ofrece recuperarlo; los de otras versiones se borran.
 * - Guardar: `onSave` (P3.T5: `AreaEditorShell` pasa la acción `saveAreaLayout`). Con éxito, lo
 *   guardado es el nuevo punto de partida (`SAVE_OK`) y se borra el borrador de la versión vieja;
 *   con `CONFLICT` (A-44') queda el diálogo "Recargar la sala" / "Cancelar" (`ConflictDialog`).
 *   Sin `onSave`, Guardar no está.
 * - Envuelve a los hijos con `UnsavedGuard` (links internos, `beforeunload`, "Salir").
 */

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
  useSyncExternalStore,
  type Dispatch,
  type ReactNode,
} from 'react'

import { canRedo, canUndo } from '@/domain/history'
import type { AreaEditState } from '@/server/queries/area-edit'

import { UnsavedGuard } from '../UnsavedGuard'
import {
  clearDraft,
  getDraftStorage,
  inspectDrafts,
  purgeStaleDrafts,
  writeDraft,
  type LocalDraft,
} from './localDraft'
import {
  editReducer,
  initEditState,
  isLayoutDirty,
  present,
  type EditAction,
  type EditLayout,
  type EditState,
  type UnplacedItem,
} from './reducer'

/** D-15: el editor solo existe desde 1024 px. */
export const WIDE_QUERY = '(min-width: 1024px)'

/** Retardo del borrador local (spec: ~500 ms). */
export const DRAFT_DELAY_MS = 500

export interface SaveInput {
  areaId: number
  /** A-44': la versión con la que se cargó (o la del último guardado). */
  expectedVersion: number
  shelves: EditLayout
}

export type SaveResult =
  | { ok: true; state: AreaEditState; unplaced?: UnplacedItem[]; alreadySaved?: boolean }
  | { ok: false; code: string; message: string; currentVersion?: number }

export type SaveLayout = (input: SaveInput) => Promise<SaveResult>

export interface EditModeValue {
  state: EditState
  dispatch: Dispatch<EditAction>
  layout: EditLayout
  dirty: boolean
  canUndo: boolean
  canRedo: boolean
  /** Hay una acción de guardar (P3.T5). */
  saveAvailable: boolean
  /** Guardar habilitado: hay acción, hay cambios, no está guardando ni en conflicto. */
  canSave: boolean
  /** Guarda; `true` si salió bien. */
  save: () => Promise<boolean>
  /** D-15: `null` antes de hidratar. */
  wide: boolean | null
  /** Borrador local de esta versión esperando "Recuperar · Descartar". */
  draftOffer: LocalDraft | null
  recoverDraft: () => void
  dismissDraft: () => void
  /** Borra el borrador local de esta versión (antes de recargar tras un conflicto, decisión 5). */
  dropLocalDraft: () => void
}

const EditModeContext = createContext<EditModeValue | null>(null)

/** El estado del modo edición; solo dentro de `EditModeProvider`. */
export function useEditMode(): EditModeValue {
  const value = useContext(EditModeContext)
  if (!value) throw new Error('useEditMode fuera de EditModeProvider')
  return value
}

/** Igual que `useEditMode`, pero `null` fuera del modo edición de una sala (barras de otras páginas). */
export function useOptionalEditMode(): EditModeValue | null {
  return useContext(EditModeContext)
}

function subscribeWide(onChange: () => void): () => void {
  if (typeof window.matchMedia !== 'function') return () => {}
  const query = window.matchMedia(WIDE_QUERY)
  query.addEventListener('change', onChange)
  return () => query.removeEventListener('change', onChange)
}

/** D-15. Sin `matchMedia` (jsdom) cuenta como pantalla ancha. */
function useWideScreen(): boolean | null {
  return useSyncExternalStore<boolean | null>(
    subscribeWide,
    () => (typeof window.matchMedia === 'function' ? window.matchMedia(WIDE_QUERY).matches : true),
    () => null,
  )
}

const sameLayout = (a: EditLayout, b: EditLayout) => JSON.stringify(a) === JSON.stringify(b)

export interface EditModeProviderProps {
  initial: AreaEditState
  /** `saveAreaLayout` (P3.T5). */
  onSave?: SaveLayout
  children: ReactNode
}

/** Aviso al abrir si había borradores de otra versión de la sala (decisión 5). */
export const STALE_DRAFT_NOTICE =
  'Había cambios sin guardar sobre una versión vieja de la sala; se descartaron.'

export function EditModeProvider({ initial, onSave, children }: EditModeProviderProps) {
  const areaId = initial.area.id
  const loadedVersion = initial.area.layoutVersion

  // Borrador local: se MIRA una sola vez al abrir (lectura pura; en el servidor no hay
  // `localStorage`). Lo que esto agrega a la barra se dibuja recién con `wide === true`, después de
  // hidratar: no hay diferencias entre el HTML del servidor y la hidratación.
  const [boot] = useState(() => {
    const storage = getDraftStorage()
    return {
      storage,
      ...inspectDrafts(storage, areaId, loadedVersion, (l) => sameLayout(l, initial.shelves)),
    }
  })
  const [state, dispatch] = useReducer(editReducer, initial, (i) =>
    initEditState(i, boot.stale > 0 ? STALE_DRAFT_NOTICE : undefined),
  )
  const [draftOffer, setDraftOffer] = useState<LocalDraft | null>(boot.offer)
  const wide = useWideScreen()
  const layout = present(state)
  const { baseline } = state
  const version = state.area.layoutVersion
  // solo depende de lo guardado y lo presente (no de la selección ni del mensaje)
  const dirty = useMemo(() => isLayoutDirty(areaId, baseline, layout), [areaId, baseline, layout])
  const storage = boot.storage
  // Bug 2026-12-09 (AC-edit-41): "Recargar la sala" borraba el borrador y recargaba, pero el retardo
  // de ~500 ms del último cambio seguía pendiente y lo volvía a escribir antes de que la página se
  // fuera: al volver aparecía "Había cambios sin guardar sobre una versión vieja".
  const dropped = useRef(false)

  // Al abrir: los borradores de otras versiones se borran (ya se avisó) y uno igual a lo guardado
  // no sirve.
  useEffect(() => {
    if (!storage) return
    purgeStaleDrafts(storage, areaId, loadedVersion)
    if (boot.redundant) clearDraft(storage, areaId, loadedVersion)
  }, [storage, areaId, loadedVersion, boot.redundant])

  // Cada cambio, con ~500 ms de retardo; sin cambios (descartar hasta quedar limpio), se borra.
  // Mientras se ofrece recuperar, el borrador guardado no se toca.
  useEffect(() => {
    if (!storage || draftOffer) return
    const timer = setTimeout(() => {
      // ya se descartó para irse ("Recargar la sala"): un retardo pendiente no lo vuelve a escribir
      if (dropped.current) return
      if (dirty) writeDraft(storage, areaId, version, layout)
      else clearDraft(storage, areaId, version)
    }, DRAFT_DELAY_MS)
    return () => clearTimeout(timer)
  }, [storage, draftOffer, dirty, layout, areaId, version])

  const recoverDraft = useCallback(() => {
    if (!draftOffer) return
    dispatch({ type: 'RESTORE_DRAFT', layout: draftOffer.layout })
    setDraftOffer(null)
  }, [draftOffer])

  const dismissDraft = useCallback(() => {
    if (storage) clearDraft(storage, areaId, version)
    setDraftOffer(null)
  }, [storage, areaId, version])

  // ---------------------------------------------------------- guardar
  const saveAvailable = !!onSave
  const status = state.save.status
  const canSave = saveAvailable && dirty && status !== 'saving' && status !== 'conflict'
  const { area } = state

  const save = useCallback(async (): Promise<boolean> => {
    if (!onSave || !canSave) return false
    dispatch({ type: 'SAVE_START' })
    try {
      const result = await onSave({
        areaId: area.id,
        expectedVersion: area.layoutVersion,
        shelves: layout,
      })
      if (result.ok) {
        dispatch({ type: 'SAVE_OK', state: result.state, unplaced: result.unplaced })
        // guardado con éxito: el borrador de la versión vieja ya no sirve
        if (storage) clearDraft(storage, area.id, area.layoutVersion)
        return true
      }
      if (result.code === 'CONFLICT') {
        dispatch({
          type: 'SAVE_CONFLICT',
          currentVersion: result.currentVersion ?? area.layoutVersion,
        })
        return false
      }
      dispatch({ type: 'SAVE_FAIL', code: result.code, message: result.message })
      return false
    } catch (error) {
      console.error(`[edit] save-failed area=${area.id}`, error)
      dispatch({
        type: 'SAVE_FAIL',
        code: 'INTERNAL',
        message: 'No se pudo guardar. Revisá la conexión y probá de nuevo.',
      })
      return false
    }
  }, [onSave, canSave, area, layout, storage])

  const dropLocalDraft = useCallback(() => {
    dropped.current = true
    if (storage) clearDraft(storage, areaId, version)
  }, [storage, areaId, version])

  const value: EditModeValue = {
    state,
    dispatch,
    layout,
    dirty,
    canUndo: canUndo(state.history),
    canRedo: canRedo(state.history),
    saveAvailable,
    canSave,
    save,
    wide,
    draftOffer,
    recoverDraft,
    dismissDraft,
    dropLocalDraft,
  }

  return (
    <EditModeContext.Provider value={value}>
      <UnsavedGuard dirty={dirty} onSaveAndContinue={saveAvailable ? save : undefined}>
        {children}
      </UnsavedGuard>
    </EditModeContext.Provider>
  )
}
