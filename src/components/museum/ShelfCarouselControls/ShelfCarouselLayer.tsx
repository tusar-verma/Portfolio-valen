/**
 * Capa de las flechas del carrusel (D-17) sobre un estante de serie. Las flechas van a la altura
 * de la tabla, en sus puntas, fuera del área de las obras (AC-car-12). Cubre la celda del estante, no
 * recibe el puntero (solo los botones) y va por encima de la capa de manijas del editor
 * (`ItemAdjuster`), así las flechas andan con el estante seleccionado. El estante público la dibuja
 * dentro de su caja; el editor, fuera del contenido `inert`.
 */

import type { CSSProperties } from 'react'

import { ShelfCarouselControls } from './ShelfCarouselControls'
import { carouselLabel, carouselRowId } from './carousel'
import styles from './ShelfCarouselLayer.module.css'

export interface ShelfCarouselLayerProps {
  shelfId: number | string
  /** Filas del estante (`grid.h`). */
  rows: number
  /** Línea de apoyo del estante (V-07), en % de la pieza. */
  supportY: number
  title: string
  count: number
  /**
   * El estante muestra "ver toda la serie (N)" abajo a la derecha (D-14): la flecha "siguientes"
   * se pone al lado de "anteriores" para no taparlo (AC-car-12).
   */
  hasMore?: boolean
}

export function ShelfCarouselLayer({
  shelfId,
  rows,
  supportY,
  title,
  count,
  hasMore = false,
}: ShelfCarouselLayerProps) {
  return (
    <div
      className={styles.layer}
      data-carousel-layer
      data-more={hasMore ? '' : undefined}
      style={{ '--shelf-rows': Math.max(1, rows), '--support-y': supportY } as CSSProperties}
    >
      <ShelfCarouselControls
        targetId={carouselRowId(shelfId)}
        label={carouselLabel(title, count)}
      />
    </div>
  )
}
