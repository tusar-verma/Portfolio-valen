'use client'

/**
 * La sala en modo edición (spec `edit-mode.md`, "Capa de edición" y "Selección, manijas y
 * navegación"; A-43, R-16, D-15, D-03).
 *
 * Dibuja **la misma** sala que el visitante (`AreaRoom` → `ShelfGrid` → `renderBlock`) con lo que
 * sale de `projectShelf` sobre el estado presente: los cambios se ven en vivo y con los mismos
 * dibujos. Encima agrega solo el andamiaje de P3.T3:
 * - cada estante es un elemento enfocable (`role="group"`, `aria-roledescription="estante"`, con su
 *   posición en el `aria-label`), seleccionable con clic, Enter o Espacio; el contenido queda `inert`
 *   (sus links no navegan ni suman paradas de Tab);
 * - badges "no publicado" (R-16) en estantes de obra y de serie, en cada obra no publicada dentro de
 *   una serie (en su lugar) y el aviso de la sala cerrada;
 * - atajos de teclado (mover, redimensionar, quitar, deshacer, rehacer, guardar, Esc).
 *
 * Con "Ver como visitante", debajo de 1024 px (D-15) o antes de hidratar, se dibuja la sala sin nada
 * de eso. Las manijas de arrastre (react-grid-layout) y el panel del estante llegan en P3.T4.
 */

import {
  useCallback,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent,
  type ReactNode,
  type RefObject,
} from 'react'

import { AreaRoom } from '@/components/museum/AreaRoom'
import type { AreaData } from '@/server/queries/area'
import { projectShelf, type EditShelf, type ShelfView } from '@/server/queries/project-shelf'

import { AREA_STATUS_LABEL } from '../EditBar'
import { useEditMode } from '../EditModeProvider'
import { describePosition, shelfLabel, type EditState } from '../EditModeProvider/reducer'
import { applyNudge, isTypingTarget, keyCommand } from '../lib/keyboard'
import { contentStatusLabel, StatusBadge } from '../StatusBadge'
import styles from './AreaEditor.module.css'

/** Estado del contenido del estante (obra o serie) y de cada obra no publicada de una serie. */
function shelfStatus(shelf: EditShelf, catalog: EditState['catalog']) {
  const own =
    shelf.kind === 'work'
      ? shelf.work !== null
        ? catalog.works[shelf.work]?.status
        : undefined
      : shelf.series !== null
        ? catalog.series[shelf.series]?.status
        : undefined
  return own ? contentStatusLabel(own) : null
}

/** `aria-label` del estante: título, posición y lo que no se publica (R-16). */
export function shelfAriaLabel(
  shelf: EditShelf,
  view: ShelfView,
  catalog: EditState['catalog'],
): string {
  const parts = [describePosition(shelfLabel(shelf, catalog), shelf.grid)]
  const own = shelfStatus(shelf, catalog)
  if (own) parts.push(own.toLowerCase())
  if (view.kind === 'series') {
    const hidden = view.works.flatMap((w) => {
      const label = contentStatusLabel(w.status)
      return label ? [`«${w.title}» (${label.toLowerCase()})`] : []
    })
    if (hidden.length > 0) parts.push(`obras no publicadas: ${hidden.join(', ')}`)
  }
  return parts.join(', ')
}

/**
 * Badges de las obras no publicadas de un estante de serie, ubicados sobre cada obra (en su lugar,
 * sin perder el orden). La posición se mide en el cliente (`[data-shelf-item]` de `ShelfFrame`).
 */
function SeriesWorkBadges({
  view,
  boxRef,
}: {
  view: ShelfView
  boxRef: RefObject<HTMLDivElement | null>
}) {
  const unpublished = useMemo(
    () =>
      view.kind === 'series'
        ? view.works.flatMap((w) => {
            const label = contentStatusLabel(w.status)
            return label ? [{ id: w.id, label }] : []
          })
        : [],
    [view],
  )
  const [positions, setPositions] = useState<Record<number, { left: number; top: number }>>({})

  useLayoutEffect(() => {
    const box = boxRef.current
    if (!box || unpublished.length === 0) return
    const measure = () => {
      const origin = box.getBoundingClientRect()
      const next: Record<number, { left: number; top: number }> = {}
      for (const { id } of unpublished) {
        const item = box.querySelector(`[data-shelf-item="${id}"]`)
        if (!item) continue
        const r = item.getBoundingClientRect()
        next[id] = { left: r.left - origin.left, top: r.top - origin.top }
      }
      setPositions(next)
    }
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(measure)
    observer.observe(box)
    return () => observer.disconnect()
  }, [boxRef, unpublished])

  return unpublished.map(({ id, label }) => (
    <StatusBadge
      key={id}
      label={label}
      className={styles.workBadge}
      // la posición sale de medir la obra; sin medir, arriba a la izquierda
      style={positions[id] ?? { left: 0, top: 0 }}
    />
  ))
}

function EditableShelf({
  shelf,
  view,
  selected,
  catalog,
  children,
}: {
  shelf: EditShelf
  view: ShelfView
  selected: boolean
  catalog: EditState['catalog']
  children: ReactNode
}) {
  const boxRef = useRef<HTMLDivElement>(null)
  const own = shelfStatus(shelf, catalog)
  return (
    <div
      ref={boxRef}
      className={styles.shelf}
      tabIndex={0}
      role="group"
      aria-roledescription="estante"
      aria-label={shelfAriaLabel(shelf, view, catalog)}
      // `aria-selected` no vale en `role="group"` (axe: aria-allowed-attr); `aria-current` sí
      aria-current={selected ? 'true' : undefined}
      data-edit-shelf={shelf.id}
      data-selected={selected ? '' : undefined}
    >
      <div className={styles.content} inert>
        {children}
      </div>
      {own ? <StatusBadge label={own} className={styles.shelfBadge} /> : null}
      <SeriesWorkBadges view={view} boxRef={boxRef} />
    </div>
  )
}

/** La sala con lo que se dibuja del estado presente. */
function toAreaData(state: EditState, shelves: ShelfView[]): AreaData {
  return {
    id: state.area.id,
    name: state.area.name,
    slug: state.area.slug,
    status: state.area.status,
    intro: state.area.intro as AreaData['intro'],
    background: state.catalog.background,
    shelves,
  }
}

export function AreaEditor() {
  const { state, dispatch, layout, wide, canSave, saveAvailable, dirty, save } = useEditMode()
  const { catalog, selection, viewAsVisitor, area } = state
  const editing = wide === true && !viewAsVisitor
  const roomRef = useRef<HTMLDivElement>(null)

  // A-43: lo que se dibuja sale de la misma proyección que el público (R-16: el visitante sin ocultos)
  const viewer = viewAsVisitor ? 'visitor' : 'editor'
  const projected = useMemo(
    () =>
      layout.flatMap((shelf) => {
        const view = projectShelf(shelf, catalog, viewer)
        return view ? [{ shelf, view }] : []
      }),
    [layout, catalog, viewer],
  )
  const byId = useMemo(() => new Map(projected.map((p) => [p.shelf.id, p.shelf])), [projected])

  const wrapShelf = useCallback(
    (view: ShelfView, node: ReactNode) => {
      const shelf = byId.get(view.id)
      if (!shelf) return node
      return (
        <EditableShelf
          shelf={shelf}
          view={view}
          selected={selection === shelf.id}
          catalog={catalog}
        >
          {node}
        </EditableShelf>
      )
    },
    [byId, selection, catalog],
  )

  // Selección: clic en un estante lo elige y no navega; clic en un hueco de la sala deselecciona
  const onClickCapture = (event: MouseEvent<HTMLDivElement>) => {
    if (!editing) return
    const target = event.target as Element
    const shelfEl = target.closest<HTMLElement>('[data-edit-shelf]')
    if (shelfEl) {
      if (target.closest('a[href]')) event.preventDefault()
      dispatch({ type: 'SELECT', id: Number(shelfEl.dataset.editShelf) })
      return
    }
    if (!target.closest('a[href], button, input, select, textarea')) {
      dispatch({ type: 'SELECT', id: null })
    }
  }

  // Teclado (spec, "Teclado y accesibilidad"). `useEffectEvent`: el listener lee siempre el estado
  // presente sin volver a registrarse en cada cambio.
  const onKeyDown = useEffectEvent((event: KeyboardEvent) => {
    if (event.defaultPrevented || isTypingTarget(event.target)) return
    // con un diálogo abierto, las teclas son del diálogo
    if (document.querySelector('dialog[open]')) return
    const cmd = keyCommand(event)
    if (!cmd) return
    const room = roomRef.current
    const target = event.target as Element | null
    const inRoom = !!target && (target === document.body || !!room?.contains(target))
    const selected = selection === null ? undefined : layout.find((s) => s.id === selection)

    switch (cmd.type) {
      case 'save':
        // Ctrl/Cmd+S siempre es del editor (evita el diálogo del navegador)
        event.preventDefault()
        if (canSave) void save()
        else
          dispatch({
            type: 'NOTIFY',
            tone: 'info',
            text: !saveAvailable
              ? 'Guardar todavía no está disponible.'
              : dirty
                ? 'Esperá a que termine de guardar.'
                : 'No hay cambios para guardar.',
          })
        return
      case 'undo':
      case 'redo':
        if (!editing) return
        event.preventDefault()
        dispatch({ type: cmd.type === 'undo' ? 'UNDO' : 'REDO' })
        return
      case 'escape':
        if (selection !== null) dispatch({ type: 'SELECT', id: null })
        return
      case 'select': {
        if (!editing) return
        const shelfEl = target?.closest?.<HTMLElement>('[data-edit-shelf]')
        if (!shelfEl || shelfEl !== target) return
        event.preventDefault()
        dispatch({ type: 'SELECT', id: Number(shelfEl.dataset.editShelf) })
        return
      }
      case 'move':
      case 'resize':
        if (!editing || !selected || !inRoom) return
        event.preventDefault()
        dispatch({ type: 'MOVE_RESIZE', id: selected.id, grid: applyNudge(selected.grid, cmd) })
        return
      case 'remove':
        if (!editing || !selected || !inRoom) return
        event.preventDefault()
        dispatch({ type: 'REMOVE_SHELF', id: selected.id })
        room?.focus()
        return
    }
  })

  useEffect(() => {
    if (wide !== true) return
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [wide])

  // El foco sigue al estante elegido aunque el DOM se reordene al moverlo (orden de lectura, D-03)
  useEffect(() => {
    const room = roomRef.current
    if (!editing || selection === null || !room) return
    const el = room.querySelector<HTMLElement>(`[data-edit-shelf="${selection}"]`)
    const active = document.activeElement
    if (el && active !== el && (active === document.body || room.contains(active))) el.focus()
  }, [editing, selection, layout])

  const banner =
    !viewAsVisitor && area.status !== 'active' ? (
      <p className={`ctx-plaque ${styles.banner}`} data-area-banner>
        Esta sala no está abierta al público ({AREA_STATUS_LABEL[area.status]}).
      </p>
    ) : null

  return (
    <div
      ref={roomRef}
      className={styles.room}
      tabIndex={-1}
      data-edit-room={area.id}
      data-editing={editing ? '' : undefined}
      onClickCapture={onClickCapture}
    >
      <AreaRoom
        area={toAreaData(
          state,
          projected.map((p) => p.view),
        )}
        before={banner}
        wrapShelf={editing ? wrapShelf : undefined}
      />
    </div>
  )
}
