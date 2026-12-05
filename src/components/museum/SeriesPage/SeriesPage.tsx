/**
 * Cuerpo de `/serie/[slug]` (spec `page-series.md`): título, descripción, portada como cabecera y
 * las obras visibles en el orden de la serie, en filas automáticas. Cada obra enlaza con `?serie=`.
 */

import { RichText } from '@payloadcms/richtext-lexical/react'
import type { SerializedEditorState } from '@payloadcms/richtext-lexical/lexical'
import Link from 'next/link'

import { ArtImage } from '../ArtImage'
import { workHref } from '../lib/helpers'
import { Plaque } from '../Plaque'
import type { SeriesData } from '@/server/queries/series'
import styles from './SeriesPage.module.css'

export function SeriesPage({ series }: { series: SeriesData }) {
  const count = series.works.length
  return (
    <article className={styles.series}>
      {series.cover ? (
        <div className={styles.cover} data-series-cover>
          <ArtImage
            media={series.cover}
            fallbackAlt={series.title}
            sizes="100vw"
            priority
            frame="none"
          />
        </div>
      ) : null}

      <header className={styles.header}>
        <Plaque as="div" headingLevel={1} title={series.title} className={styles.plaque}>
          {series.description ? (
            <div className={styles.description}>
              <RichText data={series.description as unknown as SerializedEditorState} />
            </div>
          ) : series.shortDescription ? (
            <p className={styles.description}>{series.shortDescription}</p>
          ) : null}
          <p className={styles.count} data-series-count>
            {count === 1 ? '1 obra' : `${count} obras`}
          </p>
        </Plaque>
      </header>

      {count === 0 ? (
        <p className={`ctx-plaque ${styles.empty}`}>
          Por ahora no hay obras para ver en esta serie.
        </p>
      ) : (
        <ul className={styles.grid}>
          {series.works.map((work, i) => (
            <li key={work.id} className={styles.item} data-work={work.slug}>
              <Link href={workHref(work.slug, series.slug)} className={styles.link} data-tilt>
                {work.image ? (
                  <ArtImage
                    media={work.image.media}
                    fallbackAlt={work.title}
                    sizes="(max-width: 767px) 100vw, (max-width: 1100px) 50vw, 25vw"
                    maxSize="shelf"
                    priority={i < 4}
                    frame="code"
                  />
                ) : null}
                <span className={`ctx-plaque ${styles.label}`}>
                  <span className={styles.title}>{work.title}</span>
                  {work.year ? <span className={styles.year}>{work.year}</span> : null}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </article>
  )
}
