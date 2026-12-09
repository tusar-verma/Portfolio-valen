/** Grilla de la sala (A-07', A-31, D-03): CSS Grid de 24 columnas, DOM en orden de lectura. */

import type { CSSProperties, ReactNode } from 'react'

import { getBlock, renderBlock } from '../lib/blockRegistry'
import { ShelfText } from '../ShelfText'
import { readingOrder, textRect } from '@/domain/grid'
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
 */
export const MOBILE_MAX_ASPECT = 2.5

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
              {text ? (
                <div
                  className={styles.text}
                  data-text-for={shelf.id}
                  style={cellStyle(textRect(shelf.grid, text.anchor, text.span, text.freeGrid))}
                >
                  <ShelfText text={text} />
                </div>
              ) : null}
            </div>
          )
        })}
      </div>
    </div>
  )
}
