/**
 * Cuerpo del detalle de obra (`/obra/[slug]`, spec `page-work.md`): la obra colgada en la pared con su
 * cartela. Recibe `WorkData` ya resuelto (no consulta). Las etiquetas (`tags`) no se muestran en v1.
 */

import { RichText } from '@payloadcms/richtext-lexical/react'
import type { SerializedEditorState } from '@payloadcms/richtext-lexical/lexical'
import Link from 'next/link'

import { ArtImage } from '../ArtImage'
import { detailSource, formatWorkDate, seriesHref } from '../lib/helpers'
import { Plaque } from '../Plaque'
import { WorkGallery, type GalleryItem } from '../WorkGallery'
import type { WorkData } from '@/server/queries/work'
import styles from './WorkPage.module.css'

const MAIN_SIZES = '(max-width: 767px) 100vw, 60vw'

function Figure({ work, index, priority }: { work: WorkData; index: number; priority: boolean }) {
  const image = work.images[index]
  const n = index + 1
  // A-25: alt = media.alt → título de la obra (con "detalle n" para las siguientes)
  const fallbackAlt = index === 0 ? work.title : `${work.title}, detalle ${index}`
  const full = detailSource(image.media)
  const art = (
    <ArtImage
      media={image.media}
      fallbackAlt={fallbackAlt}
      sizes={MAIN_SIZES}
      priority={priority}
      frame="code"
    />
  )
  return (
    <figure id={`imagen-${n}`} className={styles.figure} data-image={n}>
      {/* A-22': la imagen grande abre la pantalla completa; sin JS es un link al archivo `detail` */}
      {full ? (
        <a
          href={full}
          data-full
          target="_blank"
          rel="noreferrer"
          aria-label={`Ver a pantalla completa: ${fallbackAlt}`}
        >
          {art}
        </a>
      ) : (
        art
      )}
      {image.caption || image.media.credit ? (
        <figcaption className={styles.caption}>
          {image.caption ? <span>{image.caption}</span> : null}
          {image.media.credit ? <span className={styles.credit}>{image.media.credit}</span> : null}
        </figcaption>
      ) : null}
    </figure>
  )
}

export function WorkPage({ work }: { work: WorkData }) {
  const date = formatWorkDate(work.date)
  // D-16: solo con la casilla y con texto
  const abstract = work.showAbstract ? (work.shortDescription?.trim() ?? '') : ''
  const items: GalleryItem[] = work.images.map((image, i) => ({
    figure: <Figure work={work} index={i} priority={i === 0} />,
    thumb: (
      <ArtImage
        media={image.media}
        fallbackAlt={i === 0 ? work.title : `${work.title}, detalle ${i}`}
        sizes="80px"
        maxSize="thumb"
        decorative
      />
    ),
    full: detailSource(image.media)
      ? {
          src: detailSource(image.media)!,
          alt: image.media.alt?.trim() || (i === 0 ? work.title : `${work.title}, detalle ${i}`),
        }
      : null,
    label: `Imagen ${i + 1}${i === 0 ? ' (principal)' : ''}`,
  }))
  const facts: Array<[string, string]> = [
    ...(work.technique ? ([['Técnica', work.technique]] as Array<[string, string]>) : []),
    ...(work.materials ? ([['Materiales', work.materials]] as Array<[string, string]>) : []),
    ...(work.dimensions ? ([['Dimensiones', work.dimensions]] as Array<[string, string]>) : []),
  ]
  return (
    <article className={styles.work}>
      {items.length > 0 ? (
        <div className={styles.gallerySlot}>
          <WorkGallery items={items} />
          {/* Sin JS: las demás imágenes se ven completas debajo y las miniaturas son anclas */}
          {work.images.length > 1 ? (
            <noscript>
              <div className={styles.noscript}>
                {work.images.slice(1).map((_, i) => (
                  <Figure key={i + 1} work={work} index={i + 1} priority={false} />
                ))}
              </div>
            </noscript>
          ) : null}
        </div>
      ) : null}

      <Plaque
        as="section"
        headingLevel={1}
        title={work.title}
        meta={date}
        className={styles.plaque}
      >
        {facts.length > 0 ? (
          <dl className={styles.facts}>
            {facts.map(([label, value]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
        ) : null}
        {/* D-16: resumen opcional (la descripción corta), arriba de la descripción completa */}
        {abstract ? (
          <p className={styles.abstract} data-work-abstract>
            {abstract}
          </p>
        ) : null}
        {work.description ? (
          <div className={styles.description}>
            <RichText data={work.description as unknown as SerializedEditorState} />
          </div>
        ) : work.shortDescription && !abstract ? (
          <p className={styles.description}>{work.shortDescription}</p>
        ) : null}

        {work.series.length > 0 ? (
          <p className={styles.series} data-work-series>
            Parte de las series:{' '}
            {work.series.map((s, i) => (
              <span key={s.id}>
                {i > 0 ? ', ' : ''}
                <Link href={seriesHref(s.slug)}>{s.title}</Link>
              </span>
            ))}
          </p>
        ) : null}
        {/* R-17: "Ver su sala" solo si el área está activa */}
        {work.linkToArea && work.area ? (
          <p className={styles.room}>
            <Link href={`/area/${encodeURIComponent(work.area.slug)}`}>Ver su sala</Link>
          </p>
        ) : null}
      </Plaque>
    </article>
  )
}

/** Flechas anterior / siguiente de la serie (D-12): links reales que conservan `?serie=`. */
export function SeriesArrows({
  seriesTitle,
  prev,
  next,
}: {
  seriesTitle: string
  prev: { href: string; title: string } | null
  next: { href: string; title: string } | null
}) {
  if (!prev && !next) return null
  return (
    <nav
      aria-label={`Serie ${seriesTitle}`}
      className={`ctx-plaque ${styles.arrows}`}
      data-series-arrows
    >
      {prev ? (
        <Link href={prev.href} rel="prev" className={styles.arrow} data-arrow="prev">
          <span aria-hidden="true">← </span>
          Anterior<span className={styles.srOnly}>: {prev.title}</span>
        </Link>
      ) : (
        <span />
      )}
      {next ? (
        <Link href={next.href} rel="next" className={styles.arrow} data-arrow="next">
          Siguiente<span className={styles.srOnly}>: {next.title}</span>
          <span aria-hidden="true"> →</span>
        </Link>
      ) : null}
    </nav>
  )
}
