/** Consulta del detalle de obra `/obra/[slug]` y de las flechas de `?serie=` (spec `page-work.md`). */

import type { Payload } from 'payload'

import { neighborsFromSeries } from '@/domain/navigation'
import type { AreaStatus, SeriesRef, WorkRef } from '@/domain/types'
import { isWorkVisible } from '@/domain/visibility'
import { relId } from '@/hooks/relId'
import { seriesNavTags, workNotFoundTags, workPageTags } from '@/lib/page-tags'
import type { Area, Series, Work } from '@/payload-types'

import {
  fetchMedia,
  ids,
  isEditor,
  readOptions,
  rows,
  toGallery,
  workMediaIds,
  type GalleryImage,
  type LoadResult,
  type Viewer,
} from './shared'

type RichText = NonNullable<Work['description']>

export interface WorkSeriesLink {
  id: number
  title: string
  slug: string
  status: Series['status']
}

export interface WorkData {
  id: number
  title: string
  slug: string
  status: Work['status']
  /** Área de la obra; solo si se puede enlazar a su sala (R-17) o en modo edición. */
  area: { id: number; name: string; slug: string; status: Area['status'] } | null
  /** R-17: `false` cuando entra por una serie y su área no está activa. */
  linkToArea: boolean
  /** D-13: la principal es la primera. */
  images: GalleryImage[]
  date: { year: number | null; month: number | null; circa: boolean }
  technique: string | null
  materials: string | null
  dimensions: string | null
  shortDescription: string | null
  /** D-16: la ficha muestra `shortDescription` como resumen (solo si hay texto). */
  showAbstract: boolean
  description: RichText | null
  /** R-07: todas sus series publicadas (el editor ve también el resto, con su `status`). */
  series: WorkSeriesLink[]
}

const WORK_SELECT = {
  title: true,
  slug: true,
  status: true,
  area: true,
  images: true,
  date: true,
  technique: true,
  materials: true,
  dimensions: true,
  shortDescription: true,
  showAbstract: true,
  description: true,
} as const

/**
 * R-16: borrador, archivada, o publicada de área no activa sin serie publicada → `null` (404).
 * R-17: publicada de área no activa pero en una serie publicada → se devuelve con `linkToArea: false`.
 * R-07: lista todas sus series (sin límite). D-13: galería ordenada por rol.
 * No lee `?serie=`: las flechas viven en `loadSeriesNav`.
 */
export async function loadWork(
  payload: Payload,
  args: { slug: string },
  viewer?: Viewer,
): Promise<LoadResult<WorkData>> {
  const opts = readOptions(viewer)
  const editor = isEditor(viewer)

  const workRes = await payload.find({
    collection: 'works',
    where: { slug: { equals: args.slug } },
    limit: 1,
    depth: 0,
    select: WORK_SELECT,
    ...opts,
  })
  const work = rows<Work>(workRes)[0]
  if (!work) return { data: null, tags: workNotFoundTags() }

  // El estado del área puede no ser legible para el visitante (área deshabilitada): se lee con
  // overrideAccess y solo se devuelve si `linkToArea` lo permite.
  const areaId = relId(work.area)
  const area =
    areaId === null
      ? null
      : rows<Area>(
          await payload.find({
            collection: 'areas',
            where: { id: { equals: areaId } },
            limit: 1,
            depth: 0,
            select: { name: true, slug: true, status: true },
            overrideAccess: true,
          }),
        )[0]
  const areaStatus: AreaStatus = area?.status ?? 'disabled'

  // R-07: series que contienen la obra (el acceso deja solo las publicadas al visitante)
  const seriesDocs = rows<Series>(
    await payload.find({
      collection: 'series',
      where: { works: { equals: work.id } },
      sort: 'title',
      depth: 0,
      pagination: false,
      select: { title: true, slug: true, status: true, works: true },
      ...opts,
    }),
  )
  const seriesRefs: SeriesRef[] = seriesDocs.map((s) => ({
    id: s.id,
    status: s.status ?? 'draft',
    works: ids(s.works ?? []),
  }))

  const { visible, linkToArea } = isWorkVisible({
    work: { id: work.id, area: areaId ?? 0, status: work.status ?? 'draft' },
    area: { id: areaId ?? 0, status: areaStatus },
    seriesOfWork: seriesRefs,
  })
  if (!editor && !visible) return { data: null, tags: workNotFoundTags() }

  const media = await fetchMedia(payload, workMediaIds([work]))
  const images = toGallery(work.images, media)
  const series: WorkSeriesLink[] = seriesDocs
    .filter((s) => editor || s.status === 'published')
    .map((s) => ({
      id: s.id,
      title: s.title ?? '',
      slug: s.slug ?? '',
      status: s.status ?? 'draft',
    }))

  return {
    data: {
      id: work.id,
      title: work.title ?? '',
      slug: work.slug ?? '',
      status: work.status ?? 'draft',
      area:
        area && (linkToArea || editor)
          ? {
              id: area.id,
              name: area.name ?? '',
              slug: area.slug ?? '',
              status: areaStatus,
            }
          : null,
      linkToArea,
      images,
      date: {
        year: work.date?.year ?? null,
        month: work.date?.month ?? null,
        circa: work.date?.circa ?? false,
      },
      technique: work.technique ?? null,
      materials: work.materials ?? null,
      dimensions: work.dimensions ?? null,
      shortDescription: work.shortDescription ?? null,
      showAbstract: work.showAbstract ?? false,
      description: (work.description as RichText | null | undefined) ?? null,
      series,
    },
    tags: workPageTags({
      workId: work.id,
      areaId,
      seriesIds: series.map((s) => s.id),
      mediaIds: images.map((i) => i.media.id),
    }),
  }
}

export interface NavWork {
  id: number
  slug: string
  title: string
}

export interface SeriesNavData {
  series: { id: number; title: string; slug: string }
  prev: NavWork | null
  next: NavWork | null
}

/**
 * D-12: anterior / siguiente de la obra dentro de la serie de `?serie=`, saltando obras no visibles
 * (R-12) y sin dar la vuelta. Serie inexistente, no publicada o que no contiene la obra →
 * `data: null` (la página se ve igual que sin parámetro: sin flechas, sin error).
 */
export async function loadSeriesNav(
  payload: Payload,
  args: { seriesSlug: string; workId: number },
  viewer?: Viewer,
): Promise<LoadResult<SeriesNavData>> {
  const opts = readOptions(viewer)
  const series = rows<Series>(
    await payload.find({
      collection: 'series',
      where: { slug: { equals: args.seriesSlug } },
      limit: 1,
      depth: 0,
      select: { title: true, slug: true, status: true, works: true },
      ...opts,
    }),
  )[0]
  if (!series) return { data: null, tags: seriesNavTags(null) }
  const tags = seriesNavTags(series.id)

  const workIds = ids(series.works ?? [])
  if (!workIds.includes(args.workId)) return { data: null, tags }

  const works = workIds.length
    ? rows<Work>(
        await payload.find({
          collection: 'works',
          where: { id: { in: workIds } },
          depth: 0,
          pagination: false,
          select: { title: true, slug: true, status: true, area: true },
          ...opts,
        }),
      )
    : []
  const refs: WorkRef[] = works.map((w) => ({
    id: w.id,
    area: relId(w.area) ?? 0,
    status: w.status ?? 'draft',
  }))
  const { prev, next } = neighborsFromSeries(
    { id: series.id, status: series.status ?? 'draft', works: workIds },
    refs,
    args.workId,
  )
  const nav = (id: number | null): NavWork | null => {
    const w = id === null ? undefined : works.find((x) => x.id === id)
    return w ? { id: w.id, slug: w.slug ?? '', title: w.title ?? '' } : null
  }
  // Serie no visible (borrador/archivada): `neighborsFromSeries` ya no da flechas; sin título que mostrar
  if (series.status !== 'published' && !isEditor(viewer)) return { data: null, tags }
  return {
    data: {
      series: { id: series.id, title: series.title ?? '', slug: series.slug ?? '' },
      prev: nav(prev),
      next: nav(next),
    },
    tags,
  }
}
