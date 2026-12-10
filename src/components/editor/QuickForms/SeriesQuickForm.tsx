'use client'

/**
 * Formulario rápido de serie (F-02; spec `content-flows.md`, R-07, R-08, R-09, decisiones 7 y 8;
 * AC-flow-29): Título\*, Descripción corta y **Obras de la serie\*** (al menos una; el orden de la
 * lista es el de la serie). Obras que ya existen (buscador, de cualquier área, borradores con badge)
 * y obras nuevas (título, fotos y área; sin estante propio). Cancelar borra las fotos subidas.
 */

import { useCallback, useId, useState } from 'react'

import controls from '../lib/controls.module.css'
import type { ContentApi, UploadMode } from '../ContentFlows/api'
import { ModalDialog } from '../lib/ModalDialog'
import {
  emptySeriesDraft,
  entryPhotos,
  isUploading,
  seriesBlockers,
  type SeriesDraft,
  type SeriesEntry,
  type SubmitOutcome,
} from './drafts'
import { Actions, Blockers, ConfirmDiscard, FormError } from './FormActions'
import { SeriesWorksFields } from './SeriesWorksFields'
import { discardUploads, useUploadSession } from './usePhotoUploads'
import { DESCRIPTION_HELP } from './WorkQuickForm'
import styles from './QuickForms.module.css'

export interface SeriesQuickFormProps {
  api: ContentApi
  uploadMode: UploadMode
  /** Área de esta sala (por defecto la de las obras nuevas). */
  areaId: number
  initial?: SeriesDraft | null
  onSubmit: (draft: SeriesDraft) => Promise<SubmitOutcome>
  onCancel: () => void
}

export function SeriesQuickForm({
  api,
  uploadMode,
  areaId,
  initial,
  onSubmit,
  onCancel,
}: SeriesQuickFormProps) {
  const [draft, setDraft] = useState<SeriesDraft>(() => initial ?? emptySeriesDraft())
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [asking, setAsking] = useState(false)
  const session = useUploadSession(api, uploadMode)
  const setWorks = useCallback(
    (update: (works: SeriesEntry[]) => SeriesEntry[]) =>
      setDraft((d) => ({ ...d, works: update(d.works) })),
    [],
  )
  const ids = { title: useId(), short: useId(), why: useId() }
  const blockers = seriesBlockers(draft)
  const photos = entryPhotos(draft.works)

  const discard = () => {
    discardUploads(session, photos)
    onCancel()
  }
  const requestClose = () => {
    if (busy) return
    if (isUploading(photos)) setAsking(true)
    else discard()
  }
  const submit = async () => {
    if (busy || blockers.length > 0) return
    setBusy(true)
    setError(null)
    const outcome = await onSubmit(draft)
    if (!outcome.ok && !outcome.closed) {
      setBusy(false)
      setError(outcome.message)
    }
  }

  return (
    <ModalDialog title="Serie nueva" onClose={requestClose} marker="series-quick-form">
      <form
        className={styles.form}
        onSubmit={(e) => {
          e.preventDefault()
          void submit()
        }}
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
            onChange={(e) => setDraft((d) => ({ ...d, title: e.target.value }))}
          />
        </div>
        <div className={styles.field}>
          <label htmlFor={ids.short} className={styles.label}>
            Descripción corta
          </label>
          <textarea
            id={ids.short}
            rows={2}
            maxLength={1000}
            aria-describedby={`${ids.short}-help`}
            value={draft.shortDescription}
            onChange={(e) => setDraft((d) => ({ ...d, shortDescription: e.target.value }))}
          />
          <p id={`${ids.short}-help`} className={styles.help}>
            {DESCRIPTION_HELP}
          </p>
        </div>
        <h3 className={styles.subheading}>
          Obras de la serie <span aria-hidden="true">*</span>
        </h3>
        <p className={styles.help}>
          El orden de la lista es el de la serie. Las obras nuevas no reciben estante propio: se
          ubican después desde &quot;Sin ubicar&quot;.
        </p>
        <SeriesWorksFields
          api={api}
          works={draft.works}
          setWorks={setWorks}
          session={session}
          areaId={areaId}
          label="Obras de la serie, en el orden de la serie"
        />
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
