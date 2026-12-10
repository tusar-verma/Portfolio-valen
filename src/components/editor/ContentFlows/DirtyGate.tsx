'use client'

/**
 * Decisión 12 (spec `content-flows.md`, "Cambios sin guardar del editor"; AC-flow-25): antes de un
 * flujo de contenido con la sala con cambios sin guardar. `Guardar y seguir` guarda con
 * `saveAreaLayout` y recién entonces sigue (si falla, no abre nada: el error queda en la barra) ·
 * `Cancelar` no hace nada.
 */

import { useState } from 'react'

import controls from '../lib/controls.module.css'
import { ModalDialog } from '../lib/ModalDialog'
import styles from '../QuickForms/QuickForms.module.css'

export const DIRTY_GATE_TEXT = 'Tenés cambios sin guardar en la sala. Guardalos antes de seguir.'

export function DirtyGate({
  onSave,
  onCancel,
}: {
  onSave: () => Promise<void>
  onCancel: () => void
}) {
  const [saving, setSaving] = useState(false)
  return (
    <ModalDialog
      title="Cambios sin guardar"
      size="narrow"
      onClose={() => !saving && onCancel()}
      marker="dirty-gate"
    >
      <p>{DIRTY_GATE_TEXT}</p>
      <div className={styles.actions}>
        <button
          type="button"
          className={`${controls.button} ${controls.primary}`}
          data-autofocus
          disabled={saving}
          aria-busy={saving || undefined}
          onClick={() => {
            setSaving(true)
            void onSave()
          }}
        >
          {saving ? 'Guardando…' : 'Guardar y seguir'}
        </button>
        <button type="button" className={controls.button} disabled={saving} onClick={onCancel}>
          Cancelar
        </button>
      </div>
    </ModalDialog>
  )
}
