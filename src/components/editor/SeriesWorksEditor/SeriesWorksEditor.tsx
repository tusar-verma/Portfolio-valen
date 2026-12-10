'use client'

/**
 * "Obras de la serie…" (F-04; spec `content-flows.md`, R-10, A-11, D-14, decisiones 8 y 9;
 * AC-flow-30). Edita la **membresía y el orden de la serie** (su página y sus flechas, D-12),
 * rotulado distinto del orden de este estante (que sigue en el panel). Agregar (buscador u obra
 * nueva), quitar (sale de la serie; la obra no se archiva ni se borra) y reordenar (arrastre o
 * ↑/↓). `Guardar la serie` → `updateSeriesWorks` con la sala (CAS).
 */

import { useCallback, useId, useState } from 'react'

import controls from '../lib/controls.module.css'
import type { ContentApi, UploadMode } from '../ContentFlows/api'
import type { EditState } from '../EditModeProvider/reducer'
import { ModalDialog } from '../lib/ModalDialog'
import {
  entryPhotos,
  isUploading,
  newKey,
  worksBlockers,
  type SeriesEntry,
  type SubmitOutcome,
} from '../QuickForms/drafts'
import { Actions, Blockers, ConfirmDiscard, FormError } from '../QuickForms/FormActions'
import { SeriesWorksFields } from '../QuickForms/SeriesWorksFields'
import { discardUploads, useUploadSession } from '../QuickForms/usePhotoUploads'
import styles from '../QuickForms/QuickForms.module.css'

export const SERIES_ORDER_NOTE =
  'Este es el orden de la serie: el de su página y sus flechas. El orden de las obras en este estante se cambia en el panel.'
export const REMOVE_NOTE =
  'Quitar una obra la saca de la serie (y de sus estantes); la obra no se archiva ni se borra.'

/** La lista inicial: las obras de la serie en su orden, con lo que sabe el catálogo de la sala. */
export function seriesEntries(seriesId: number, catalog: EditState['catalog']): SeriesEntry[] {
  const series = catalog.series[seriesId]
  return (series?.works ?? []).map((id) => {
    const work = catalog.works[id]
    return {
      key: newKey('work'),
      kind: 'existing' as const,
      id,
      title: work?.title ?? `Obra ${id}`,
      status: work?.status ?? 'published',
    }
  })
}

export interface SeriesWorksEditorProps {
  api: ContentApi
  uploadMode: UploadMode
  areaId: number
  title: string
  initial: SeriesEntry[]
  onSubmit: (works: SeriesEntry[]) => Promise<SubmitOutcome>
  onCancel: () => void
}

export function SeriesWorksEditor({
  api,
  uploadMode,
  areaId,
  title,
  initial,
  onSubmit,
  onCancel,
}: SeriesWorksEditorProps) {
  const [works, setWorksState] = useState<SeriesEntry[]>(initial)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [asking, setAsking] = useState(false)
  const session = useUploadSession(api, uploadMode)
  const setWorks = useCallback(
    (update: (list: SeriesEntry[]) => SeriesEntry[]) => setWorksState(update),
    [],
  )
  const whyId = useId()
  const blockers = worksBlockers(works, false)
  const photos = entryPhotos(works)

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
    const outcome = await onSubmit(works)
    if (!outcome.ok && !outcome.closed) {
      setBusy(false)
      setError(outcome.message)
    }
  }

  return (
    <ModalDialog
      title={`Obras de la serie «${title}»`}
      onClose={requestClose}
      marker="series-works-editor"
    >
      <form
        className={styles.form}
        onSubmit={(e) => {
          e.preventDefault()
          void submit()
        }}
      >
        <p className={styles.help} data-series-order-note>
          {SERIES_ORDER_NOTE}
        </p>
        <p className={styles.help}>{REMOVE_NOTE}</p>
        <SeriesWorksFields
          api={api}
          works={works}
          setWorks={setWorks}
          session={session}
          areaId={areaId}
          label={`Orden de la serie «${title}»`}
          removeLabel={(t) => `Quitar «${t}» de la serie`}
        />
        <Blockers reasons={blockers} id={whyId} />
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
              {busy ? 'Guardando…' : 'Guardar la serie'}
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
