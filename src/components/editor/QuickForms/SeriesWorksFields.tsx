'use client'

/**
 * Obras de una serie en un formulario (F-02 `SeriesQuickForm`, F-04 `SeriesWorksEditor`): el
 * buscador (obras de cualquier área, R-08; no repite las de la lista), `Obra nueva` (con el área de
 * esta sala por defecto, decisión 7) y la lista ordenable.
 */

import { useEffect, useState } from 'react'

import controls from '../lib/controls.module.css'
import type { ContentApi } from '../ContentFlows/api'
import { newKey, type SeriesEntry } from './drafts'
import { SeriesWorkList, type SetEntries } from './SeriesWorkList'
import type { UploadSession } from './usePhotoUploads'
import { WorkSearch } from './WorkSearch'
import styles from './QuickForms.module.css'

/** Áreas no archivadas para el selector de las obras nuevas (`loadContentFormOptions`). */
export function useAreas(api: ContentApi): Array<{ id: number; name: string }> {
  const [areas, setAreas] = useState<Array<{ id: number; name: string }>>([])
  useEffect(() => {
    let live = true
    void api
      .loadContentFormOptions()
      .then((res) => {
        if (live && res.ok) setAreas(res.data.areas)
      })
      .catch(() => {})
    return () => {
      live = false
    }
  }, [api])
  return areas
}

export interface SeriesWorksFieldsProps {
  api: ContentApi
  works: SeriesEntry[]
  setWorks: SetEntries
  session: UploadSession
  /** Área de esta sala (la de las obras nuevas por defecto). */
  areaId: number
  label: string
  removeLabel?: (title: string) => string
}

export function SeriesWorksFields({
  api,
  works,
  setWorks,
  session,
  areaId,
  label,
  removeLabel,
}: SeriesWorksFieldsProps) {
  const areas = useAreas(api)
  const exclude = works.flatMap((w) => (w.kind === 'existing' ? [w.id] : []))
  return (
    <div className={styles.field} data-series-works-fields>
      <SeriesWorkList
        works={works}
        setWorks={setWorks}
        session={session}
        areas={areas}
        label={label}
        removeLabel={removeLabel}
      />
      <div className={styles.addRow}>
        <WorkSearch
          api={api}
          exclude={exclude}
          onPick={(hit) =>
            setWorks((list) =>
              list.some((w) => w.kind === 'existing' && w.id === hit.id)
                ? list
                : [
                    ...list,
                    {
                      key: newKey('work'),
                      kind: 'existing',
                      id: hit.id,
                      title: hit.title,
                      status: hit.status,
                      areaName: hit.area?.name ?? null,
                    },
                  ],
            )
          }
        />
        <button
          type="button"
          className={controls.button}
          onClick={() =>
            setWorks((list) => [
              ...list,
              { key: newKey('new'), kind: 'new', title: '', areaId, photos: [] },
            ])
          }
        >
          Obra nueva
        </button>
      </div>
    </div>
  )
}
