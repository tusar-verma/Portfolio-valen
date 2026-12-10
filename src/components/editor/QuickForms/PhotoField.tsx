'use client'

/**
 * Fotos de una obra en un formulario rápido (spec `content-flows.md`, F-01 2, "Subidas" y
 * "Accesibilidad"; A-25, AC-flow-23, AC-flow-28): elegir o arrastrar varias; cada una con su barra
 * (`<progress>` con nombre: "Subiendo «foto.jpg», 40 %" / "Procesando «foto.jpg»"); avisos de peso
 * en texto; errores en `role="alert"` con Reintentar; ↑/↓ para el orden (la primera es la de la
 * cartela y el estante); Quitar.
 */

import { useId, useState, type DragEvent } from 'react'

import { ACCEPTED_IMAGE_TYPES } from '@/lib/upload-limits'

import controls from '../lib/controls.module.css'
import { moveItem } from '../SeriesControls'
import type { PhotoItem } from './drafts'
import type { PhotoUploader, SetPhotos } from './usePhotoUploads'
import styles from './QuickForms.module.css'

export interface PhotoFieldProps {
  photos: PhotoItem[]
  setPhotos: SetPhotos
  uploader: PhotoUploader
  /** Rótulo del campo ("Fotos", "Fotos de «X»"). */
  label?: string
}

/** Nombre accesible de la barra de una foto (spec, "Accesibilidad"). */
export function progressLabel(p: PhotoItem): string {
  if (p.status === 'processing') return `Procesando «${p.name}»`
  if (p.status === 'checking' || p.status === 'queued') return `Esperando para subir «${p.name}»`
  const pct = p.total > 0 ? Math.round((p.loaded / p.total) * 100) : 0
  return `Subiendo «${p.name}», ${pct} %`
}

export function PhotoField({ photos, setPhotos, uploader, label = 'Fotos' }: PhotoFieldProps) {
  const inputId = useId()
  const helpId = useId()
  const [over, setOver] = useState(false)
  const move = (from: number, to: number) => setPhotos((list) => moveItem(list, from, to))

  const onDrop = (event: DragEvent) => {
    event.preventDefault()
    setOver(false)
    const files = event.dataTransfer?.files
    if (files && files.length > 0) uploader.add(Array.from(files))
  }

  return (
    <div className={styles.field} data-photo-field>
      <label htmlFor={inputId} className={styles.label}>
        {label} <span aria-hidden="true">*</span>
      </label>
      <div
        className={styles.drop}
        data-over={over ? '' : undefined}
        onDragOver={(e) => {
          e.preventDefault()
          setOver(true)
        }}
        onDragLeave={() => setOver(false)}
        onDrop={onDrop}
      >
        <input
          id={inputId}
          type="file"
          multiple
          accept={ACCEPTED_IMAGE_TYPES.join(',')}
          aria-required="true"
          aria-describedby={helpId}
          onChange={(e) => {
            const files = e.target.files
            if (files && files.length > 0) uploader.add(Array.from(files))
            e.target.value = ''
          }}
        />
        <p id={helpId} className={styles.help}>
          Elegí o arrastrá una o varias (JPEG, PNG, WebP, GIF o AVIF). Se suben enseguida; la
          primera es la de la cartela y el estante.
        </p>
      </div>
      {photos.length > 0 ? (
        <ol className={styles.photos} aria-label={label}>
          {photos.map((p, index) => {
            const pending = p.status !== 'done' && p.status !== 'error'
            return (
              <li key={p.key} className={styles.photo} data-photo={p.name} data-status={p.status}>
                {p.media?.thumbUrl ? (
                  // miniatura del `media` recién creado (sin optimizar: es solo del editor)
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={p.media.thumbUrl} alt="" className={styles.thumb} />
                ) : (
                  <span className={styles.thumb} aria-hidden="true" />
                )}
                <span className={styles.photoName}>{p.name}</span>
                {pending ? (
                  p.status === 'processing' ? (
                    <progress aria-label={progressLabel(p)} />
                  ) : (
                    <progress
                      aria-label={progressLabel(p)}
                      max={Math.max(1, p.total)}
                      value={p.loaded}
                    />
                  )
                ) : null}
                {p.status === 'processing' ? (
                  <span className={styles.help}>Procesando…</span>
                ) : null}
                {p.warning ? (
                  <span className={styles.warning} data-photo-warning>
                    {p.warning}
                  </span>
                ) : null}
                {p.status === 'error' ? (
                  <span role="alert" className={styles.error}>
                    {p.error}
                  </span>
                ) : null}
                <span className={styles.rowButtons}>
                  {p.status === 'done' ? (
                    <>
                      <button
                        type="button"
                        className={controls.button}
                        disabled={index === 0}
                        aria-label={`Subir «${p.name}»`}
                        onClick={() => move(index, index - 1)}
                      >
                        ↑
                      </button>
                      <button
                        type="button"
                        className={controls.button}
                        disabled={index === photos.length - 1}
                        aria-label={`Bajar «${p.name}»`}
                        onClick={() => move(index, index + 1)}
                      >
                        ↓
                      </button>
                    </>
                  ) : null}
                  {p.status === 'error' && p.file ? (
                    <button
                      type="button"
                      className={controls.button}
                      onClick={() => uploader.retry(p)}
                    >
                      Reintentar
                    </button>
                  ) : null}
                  <button
                    type="button"
                    className={controls.button}
                    aria-label={`Quitar «${p.name}»`}
                    onClick={() => uploader.remove(p)}
                  >
                    ×
                  </button>
                </span>
              </li>
            )
          })}
        </ol>
      ) : null}
    </div>
  )
}
