/** Grilla de la sala (A-07', A-31, D-03): CSS Grid de 24 columnas, DOM en orden de lectura. */

import type { CSSProperties, ReactNode } from 'react'

import { cx } from '../lib/helpers'

import { getBlock, renderBlock } from '../lib/blockRegistry'
import { ShelfText } from '../ShelfText'
import { readingOrder, textRect } from '@/domain/grid'
import { MOBILE_MAX_ASPECT } from '@/domain/work-size'
import type { GridRect } from '@/domain/types'
import type { ShelfView } from '@/server/queries/area'
import styles from './ShelfGrid.module.css'

export interface ShelfGridProps {
  shelves: ShelfView[]
  areaSlug: string
  /** Cuántos estantes (los primeros en orden de lectura) llevan imagen `priority`. Por defecto 2. */
  priorityCount?: number
  /**
   * Envoltorio opcional del dibujo de cada estante, dentro de su celda (la celda y su posición no
   * cambian). Lo usa el modo edición para el foco, la selección y los badges (A-43: mismo
   * renderizador); el museo público no lo pasa.
   */
  wrapShelf?: (shelf: ShelfView, node: ReactNode) => ReactNode
}

/**
 * Proporción máxima (ancho:alto) de un estante en celular. En escritorio un estante de 24 columnas
 * y 4 filas es 8:1; a todo el ancho del celular eso da una tira de ~45 px donde no se ven las obras.
 * Con el tope, el estante sigue siendo más ancho que alto pero sus obras se ven (page-area.md).
 * Vive en el dominio porque también la usa el `sizes` de las obras (D-18, `workImageSizes`).
 */
export { MOBILE_MAX_ASPECT }

/** `grid-column` / `grid-row` de una celda: columnas 1-24, filas desde 1 (CSS Grid cuenta desde 1). */
export function cellStyle(rect: GridRect): CSSProperties {
  return {
    '--grid-column': `${rect.x + 1} / span ${rect.w}`,
    '--grid-row': `${rect.y + 1} / span ${rect.h}`,
    // aspecto de la celda en celular: el de escritorio (ancho w/24, alto h/32 del ancho de la
    // sala), con tope MOBILE_MAX_ASPECT para que los estantes anchos no queden como una tira
    '--cell-aspect': `${Math.min((4 * rect.w) / (3 * rect.h), MOBILE_MAX_ASPECT)}`,
  } as CSSProperties
}

/**
 * D-16: renglones de una cartela de `rows` filas. El renglón mide media fila (`--row-unit / 2`) y el
 * relleno de la caja más el de la cartela suman un renglón, así que entran `2 × filas − 1` renglones
 * enteros (sin cortar uno por la mitad ni comerse el relleno de abajo).
 */
export function textLines(rows: number): number {
  return Math.max(1, 2 * Math.round(rows) - 1)
}

/**
 * Caja de la cartela de un estante (D-16: filas fijas; lo que no entra se corta en el último renglón
 * con "…"). La usa la grilla pública y, con su propia posición absoluta, el `GridEditor` del modo
 * edición (A-43: misma caja, mismos renglones).
 */
export function ShelfTextCell({
  shelfId,
  text,
  rows,
  style,
  className,
  placed = false,
}: {
  shelfId: number
  text: NonNullable<ShelfView['text']>
  /** Filas de la caja (su alto en la grilla): decide cuántos renglones entran. */
  rows: number
  style?: CSSProperties
  className?: string
  /** Ubicada con posición absoluta (editor) en vez de por celdas de CSS Grid. */
  placed?: boolean
}) {
  return (
    <div
      className={cx(styles.text, className)}
      data-text-for={shelfId}
      data-placed={placed ? '' : undefined}
      style={{ ...style, '--text-lines': textLines(rows) } as CSSProperties}
    >
      <ShelfText text={text} />
    </div>
  )
}

function TextFor({ shelf, text }: { shelf: ShelfView; text: NonNullable<ShelfView['text']> }) {
  const rect = textRect(shelf.grid, text.anchor, text.span, text.freeGrid)
  return <ShelfTextCell shelfId={shelf.id} text={text} rows={rect.h} style={cellStyle(rect)} />
}

/**
 * D-03: el DOM sigue `readingOrder` (por `y`, luego `x`) y cada estante va seguido de su cartela.
 * Con ≥ 768 px cada celda se ubica por `--grid-column` / `--grid-row`; con menos, una columna.
 * Un `kind` sin renderizador no se dibuja (A-45).
 */
export function ShelfGrid({ shelves, areaSlug, priorityCount = 2, wrapShelf }: ShelfGridProps) {
  return (
    <div className={styles.wrap}>
      <div className={styles.grid} data-columns={24}>
        {readingOrder(shelves).map((shelf, index) => {
          if (!getBlock(shelf.kind)) return renderBlock({ shelf, areaSlug, priority: false })
          const text = shelf.text
          const block = renderBlock({ shelf, areaSlug, priority: index < priorityCount })
          return (
            <div key={shelf.id} className={styles.group} data-shelf-id={shelf.id}>
              <div className={styles.shelf} data-kind={shelf.kind} style={cellStyle(shelf.grid)}>
                {wrapShelf ? wrapShelf(shelf, block) : block}
              </div>
              {text ? <TextFor shelf={shelf} text={text} /> : null}
            </div>
          )
        })}
      </div>
    </div>
  )
}
