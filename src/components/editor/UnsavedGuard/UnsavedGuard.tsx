'use client'

/**
 * Guarda de cambios sin guardar (spec `edit-mode.md`, "Guarda de cambios sin guardar"; AC-edit-13).
 *
 * Con `dirty`:
 * - Links internos: un listener en CAPTURA sobre el documento frena el clic (antes que el `onClick`
 *   de `next/link`) y abre el diálogo "Tenés cambios sin guardar. ¿Salir igual?". Confirmado,
 *   navega con `router.push`. Los links dentro de un estante del editor no navegan nunca (los toma la
 *   selección, `[data-edit-shelf]`).
 * - Recargar, cerrar la pestaña o ir a otro sitio: `beforeunload` (el diálogo del navegador).
 * - "Salir": la barra pide permiso con `useLeaveGuard()` antes de enviar el formulario.
 * - Atrás/adelante del navegador no se puede frenar de forma confiable en el App Router: lo cubre el
 *   borrador local.
 *
 * Diálogo modal (`<dialog>`), foco inicial en "Cancelar" (la acción segura) y vuelta del foco al
 * cerrar.
 */

import { useRouter } from 'next/navigation'
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
} from 'react'

import controls from '../lib/controls.module.css'
import { guardedHref } from './guard'
import styles from './UnsavedGuard.module.css'

/** Pide permiso para salir: si no hay cambios, `proceed` corre enseguida. */
export type RequestLeave = (proceed: () => void) => void

const LeaveGuardContext = createContext<RequestLeave | null>(null)

/** `requestLeave` de la guarda; fuera de una, deja salir siempre. */
export function useLeaveGuard(): RequestLeave {
  return useContext(LeaveGuardContext) ?? ((proceed) => proceed())
}

/** Salir SIN preguntar (los cambios ya se dieron por perdidos), p. ej. "Recargar la sala". */
export type ForceLeave = (proceed: () => void) => void

const ForceLeaveContext = createContext<ForceLeave | null>(null)

/**
 * Para una salida ya confirmada por otro diálogo (el de conflicto, A-44'): ni el diálogo propio ni
 * el `beforeunload` vuelven a preguntar.
 */
export function useForceLeave(): ForceLeave {
  return useContext(ForceLeaveContext) ?? ((proceed) => proceed())
}

/** Los estantes del editor toman sus propios clics (selección): la guarda no los mira. */
export const EDIT_SHELF_SELECTOR = '[data-edit-shelf]'

export interface UnsavedGuardProps {
  dirty: boolean
  /** "Guardar y seguir": guarda y devuelve si salió bien. Sin esto, el botón no aparece. */
  onSaveAndContinue?: () => Promise<boolean>
  children: ReactNode
}

export function UnsavedGuard({ dirty, onSaveAndContinue, children }: UnsavedGuardProps) {
  const router = useRouter()
  const dialogRef = useRef<HTMLDialogElement>(null)
  const cancelRef = useRef<HTMLButtonElement>(null)
  const pending = useRef<(() => void) | null>(null)
  /** Ya confirmó que se va: `beforeunload` no vuelve a preguntar (p. ej. al enviar "Salir"). */
  const leaving = useRef(false)
  const returnFocus = useRef<HTMLElement | null>(null)
  const [open, setOpen] = useState(false)
  const [saving, setSaving] = useState(false)
  const titleId = useId()

  const openDialog = useCallback((proceed: () => void) => {
    pending.current = proceed
    returnFocus.current = document.activeElement as HTMLElement | null
    setOpen(true)
  }, [])

  const close = useCallback(() => {
    setOpen(false)
    pending.current = null
    returnFocus.current?.focus?.()
  }, [])

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    if (open && !dialog.open) {
      if (typeof dialog.showModal === 'function') dialog.showModal()
      else dialog.setAttribute('open', '')
      // `showModal` enfoca el primer botón; el foco inicial va a la acción segura
      cancelRef.current?.focus()
    } else if (!open && dialog.open) {
      if (typeof dialog.close === 'function') dialog.close()
      else dialog.removeAttribute('open')
    }
  }, [open])

  const requestLeave = useCallback<RequestLeave>(
    (proceed) => (dirty ? openDialog(proceed) : proceed()),
    [dirty, openDialog],
  )

  // recargar, cerrar o ir a otro sitio: el diálogo del navegador
  useEffect(() => {
    if (!dirty) return
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      if (leaving.current) return
      event.preventDefault()
      // navegadores viejos necesitan `returnValue`
      event.returnValue = ''
    }
    window.addEventListener('beforeunload', onBeforeUnload)
    return () => window.removeEventListener('beforeunload', onBeforeUnload)
  }, [dirty])

  // links internos: en captura, antes que el `onClick` de next/link
  useEffect(() => {
    if (!dirty) return
    const onClick = (event: MouseEvent) => {
      const target = event.target as Element | null
      const anchor = target?.closest?.('a[href]') as HTMLAnchorElement | null
      if (!anchor || anchor.closest(EDIT_SHELF_SELECTOR)) return
      const href = guardedHref(
        event,
        {
          href: anchor.getAttribute('href') ?? '',
          target: anchor.getAttribute('target'),
          download: anchor.hasAttribute('download'),
        },
        window.location.href,
      )
      if (!href) return
      event.preventDefault()
      event.stopPropagation()
      openDialog(() => router.push(href))
    }
    document.addEventListener('click', onClick, true)
    return () => document.removeEventListener('click', onClick, true)
  }, [dirty, openDialog, router])

  /** Corre `proceed` con la guarda apagada un instante (`beforeunload` no pregunta). */
  const forceLeave = useCallback<ForceLeave>((proceed) => {
    leaving.current = true
    proceed()
    // si la navegación no se fue de la página (router.push), la guarda vuelve a valer
    setTimeout(() => {
      leaving.current = false
    }, 0)
  }, [])

  const leave = () => {
    const proceed = pending.current
    setOpen(false)
    pending.current = null
    if (proceed) forceLeave(proceed)
  }

  const saveAndLeave = async () => {
    if (!onSaveAndContinue) return
    setSaving(true)
    const ok = await onSaveAndContinue()
    setSaving(false)
    // si no se pudo guardar, el error se ve en la barra y nadie se va
    if (ok) leave()
    else close()
  }

  return (
    <LeaveGuardContext.Provider value={requestLeave}>
      <ForceLeaveContext.Provider value={forceLeave}>{children}</ForceLeaveContext.Provider>
      <dialog
        ref={dialogRef}
        className={`ctx-plaque ${styles.dialog}`}
        aria-labelledby={titleId}
        data-unsaved-dialog
        onCancel={(event) => {
          // Esc = Cancelar
          event.preventDefault()
          close()
        }}
      >
        <p id={titleId} className={styles.title}>
          Tenés cambios sin guardar. ¿Salir igual?
        </p>
        <div className={styles.actions}>
          {onSaveAndContinue ? (
            <button
              type="button"
              className={controls.button}
              onClick={saveAndLeave}
              disabled={saving}
            >
              {saving ? 'Guardando…' : 'Guardar y seguir'}
            </button>
          ) : null}
          <button type="button" className={controls.button} onClick={leave}>
            Salir sin guardar
          </button>
          <button
            ref={cancelRef}
            type="button"
            className={`${controls.button} ${controls.primary}`}
            onClick={close}
          >
            Cancelar
          </button>
        </div>
      </dialog>
    </LeaveGuardContext.Provider>
  )
}
