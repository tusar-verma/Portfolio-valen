'use client'

/**
 * Pie común de los formularios rápidos (spec `content-flows.md`, "Accesibilidad"; AC-flow-28): el
 * motivo por el que confirmar está deshabilitado en texto visible, el error de la acción en
 * `role="alert"` y la pregunta antes de cancelar con fotos subiendo.
 */

import type { ReactNode } from 'react'

import controls from '../lib/controls.module.css'
import styles from './QuickForms.module.css'

export function Blockers({ reasons, id }: { reasons: string[]; id: string }) {
  return reasons.length > 0 ? (
    <p id={id} className={styles.blockers} data-blockers>
      {reasons.join(' ')}
    </p>
  ) : null
}

export function FormError({ message }: { message: string | null }) {
  return (
    <div role="alert" className={styles.alert}>
      {message ? <p className={styles.error}>{message}</p> : null}
    </div>
  )
}

/** "Hay fotos subiendo: si cancelás, se descartan." · Descartar y cerrar · Seguir editando. */
export function ConfirmDiscard({
  onDiscard,
  onKeep,
}: {
  onDiscard: () => void
  onKeep: () => void
}) {
  return (
    <div className={styles.confirm} role="group" aria-label="Cancelar con fotos subiendo">
      <p className={styles.warning}>Hay fotos subiendo: si cancelás, se descartan.</p>
      <button type="button" className={controls.button} onClick={onDiscard}>
        Descartar y cerrar
      </button>
      <button type="button" className={controls.button} data-autofocus onClick={onKeep}>
        Seguir editando
      </button>
    </div>
  )
}

export function Actions({ children }: { children: ReactNode }) {
  return <div className={styles.actions}>{children}</div>
}
