'use client'

/**
 * Grilla de la sala en modo edición (spec `edit-mode.md`, "GridEditor"; A-07', A-31, A-43, D-16).
 *
 * react-grid-layout 2.4 envuelve **los mismos** renderizadores del museo (`renderBlock`): 24
 * columnas, filas de `ancho / 32` (la `--row-unit` pública), sin márgenes ni padding, `noCompactor`
 * con `preventCollision` (nada se empuja ni se reacomoda solo). Así, con el mismo ancho, cada
 * estante cae en el mismo lugar que en la grilla pública (filas fijas, D-16).
 *
 * - Arrastrar y redimensionar estantes (y las cartelas libres) con el mouse. Al soltar, el cambio
 *   pasa por el reducer, que lo valida con el dominio (cartelas incluidas, AC-dom-09). Si no vale,
 *   react-grid-layout se vuelve a montar con el layout del estado (vuelve atrás) y la región viva
 *   anuncia el motivo (AC-edit-21). Mientras se arrastra, una posición inválida se marca.
 * - Las cartelas ancladas no son elementos de react-grid-layout: se dibujan en una capa encima, con
 *   la misma caja que la pública, y siguen en vivo a su estante mientras se arrastra.
 * - Antes de medir el ancho se dibuja la grilla pública (no hay salto al hidratar).
 * - P4.T4: con `ghost`, el fantasma de "+ acá" / del modo ubicar sigue al puntero sobre las celdas
 *   vacías y el clic donde entra llama a `ghost.onEmptyCell(rect)` (`AddHere`). Con `locked` (modo
 *   ubicar) no se arrastra ni se redimensiona.
 */

import { useState, type CSSProperties, type ReactNode } from 'react'
import GridLayout, {
  noCompactor,
  useContainerWidth,
  type Compactor,
  type EventCallback,
  type LayoutItem,
} from 'react-grid-layout'

import { renderBlock } from '@/components/museum/lib/blockRegistry'
import { ShelfGrid, ShelfTextCell } from '@/components/museum/ShelfGrid'
import { readingOrder } from '@/domain/grid'
import type { GridRect } from '@/domain/types'
import type { ShelfView } from '@/server/queries/project-shelf'

import { useAddGhost, type GhostConfig } from '../AddHere/AddHere'
import { rejection, type EditAction, type EditState } from '../EditModeProvider/reducer'
import {
  cellBox,
  drawnTextRect,
  gridRows,
  parseKey,
  rectOf,
  rowHeightFor,
  sameRect,
  toGridLayout,
  type PlacedShelf,
} from './layout'
import styles from './GridEditor.module.css'

/** `noCompactor` + `preventCollision`: soltar sobre otro estante vuelve atrás (spec). */
const COMPACTOR: Compactor = { ...noCompactor, preventCollision: true }

/**
 * Lo que no inicia un arrastre de react-grid-layout: los controles del `ItemAdjuster`, las flechas
 * del carrusel (P3.T7) y cualquier control de formulario.
 */
export const DRAG_CANCEL = '[data-adjust-work], [data-carousel-control], button, input, select'

/** Cuántos estantes (en orden de lectura) llevan imagen `priority`, como la sala pública. */
const PRIORITY_COUNT = 2

export interface GridEditorProps {
  items: PlacedShelf[]
  areaSlug: string
  state: EditState
  dispatch: (action: EditAction) => void
  /** Andamiaje del editor alrededor de cada estante (foco, selección, badges, `ItemAdjuster`). */
  wrapShelf: (view: ShelfView, node: ReactNode) => ReactNode
  /**
   * P4.T4 ("+ acá" y modo ubicar): el fantasma sobre las celdas vacías; su `onEmptyCell(rect)` es el
   * gancho que dejó la Fase 3.
   */
  ghost?: GhostConfig
  /** Modo ubicar: el layout no se edita (sin arrastre ni redimensión). */
  locked?: boolean
}

/** Vista previa mientras se arrastra o redimensiona: la grilla candidata y si vale. */
interface Preview {
  kind: 'shelf' | 'text'
  id: number
  grid: GridRect
  invalid: string | null
}

export function GridEditor({
  items,
  areaSlug,
  state,
  dispatch,
  wrapShelf,
  ghost,
  locked = false,
}: GridEditorProps) {
  const { width, containerRef, mounted } = useContainerWidth({ measureBeforeMount: true })
  const [preview, setPreview] = useState<Preview | null>(null)
  // Volver a montar react-grid-layout cuando el dominio rechaza lo soltado: así vuelve al layout
  // del estado (si el layout de las props no cambia, react-grid-layout se queda con el suyo).
  const [epoch, setEpoch] = useState(0)

  const ordered = readingOrder(items.map((p) => ({ ...p, grid: p.shelf.grid })))
  const layout = toGridLayout(ordered, state.selection)
  const ready = mounted && width > 0
  const add = useAddGhost(ready ? ghost : undefined, width, rowHeightFor(width))

  /** La acción que corresponde a soltar `item` (o `null` si no es nuestro). */
  const actionFor = (item: LayoutItem | null): EditAction | null => {
    const key = item ? parseKey(item.i) : null
    if (!item || !key) return null
    const grid = rectOf(item)
    return key.kind === 'shelf'
      ? { type: 'MOVE_RESIZE', id: key.id, grid }
      : { type: 'MOVE_TEXT', id: key.id, freeGrid: grid }
  }

  const onMove: EventCallback = (_layout, _old, newItem) => {
    const action = actionFor(newItem)
    const key = newItem ? parseKey(newItem.i) : null
    if (!action || !key || !newItem) return
    const grid = rectOf(newItem)
    if (
      preview &&
      preview.id === key.id &&
      preview.kind === key.kind &&
      sameRect(preview.grid, grid)
    )
      return
    setPreview({ kind: key.kind, id: key.id, grid, invalid: rejection(state, action) })
  }

  const onStart: EventCallback = (_layout, oldItem) => {
    const key = oldItem ? parseKey(oldItem.i) : null
    // arrastrar un estante lo elige (no entra al historial)
    if (key?.kind === 'shelf' && state.selection !== key.id)
      dispatch({ type: 'SELECT', id: key.id })
  }

  const onStop: EventCallback = (_layout, oldItem, newItem) => {
    setPreview(null)
    const action = actionFor(newItem)
    if (!action || !oldItem || !newItem || sameRect(rectOf(oldItem), rectOf(newItem))) return
    const reason = rejection(state, action)
    // el reducer deja el mensaje del dominio (región viva / alerta) o empuja el paso al historial
    dispatch(action)
    if (reason) setEpoch((n) => n + 1)
  }

  if (!ready) {
    // antes de medir: la grilla pública, con el mismo andamiaje (sin manijas)
    return (
      <div ref={containerRef} className={styles.root}>
        <ShelfGrid
          shelves={items.map((p) => p.view)}
          areaSlug={areaSlug}
          wrapShelf={(view, node) => wrapShelf(view, node)}
        />
      </div>
    )
  }

  const rowHeight = rowHeightFor(width)
  const rows = gridRows(items)
  const previewFor = (kind: 'shelf' | 'text', id: number) =>
    preview && preview.kind === kind && preview.id === id ? preview : null

  return (
    <div ref={containerRef} className={styles.root} data-grid-editor data-columns={24}>
      <div
        className={styles.canvas}
        // la misma `--row-unit` que la grilla pública: la usan las cartelas (renglones, D-16)
        style={{ minHeight: rows * rowHeight, '--row-unit': `${rowHeight}px` } as CSSProperties}
        data-ghost={ghost ? '' : undefined}
        {...add.handlers}
      >
        <GridLayout
          key={epoch}
          className={styles.grid}
          width={width}
          layout={layout}
          gridConfig={{
            cols: 24,
            rowHeight,
            margin: [0, 0],
            containerPadding: [0, 0],
            maxRows: Infinity,
          }}
          dragConfig={{ enabled: !locked, bounded: false, threshold: 3, cancel: DRAG_CANCEL }}
          resizeConfig={{ enabled: !locked }}
          compactor={COMPACTOR}
          onDragStart={onStart}
          onDrag={onMove}
          onDragStop={onStop}
          onResizeStart={onStart}
          onResize={onMove}
          onResizeStop={onStop}
        >
          {ordered.flatMap(({ shelf, view }, index) => {
            const p = previewFor('shelf', shelf.id)
            // D-18: durante la redimensión, el renderizador recibe la grilla candidata (las obras
            // conservan su tamaño: la unidad es alto / filas)
            const shown = p ? { ...view, grid: p.grid } : view
            const nodes = [
              <div
                key={`shelf:${shelf.id}`}
                className={styles.item}
                data-shelf-id={shelf.id}
                data-invalid={p?.invalid ? '' : undefined}
                title={p?.invalid ?? undefined}
              >
                <div className={styles.cell} data-kind={shelf.kind}>
                  {wrapShelf(
                    shown,
                    renderBlock({ shelf: shown, areaSlug, priority: index < PRIORITY_COUNT }),
                  )}
                </div>
              </div>,
            ]
            if (view.text && view.text.anchor === 'free') {
              const t = previewFor('text', shelf.id)
              nodes.push(
                <div
                  key={`text:${shelf.id}`}
                  className={styles.freeText}
                  data-free-text={shelf.id}
                  data-invalid={t?.invalid ? '' : undefined}
                  title={t?.invalid ?? 'Cartela libre: arrastrala o cambiale el tamaño'}
                >
                  <ShelfTextCell
                    shelfId={shelf.id}
                    text={view.text}
                    rows={(t?.grid ?? drawnTextRect(view, shelf.grid))?.h ?? 1}
                    placed
                    style={FILL}
                  />
                </div>,
              )
            }
            return nodes
          })}
        </GridLayout>
        {/* Cartelas ancladas: viajan con su estante (y con la vista previa mientras se arrastra) */}
        <div className={styles.texts}>
          {ordered.map(({ shelf, view }) => {
            if (!view.text || view.text.anchor === 'free') return null
            const grid = previewFor('shelf', shelf.id)?.grid ?? shelf.grid
            const rect = drawnTextRect(view, grid)
            if (!rect) return null
            const box = cellBox(rect, width)
            return (
              <ShelfTextCell
                key={shelf.id}
                shelfId={shelf.id}
                text={view.text}
                rows={rect.h}
                placed
                className={styles.anchoredText}
                style={box}
              />
            )
          })}
        </div>
        {add.node}
      </div>
    </div>
  )
}

const FILL: CSSProperties = { inset: 0 }
