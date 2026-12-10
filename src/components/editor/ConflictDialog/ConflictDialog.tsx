'use client'

/**
 * Conflicto al guardar (spec `edit-mode.md`, "Al guardar"; A-44', decisión tomada 6).
 *
 * Con `save.status === 'conflict'` (la sala cambió en otra pestaña o en el admin):
 * - diálogo modal "Esta sala cambió…" con `Recargar la sala` (pierde los cambios) · `Cancelar`
 *   (sigue viendo sus cambios; Guardar queda bloqueado hasta recargar). Sin "guardar igual" ni rebase.
 * - foco inicial en `Cancelar` (la acción segura), Esc = Cancelar y el foco vuelve adonde estaba.
 * - tras Cancelar queda un aviso en la barra con el mismo `Recargar la sala`.
 *
 * Recargar borra el borrador local de esta versión (decisión 5) y recarga sin que la guarda de
 * cambios vuelva a preguntar (`useForceLeave`): la editora ya eligió perderlos.
 */

import { useEffect, useId, useRef, useState } from 'react'

import { useEditMode } from '../EditModeProvider'
import controls from '../lib/controls.module.css'
import { useForceLeave } from '../UnsavedGuard'
import styles from './ConflictDialog.module.css'

export const CONFLICT_TITLE = 'Esta sala cambió en otra pestaña o en el admin desde que la abriste.'
export const CONFLICT_BODY =
  'Para no pisar esos cambios, recargá la sala: vas a ver lo último guardado y se pierden tus cambios sin guardar.'

export interface ConflictDialogProps {
  /** Cómo se recarga (por defecto, `window.location.reload()`); los tests lo reemplazan. */
  onReload?: () => void
  /** Clase del aviso que queda en la barra tras "Cancelar" (la de los mensajes de la barra). */
  noteClassName?: string
}

export function ConflictDialog({ onReload, noteClassName = '' }: ConflictDialogProps) {
  const { state, dropLocalDraft } = useEditMode()
  const forceLeave = useForceLeave()
  const conflict = state.save.status === 'conflict'
  const [dismissed, setDismissed] = useState(false)
  const open = conflict && !dismissed
  const dialogRef = useRef<HTMLDialogElement>(null)
  const cancelRef = useRef<HTMLButtonElement>(null)
  const returnFocus = useRef<HTMLElement | null>(null)
  const titleId = useId()

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    if (open && !dialog.open) {
      returnFocus.current = document.activeElement as HTMLElement | null
      if (typeof dialog.showModal === 'function') dialog.showModal()
      else dialog.setAttribute('open', '')
      cancelRef.current?.focus()
    } else if (!open && dialog.open) {
      if (typeof dialog.close === 'function') dialog.close()
      else dialog.removeAttribute('open')
      returnFocus.current?.focus?.()
    }
  }, [open])

  const reload = () => {
    dropLocalDraft()
    console.info(`[edit] conflict-reload area=${state.area.id}`)
    forceLeave(onReload ?? (() => window.location.reload()))
  }

  return (
    <>
      {conflict && dismissed ? (
        <div
          className={`ctx-plaque ${noteClassName}`}
          role="group"
          aria-label="Conflicto"
          data-conflict-note
        >
          <span>La sala cambió en otra pestaña o en el admin: recargala para poder guardar.</span>{' '}
          <button type="button" className={controls.button} onClick={reload}>
            Recargar la sala
          </button>
        </div>
      ) : null}
      <dialog
        ref={dialogRef}
        className={`ctx-plaque ${styles.dialog}`}
        aria-labelledby={titleId}
        data-conflict-dialog
        onCancel={(event) => {
          // Esc = Cancelar
          event.preventDefault()
          setDismissed(true)
        }}
      >
        <p id={titleId} className={styles.title}>
          {CONFLICT_TITLE}
        </p>
        <p className={styles.body}>{CONFLICT_BODY}</p>
        <div className={styles.actions}>
          <button type="button" className={controls.button} onClick={reload}>
            Recargar la sala
          </button>
          <button
            ref={cancelRef}
            type="button"
            className={`${controls.button} ${controls.primary}`}
            onClick={() => setDismissed(true)}
          >
            Cancelar
          </button>
        </div>
      </dialog>
    </>
  )
}
