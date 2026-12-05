'use client'

/** Capas de fondo con parallax de scroll suave (V-08). Se apaga con movimiento reducido (D-05). */

import { useMotionValueEvent, useReducedMotion, useScroll } from 'motion/react'
import { useRef, type CSSProperties, type ReactNode } from 'react'

import styles from '../RoomBackground/RoomBackground.module.css'

export interface ScrollLayerSlot {
  key: string | number
  depth: number
  children: ReactNode
}

/**
 * El servidor ya dibujó las capas; acá solo se escribe `--scroll-y` (px) en el contenedor y el CSS
 * mueve cada capa según su `--depth` y `--scroll-gain` (token que vale 0 con movimiento reducido).
 */
export function ScrollLayers({ layers }: { layers: ScrollLayerSlot[] }) {
  const ref = useRef<HTMLDivElement>(null)
  const reduce = useReducedMotion()
  const { scrollY } = useScroll()
  useMotionValueEvent(scrollY, 'change', (y) => {
    if (!reduce) ref.current?.style.setProperty('--scroll-y', `${y}px`)
  })
  return (
    <div ref={ref} className={styles.stack} aria-hidden="true" data-reduced={reduce || undefined}>
      {layers.map((layer) => (
        <div
          key={layer.key}
          className={styles.layer}
          data-depth={layer.depth}
          style={{ '--depth': layer.depth } as CSSProperties}
        >
          {layer.children}
        </div>
      ))}
    </div>
  )
}
