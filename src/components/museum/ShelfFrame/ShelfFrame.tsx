/**
 * Estante en tres partes (V-07) con las obras apoyadas en la línea de apoyo (A-11).
 * D-18: cada obra tiene su tamaño propio (`escala × 2,8` filas de alto, marco incluido), que no
 * depende del estante; a escala 1 entra justa en el área de un estante de 4 filas con tabla por
 * código. Si es más alta que el área, sobresale hacia arriba (no se recorta).
 */

import type { CSSProperties, ReactNode } from 'react'

import { artSources, backgroundUrl, cssUrl, cx, itemTransform } from '../lib/helpers'
import { availableRows, overhangRows, sinkRows, workRows } from '@/domain/work-size'
import type { MediaView, VisualView } from '@/server/queries/shared'
import styles from './ShelfFrame.module.css'

export interface ShelfEntry {
  key: string | number
  /** A-11 / D-18: tamaño propio de la obra (alto = escala × 2,8 filas de la sala, marco incluido). */
  scale: number
  /**
   * D-18: proporción (ancho / alto) de la imagen. Con ella la caja de la obra tiene un ancho exacto
   * (imagen + marco, todo en filas): no depende del borde del marco, que el navegador redondea a
   * píxeles enteros. Sin ella (obra sin imagen), el ancho es el del contenido.
   */
  aspect?: number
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
  /**
   * D-17 (`shelf-carousel.md`): en modo `scroll`, la fila de obras es un carrusel por desborde. `label`
   * es su nombre accesible ("Obras de «serie», 5 obras") e `id` el de la fila (lo usan las flechas,
   * que dibuja el llamador por encima del andamiaje del editor). Sin esto, la fila se desplaza igual pero sin
   * flechas ni nombre.
   */
  carousel?: { id: string; label: string }
  className?: string
}

const hasAspect = (aspect: number | undefined): aspect is number =>
  aspect !== undefined && Number.isFinite(aspect) && aspect > 0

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

/** V-07: línea de apoyo (% de la pieza del estante) del tipo dado; la tabla por código apoya en el canto (0). */
export function shelfSupportY(shelfType: VisualView | null): number {
  const parts = shelfType?.shelfParts ?? null
  const drawn = !!parts && !!(parts.left || parts.middle || parts.right)
  return drawn ? (parts.supportLineY ?? DEFAULT_SUPPORT_Y) : 0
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
  carousel,
  className,
}: ShelfFrameProps) {
  const parts = shelfType?.shelfParts ?? null
  const drawn = !!parts && !!(parts.left || parts.middle || parts.right)
  // V-07: línea de apoyo del dibujo; la tabla por código apoya sobre su canto superior (0 %)
  const supportY = drawn ? (parts.supportLineY ?? DEFAULT_SUPPORT_Y) : 0
  const middleUrl = parts?.middle ? backgroundUrl(parts.middle) : null
  const style = { '--support-y': supportY, '--shelf-rows': Math.max(1, rows) } as CSSProperties
  // D-17/D-18: la fila desplazable recorta, así que se extiende lo que las obras sobresalen por
  // arriba (`--row-headroom`) y lo que bajan de la línea de apoyo (`--row-footroom`).
  const scrolls = mode === 'scroll'
  const headroom = scrolls
    ? Math.max(0, ...entries.map((e) => overhangRows(e, availableRows(rows, supportY))))
    : 0
  const footroom = scrolls ? Math.max(0, ...entries.map((e) => sinkRows(e))) : 0
  const rowStyle = scrolls
    ? ({ '--row-headroom': headroom, '--row-footroom': footroom } as CSSProperties)
    : undefined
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
      <ul
        id={carousel?.id}
        className={styles.items}
        style={rowStyle}
        data-overhang={headroom > 0 ? '' : undefined}
        {...(carousel
          ? { 'aria-roledescription': 'carrusel', 'aria-label': carousel.label, tabIndex: 0 }
          : {})}
      >
        {entries.map((entry) => (
          <li
            key={entry.key}
            className={styles.item}
            data-shelf-item={entry.key}
            data-aspect={hasAspect(entry.aspect) ? '' : undefined}
            // D-18: alto propio en filas; el corrimiento (A-11) es un transform sobre esa caja
            style={
              {
                '--work-rows': workRows(entry.scale),
                ...(hasAspect(entry.aspect) ? { '--work-aspect': entry.aspect } : {}),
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
