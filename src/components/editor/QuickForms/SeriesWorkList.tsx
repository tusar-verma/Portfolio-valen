'use client'

/**
 * Lista de obras de una serie, en el **orden de la serie** (F-02, F-04; R-07, R-08, decisión 7;
 * WCAG 2.5.7): se reordena arrastrando (`Reorder` de Motion, desde la manija) **o** con ↑/↓; se quita
 * con ×; la región viva anuncia la posición nueva. Las obras nuevas se editan en su fila (título,
 * área, fotos) y no reciben estante propio (R-09). Con movimiento reducido (D-05), sin animación.
 */

import { Reorder, useDragControls, useReducedMotion } from 'motion/react'
import { useCallback, useId, useState } from 'react'

import controls from '../lib/controls.module.css'
import { moveItem } from '../SeriesControls'
import { contentStatusLabel, StatusBadge } from '../StatusBadge'
import { entryTitle, type PhotoItem, type SeriesEntry } from './drafts'
import { PhotoField } from './PhotoField'
import { usePhotoUploader, type UploadSession } from './usePhotoUploads'
import styles from './QuickForms.module.css'

export type SetEntries = (update: (works: SeriesEntry[]) => SeriesEntry[]) => void

export interface SeriesWorkListProps {
  works: SeriesEntry[]
  setWorks: SetEntries
  session: UploadSession
  areas: Array<{ id: number; name: string }>
  /** Nombre de la lista ("Obras de la serie, en el orden de la serie"). */
  label: string
  /** `aria-label` del botón ×: por defecto "Quitar «X» de la lista". */
  removeLabel?: (title: string) => string
}

function NewWorkFields({
  entry,
  setWorks,
  session,
  areas,
}: {
  entry: Extract<SeriesEntry, { kind: 'new' }>
  setWorks: SetEntries
  session: UploadSession
  areas: SeriesWorkListProps['areas']
}) {
  const id = useId()
  const update = useCallback(
    (over: (e: Extract<SeriesEntry, { kind: 'new' }>) => Partial<SeriesEntry>) =>
      setWorks((list) =>
        list.map((w) =>
          w.key === entry.key && w.kind === 'new' ? ({ ...w, ...over(w) } as SeriesEntry) : w,
        ),
      ),
    [setWorks, entry.key],
  )
  const setPhotos = useCallback(
    (fn: (photos: PhotoItem[]) => PhotoItem[]) => update((w) => ({ photos: fn(w.photos) })),
    [update],
  )
  const uploader = usePhotoUploader(session, setPhotos)
  return (
    <fieldset className={styles.newWork} data-new-work={entry.key}>
      <legend>Obra nueva</legend>
      <div className={styles.field}>
        <label htmlFor={`${id}-t`} className={styles.label}>
          Título de la obra nueva <span aria-hidden="true">*</span>
        </label>
        <input
          id={`${id}-t`}
          aria-required="true"
          maxLength={200}
          value={entry.title}
          onChange={(e) => update(() => ({ title: e.target.value }))}
        />
      </div>
      <div className={styles.field}>
        <label htmlFor={`${id}-a`} className={styles.label}>
          Área
        </label>
        <select
          id={`${id}-a`}
          value={String(entry.areaId)}
          onChange={(e) => update(() => ({ areaId: Number(e.target.value) }))}
        >
          {areas.some((a) => a.id === entry.areaId) ? null : (
            <option value={String(entry.areaId)}>Esta sala</option>
          )}
          {areas.map((a) => (
            <option key={a.id} value={String(a.id)}>
              {a.name}
            </option>
          ))}
        </select>
      </div>
      <PhotoField
        photos={entry.photos}
        setPhotos={setPhotos}
        uploader={uploader}
        label={`Fotos de ${entry.title.trim() ? `«${entry.title.trim()}»` : 'la obra nueva'}`}
      />
    </fieldset>
  )
}

function Row({
  entry,
  index,
  count,
  props,
  move,
  remove,
  reduced,
}: {
  entry: SeriesEntry
  index: number
  count: number
  props: SeriesWorkListProps
  move: (from: number, to: number) => void
  remove: (entry: SeriesEntry) => void
  reduced: boolean
}) {
  const drag = useDragControls()
  const title = entryTitle(entry)
  const badge = entry.kind === 'existing' ? contentStatusLabel(entry.status) : null
  return (
    <Reorder.Item
      value={entry.key}
      as="li"
      className={styles.entry}
      dragListener={false}
      dragControls={drag}
      transition={reduced ? { duration: 0 } : undefined}
      data-series-entry={entry.kind === 'existing' ? entry.id : entry.key}
    >
      <span
        className={styles.handle}
        aria-hidden="true"
        title="Arrastrar para ordenar"
        onPointerDown={(e) => drag.start(e)}
      >
        ⠿
      </span>
      <span className={styles.position}>{index + 1}.</span>
      {entry.kind === 'existing' ? (
        <span className={styles.entryTitle}>
          {entry.title}
          {entry.areaName ? <span className={styles.help}> · {entry.areaName}</span> : null}
          {badge ? <StatusBadge label={badge} /> : null}
        </span>
      ) : (
        <NewWorkFields
          entry={entry}
          setWorks={props.setWorks}
          session={props.session}
          areas={props.areas}
        />
      )}
      <span className={styles.rowButtons}>
        <button
          type="button"
          className={controls.button}
          disabled={index === 0}
          aria-label={`Subir «${title}»`}
          onClick={() => move(index, index - 1)}
        >
          ↑
        </button>
        <button
          type="button"
          className={controls.button}
          disabled={index === count - 1}
          aria-label={`Bajar «${title}»`}
          onClick={() => move(index, index + 1)}
        >
          ↓
        </button>
        <button
          type="button"
          className={controls.button}
          aria-label={
            props.removeLabel ? props.removeLabel(title) : `Quitar «${title}» de la lista`
          }
          onClick={() => remove(entry)}
        >
          ×
        </button>
      </span>
    </Reorder.Item>
  )
}

export function SeriesWorkList(props: SeriesWorkListProps) {
  const { works, setWorks } = props
  const reduced = useReducedMotion() ?? false
  const [announce, setAnnounce] = useState('')

  const say = (list: SeriesEntry[], key: string) => {
    const at = list.findIndex((w) => w.key === key)
    const entry = list[at]
    if (entry) setAnnounce(`«${entryTitle(entry)}» ahora es la ${at + 1} de ${list.length}.`)
  }

  const move = (from: number, to: number) => {
    const next = moveItem(works, from, to)
    if (next === works) return
    setWorks(() => next)
    say(next, works[from]!.key)
  }

  const remove = (entry: SeriesEntry) => {
    for (const p of entry.kind === 'new' ? entry.photos : []) {
      props.session.controllers.get(p.key)?.abort()
      if (p.media) void props.session.api.deleteMedia(p.media.id)
    }
    setWorks((list) => list.filter((w) => w.key !== entry.key))
    setAnnounce(`Quitaste «${entryTitle(entry)}» de la lista.`)
  }

  const onReorder = (keys: string[]) => {
    const byKey = new Map(works.map((w) => [w.key, w]))
    const next = keys.flatMap((k) => byKey.get(k) ?? [])
    const moved = next.find((w, i) => works[i]?.key !== w.key)
    setWorks(() => next)
    if (moved) say(next, moved.key)
  }

  return (
    <>
      {works.length > 0 ? (
        <Reorder.Group
          axis="y"
          as="ol"
          values={works.map((w) => w.key)}
          onReorder={onReorder}
          className={styles.entries}
          aria-label={props.label}
        >
          {works.map((entry, index) => (
            <Row
              key={entry.key}
              entry={entry}
              index={index}
              count={works.length}
              props={props}
              move={move}
              remove={remove}
              reduced={reduced}
            />
          ))}
        </Reorder.Group>
      ) : (
        <p className={styles.help}>Todavía no hay obras en la lista.</p>
      )}
      <p className={controls.srOnly} aria-live="polite" data-order-announce>
        {announce}
      </p>
    </>
  )
}
