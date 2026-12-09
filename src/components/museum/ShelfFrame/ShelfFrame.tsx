/**
 * Estante en tres partes (V-07) con las obras apoyadas en la línea de apoyo (A-11).
 * D-18: cada obra tiene su tamaño propio (`escala × 3,25` filas de alto), que no depende del estante;
 * si es más alta que el estante, sobresale hacia arriba (no se recorta).
 */

import type { CSSProperties, ReactNode } from 'react'

import { artSources, backgroundUrl, cssUrl, cx, itemTransform } from '../lib/helpers'
import { workRows } from '@/domain/work-size'
import type { MediaView, VisualView } from '@/server/queries/shared'
import styles from './ShelfFrame.module.css'

export interface ShelfEntry {
  key: string | number
  /** A-11 / D-18: tamaño propio de la obra (alto = escala × 3,25 filas de la sala). */
  scale: number
  /** % del propio objeto. */
  offsetX: number
  offsetY: number
  node: ReactNode
}

export interface ShelfFrameProps {
  /** Tipo de estante dibujado; `null` = tabla por código con tokens (V-07). */
  shelfType: VisualView | null
  entries: ShelfEntry[]
  /**
   * Filas que ocupa el estante (`grid.h`). D-18: la unidad de las obras es alto del estante / filas,
   * que en escritorio es exactamente `--row-unit` (filas fijas, D-16) y en celular sigue al estante
   * ampliado. Por defecto 4.
   */
  rows?: number
  /** `scroll`: en celular las obras se desplazan de costado dentro del estante (series). */
  mode?: 'row' | 'scroll'
  className?: string
}

/** Línea de apoyo cuando el tipo de estante no la define (la mitad de la pieza). */
const DEFAULT_SUPPORT_Y = 50

/**
 * Punta del estante. Puede achicarse hasta la mitad del estante (se recorta hacia adentro): en un
 * estante angosto las dos puntas a su ancho natural eran más anchas que la celda y el dibujo se salía
 * de su caja (AC-edit-38).
 */
function Part({ media, side }: { media: MediaView | null; side: 'left' | 'right' }) {
  const sources = media ? artSources(media) : null
  if (!media || !sources) return null
  return (
    // eslint-disable-next-line @next/next/no-img-element -- parte decorativa del estante
    <img
      src={sources.src}
      alt=""
      aria-hidden="true"
      className={styles.cap}
      data-part={side}
      decoding="async"
    />
  )
}

/**
 * V-07: izquierda, centro repetido en X y derecha; `supportLineY` (% de la altura de la pieza) es la
 * línea donde se apoya el borde inferior de cada obra. Sin tipo de estante: tabla por código.
 * Las obras van en una lista (`<ul>`); el texto accesible lo aporta cada obra, no el estante.
 */
export function ShelfFrame({
  shelfType,
  entries,
  rows = 4,
  mode = 'row',
  className,
}: ShelfFrameProps) {
  const parts = shelfType?.shelfParts ?? null
  const drawn = !!parts && !!(parts.left || parts.middle || parts.right)
  // V-07: línea de apoyo del dibujo; la tabla por código apoya sobre su canto superior (0 %)
  const supportY = drawn ? (parts.supportLineY ?? DEFAULT_SUPPORT_Y) : 0
  const middleUrl = parts?.middle ? backgroundUrl(parts.middle) : null
  const style = { '--support-y': supportY, '--shelf-rows': Math.max(1, rows) } as CSSProperties
  return (
    <div
      className={cx(styles.root, className)}
      data-shelf-source={drawn ? 'drawn' : 'code'}
      data-mode={mode}
      style={style}
    >
      <div className={styles.track} aria-hidden="true" data-part="track">
        {drawn ? (
          <>
            <Part media={parts.left} side="left" />
            <div
              className={styles.middle}
              data-part="middle"
              style={middleUrl ? { backgroundImage: cssUrl(middleUrl) } : undefined}
            />
            <Part media={parts.right} side="right" />
          </>
        ) : (
          <div className={styles.plank} data-part="plank" />
        )}
      </div>
      <ul className={styles.items}>
        {entries.map((entry) => (
          <li
            key={entry.key}
            className={styles.item}
            data-shelf-item={entry.key}
            // D-18: alto propio en filas; el corrimiento (A-11) es un transform sobre esa caja
            style={
              {
                '--work-rows': workRows(entry.scale),
                transform: itemTransform(entry),
              } as CSSProperties
            }
          >
            {entry.node}
          </li>
        ))}
      </ul>
    </div>
  )
}
