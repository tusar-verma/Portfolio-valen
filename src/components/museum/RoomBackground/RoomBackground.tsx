/** Fondo de sala (V-08): `repeat-y`, `cover` o `layers`; sin fondo, pared y franja de piso del tema. */

import type { CSSProperties, ReactNode } from 'react'

import { ArtImage } from '../ArtImage'
import { backgroundUrl, cssUrl, cx, pickState } from '../lib/helpers'
import { ScrollLayers } from '../ScrollLayers'
import type { VisualView } from '@/server/queries/shared'
import styles from './RoomBackground.module.css'

export interface RoomBackgroundProps {
  /** Objeto visual de categoría `background`; `null` = pared + franja de piso por código. */
  background: VisualView | null
  /**
   * `room`: fondo de una sala que crece hacia abajo. `scene`: dentro de una escena de alto fijo
   * (la sala principal): `repeat-y` se trata como `cover`.
   */
  variant?: 'room' | 'scene'
  className?: string
  children?: ReactNode
}

/** Modo efectivo (V-08): `repeat-y` solo vale en salas; en escenas es `cover`. */
export function effectiveMode(
  background: VisualView | null,
  variant: 'room' | 'scene',
): 'repeat-y' | 'cover' | 'layers' | 'code' {
  if (!background || background.status !== 'active') return 'code'
  const mode = background.backgroundMode ?? 'cover'
  if (mode === 'layers') return background.layers.length > 0 ? 'layers' : 'code'
  return mode === 'repeat-y' && variant === 'room' ? 'repeat-y' : 'cover'
}

export function RoomBackground({
  background,
  variant = 'room',
  className,
  children,
}: RoomBackgroundProps) {
  let mode = effectiveMode(background, variant)
  const idle = background ? pickState(background) : null
  const url = idle ? backgroundUrl(idle.media) : null
  // un fondo cover/repeat-y sin imagen utilizable cae al fondo por código
  if ((mode === 'cover' || mode === 'repeat-y') && !url) mode = 'code'

  const style: CSSProperties | undefined =
    (mode === 'cover' || mode === 'repeat-y') && url ? { backgroundImage: cssUrl(url) } : undefined

  const layers =
    mode === 'layers' && background
      ? [...background.layers]
          .sort((a, b) => a.depth - b.depth)
          .map((layer, i) => ({
            key: `${layer.depth}-${i}`,
            depth: layer.depth,
            children: (
              <ArtImage
                media={layer.media}
                fallbackAlt=""
                sizes="100vw"
                priority={i === 0}
                decorative
                className={styles.layerImg}
              />
            ),
          }))
      : null

  return (
    <div
      className={cx(styles.root, styles[mode.replace('-', '')], className)}
      data-bg-mode={mode}
      data-variant={variant}
      style={style}
    >
      {layers ? <ScrollLayers layers={layers} /> : null}
      <div className={styles.content}>{children}</div>
    </div>
  )
}
