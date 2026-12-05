/** Grilla de la sala (A-07', A-31, D-03): CSS Grid de 24 columnas, DOM en orden de lectura. */

import type { CSSProperties } from 'react'

import { getBlock, renderBlock } from './blockRegistry'
import { ShelfText } from './ShelfText'
import { readingOrder, textRect } from '@/domain/grid'
import type { GridRect } from '@/domain/types'
import type { ShelfView } from '@/server/queries/area'
import styles from './ShelfGrid.module.css'

export interface ShelfGridProps {
  shelves: ShelfView[]
  areaSlug: string
  /** Cuántos estantes (los primeros en orden de lectura) llevan imagen `priority`. Por defecto 2. */
  priorityCount?: number
}

/** `grid-column` / `grid-row` de una celda: columnas 1-24, filas desde 1 (CSS Grid cuenta desde 1). */
export function cellStyle(rect: GridRect): CSSProperties {
  return {
    '--grid-column': `${rect.x + 1} / span ${rect.w}`,
    '--grid-row': `${rect.y + 1} / span ${rect.h}`,
    // aspecto de la celda en celular: ancho w/24 del ancho, alto h/32 (--row-unit = ancho/32)
    '--cell-aspect': `${(4 * rect.w) / (3 * rect.h)}`,
  } as CSSProperties
}

/**
 * D-03: el DOM sigue `readingOrder` (por `y`, luego `x`) y cada estante va seguido de su cartela.
 * Con ≥ 768 px cada celda se ubica por `--grid-column` / `--grid-row`; con menos, una columna.
 * Un `kind` sin renderizador no se dibuja (A-45).
 */
export function ShelfGrid({ shelves, areaSlug, priorityCount = 2 }: ShelfGridProps) {
  return (
    <div className={styles.wrap}>
      <div className={styles.grid} data-columns={24}>
        {readingOrder(shelves).map((shelf, index) => {
          if (!getBlock(shelf.kind)) return renderBlock({ shelf, areaSlug, priority: false })
          const text = shelf.text
          return (
            <div key={shelf.id} className={styles.group} data-shelf-id={shelf.id}>
              <div className={styles.shelf} data-kind={shelf.kind} style={cellStyle(shelf.grid)}>
                {renderBlock({ shelf, areaSlug, priority: index < priorityCount })}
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
