'use client'

/**
 * Controles propios de un estante de serie en el panel (D-14; spec `edit-mode.md`, "ShelfPanel" 4):
 * - "Obras visibles": cuántas se muestran (vacío = todas; entero ≥ 1);
 * - la lista de TODAS las obras de la serie en el orden del estante, reordenable arrastrando o con
 *   ↑ / ↓ (WCAG 2.5.7: sin arrastre también se puede); las primeras N "se ven", el resto "en la
 *   serie, no en el estante"; las no publicadas con su badge (R-16);
 * - el aviso de carrusel si la pista es más larga que el estante: las obras no entran o la artista
 *   corrió una más allá del borde (D-17/D-18, precisada el 2026-12-10).
 * Cada cambio es un paso del historial (`SET_MAX_VISIBLE`, `REORDER_ITEMS`). Qué obras hay lo sigue
 * diciendo la serie (A-11).
 */

import { useState, type DragEvent } from 'react'
import { z } from 'zod'

import { reconcileItems } from '@/domain/series'

import controls from '../lib/controls.module.css'
import type { EditorControlsProps } from '../lib/editorRegistry'
import { contentStatusLabel, StatusBadge } from '../StatusBadge'
import styles from './SeriesControls.module.css'

/** D-14: "Obras visibles" = entero ≥ 1, o vacío (todas). */
export const maxVisibleSchema = z.number().int().min(1).nullable()

/** Lo que se tipeó en "Obras visibles": `null` = todas; `undefined` = inválido. */
export function parseMaxVisible(raw: string): number | null | undefined {
  const trimmed = raw.trim()
  if (trimmed === '') return null
  const parsed = maxVisibleSchema.safeParse(Number(trimmed))
  return parsed.success ? parsed.data : undefined
}

/** Mueve el elemento `from` a la posición `to` (sin mutar). */
export function moveItem<T>(list: T[], from: number, to: number): T[] {
  if (from === to || from < 0 || to < 0 || from >= list.length || to >= list.length) return list
  const next = [...list]
  const [moved] = next.splice(from, 1)
  next.splice(to, 0, moved as T)
  return next
}

export const CAROUSEL_NOTE =
  'La fila de obras es más larga que el estante: se recorre con las flechas del carrusel.'

export function SeriesControls({ shelf, state, dispatch, overflowing }: EditorControlsProps) {
  const series = shelf.series !== null ? state.catalog.series[shelf.series] : undefined
  const [draft, setDraft] = useState<string | null>(null)
  const [dragFrom, setDragFrom] = useState<number | null>(null)
  if (!series) return null

  // D-14: el orden del estante; las que no tienen item, al final en el orden de la serie
  const order = reconcileItems(series.works, shelf.items).map((i) => i.work)
  const limit = shelf.maxVisible ?? order.length
  const inputId = `max-visible-${shelf.id}`

  const commitMax = () => {
    if (draft === null) return
    const n = parseMaxVisible(draft)
    setDraft(null)
    // inválido: el reducer deja el mensaje con el motivo
    dispatch({ type: 'SET_MAX_VISIBLE', id: shelf.id, n: n === undefined ? Number.NaN : n })
  }

  const reorder = (from: number, to: number) => {
    const next = moveItem(order, from, to)
    if (next !== order) dispatch({ type: 'REORDER_ITEMS', id: shelf.id, works: next })
  }

  const onDrop = (to: number) => (event: DragEvent) => {
    event.preventDefault()
    if (dragFrom !== null) reorder(dragFrom, to)
    setDragFrom(null)
  }

  return (
    <div className={styles.root} data-series-controls>
      <label className={styles.field} htmlFor={inputId}>
        Obras visibles
        <input
          id={inputId}
          type="number"
          min={1}
          step={1}
          inputMode="numeric"
          placeholder="todas"
          className={styles.number}
          value={draft ?? (shelf.maxVisible === null ? '' : String(shelf.maxVisible))}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commitMax}
          onKeyDown={(e) => {
            if (e.key === 'Enter') commitMax()
          }}
        />
      </label>
      <p className={styles.help}>Vacío = todas. Las primeras se ven en el estante.</p>
      <ol className={styles.list} aria-label={`Obras de «${series.title}» en el orden del estante`}>
        {order.map((workId, index) => {
          const work = state.catalog.works[workId]
          const title = work?.title ?? `Obra ${workId}`
          const status = work ? contentStatusLabel(work.status) : null
          const shown = index < limit
          return (
            <li
              key={workId}
              className={styles.row}
              data-order-work={workId}
              data-shown={shown ? '' : undefined}
              draggable
              onDragStart={(e) => {
                setDragFrom(index)
                e.dataTransfer?.setData('text/plain', String(workId))
              }}
              onDragOver={(e) => e.preventDefault()}
              onDrop={onDrop(index)}
            >
              <span className={styles.title}>{title}</span>
              {status ? <StatusBadge label={status} /> : null}
              <span className={styles.state}>
                {shown ? 'se ve' : 'en la serie, no en el estante'}
              </span>
              <span className={styles.moves}>
                <button
                  type="button"
                  className={controls.button}
                  disabled={index === 0}
                  aria-label={`Subir «${title}»`}
                  onClick={() => reorder(index, index - 1)}
                >
                  ↑
                </button>
                <button
                  type="button"
                  className={controls.button}
                  disabled={index === order.length - 1}
                  aria-label={`Bajar «${title}»`}
                  onClick={() => reorder(index, index + 1)}
                >
                  ↓
                </button>
              </span>
            </li>
          )
        })}
      </ol>
      {overflowing ? (
        <p className={styles.note} data-carousel-note>
          {CAROUSEL_NOTE}
        </p>
      ) : null}
    </div>
  )
}
