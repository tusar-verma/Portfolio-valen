'use client'

/**
 * "+ acá" (spec `content-flows.md`, "'+ acá' y el estante nuevo"; A-30, A-31, D-18, decisión 2;
 * AC-flow-26):
 * - `useAddGhost`: sobre las celdas vacías de la grilla del `GridEditor`, un **fantasma** del estante
 *   nuevo (tamaño por defecto, con su cartela debajo) sigue al puntero encajado en la grilla. Si pisa
 *   un estante o una cartela, se marca (`data-invalid`) y el clic no hace nada; si entra, el clic
 *   llama a `onEmptyCell(rect)` (el gancho que dejó la Fase 3). Lo mismo en el modo "ubicar", con el
 *   tamaño de lo que se ubica. Es solo para el mouse (`aria-hidden`): con teclado está "Agregar…" en
 *   la barra y "Primer lugar libre" en el modo ubicar.
 * - `AddMenu`: las cuatro opciones (Obra nueva · Serie nueva · Serie que ya existe · Obra sin ubicar
 *   de esta sala).
 * Sin animación (D-05, como todo el editor): el fantasma salta de celda en celda.
 */

import { useState, type MouseEvent, type ReactNode } from 'react'

import { textRect } from '@/domain/grid'
import type { GridRect } from '@/domain/types'

import { ghostAt, NEW_SHELF_TEXT, type Size } from '../ContentFlows/geometry'
import { cellBox } from '../GridEditor/layout'
import controls from '../lib/controls.module.css'
import { ModalDialog } from '../lib/ModalDialog'
import styles from './AddHere.module.css'

export interface GhostConfig {
  size: Size
  /** Lo que dice el fantasma ("Agregar aquí", "Ubicar «X» aquí"; pedido del dueño 2026-12-10). */
  label: string
  /** Celdas ocupadas de la sala (estantes y cartelas dibujadas). */
  occupied: GridRect[]
  /** Clic en un lugar donde entra. */
  onEmptyCell: (rect: GridRect) => void
  /** Fantasma fijo (el lugar que eligió "Agregar…" mientras el menú está abierto). */
  pinned?: GridRect | null
}

/** Lo que no es una celda vacía: los estantes y las cartelas libres (react-grid-layout). */
const OVER_SHELF = '[data-shelf-id], [data-free-text]'

function GhostBox({
  grid,
  width,
  invalid,
  children,
}: {
  grid: GridRect
  width: number
  invalid: boolean
  children?: ReactNode
}) {
  const text = textRect(grid, NEW_SHELF_TEXT.anchor)
  return (
    <div className={styles.layer} aria-hidden="true">
      <div
        className={styles.ghost}
        style={cellBox(grid, width)}
        data-add-ghost={`${grid.x},${grid.y},${grid.w},${grid.h}`}
        data-invalid={invalid ? '' : undefined}
      >
        <span className={styles.label}>{children}</span>
      </div>
      <div
        className={styles.ghostText}
        style={cellBox(text, width)}
        data-invalid={invalid ? '' : undefined}
      />
    </div>
  )
}

/**
 * El fantasma sobre la grilla: devuelve los manejadores para el lienzo de la grilla y lo que se
 * dibuja encima. `width` es el ancho medido de la grilla y `rowHeight` el alto de una fila.
 */
export function useAddGhost(config: GhostConfig | undefined, width: number, rowHeight: number) {
  const [cell, setCell] = useState<{ col: number; row: number } | null>(null)

  const cellOf = (event: MouseEvent<HTMLElement>) => {
    if ((event.target as Element).closest?.(OVER_SHELF)) return null
    const rect = event.currentTarget.getBoundingClientRect()
    const col = Math.floor((event.clientX - rect.left) / (width / 24))
    const row = Math.floor((event.clientY - rect.top) / rowHeight)
    return col >= 0 && row >= 0 && col < 24 ? { col, row } : null
  }

  if (!config || !(width > 0) || !(rowHeight > 0)) return { handlers: {}, node: null }

  const handlers = {
    onMouseMove: (event: MouseEvent<HTMLElement>) => {
      const next = cellOf(event)
      setCell((prev) =>
        prev === next || (prev && next && prev.col === next.col && prev.row === next.row)
          ? prev
          : next,
      )
    },
    onMouseLeave: () => setCell(null),
    onClick: (event: MouseEvent<HTMLElement>) => {
      const at = cellOf(event)
      if (!at) return
      const ghost = ghostAt(at, config.size, config.occupied)
      if (ghost.valid) config.onEmptyCell(ghost.grid)
    },
  }

  let node: ReactNode = null
  if (config.pinned) {
    node = (
      <GhostBox grid={config.pinned} width={width} invalid={false}>
        {config.label}
      </GhostBox>
    )
  } else if (cell) {
    const ghost = ghostAt(cell, config.size, config.occupied)
    node = (
      <GhostBox grid={ghost.grid} width={width} invalid={!ghost.valid}>
        {ghost.valid ? config.label : 'No entra aquí'}
      </GhostBox>
    )
  }
  return { handlers, node }
}

export type AddOption = 'work' | 'series' | 'existing-series' | 'unplaced-work'

export const ADD_OPTIONS: Array<{ value: AddOption; label: string }> = [
  { value: 'work', label: 'Obra nueva' },
  { value: 'series', label: 'Serie nueva' },
  { value: 'existing-series', label: 'Serie que ya existe' },
  { value: 'unplaced-work', label: 'Obra sin ubicar de esta sala' },
]

/** El menú de "+ acá" / "Agregar…" (spec: cuatro opciones). */
export function AddMenu({
  onChoose,
  onClose,
}: {
  onChoose: (option: AddOption) => void
  onClose: () => void
}) {
  return (
    <ModalDialog title="Agregar acá" size="narrow" onClose={onClose} marker="add-menu">
      <div className={styles.menu} role="group" aria-label="Qué agregar">
        {ADD_OPTIONS.map((o, i) => (
          <button
            key={o.value}
            type="button"
            className={controls.button}
            data-autofocus={i === 0 ? '' : undefined}
            onClick={() => onChoose(o.value)}
          >
            {o.label}
          </button>
        ))}
      </div>
      <div className={styles.actions}>
        <button type="button" className={controls.button} onClick={onClose}>
          Cancelar
        </button>
      </div>
    </ModalDialog>
  )
}
