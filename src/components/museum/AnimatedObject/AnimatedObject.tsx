/** Objeto visual dibujado (V-04, V-06): estado pedido o `idle`; pista de hover dibujada o por código. */

import { ArtImage } from '../ArtImage'
import { cx, pickState } from '../lib/helpers'
import type { VisualView } from '@/server/queries/shared'
import styles from './AnimatedObject.module.css'

export interface AnimatedObjectProps {
  visual: VisualView
  /** Estado a mostrar; si no existe se cae a `idle` (V-04). Por defecto `idle`. */
  state?: string
  /** `aria-hidden` cuando decora un link que ya tiene nombre (el link lleva el texto). */
  decorative?: boolean
  /** Texto alternativo; por defecto el del medio o el nombre del objeto visual. */
  alt?: string | null
  /** Atributo `sizes` de la imagen. */
  sizes: string
  priority?: boolean
  className?: string
}

/**
 * Sin JavaScript. Con estado `hover` dibujado (y distinto del pedido): dos `<img>` apiladas y el
 * cambio lo hace el CSS cuando el link / contenedor tiene hover o foco. Sin él, la pista por
 * código de V-06 (`data-hint="code"`: brillo con `--color-spot`; sin balanceo, ADR 0005).
 */
export function AnimatedObject({
  visual,
  state = 'idle',
  decorative = false,
  alt,
  sizes,
  priority = false,
  className,
}: AnimatedObjectProps) {
  const shown = pickState(visual, state)
  if (!shown) return null
  const hover = shown.name !== 'hover' ? visual.states.find((s) => s.name === 'hover') : undefined
  const fallbackAlt = alt?.trim() || visual.name
  return (
    <span
      className={cx(styles.root, hover ? styles.drawn : styles.code, className)}
      data-hint={hover ? 'drawn' : 'code'}
      data-state={shown.name}
    >
      <ArtImage
        media={shown.media}
        fallbackAlt={fallbackAlt}
        sizes={sizes}
        priority={priority}
        decorative={decorative}
        className={styles.idle}
      />
      {hover ? (
        <ArtImage
          media={hover.media}
          fallbackAlt={fallbackAlt}
          sizes={sizes}
          decorative
          className={styles.hover}
        />
      ) : null}
    </span>
  )
}
