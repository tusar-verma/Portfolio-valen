/** Consulta de la sala de un área `/area/[slug]` (spec `page-area.md`). */

import type { Payload } from 'payload'

import { readingOrder } from '@/domain/grid'
import { applyMaxVisible, reconcileItems, visibleWorksOfSeries } from '@/domain/series'
import type { GridRect, ShelfItem } from '@/domain/types'
import { isAreaVisible, isSeriesVisible, isWorkVisible } from '@/domain/visibility'
import { relId } from '@/hooks/relId'
import { areaNotFoundTags, areaPageTags } from '@/lib/page-tags'
import type { Area, Series, Shelf, Work } from '@/payload-types'

import {
  fetchMedia,
  fetchVisuals,
  ids,
  isDrawable,
  isEditor,
  isRichTextEmpty,
  readOptions,
  rows,
  toWorkCard,
  unique,
  visualMediaIds,
  workMediaIds,
  WORK_CARD_SELECT,
  type LoadResult,
  type MediaView,
  type Row,
  type Viewer,
  type VisualView,
  type WorkCard,
} from './shared'

type RichText = NonNullable<Area['intro']>

/** Obra dentro de un estante: la tarjeta más el ajuste visual de `items` (A-11). */
export interface ShelfWork extends WorkCard {
  scale: number
  offsetX: number
  offsetY: number
}

export interface ShelfTextView {
  mode: 'auto' | 'custom'
  /** `auto`: descripción corta de la obra o la serie. */
  shortDescription: string | null
  /** `custom`: richText. */
  custom: RichText | null
  anchor: 'left' | 'right' | 'below' | 'free'
  span: number | null
  freeGrid: Partial<GridRect> | null
}

interface ShelfBase {
  id: number
  grid: GridRect
  /** `shelf.shelfType` → `area.defaultShelfType`; `null` = tabla por código. */
  shelfType: VisualView | null
  /** `null` = estante sin cartela (texto vacío). */
  text: ShelfTextView | null
}

export interface WorkShelfView extends ShelfBase {
  kind: 'work'
  work: ShelfWork
}

export interface SeriesShelfView extends ShelfBase {
  kind: 'series'
  series: { id: number; title: string; slug: string; status: Series['status'] }
  /** D-14: las primeras `maxVisible` de las visibles. */
  works: ShelfWork[]
  /** Total de obras visibles (el N de "ver toda la serie (N)"). */
  total: number
  hasMore: boolean
}

export type ShelfView = WorkShelfView | SeriesShelfView

export interface AreaData {
  id: number
  name: string
  slug: string
  status: Area['status']
  intro: RichText | null
  background: VisualView | null
  /** En orden de lectura (D-03). */
  shelves: ShelfView[]
}

const SERIES_SELECT = {
  title: true,
  slug: true,
  status: true,
  works: true,
  shortDescription: true,
} as const

function toItems(raw: Shelf['items']): ShelfItem[] {
  const out: ShelfItem[] = []
  for (const i of raw ?? []) {
    const work = relId(i.work)
    if (work !== null) {
      out.push({
        work,
        scale: i.scale ?? 1,
        offsetX: i.offsetX ?? 0,
        offsetY: i.offsetY ?? 0,
      })
    }
  }
  return out
}

function toText(shelf: Row<Shelf>, auto: string | null): ShelfTextView | null {
  const mode = shelf.text?.mode === 'custom' ? 'custom' : 'auto'
  const custom = (shelf.text?.custom as RichText | null | undefined) ?? null
  // Texto vacío → sin cartela
  if (mode === 'auto' ? !auto : isRichTextEmpty(custom)) return null
  return {
    mode,
    shortDescription: mode === 'auto' ? auto : null,
    custom: mode === 'custom' ? custom : null,
    anchor: shelf.text?.anchor ?? 'below',
    span: shelf.text?.span ?? null,
    freeGrid: shelf.text?.freeGrid
      ? {
          x: shelf.text.freeGrid.x ?? undefined,
          y: shelf.text.freeGrid.y ?? undefined,
          w: shelf.text.freeGrid.w ?? undefined,
          h: shelf.text.freeGrid.h ?? undefined,
        }
      : null,
  }
}

/**
 * R-14 / R-16: área no `active` → `null` (404) para el visitante. Estante de obra con la obra oculta
 * o de serie no publicada → no se dibuja. R-12: obras archivadas o en borrador de una serie se
 * ocultan sin perder su lugar. R-17: obras de áreas deshabilitadas dentro de una serie se muestran.
 * A-11 / D-14: `series.works` + `reconcileItems` + `applyMaxVisible`. D-03: orden de lectura.
 * En modo edición ve todo y cada elemento trae su `status`.
 */
export async function loadArea(
  payload: Payload,
  args: { slug: string },
  viewer?: Viewer,
): Promise<LoadResult<AreaData>> {
  const opts = readOptions(viewer)
  const editor = isEditor(viewer)

  const areaRes = await payload.find({
    collection: 'areas',
    where: { slug: { equals: args.slug } },
    limit: 1,
    depth: 0,
    select: {
      name: true,
      slug: true,
      status: true,
      intro: true,
      background: true,
      defaultShelfType: true,
    },
    ...opts,
  })
  const area = rows<Area>(areaRes)[0]
  // R-16: el acceso ya filtra; el dominio lo repite por defensa en profundidad
  if (!area || (!editor && !isAreaVisible({ id: area.id, status: area.status ?? 'disabled' }))) {
    return { data: null, tags: areaNotFoundTags() }
  }

  // 2. estantes (depth 0)
  const shelfRes = await payload.find({
    collection: 'shelves',
    where: { area: { equals: area.id } },
    depth: 0,
    pagination: false,
    select: {
      kind: true,
      work: true,
      series: true,
      grid: true,
      maxVisible: true,
      shelfType: true,
      items: true,
      text: true,
    },
    ...opts,
  })
  const shelves = rows<Shelf>(shelfRes)

  // 3. series de los estantes
  const seriesIds = ids(shelves.filter((s) => s.kind === 'series').map((s) => s.series))
  const seriesDocs = seriesIds.length
    ? rows<Series>(
        await payload.find({
          collection: 'series',
          where: { id: { in: seriesIds } },
          depth: 0,
          pagination: false,
          select: SERIES_SELECT,
          ...opts,
        }),
      )
    : []
  const seriesById = new Map(seriesDocs.map((s) => [s.id, s]))

  // 4. obras (de estantes de obra y de esas series), en lote
  const shelfWorkIds = ids(shelves.filter((s) => s.kind === 'work').map((s) => s.work))
  const workIds = unique([...shelfWorkIds, ...ids(seriesDocs.flatMap((s) => s.works ?? []))])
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
  const workById = new Map(workDocs.map((w) => [w.id, w]))

  // 5. tipos de estante, fondo y medios
  const visuals = await fetchVisuals(payload, [
    ...ids([area.background, area.defaultShelfType]),
    ...ids(shelves.map((s) => s.shelfType)),
  ])
  const media = await fetchMedia(payload, [...workMediaIds(workDocs)])
  const visualOf = (value: unknown): VisualView | null => {
    const id = relId(value)
    const v = id === null ? undefined : visuals.get(id)
    return isDrawable(v) ? v : null
  }
  const defaultShelfType = visualOf(area.defaultShelfType)
  const areaRef = { id: area.id, status: area.status ?? 'disabled' }

  const cardOf = (id: number, item: ShelfItem): ShelfWork | null => {
    const w = workById.get(id)
    return w ? { ...toWorkCard(w, media), ...pickItem(item) } : null
  }

  const views: ShelfView[] = []
  for (const shelf of shelves) {
    const grid: GridRect = {
      x: shelf.grid?.x ?? 0,
      y: shelf.grid?.y ?? 0,
      w: shelf.grid?.w ?? 1,
      h: shelf.grid?.h ?? 1,
    }
    const base = {
      id: shelf.id,
      grid,
      shelfType: visualOf(shelf.shelfType) ?? defaultShelfType,
    }
    const items = toItems(shelf.items)

    if (shelf.kind === 'work') {
      const id = relId(shelf.work)
      const w = id === null ? undefined : workById.get(id)
      if (!w) continue
      // R-16: borrador o archivada no se dibuja (el editor la ve con su status)
      const visible =
        editor ||
        isWorkVisible({
          work: { id: w.id, area: relId(w.area) ?? area.id, status: w.status ?? 'draft' },
          area: areaRef,
          seriesOfWork: [],
        }).visible
      if (!visible) continue
      const item = reconcileItems([w.id], items)[0]!
      views.push({
        ...base,
        kind: 'work',
        work: cardOf(w.id, item)!,
        text: toText(shelf, w.shortDescription ?? null),
      })
    } else {
      const id = relId(shelf.series)
      const s = id === null ? undefined : seriesById.get(id)
      // R-16: serie no publicada no se dibuja
      if (!s || (!editor && !isSeriesVisible({ status: s.status ?? 'draft' }))) continue
      const seriesWorkIds = ids(s.works ?? [])
      const refs = seriesWorkIds.flatMap((wid) => {
        const w = workById.get(wid)
        return w ? [{ id: w.id, area: relId(w.area) ?? 0, status: w.status ?? 'draft' }] : []
      })
      // R-12: visibles en el orden de la serie (el editor ve también las no publicadas)
      const visibleIds = editor
        ? refs.map((r) => r.id)
        : visibleWorksOfSeries(
            { id: s.id, status: s.status ?? 'draft', works: seriesWorkIds },
            refs,
          )
      // A-11 / D-14
      const { shown, total, hasMore } = applyMaxVisible(
        reconcileItems(visibleIds, items),
        shelf.maxVisible,
      )
      views.push({
        ...base,
        kind: 'series',
        series: {
          id: s.id,
          title: s.title ?? '',
          slug: s.slug ?? '',
          status: s.status ?? 'draft',
        },
        works: shown.flatMap((item) => cardOf(item.work, item) ?? []),
        total,
        hasMore,
        text: toText(shelf, s.shortDescription ?? null),
      })
    }
  }

  const ordered = readingOrder(views) // D-03
  const background = visualOf(area.background)

  // Etiquetas: lo que se LEYÓ, incluso lo que el visitante no ve (publicar una serie o restaurar
  // una obra solo emite su propia etiqueta).
  const drawnVisuals = unique(
    [background, defaultShelfType, ...ordered.map((v) => v.shelfType)].filter(
      (v): v is VisualView => v !== null,
    ),
  )
  const mediaOf = (list: MediaView[]) => list.map((m) => m.id)
  const cards = ordered.flatMap((v) => (v.kind === 'work' ? [v.work] : v.works))
  const mediaIds = unique([
    ...drawnVisuals.flatMap(visualMediaIds),
    ...mediaOf(cards.flatMap((c) => (c.image ? [c.image.media] : []))),
  ])

  return {
    data: {
      id: area.id,
      name: area.name ?? '',
      slug: area.slug ?? '',
      status: area.status ?? 'disabled',
      intro: (area.intro as RichText | null | undefined) ?? null,
      background,
      shelves: ordered,
    },
    tags: areaPageTags({
      areaId: area.id,
      seriesIds,
      workIds,
      visualIds: drawnVisuals.map((v) => v.id),
      mediaIds,
    }),
  }
}

function pickItem(item: ShelfItem) {
  return { scale: item.scale, offsetX: item.offsetX, offsetY: item.offsetY }
}
