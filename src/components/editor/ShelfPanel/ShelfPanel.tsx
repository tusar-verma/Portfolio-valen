'use client'

/**
 * Panel del estante seleccionado (spec `edit-mode.md`, "ShelfPanel"; A-11, A-45, D-14, D-16, D-18,
 * F-06). Flota a un costado de la pantalla (no cambia el ancho de la sala: paridad) y se puede pasar
 * al otro costado. Secciones:
 * Arranca del lado opuesto al estante (para no taparlo) y se puede pasar al otro costado.
 * 1. Encabezado: título + badge de estado; "Ver en el museo" (navega en modo edición, con la guarda)
 *    y "Editar ficha completa" (admin, pestaña nueva).
 * 2. Tipo de estante: "Por defecto del área" + los objetos `shelf` no archivados (en vivo).
 * 3. Cartela: ubicación y ancho; el texto se edita en el admin (decisión 2); aviso si no entra (D-16).
 * 4. Obras: tamaño propio de cada obra visible (D-18) y avisos de choque.
 * 5. Controles del tipo (`editorRegistry`, A-45): en una serie, obras visibles y orden (D-14).
 * 6. Quitar estante (F-06): se puede deshacer, no pide confirmación.
 * P4.T4 (con `ContentFlowsProvider`): "Obras de la serie…" (F-04, membresía y orden **de la serie**,
 * distinto del orden de este estante) y "Archivar obra…" (F-07).
 * Cada cambio pasa por el reducer (validado con el dominio; un rechazo deja el motivo en la barra).
 */

import { useState } from 'react'

import { shelfMinColumns, type ShelfView } from '@/server/queries/project-shelf'

import { useOptionalContentFlows } from '../ContentFlows/context'
import controls from '../lib/controls.module.css'
import { getEditorEntry } from '../lib/editorRegistry'
import type { RoomWarnings } from '../lib/useRoomWarnings'
import type { EditAction, EditState, TextAnchor } from '../EditModeProvider/reducer'
import { shelfLabel } from '../EditModeProvider/reducer'
import { ItemScaleControl, shownWorks } from '../ItemAdjuster'
import { contentStatusLabel, StatusBadge } from '../StatusBadge'
import type { EditShelf } from '@/server/queries/project-shelf'
import styles from './ShelfPanel.module.css'

export const ANCHOR_LABEL: Record<TextAnchor, string> = {
  left: 'Izquierda',
  right: 'Derecha',
  below: 'Abajo',
  free: 'Libre',
}

export const TEXT_OVERFLOW_NOTE =
  'El texto no entra: se corta con "…". Agrandá la caja o acortá la descripción.'

/** D-18 / AC-edit-37: un estante guardado más angosto que su obra (antes de la regla). */
export const tooNarrowNote = (min: number) =>
  `El estante es más angosto que su obra: agrandalo a ${min} columnas como mínimo.`

export interface ShelfPanelProps {
  shelf: EditShelf
  view: ShelfView | null
  state: EditState
  dispatch: (action: EditAction) => void
  warnings: RoomWarnings
  /** Vista previa de la escala de una obra (D-18), sin historial. */
  onPreviewScale: (work: number, scale: number | null) => void
}

/** Lado inicial del panel: el opuesto a la mitad de la sala donde está el estante (no lo tapa). */
export function panelSide(grid: { x: number; w: number }): 'right' | 'left' {
  return grid.x + grid.w / 2 > 12 ? 'left' : 'right'
}

/**
 * Link público del contenido del estante (navega dentro del modo edición). Solo si está publicado:
 * las páginas de obra y serie son públicas y dan 404 a un borrador también en modo edición (R-16).
 */
function museumHref(shelf: EditShelf, state: EditState): string | null {
  if (shelf.kind === 'work') {
    const w = shelf.work !== null ? state.catalog.works[shelf.work] : undefined
    return w ? `/obra/${encodeURIComponent(w.slug)}` : null
  }
  const s = shelf.series !== null ? state.catalog.series[shelf.series] : undefined
  return s
    ? `/serie/${encodeURIComponent(s.slug)}?desde=${encodeURIComponent(state.area.slug)}`
    : null
}

/** Ficha completa en el admin (pestaña nueva: no se pierden los cambios sin guardar). */
export function adminHref(shelf: EditShelf): string | null {
  if (shelf.kind === 'work')
    return shelf.work !== null ? `/admin/collections/works/${shelf.work}` : null
  return shelf.series !== null ? `/admin/collections/series/${shelf.series}` : null
}

/** Texto de un choque de obra (D-18), nombrando lo que pisa. */
export function overlapText(
  work: string,
  kind: 'shelf' | 'text',
  target: string,
  own: boolean,
): string {
  if (kind === 'text') {
    return own
      ? `«${work}» pisa la cartela de este estante.`
      : `«${work}» pisa la cartela de «${target}».`
  }
  return `«${work}» pisa el estante «${target}».`
}

export function ShelfPanel({
  shelf,
  view,
  state,
  dispatch,
  warnings,
  onPreviewScale,
}: ShelfPanelProps) {
  const [side, setSide] = useState<'right' | 'left'>(() => panelSide(shelf.grid))
  const flows = useOptionalContentFlows()
  const { catalog } = state
  const title = shelfLabel(shelf, catalog)
  const status =
    shelf.kind === 'work'
      ? shelf.work !== null && catalog.works[shelf.work]?.status
      : shelf.series !== null && catalog.series[shelf.series]?.status
  const badge = status ? contentStatusLabel(status) : null
  const museum = status === 'published' ? museumHref(shelf, state) : null
  const admin = adminHref(shelf)
  const entry = getEditorEntry(shelf.kind)
  const Controls = entry?.EditorControls ?? null
  const labelOf = (id: number) => {
    const s = state.history.present.find((x) => x.id === id)
    return s ? shelfLabel(s, catalog) : `Estante ${id}`
  }
  const overlaps = warnings.overlaps[shelf.id] ?? []
  const workWarnings = (work: number, workTitle: string) =>
    overlaps
      .filter((o) => o.work === work)
      .map((o) => overlapText(workTitle, o.kind, labelOf(o.target), o.target === shelf.id))
  const spanId = `text-span-${shelf.id}`
  const anchorId = `text-anchor-${shelf.id}`
  const typeId = `shelf-type-${shelf.id}`

  return (
    <aside
      className={`ctx-plaque ${styles.root}`}
      data-side={side}
      data-shelf-panel={shelf.id}
      aria-label={`Estante «${title}»`}
    >
      <header className={styles.header}>
        <h2 className={styles.title}>
          {title} {badge ? <StatusBadge label={badge} /> : null}
        </h2>
        <p className={styles.kind}>{entry?.label ?? 'Estante'}</p>
        <div className={styles.links}>
          {museum ? <a href={museum}>Ver en el museo</a> : null}
          {admin ? (
            <a href={admin} target="_blank" rel="noopener noreferrer">
              Editar ficha completa
            </a>
          ) : null}
          <button
            type="button"
            className={controls.button}
            onClick={() => setSide((s) => (s === 'right' ? 'left' : 'right'))}
          >
            Pasar el panel a la {side === 'right' ? 'izquierda' : 'derecha'}
          </button>
        </div>
      </header>

      <section className={styles.section} aria-labelledby={`${typeId}-h`}>
        <h3 id={`${typeId}-h`} className={styles.heading}>
          Tipo de estante
        </h3>
        <select
          id={typeId}
          aria-label="Tipo de estante"
          className={styles.select}
          value={shelf.shelfType === null ? '' : String(shelf.shelfType)}
          onChange={(e) =>
            dispatch({
              type: 'SET_SHELF_TYPE',
              id: shelf.id,
              shelfType: e.target.value === '' ? null : Number(e.target.value),
            })
          }
        >
          <option value="">Por defecto del área</option>
          {catalog.shelfTypes.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </select>
      </section>

      <section className={styles.section} aria-labelledby={`${anchorId}-h`}>
        <h3 id={`${anchorId}-h`} className={styles.heading}>
          Cartela
        </h3>
        {shelf.text.hasContent ? null : (
          <p className={styles.note}>Sin texto: no ocupa lugar en la sala.</p>
        )}
        <div className={styles.fields}>
          <label htmlFor={anchorId}>
            Ubicación
            <select
              id={anchorId}
              className={styles.select}
              value={shelf.text.anchor}
              onChange={(e) =>
                dispatch({ type: 'SET_TEXT', id: shelf.id, anchor: e.target.value as TextAnchor })
              }
            >
              {(Object.keys(ANCHOR_LABEL) as TextAnchor[]).map((a) => (
                <option key={a} value={a}>
                  {ANCHOR_LABEL[a]}
                </option>
              ))}
            </select>
          </label>
          {shelf.text.anchor === 'free' ? null : (
            <SpanField
              id={spanId}
              value={shelf.text.span}
              onCommit={(span) => dispatch({ type: 'SET_TEXT', id: shelf.id, span })}
            />
          )}
        </div>
        {warnings.textOverflow.includes(shelf.id) ? (
          <p className={styles.warning} data-text-overflow-warning>
            {TEXT_OVERFLOW_NOTE}
          </p>
        ) : null}
        <a
          href={`/admin/collections/shelves/${shelf.id}`}
          target="_blank"
          rel="noopener noreferrer"
        >
          Editar el texto en el admin
        </a>
      </section>

      {view ? (
        <section className={styles.section} aria-labelledby={`works-${shelf.id}-h`}>
          <h3 id={`works-${shelf.id}-h`} className={styles.heading}>
            {view.kind === 'work' ? 'Obra' : 'Obras en el estante'}
          </h3>
          <p className={styles.note} data-min-width>
            Ancho mínimo del estante: {shelfMinColumns(view)} columnas (
            {view.kind === 'work' ? 'el de la obra' : 'el de su obra más ancha'}).
          </p>
          {shelfMinColumns(view) > shelf.grid.w ? (
            <p className={styles.warning} data-too-narrow-warning>
              {tooNarrowNote(shelfMinColumns(view))}
            </p>
          ) : null}
          {shownWorks(view).map((w) => (
            <ItemScaleControl
              key={w.id}
              shelfId={shelf.id}
              work={w}
              dispatch={dispatch}
              onPreview={(scale) => onPreviewScale(w.id, scale)}
              warnings={workWarnings(w.id, w.title)}
            />
          ))}
        </section>
      ) : null}

      {Controls ? (
        <section className={styles.section} aria-label={entry?.label}>
          <Controls
            shelf={shelf}
            view={view}
            state={state}
            dispatch={dispatch}
            overflowing={warnings.overflowing.includes(shelf.id)}
          />
        </section>
      ) : null}

      {flows && shelf.kind === 'series' && shelf.series !== null ? (
        <section className={styles.section} aria-label="Obras de la serie">
          <button
            type="button"
            className={controls.button}
            aria-haspopup="dialog"
            onClick={() => shelf.series !== null && flows.openSeriesWorks(shelf.series)}
          >
            Obras de la serie…
          </button>
          <p className={styles.note}>
            Qué obras tiene la serie y en qué orden (su página y sus flechas). No es el orden de
            este estante.
          </p>
        </section>
      ) : null}

      <section className={styles.section}>
        {flows && shelf.kind === 'work' && shelf.work !== null ? (
          <button
            type="button"
            className={controls.button}
            aria-haspopup="dialog"
            onClick={() => shelf.work !== null && flows.openArchive(shelf.work)}
          >
            Archivar obra…
          </button>
        ) : null}
        <button
          type="button"
          className={controls.button}
          onClick={() => dispatch({ type: 'REMOVE_SHELF', id: shelf.id })}
        >
          Quitar estante
        </button>
        <p className={styles.note}>
          Queda sin ubicar (no se borra la obra ni la serie). Se puede deshacer.
        </p>
      </section>
    </aside>
  )
}

/** Ancho de la cartela en columnas (vacío = el por defecto); se confirma al salir del campo o con Enter. */
function SpanField({
  id,
  value,
  onCommit,
}: {
  id: string
  value: number | null
  onCommit: (span: number | null) => void
}) {
  const [draft, setDraft] = useState<string | null>(null)
  const commit = () => {
    if (draft === null) return
    const n = Number(draft)
    setDraft(null)
    if (draft.trim() === '') onCommit(null)
    else if (Number.isInteger(n) && n >= 1) onCommit(n)
  }
  return (
    <label htmlFor={id}>
      Ancho (columnas)
      <input
        id={id}
        type="number"
        min={1}
        max={24}
        step={1}
        placeholder="auto"
        value={draft ?? (value === null ? '' : String(value))}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') commit()
        }}
      />
    </label>
  )
}
