'use client'

/**
 * `<dialog>` modal de los flujos de contenido (spec `content-flows.md`, "Accesibilidad"), como
 * `ConflictDialog`: se abre con `showModal()` al montarse (foco atrapado por el navegador), el foco
 * inicial va al elemento con `data-autofocus` (o al primer control), `Esc` pide cerrar (`onClose`,
 * que decide: un formulario con subidas en curso pregunta) y al desmontarse el foco vuelve a quien
 * lo abrió.
 */

import { useEffect, useId, useRef, type ReactNode } from 'react'

import styles from './ModalDialog.module.css'

export interface ModalDialogProps {
  title: string
  /** Pide cerrar (Esc). */
  onClose: () => void
  children: ReactNode
  /** Ancho: `narrow` para confirmaciones, `wide` para formularios. */
  size?: 'narrow' | 'wide'
  /** Atributo `data-*` para encontrarlo (tests, e2e). */
  marker: string
}

const FOCUSABLE = 'input, select, textarea, button, [href], [tabindex]:not([tabindex="-1"])'

export function ModalDialog({ title, onClose, children, size = 'wide', marker }: ModalDialogProps) {
  const ref = useRef<HTMLDialogElement>(null)
  const titleId = useId()

  useEffect(() => {
    const dialog = ref.current
    if (!dialog) return
    const returnTo = document.activeElement as HTMLElement | null
    if (typeof dialog.showModal === 'function') {
      if (!dialog.open) dialog.showModal()
    } else dialog.setAttribute('open', '')
    const first =
      dialog.querySelector<HTMLElement>('[data-autofocus]') ??
      dialog.querySelector<HTMLElement>(FOCUSABLE)
    first?.focus()
    return () => {
      if (typeof dialog.close === 'function' && dialog.open) dialog.close()
      else dialog.removeAttribute('open')
      if (returnTo && returnTo.isConnected) returnTo.focus?.()
    }
  }, [])

  return (
    <dialog
      ref={ref}
      className={`ctx-plaque ${styles.dialog}`}
      data-size={size}
      aria-labelledby={titleId}
      {...{ [`data-${marker}`]: '' }}
      onCancel={(event) => {
        event.preventDefault()
        onClose()
      }}
    >
      <h2 id={titleId} className={styles.title}>
        {title}
      </h2>
      {children}
    </dialog>
  )
}
