/** Estante de obra: la imagen principal sobre el estante, con link a `/obra/[slug]`. */

import Link from 'next/link'

import { ArtImage } from '../ArtImage'
import { ShelfFrame } from '../ShelfFrame'
import { workHref } from '../lib/helpers'
import type { WorkShelfView } from '@/server/queries/area'
import styles from './WorkShelf.module.css'

export interface WorkShelfProps {
  shelf: WorkShelfView
  /** Slug del área, para el `sizes` de la imagen (ancho del estante en columnas). */
  areaSlug?: string
  /** Primera imagen visible de la página: `eager` + `fetchpriority="high"`. */
  priority?: boolean
}

/** `sizes` según el ancho del estante: columnas / 24 del ancho de la sala (una columna en celular). */
export function shelfSizes(columns: number): string {
  return `(max-width: 767px) 100vw, ${Math.max(1, Math.round((columns / 24) * 100))}vw`
}

/** Una obra: link con la imagen (su `alt` da el nombre) o, sin imagen, su título. */
export function WorkLink({
  work,
  href,
  columns,
  priority,
}: {
  work: WorkShelfView['work']
  href: string
  columns: number
  priority?: boolean
}) {
  return (
    <Link href={href} className={styles.link} data-work={work.slug} data-tilt>
      {work.image ? (
        <ArtImage
          media={work.image.media}
          fallbackAlt={work.title}
          sizes={shelfSizes(columns)}
          maxSize="shelf"
          priority={priority}
          frame="code"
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
      entries={[
        {
          key: work.id,
          scale: work.scale,
          offsetX: work.offsetX,
          offsetY: work.offsetY,
          node: (
            <WorkLink
              work={work}
              href={workHref(work.slug)}
              columns={shelf.grid.w}
              priority={priority}
            />
          ),
        },
      ]}
    />
  )
}
