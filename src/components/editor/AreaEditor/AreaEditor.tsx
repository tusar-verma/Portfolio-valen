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
 * P3.T4: la grilla editable es el `GridEditor` (react-grid-layout con los mismos renderizadores:
 * arrastrar y redimensionar con el mouse), el estante seleccionado muestra el `ItemAdjuster` sobre
 * sus obras y el `ShelfPanel` a un costado. Los avisos que salen de medir lo dibujado (obra que pisa
 * otro estante o una cartela, D-18; cartela que no entra, D-16; obras que no entran a lo ancho,
 * D-17) los da `useRoomWarnings` y no bloquean nada.
 *
 * Con "Ver como visitante", debajo de 1024 px (D-15) o antes de hidratar, se dibuja la sala pública
 * (`ShelfGrid`) sin nada de eso.
 *
 * P4.T4 (con `ContentFlowsProvider`): el fantasma de "+ acá" sobre las celdas vacías y, en el modo
 * ubicar, el `PlacingBanner` arriba de la grilla, el fantasma con el tamaño de lo que se ubica y el
 * layout bloqueado (sin selección, arrastre ni atajos; Esc sale).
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
import { ShelfCarouselLayer } from '@/components/museum/ShelfCarouselControls'
import { shelfSupportY } from '@/components/museum/ShelfFrame'
import { defaultShelfSize } from '@/domain/work-size'
import type { AreaData } from '@/server/queries/area'
import { projectShelf, type EditShelf, type ShelfView } from '@/server/queries/project-shelf'

import type { GhostConfig } from '../AddHere/AddHere'
import { useOptionalContentFlows } from '../ContentFlows/context'
import { occupiedOf } from '../ContentFlows/geometry'
import { AREA_STATUS_LABEL } from '../EditBar'
import { SpotsLayer } from '../SpotsLayer'
import { useEditMode } from '../EditModeProvider'
import { describePosition, shelfLabel, type EditState } from '../EditModeProvider/reducer'
import { GridEditor } from '../GridEditor'
import { ItemAdjuster, withScalePreview, type ScalePreview } from '../ItemAdjuster'
import { applyNudge, isTypingTarget, keyCommand } from '../lib/keyboard'
import { useRoomWarnings, type RoomWarnings } from '../lib/useRoomWarnings'
import { PlacingBanner } from '../PlacingBanner/PlacingBanner'
import { ShelfPanel } from '../ShelfPanel'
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
  const [positions, setPositions] = useState<Record<number, { left: number; top: number } | null>>(
    {},
  )

  useLayoutEffect(() => {
    const box = boxRef.current
    if (!box || unpublished.length === 0) return
    const measure = () => {
      const origin = box.getBoundingClientRect()
      const next: Record<number, { left: number; top: number } | null> = {}
      for (const { id } of unpublished) {
        const item = box.querySelector<HTMLElement>(`[data-shelf-item="${id}"]`)
        if (!item) continue
        const r = item.getBoundingClientRect()
        // D-17: una obra fuera de la página visible del carrusel no muestra su badge afuera
        const list = item.parentElement
        if (list && list.scrollWidth > list.clientWidth + 1) {
          const v = list.getBoundingClientRect()
          if (r.right <= v.left || r.left >= v.left + list.clientWidth) {
            next[id] = null
            continue
          }
        }
        next[id] = { left: r.left - origin.left, top: r.top - origin.top }
      }
      setPositions(next)
    }
    measure()
    // D-17: en un carrusel, el badge sigue a su obra al desplazar la fila
    const row = box.querySelector('[data-shelf-item]')?.parentElement
    row?.addEventListener('scroll', measure, { passive: true })
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure)
    observer?.observe(box)
    return () => {
      row?.removeEventListener('scroll', measure)
      observer?.disconnect()
    }
  }, [boxRef, unpublished])

  return unpublished.map(({ id, label }) =>
    positions[id] === null ? null : (
      <StatusBadge
        key={id}
        label={label}
        className={styles.workBadge}
        // la posición sale de medir la obra; sin medir, arriba a la izquierda
        style={positions[id] ?? { left: 0, top: 0 }}
      />
    ),
  )
}

/** Badges de los avisos medidos (D-16, D-18): no bloquean, el panel explica. */
export const OVERLAP_BADGE = 'Obra encimada'
export const TEXT_OVERFLOW_BADGE = 'Texto recortado'

function EditableShelf({
  shelf,
  view,
  selected,
  catalog,
  warnings,
  dispatch,
  canFit,
  children,
}: {
  shelf: EditShelf
  view: ShelfView
  selected: boolean
  catalog: EditState['catalog']
  warnings: RoomWarnings
  dispatch: ReturnType<typeof useEditMode>['dispatch']
  /** AC-edit-39: reacomodar obras fuera del área (no durante la vista previa de escala). */
  canFit: boolean
  children: ReactNode
}) {
  const boxRef = useRef<HTMLDivElement>(null)
  const own = shelfStatus(shelf, catalog)
  const overlap = (warnings.overlaps[shelf.id]?.length ?? 0) > 0
  const textOverflow = warnings.textOverflow.includes(shelf.id)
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
      data-overhang={overlap ? '' : undefined}
    >
      <div className={styles.content} inert>
        {children}
      </div>
      {view.kind === 'series' ? (
        // D-17: el contenido es `inert`, así que las flechas del carrusel se dibujan acá (la capa de
        // dentro se oculta) y quedan por encima de las manijas del ItemAdjuster
        <ShelfCarouselLayer
          shelfId={view.id}
          rows={view.grid.h}
          supportY={shelfSupportY(view.shelfType)}
          title={view.series.title}
          count={view.works.length}
          hasMore={view.hasMore}
        />
      ) : null}
      <div className={styles.shelfBadges}>
        {own ? <StatusBadge label={own} /> : null}
        {overlap ? <StatusBadge label={OVERLAP_BADGE} /> : null}
        {textOverflow ? <StatusBadge label={TEXT_OVERFLOW_BADGE} /> : null}
      </div>
      <SeriesWorkBadges view={view} boxRef={boxRef} />
      {selected ? (
        <ItemAdjuster
          shelfId={shelf.id}
          view={view}
          boxRef={boxRef}
          dispatch={dispatch}
          canFit={canFit}
        />
      ) : null}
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

/** Fantasma de "+ acá": una obra todavía sin foto (6 × 4, decisión 3). */
const ADD_SIZE = defaultShelfSize({ kind: 'work', aspect: null })

export function AreaEditor() {
  const { state, dispatch, layout, wide, canSave, saveAvailable, dirty, save, spots } =
    useEditMode()
  const flows = useOptionalContentFlows()
  const { catalog, selection, viewAsVisitor, area, placing } = state
  const editing = wide === true && !viewAsVisitor
  const roomRef = useRef<HTMLDivElement>(null)
  // D-18: escala candidata mientras se mueve el deslizador del panel (no entra al historial)
  const [scalePreview, setScalePreview] = useState<ScalePreview | null>(null)
  const shown = useMemo(
    () => (editing ? withScalePreview(layout, scalePreview) : layout),
    [editing, layout, scalePreview],
  )

  // A-43: lo que se dibuja sale de la misma proyección que el público (R-16: el visitante sin ocultos)
  const viewer = viewAsVisitor ? 'visitor' : 'editor'
  const projected = useMemo(
    () =>
      shown.flatMap((shelf) => {
        const view = projectShelf(shelf, catalog, viewer)
        return view ? [{ shelf, view }] : []
      }),
    [shown, catalog, viewer],
  )
  const warnings = useRoomWarnings(roomRef, editing, projected)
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
          warnings={warnings}
          dispatch={dispatch}
          canFit={scalePreview === null}
        >
          {node}
        </EditableShelf>
      )
    },
    [byId, selection, catalog, warnings, dispatch, scalePreview],
  )

  // P4.T4: el fantasma ("+ acá" o modo ubicar), sin diálogos abiertos ni acciones corriendo
  const ghost = useMemo<GhostConfig | undefined>(() => {
    if (!flows || !editing || (flows.dialogOpen && !flows.pinned) || flows.busy) return undefined
    // con un estante elegido, el clic en un hueco solo lo suelta (el fantasma vuelve después)
    if (!placing && selection !== null) return undefined
    return {
      size: placing?.size ?? ADD_SIZE,
      label: placing ? `Ubicar «${placing.title}» aquí` : 'Agregar aquí',
      occupied: occupiedOf(layout),
      onEmptyCell: placing ? flows.placeAt : flows.addAt,
      pinned: flows.pinned,
    }
  }, [flows, editing, placing, layout, selection])

  // Selección: clic en un estante lo elige y no navega; clic en un hueco de la sala deselecciona
  const onClickCapture = (event: MouseEvent<HTMLDivElement>) => {
    if (!editing) return
    const target = event.target as Element
    // modo ubicar: el clic es para elegir el lugar (los links del contenido tampoco navegan)
    if (placing) {
      if (target.closest('[data-edit-shelf] a[href]')) event.preventDefault()
      return
    }
    const shelfEl = target.closest<HTMLElement>('[data-edit-shelf]')
    if (shelfEl) {
      if (target.closest('a[href]')) event.preventDefault()
      dispatch({ type: 'SELECT', id: Number(shelfEl.dataset.editShelf) })
      return
    }
    // el clic con que termina un arrastre de react-grid-layout (manijas de tamaño, fuera del
    // dibujo del estante) no deselecciona: el estante redimensionado sigue elegido
    const item = target.closest<HTMLElement>('[data-grid-editor] [data-shelf-id]')
    if (item) {
      dispatch({ type: 'SELECT', id: Number(item.dataset.shelfId) })
      return
    }
    if (target.closest('[data-free-text]')) return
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
    // modo ubicar: el layout no se edita; Esc sale sin escribir nada (AC-flow-27)
    if (placing) {
      if (cmd.type === 'escape') dispatch({ type: 'PLACE_CANCEL' })
      else if (cmd.type === 'save') event.preventDefault()
      return
    }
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
              : state.save.status === 'conflict'
                ? 'La sala cambió en otra pestaña o en el admin: recargala para poder guardar.'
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
    // no le saca el foco a lo que está adentro del estante (la manija de una obra, AC-edit-39): si
    // no, después de la primera flecha el foco volvía al estante y la segunda movía el estante
    if (el && !el.contains(active) && (active === document.body || room.contains(active)))
      el.focus()
  }, [editing, selection, layout])

  const closed =
    !viewAsVisitor && area.status !== 'active' ? (
      <p className={`ctx-plaque ${styles.banner}`} data-area-banner>
        Esta sala no está abierta al público ({AREA_STATUS_LABEL[area.status]}).
      </p>
    ) : null
  const banner =
    editing && placing && flows ? (
      <>
        {closed}
        <PlacingBanner />
      </>
    ) : (
      closed
    )

  const selectedItem =
    editing && selection !== null ? projected.find((p) => p.shelf.id === selection) : undefined
  const selectedShelf =
    editing && selection !== null ? layout.find((s) => s.id === selection) : undefined

  return (
    <>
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
          grid={
            editing ? (
              <GridEditor
                items={projected}
                areaSlug={area.slug}
                state={state}
                dispatch={dispatch}
                wrapShelf={wrapShelf}
                ghost={ghost}
                locked={!!placing || spots.tool}
              />
            ) : undefined
          }
          mascot={editing && spots.tool ? <SpotsLayer /> : undefined}
        />
      </div>
      {selectedShelf ? (
        <ShelfPanel
          key={selectedShelf.id}
          shelf={selectedShelf}
          view={selectedItem?.view ?? null}
          state={state}
          dispatch={dispatch}
          warnings={warnings}
          onPreviewScale={(work, scale) =>
            setScalePreview(scale === null ? null : { shelf: selectedShelf.id, work, scale })
          }
        />
      ) : null}
    </>
  )
}
