/** Estante en tres partes (V-07) con las obras apoyadas en la línea de apoyo (A-11). */

import type { CSSProperties, ReactNode } from 'react'

import { artSources, backgroundUrl, cssUrl, cx, itemTransform } from '../lib/helpers'
import type { MediaView, VisualView } from '@/server/queries/shared'
import styles from './ShelfFrame.module.css'

export interface ShelfEntry {
  key: string | number
  /** A-11: ajuste visual de la obra en este estante. */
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
  /** `scroll`: en celular las obras se desplazan de costado dentro del estante (series). */
  mode?: 'row' | 'scroll'
  className?: string
}

/** Línea de apoyo cuando el tipo de estante no la define (la mitad de la pieza). */
const DEFAULT_SUPPORT_Y = 50

function Part({ media }: { media: MediaView | null }) {
  const sources = media ? artSources(media) : null
  if (!media || !sources) return null
  // eslint-disable-next-line @next/next/no-img-element -- parte decorativa del estante
  return <img src={sources.src} alt="" aria-hidden="true" className={styles.cap} decoding="async" />
}

/**
 * V-07: izquierda, centro repetido en X y derecha; `supportLineY` (% de la altura de la pieza) es la
 * línea donde se apoya el borde inferior de cada obra. Sin tipo de estante: tabla por código.
 * Las obras van en una lista (`<ul>`); el texto accesible lo aporta cada obra, no el estante.
 */
export function ShelfFrame({ shelfType, entries, mode = 'row', className }: ShelfFrameProps) {
  const parts = shelfType?.shelfParts ?? null
  const drawn = !!parts && !!(parts.left || parts.middle || parts.right)
  // V-07: línea de apoyo del dibujo; la tabla por código apoya sobre su canto superior (0 %)
  const supportY = drawn ? (parts.supportLineY ?? DEFAULT_SUPPORT_Y) : 0
  const middleUrl = parts?.middle ? backgroundUrl(parts.middle) : null
  const style = { '--support-y': supportY } as CSSProperties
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
            <Part media={parts.left} />
            <div
              className={styles.middle}
              data-part="middle"
              style={middleUrl ? { backgroundImage: cssUrl(middleUrl) } : undefined}
            />
            <Part media={parts.right} />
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
            style={{ transform: itemTransform(entry) }}
          >
            {entry.node}
          </li>
        ))}
      </ul>
    </div>
  )
}
