'use client'

/**
 * Formulario rápido de obra (F-01; spec `content-flows.md`, decisiones 4, 5, 6; A-25, D-16,
 * AC-flow-23, AC-flow-28). Título\*, Fotos\* (se suben al elegirlas), Año + "aproximado", Técnica,
 * Descripción corta, "Todavía no mostrar (borrador)".
 *
 * - `Crear` se habilita con título y al menos una foto **ya subida**, sin subidas en curso; el motivo
 *   se ve en texto. Mientras corre la acción, deshabilitado (un doble clic no la manda dos veces).
 * - `Crear y abrir ficha completa`: lo mismo y, si sale bien, la ficha del admin en otra pestaña
 *   (se abre la pestaña en el clic, para que el navegador no la bloquee, y se cierra si falla).
 * - Cancelar (o Esc) borra lo subido; con subidas en curso, antes pregunta.
 */

import { useCallback, useId, useState } from 'react'

import controls from '../lib/controls.module.css'
import type { ContentApi, UploadMode } from '../ContentFlows/api'
import { ModalDialog } from '../lib/ModalDialog'
import {
  emptyWorkDraft,
  isUploading,
  workBlockers,
  type PhotoItem,
  type SubmitOutcome,
  type WorkDraft,
} from './drafts'
import { Actions, Blockers, ConfirmDiscard, FormError } from './FormActions'
import { PhotoField } from './PhotoField'
import { discardUploads, usePhotoUploader, useUploadSession } from './usePhotoUploads'
import styles from './QuickForms.module.css'

export const DESCRIPTION_HELP = 'Es el texto de la cartela; si no entra, se recorta.'

/** Ficha completa de una obra en el admin. */
export const workAdminHref = (id: number) => `/admin/collections/works/${id}`

export interface WorkQuickFormProps {
  api: ContentApi
  uploadMode: UploadMode
  /** Lo escrito antes de un conflicto (spec, "Conflictos"). */
  initial?: WorkDraft | null
  onSubmit: (draft: WorkDraft) => Promise<SubmitOutcome>
  /** Cancelar: el formulario ya borró lo subido. */
  onCancel: () => void
}

export function WorkQuickForm({
  api,
  uploadMode,
  initial,
  onSubmit,
  onCancel,
}: WorkQuickFormProps) {
  const [draft, setDraft] = useState<WorkDraft>(() => initial ?? emptyWorkDraft())
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [asking, setAsking] = useState(false)
  const session = useUploadSession(api, uploadMode)
  const setPhotos = useCallback(
    (update: (photos: PhotoItem[]) => PhotoItem[]) =>
      setDraft((d) => ({ ...d, photos: update(d.photos) })),
    [],
  )
  const uploader = usePhotoUploader(session, setPhotos)
  const ids = { title: useId(), year: useId(), technique: useId(), short: useId(), why: useId() }
  const blockers = workBlockers(draft)
  const set = <K extends keyof WorkDraft>(key: K, value: WorkDraft[K]) =>
    setDraft((d) => ({ ...d, [key]: value }))

  const discard = () => {
    discardUploads(session, draft.photos)
    onCancel()
  }
  const requestClose = () => {
    if (busy) return
    if (isUploading(draft.photos)) setAsking(true)
    else discard()
  }

  const submit = async (openFull: boolean) => {
    if (busy || blockers.length > 0) return
    // la pestaña se abre en el clic (si se abriera después de esperar, el navegador la bloquea)
    const tab = openFull ? window.open('', '_blank') : null
    setBusy(true)
    setError(null)
    const outcome = await onSubmit(draft)
    if (outcome.ok) {
      if (tab && outcome.id !== undefined) {
        tab.opener = null
        tab.location.href = workAdminHref(outcome.id)
      } else tab?.close()
      return
    }
    tab?.close()
    if (!outcome.closed) {
      setBusy(false)
      setError(outcome.message)
    }
  }

  return (
    <ModalDialog title="Obra nueva" onClose={requestClose} marker="work-quick-form">
      <form
        className={styles.form}
        onSubmit={(e) => {
          e.preventDefault()
          void submit(false)
        }}
        aria-describedby={blockers.length > 0 ? ids.why : undefined}
      >
        <div className={styles.field}>
          <label htmlFor={ids.title} className={styles.label}>
            Título <span aria-hidden="true">*</span>
          </label>
          <input
            id={ids.title}
            data-autofocus
            aria-required="true"
            maxLength={200}
            value={draft.title}
            onChange={(e) => set('title', e.target.value)}
          />
        </div>
        <PhotoField photos={draft.photos} setPhotos={setPhotos} uploader={uploader} />
        <div className={styles.inline}>
          <div className={styles.field}>
            <label htmlFor={ids.year} className={styles.label}>
              Año
            </label>
            <input
              id={ids.year}
              inputMode="numeric"
              className={styles.year}
              value={draft.year}
              onChange={(e) => set('year', e.target.value)}
            />
          </div>
          <label className={styles.check}>
            <input
              type="checkbox"
              checked={draft.circa}
              onChange={(e) => set('circa', e.target.checked)}
            />
            aproximado
          </label>
        </div>
        <div className={styles.field}>
          <label htmlFor={ids.technique} className={styles.label}>
            Técnica
          </label>
          <input
            id={ids.technique}
            maxLength={200}
            value={draft.technique}
            onChange={(e) => set('technique', e.target.value)}
          />
        </div>
        <div className={styles.field}>
          <label htmlFor={ids.short} className={styles.label}>
            Descripción corta
          </label>
          <textarea
            id={ids.short}
            rows={3}
            maxLength={1000}
            aria-describedby={`${ids.short}-help`}
            value={draft.shortDescription}
            onChange={(e) => set('shortDescription', e.target.value)}
          />
          <p id={`${ids.short}-help`} className={styles.help}>
            {DESCRIPTION_HELP}
          </p>
        </div>
        <label className={styles.check}>
          <input
            type="checkbox"
            checked={draft.draft}
            onChange={(e) => set('draft', e.target.checked)}
          />
          Todavía no mostrar (borrador)
        </label>
        <p className={styles.help}>
          Los demás datos (roles de las fotos, textos largos, enlaces) se completan en la ficha.
        </p>
        <Blockers reasons={blockers} id={ids.why} />
        <FormError message={error} />
        {asking ? (
          <ConfirmDiscard onDiscard={discard} onKeep={() => setAsking(false)} />
        ) : (
          <Actions>
            <button
              type="submit"
              className={`${controls.button} ${controls.primary}`}
              disabled={busy || blockers.length > 0}
              aria-busy={busy || undefined}
            >
              {busy ? 'Creando…' : 'Crear'}
            </button>
            <button
              type="button"
              className={controls.button}
              disabled={busy || blockers.length > 0}
              onClick={() => void submit(true)}
            >
              Crear y abrir ficha completa
            </button>
            <button
              type="button"
              className={controls.button}
              disabled={busy}
              onClick={requestClose}
            >
              Cancelar
            </button>
          </Actions>
        )}
      </form>
    </ModalDialog>
  )
}
