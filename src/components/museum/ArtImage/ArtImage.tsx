/** Imagen de arte (A-22', A-25): `srcset` de los tamaños de Payload, nunca el original pesado. */

import { altFor, artSources, cx, type ArtSizeName } from '../lib/helpers'
import type { MediaView } from '@/server/queries/shared'
import styles from './ArtImage.module.css'

export interface ArtImageProps {
  media: MediaView
  /** A-25: texto alternativo si el medio no tiene (el título de la obra). */
  fallbackAlt: string
  /** Atributo `sizes` según el uso (ancho del estante, de la columna, de la pantalla…). */
  sizes: string
  /** Tamaño más grande permitido en el `srcset` (la sala usa `shelf`; por defecto `detail`). */
  maxSize?: ArtSizeName
  /** Primera imagen visible: `loading="eager"` + `fetchpriority="high"`. */
  priority?: boolean
  /** `'code'` dibuja el marco por código con `--color-frame`; `'none'` cuando hay marco dibujado. */
  frame?: 'code' | 'none'
  /** Lo dibuja un link que ya tiene nombre: `alt=""` y fuera del árbol de accesibilidad. */
  decorative?: boolean
  className?: string
}

/**
 * `<img>` (o `<picture className={styles.picture}>` si el medio es animado y tiene `poster`, AC-pub-18: con
 * `prefers-reduced-motion` se ve el cuadro fijo). Devuelve `null` si no hay ninguna fuente liviana.
 */
export function ArtImage({
  media,
  fallbackAlt,
  sizes,
  maxSize = 'detail',
  priority = false,
  frame = 'none',
  decorative = false,
  className,
}: ArtImageProps) {
  const sources = artSources(media, maxSize)
  if (!sources) {
    console.warn(`[ArtImage] skip media=${media.id} reason=no-light-source`)
    return null
  }
  const img = (
    // eslint-disable-next-line @next/next/no-img-element -- los tamaños ya vienen optimizados de Payload
    <img
      src={sources.src}
      srcSet={sources.srcSet ?? undefined}
      sizes={sources.srcSet ? sizes : undefined}
      width={media.width ?? undefined}
      height={media.height ?? undefined}
      alt={decorative ? '' : altFor(media, fallbackAlt)}
      aria-hidden={decorative || undefined}
      loading={priority ? 'eager' : 'lazy'}
      fetchPriority={priority ? 'high' : undefined}
      decoding="async"
      data-frame={frame}
      className={cx(styles.img, frame === 'code' && styles.frame, className)}
    />
  )
  if (!media.poster) return img
  return (
    <picture className={styles.picture}>
      {/* D-05 / AC-pub-18: movimiento reducido → primer cuadro fijo */}
      <source media="(prefers-reduced-motion: reduce)" srcSet={media.poster.url} />
      {img}
    </picture>
  )
}
