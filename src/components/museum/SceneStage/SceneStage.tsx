/** Escena armada en el servidor: dibuja los objetos de cada capa y se los pasa a la isla `Scene`. */

import Link from 'next/link'
import type { CSSProperties, ReactNode } from 'react'

import { AnimatedObject } from '../AnimatedObject'
import { sceneImageSizes } from '../lib/helpers'
import { Scene } from '../Scene'
import type { SceneLayerSlot } from '../Scene'
import styles from './SceneStage.module.css'
import type { SceneObjectView, SceneView } from '@/server/queries/shared'

/** Ancho (%) de un objeto de escena sin ancho cargado. */
export const DEFAULT_OBJECT_WIDTH = 20

/** Algo que no es un objeto de la escena pero va en una capa (las puertas de la sala, A-30). */
export interface SceneExtra {
  key: string
  /** `depth` de la capa donde va (si no existe, se crea). */
  layer: number
  x: number
  y: number
  width: number | null
  z: number
  node: ReactNode
}

export interface SceneStageProps {
  scene: SceneView
  backdrop?: ReactNode
  /** En cada capa los extras van primero (por `x`), después los objetos de la escena. */
  extras?: SceneExtra[]
  hint?: boolean
  label?: string
  className?: string
  /** El bichito de la escena (`MascotSlot`). */
  mascot?: ReactNode
}

/**
 * Posición de un objeto: `x` es su borde izquierdo e `y` su BASE (donde apoya en el piso, A-30).
 * El `translateY(-100%)` que lo sube está en `.object` (SceneStage.module.css).
 */
function place(o: { x: number; y: number; width: number | null; z: number }): CSSProperties {
  return {
    left: `${o.x}%`,
    top: `${o.y}%`,
    width: `${o.width ?? DEFAULT_OBJECT_WIDTH}%`,
    zIndex: o.z,
  }
}

/**
 * V-04: cada objeto muestra su `idle`. Un objeto con link interno es un `<Link>` cuyo nombre sale de
 * `media.alt` → `visual.name`; sin link (o con link inválido) es decorado: `alt=""`.
 * La primera capa lleva imágenes `priority`; el resto `lazy`.
 */
function SceneObject({
  object,
  priority,
  aspect,
}: {
  object: SceneObjectView
  priority: boolean
  aspect: string
}) {
  const art = (
    <AnimatedObject
      visual={object.visual}
      decorative={!object.link}
      priority={priority}
      className={styles.art}
      sizes={sceneImageSizes(object.width ?? DEFAULT_OBJECT_WIDTH, aspect)}
    />
  )
  return (
    <div className={styles.object} style={place(object)} data-visual={object.visual.id}>
      {object.link ? (
        <Link href={object.link} className={styles.link}>
          {art}
        </Link>
      ) : (
        art
      )}
    </div>
  )
}

export function SceneStage({
  scene,
  backdrop,
  extras = [],
  hint,
  label,
  className,
  mascot,
}: SceneStageProps) {
  const depths = [...new Set([...scene.layers.map((l) => l.depth), ...extras.map((e) => e.layer)])]
  depths.sort((a, b) => a - b)
  const layers: SceneLayerSlot[] = depths.map((depth, index) => {
    const objects = scene.layers.filter((l) => l.depth === depth).flatMap((l) => l.objects)
    const mine = extras.filter((e) => e.layer === depth).sort((a, b) => a.x - b.x)
    return {
      key: depth,
      depth,
      children: (
        <>
          {mine.map((extra) => (
            <div key={extra.key} className={styles.object} style={place(extra)}>
              {extra.node}
            </div>
          ))}
          {objects.map((object, i) => (
            <SceneObject
              key={`${object.visual.id}-${i}`}
              object={object}
              priority={index === 0}
              aspect={scene.aspect}
            />
          ))}
        </>
      ),
    }
  })
  return (
    <Scene
      aspect={scene.aspect}
      layers={layers}
      backdrop={backdrop}
      hint={hint}
      label={label}
      className={className}
      mascot={mascot}
    />
  )
}
