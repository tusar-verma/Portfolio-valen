/** Estante de obra: la imagen principal sobre el estante, con link a `/obra/[slug]`. */

import Link from 'next/link'

import { ArtImage } from '../ArtImage'
import { ShelfFrame } from '../ShelfFrame'
import { workHref } from '../lib/helpers'
import { workImageSizes, workRows } from '@/domain/work-size'
import type { GridRect } from '@/domain/types'
import type { WorkShelfView } from '@/server/queries/area'
import styles from './WorkShelf.module.css'

export interface WorkShelfProps {
  shelf: WorkShelfView
  /** Slug del área, para el `sizes` de la imagen (ancho del estante en columnas). */
  areaSlug?: string
  /** Primera imagen visible de la página: `eager` + `fetchpriority="high"`. */
  priority?: boolean
}

/** D-18: `sizes` de la imagen de una obra según su ancho propio (no el del estante). */
export function workSizes(work: WorkShelfView['work'], grid: Pick<GridRect, 'w' | 'h'>): string {
  return workImageSizes(workRows(work.scale), workAspect(work) ?? 1, grid)
}

/** Proporción (ancho / alto) de la imagen de la obra; `undefined` sin imagen o sin medidas. */
export function workAspect(work: Pick<WorkShelfView['work'], 'image'>): number | undefined {
  const m = work.image?.media
  return m?.width && m.height ? m.width / m.height : undefined
}

/**
 * Una obra: link con la imagen (su `alt` da el nombre) o, sin imagen, su título. La imagen toma el
 * alto de su caja (D-18: el tamaño propio de la obra) y el ancho de su proporción.
 */
export function WorkLink({
  work,
  href,
  grid,
  priority,
}: {
  work: WorkShelfView['work']
  href: string
  /** Estante donde está la obra (para el `sizes` en celular, donde el estante se amplía). */
  grid: Pick<GridRect, 'w' | 'h'>
  priority?: boolean
}) {
  return (
    <Link href={href} className={styles.link} data-work={work.slug} data-tilt>
      {work.image ? (
        <ArtImage
          media={work.image.media}
          fallbackAlt={work.title}
          sizes={workSizes(work, grid)}
          maxSize="shelf"
          priority={priority}
          frame="code"
          className={styles.art}
        />
      ) : (
        <span className={`ctx-plaque ${styles.noImage}`}>{work.title}</span>
      )}
    </Link>
  )
}

export function WorkShelf({ shelf, priority = false }: WorkShelfProps) {
  const { work } = shelf
  return (
    <ShelfFrame
      shelfType={shelf.shelfType}
      rows={shelf.grid.h}
      entries={[
        {
          key: work.id,
          scale: work.scale,
          aspect: workAspect(work),
          offsetX: work.offsetX,
          offsetY: work.offsetY,
          node: (
            <WorkLink
              work={work}
              href={workHref(work.slug)}
              grid={shelf.grid}
              priority={priority}
            />
          ),
        },
      ]}
    />
  )
}
