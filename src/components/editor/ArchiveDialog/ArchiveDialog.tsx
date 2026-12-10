'use client'

/**
 * Archivar una obra (F-07; spec `content-flows.md`, R-12, decisiones 10 y 11; AC-flow-31). Modal con
 * foco inicial en `Cancelar` (la acción segura). La elección del depósito es **obligatoria** (sin
 * valor por defecto): `Archivar` se habilita recién al elegir. Con éxito, el editor saca el estante
 * de la grilla y deja el mensaje con "Deshacer archivado" (`ContentFlows`).
 */

import { useId, useState } from 'react'

import controls from '../lib/controls.module.css'
import { ModalDialog } from '../lib/ModalDialog'
import { FormError } from '../QuickForms/FormActions'
import type { SubmitOutcome } from '../QuickForms/drafts'
import styles from '../QuickForms/QuickForms.module.css'

export const archiveText = (title: string) =>
  `Archivar «${title}»: sale de esta sala y deja de verse en sus series (sigue en ellas y vuelve al restaurarla).`
export const CHOOSE_STORAGE = 'Elegí si se muestra en el depósito.'

export interface ArchiveDialogProps {
  title: string
  onSubmit: (showInStorage: boolean) => Promise<SubmitOutcome>
  onCancel: () => void
}

export function ArchiveDialog({ title, onSubmit, onCancel }: ArchiveDialogProps) {
  const [choice, setChoice] = useState<'yes' | 'no' | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const name = useId()

  const submit = async () => {
    if (busy || choice === null) return
    setBusy(true)
    setError(null)
    const outcome = await onSubmit(choice === 'yes')
    if (!outcome.ok && !outcome.closed) {
      setBusy(false)
      setError(outcome.message)
    }
  }

  return (
    <ModalDialog
      title="Archivar obra"
      size="narrow"
      onClose={() => !busy && onCancel()}
      marker="archive-dialog"
    >
      <form
        className={styles.form}
        onSubmit={(e) => {
          e.preventDefault()
          void submit()
        }}
      >
        <p>{archiveText(title)}</p>
        {/* `aria-required` no vale en un `fieldset` (rol group; axe: aria-allowed-attr, P4.T6): sí en
            `radiogroup`, que además anuncia la elección obligatoria (decisión 10) */}
        <fieldset className={styles.choices} role="radiogroup" aria-required="true">
          <legend className={styles.label}>Depósito</legend>
          <label className={styles.check}>
            <input
              type="radio"
              name={name}
              value="yes"
              checked={choice === 'yes'}
              onChange={() => setChoice('yes')}
            />
            Mostrarla en el depósito
          </label>
          <label className={styles.check}>
            <input
              type="radio"
              name={name}
              value="no"
              checked={choice === 'no'}
              onChange={() => setChoice('no')}
            />
            No mostrarla
          </label>
        </fieldset>
        {choice === null ? <p className={styles.blockers}>{CHOOSE_STORAGE}</p> : null}
        <FormError message={error} />
        <div className={styles.actions}>
          <button
            type="submit"
            className={controls.button}
            disabled={busy || choice === null}
            aria-busy={busy || undefined}
          >
            {busy ? 'Archivando…' : 'Archivar'}
          </button>
          <button
            type="button"
            className={`${controls.button} ${controls.primary}`}
            data-autofocus
            disabled={busy}
            onClick={onCancel}
          >
            Cancelar
          </button>
        </div>
      </form>
    </ModalDialog>
  )
}
