/**
 * Estante de serie (D-14): primeras `maxVisible` obras, título y "ver toda la serie (N)".
 * D-18: cada obra con su tamaño propio (no se reparte el ancho del estante entre las obras).
 */

import Link from 'next/link'

import { ShelfCarouselLayer, carouselLabel, carouselRowId } from '../ShelfCarouselControls'
import { ShelfFrame, shelfSupportY } from '../ShelfFrame'
import { seriesHref, workHref } from '../lib/helpers'
import { WorkLink, workAspect } from '../WorkShelf'
import type { SeriesShelfView } from '@/server/queries/area'
import styles from './SeriesShelf.module.css'

export interface SeriesShelfProps {
  shelf: SeriesShelfView
  /** Slug del área: el título y "ver toda la serie" llevan `?desde=` para el "← volver" (D-14). */
  areaSlug: string
  priority?: boolean
}

/**
 * D-14: cada obra enlaza a `/obra/[slug]?serie=[slug]`; el título a `/serie/[slug]?desde=[area]`;
 * con `hasMore`, "ver toda la serie (N)" (también con `?desde=`). En celular las obras se
 * desplazan de costado dentro del estante (`mode="scroll"`).
 */
export function SeriesShelf({ shelf, areaSlug, priority = false }: SeriesShelfProps) {
  const { series } = shelf
  const seriesLink = seriesHref(series.slug, areaSlug)
  const rowId = carouselRowId(shelf.id)
  const label = carouselLabel(series.title, shelf.works.length)
  return (
    <div className={styles.root} data-series={series.slug}>
      <h3 className={`ctx-plaque ${styles.title}`}>
        <Link href={seriesLink} className={styles.titleLink}>
          {series.title}
        </Link>
      </h3>
      <ShelfFrame
        shelfType={shelf.shelfType}
        rows={shelf.grid.h}
        mode="scroll"
        carousel={{ id: rowId, label }}
        entries={shelf.works.map((work, i) => ({
          key: work.id,
          scale: work.scale,
          aspect: workAspect(work),
          offsetX: work.offsetX,
          offsetY: work.offsetY,
          node: (
            <WorkLink
              work={work}
              href={workHref(work.slug, series.slug)}
              grid={shelf.grid}
              priority={priority && i === 0}
            />
          ),
        }))}
      />
      <ShelfCarouselLayer
        shelfId={shelf.id}
        rows={shelf.grid.h}
        supportY={shelfSupportY(shelf.shelfType)}
        title={series.title}
        count={shelf.works.length}
        hasMore={shelf.hasMore}
      />
      {shelf.hasMore ? (
        <Link href={seriesLink} className={`ctx-plaque ${styles.more}`}>
          ver toda la serie ({shelf.total})
        </Link>
      ) : null}
    </div>
  )
}
