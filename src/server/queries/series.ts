/** Consulta de la página de una serie `/serie/[slug]` (spec `page-series.md`). */

import type { Payload } from 'payload'

import { visibleWorksOfSeries } from '@/domain/series'
import { isSeriesVisible } from '@/domain/visibility'
import { relId } from '@/hooks/relId'
import { seriesNotFoundTags, seriesPageTags } from '@/lib/page-tags'
import type { Series, Work } from '@/payload-types'

import {
  fetchMedia,
  ids,
  isEditor,
  readOptions,
  rows,
  toWorkCard,
  unique,
  workMediaIds,
  WORK_CARD_SELECT,
  type LoadResult,
  type MediaView,
  type Viewer,
  type WorkCard,
} from './shared'

type RichText = NonNullable<Series['description']>

export interface SeriesData {
  id: number
  title: string
  slug: string
  status: Series['status']
  description: RichText | null
  shortDescription: string | null
  /** Portada: cabecera de la página si existe. */
  cover: MediaView | null
  /** R-07 / R-12 / R-17: visibles, en el orden de la serie, de cualquier área. */
  works: WorkCard[]
}

/**
 * R-16: serie no publicada → `null` (404). R-12: obras archivadas o en borrador se ocultan sin perder
 * su lugar. R-17: obras de áreas deshabilitadas se muestran. D-14: aquí van todas (sin `maxVisible`).
 */
export async function loadSeries(
  payload: Payload,
  args: { slug: string },
  viewer?: Viewer,
): Promise<LoadResult<SeriesData>> {
  const opts = readOptions(viewer)
  const editor = isEditor(viewer)

  const series = rows<Series>(
    await payload.find({
      collection: 'series',
      where: { slug: { equals: args.slug } },
      limit: 1,
      depth: 0,
      select: {
        title: true,
        slug: true,
        status: true,
        description: true,
        shortDescription: true,
        cover: true,
        works: true,
      },
      ...opts,
    }),
  )[0]
  if (!series || (!editor && !isSeriesVisible({ status: series.status ?? 'draft' }))) {
    return { data: null, tags: seriesNotFoundTags() }
  }

  const workIds = ids(series.works ?? [])
  const workDocs = workIds.length
    ? rows<Work>(
        await payload.find({
          collection: 'works',
          where: { id: { in: workIds } },
          depth: 0,
          pagination: false,
          select: WORK_CARD_SELECT,
          ...opts,
        }),
      )
    : []
  const byId = new Map(workDocs.map((w) => [w.id, w]))
  const refs = workDocs.map((w) => ({
    id: w.id,
    area: relId(w.area) ?? 0,
    status: w.status ?? 'draft',
  }))
  const visibleIds = editor
    ? workIds.filter((id) => byId.has(id))
    : visibleWorksOfSeries(
        { id: series.id, status: series.status ?? 'draft', works: workIds },
        refs,
      )

  const coverId = relId(series.cover)
  const media = await fetchMedia(payload, [
    ...workMediaIds(workDocs),
    ...(coverId === null ? [] : [coverId]),
  ])
  const works = visibleIds.map((id) => toWorkCard(byId.get(id)!, media))
  const cover = coverId === null ? null : (media.get(coverId) ?? null)

  return {
    data: {
      id: series.id,
      title: series.title ?? '',
      slug: series.slug ?? '',
      status: series.status ?? 'draft',
      description: (series.description as RichText | null | undefined) ?? null,
      shortDescription: series.shortDescription ?? null,
      cover,
      works,
    },
    tags: seriesPageTags({
      seriesId: series.id,
      mediaIds: unique([
        ...works.flatMap((w) => (w.image ? [w.image.media.id] : [])),
        ...(cover ? [cover.id] : []),
      ]),
    }),
  }
}
