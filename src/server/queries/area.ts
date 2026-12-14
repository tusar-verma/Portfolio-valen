/**
 * Consulta de la sala de un área `/area/[slug]` (spec `page-area.md`).
 *
 * `readAreaSource` lee los campos CRUDOS (estantes como `EditShelf` + un catálogo resuelto en lote) y
 * lo comparten `loadArea` (lo que se dibuja, cacheado por la página) y `loadAreaEditState` (modo
 * edición, `area-edit.ts`). Lo que se dibuja sale SIEMPRE de `projectShelf` (A-43).
 */

import type { Payload } from 'payload'

import { readingOrder } from '@/domain/grid'
import type { GridRect, ShelfItem } from '@/domain/types'
import { isAreaVisible } from '@/domain/visibility'
import { relId } from '@/hooks/relId'
import { areaNotFoundTags, areaPageTags } from '@/lib/page-tags'
import type { Area, Series, Shelf, Work } from '@/payload-types'

import {
  autoDescription,
  projectShelf,
  textHasContent,
  type CatalogSeries,
  type CatalogWork,
  type EditShelf,
  type EditShelfText,
  type ProjectionCatalog,
  type RichTextValue,
  type ShelfView,
} from './project-shelf'
import {
  fetchMedia,
  fetchVisuals,
  ids,
  isDrawable,
  isEditor,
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
} from './shared'

// Los tipos de lo que se dibuja viven en `project-shelf.ts` (el cliente también los usa).
export type {
  SeriesShelfView,
  ShelfTextView,
  ShelfView,
  ShelfWork,
  WorkShelfView,
} from './project-shelf'

type RichText = NonNullable<Area['intro']>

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

/** Lo leído de la base para una sala, antes de proyectar (compartido con el modo edición). */
export interface AreaSource {
  area: {
    id: number
    name: string
    slug: string
    status: NonNullable<Area['status']>
    intro: RichText | null
    /** A-44': versión del layout (compare-and-swap al guardar). */
    layoutVersion: number
    background: VisualView | null
    /** Escondites del bichito (F-14), en % de la escena. */
    mascotSpots: Array<{ x: number; y: number; side: 'left' | 'right' | 'bottom' }>
  }
  /** En el orden de la base (la página los ordena para leer, D-03). */
  shelves: EditShelf[]
  catalog: ProjectionCatalog
  /** Para las etiquetas: lo LEÍDO, aunque no se dibuje. */
  seriesIds: number[]
  workIds: number[]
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

/** Cartela con sus campos crudos; `hasContent` se completa con el catálogo. */
function toEditText(shelf: Row<Shelf>): EditShelfText {
  const t = shelf.text
  return {
    mode: t?.mode === 'custom' ? 'custom' : 'auto',
    hasContent: false,
    custom: (t?.custom as RichTextValue | null | undefined) ?? null,
    anchor: t?.anchor ?? 'below',
    span: t?.span ?? null,
    freeGrid: toFreeGrid(t?.freeGrid),
  }
}

/**
 * Caja de la cartela libre: solo las claves cargadas; sin ninguna, `null`. Payload devuelve el grupo
 * con `null` en cada campo aunque nunca se haya usado, y `layoutDiff` contaría esas claves vacías
 * como un cambio. `textRect` completa lo que falta.
 */
function toFreeGrid(raw: Partial<Record<keyof GridRect, number | null>> | null | undefined) {
  const out: Partial<GridRect> = {}
  for (const key of ['x', 'y', 'w', 'h'] as const) {
    const value = raw?.[key]
    if (typeof value === 'number') out[key] = value
  }
  return Object.keys(out).length > 0 ? out : null
}

function toEditShelf(shelf: Row<Shelf>): EditShelf {
  const grid: GridRect = {
    x: shelf.grid?.x ?? 0,
    y: shelf.grid?.y ?? 0,
    w: shelf.grid?.w ?? 1,
    h: shelf.grid?.h ?? 1,
  }
  return {
    id: shelf.id,
    kind: shelf.kind === 'series' ? 'series' : 'work',
    work: relId(shelf.work),
    series: relId(shelf.series),
    grid,
    text: toEditText(shelf),
    items: toItems(shelf.items),
    maxVisible: shelf.maxVisible ?? null,
    shelfType: relId(shelf.shelfType),
  }
}

/**
 * Lee una sala con sus estantes, series, obras, tipos de estante y medios, en lote (sin N+1).
 * R-14 / R-16: para el visitante, un área no `active` es `null`; el editor ve cualquiera.
 * `extraVisualIds`: objetos visuales que también hay que resolver (el selector de tipos del editor).
 */
export async function readAreaSource(
  payload: Payload,
  slug: string,
  viewer?: Viewer,
  extraVisualIds: number[] = [],
): Promise<AreaSource | null> {
  const opts = readOptions(viewer)
  const editor = isEditor(viewer)

  const areaRes = await payload.find({
    collection: 'areas',
    where: { slug: { equals: slug } },
    limit: 1,
    depth: 0,
    select: {
      name: true,
      slug: true,
      status: true,
      intro: true,
      background: true,
      defaultShelfType: true,
      layoutVersion: true,
      mascotSpots: true,
    },
    ...opts,
  })
  const area = rows<Area>(areaRes)[0]
  // R-16: el acceso ya filtra; el dominio lo repite por defensa en profundidad
  if (!area || (!editor && !isAreaVisible({ id: area.id, status: area.status ?? 'disabled' }))) {
    return null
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
  const shelves = rows<Shelf>(shelfRes).map(toEditShelf)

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

  // 5. tipos de estante, fondo y medios
  const visuals = await fetchVisuals(payload, [
    ...ids([area.background, area.defaultShelfType]),
    ...ids(shelves.map((s) => s.shelfType)),
    ...extraVisualIds,
  ])
  const media = await fetchMedia(payload, [...workMediaIds(workDocs)])
  const drawable: Record<number, VisualView> = {}
  for (const [id, v] of visuals) if (isDrawable(v)) drawable[id] = v
  const visualOf = (value: unknown): VisualView | null => {
    const id = relId(value)
    return id === null ? null : (drawable[id] ?? null)
  }

  const works: Record<number, CatalogWork> = {}
  for (const w of workDocs) works[w.id] = { ...toWorkCard(w, media), area: relId(w.area) }
  const series: Record<number, CatalogSeries> = {}
  for (const s of seriesDocs) {
    series[s.id] = {
      id: s.id,
      title: s.title ?? '',
      slug: s.slug ?? '',
      status: s.status ?? 'draft',
      works: ids(s.works ?? []),
      shortDescription: s.shortDescription ?? null,
    }
  }
  const status = area.status ?? 'disabled'
  const catalog: ProjectionCatalog = {
    area: { id: area.id, status },
    works,
    series,
    visuals: drawable,
    defaultShelfType: visualOf(area.defaultShelfType),
  }
  // "cartela vacía = sin cartela": se sabe recién con el catálogo (descripción de obra o serie)
  for (const shelf of shelves) {
    shelf.text.hasContent = textHasContent(shelf.text, autoDescription(shelf, catalog))
  }

  return {
    area: {
      id: area.id,
      name: area.name ?? '',
      slug: area.slug ?? '',
      status,
      intro: (area.intro as RichText | null | undefined) ?? null,
      layoutVersion: area.layoutVersion ?? 0,
      background: visualOf(area.background),
      mascotSpots: (area.mascotSpots ?? []).map((m) => ({
        x: m.x,
        y: m.y,
        side: m.side ?? 'bottom',
      })),
    },
    shelves,
    catalog,
    seriesIds,
    workIds,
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
  const source = await readAreaSource(payload, args.slug, viewer)
  if (!source) return { data: null, tags: areaNotFoundTags() }
  const { area, catalog } = source

  // A-43: lo que se dibuja sale de la misma proyección que usa el modo edición
  const projected = source.shelves.flatMap(
    (shelf) => projectShelf(shelf, catalog, isEditor(viewer) ? 'editor' : 'visitor') ?? [],
  )
  const ordered = readingOrder(projected) // D-03
  const background = area.background

  // Etiquetas: lo que se LEYÓ, incluso lo que el visitante no ve (publicar una serie o restaurar
  // una obra solo emite su propia etiqueta).
  const drawnVisuals = unique(
    [background, catalog.defaultShelfType, ...ordered.map((v) => v.shelfType)].filter(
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
      name: area.name,
      slug: area.slug,
      status: area.status,
      intro: area.intro,
      background,
      shelves: ordered,
    },
    tags: areaPageTags({
      areaId: area.id,
      seriesIds: source.seriesIds,
      workIds: source.workIds,
      visualIds: drawnVisuals.map((v) => v.id),
      mediaIds,
    }),
  }
}
