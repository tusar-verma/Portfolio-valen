/**
 * Proyección de un estante (A-43, spec `edit-mode.md` "Datos del editor"): de los campos CRUDOS de
 * un estante (`EditShelf`) más un catálogo ya resuelto a lo que se DIBUJA (`ShelfView`).
 *
 * Es pura (sin Payload ni React): la usan `loadArea` en el servidor y el modo edición en el cliente
 * para la vista previa en vivo. Así el editor dibuja exactamente lo que verá el visitante: mismas
 * reglas de visibilidad (R-12, R-16), `reconcileItems` + `applyMaxVisible` (A-11, D-14) y "cartela
 * vacía = sin cartela".
 *
 * Solo importa tipos de `./shared` (que sí habla con Payload): en el bundle del cliente no entra nada
 * del servidor.
 */

import type { TextAnchor } from '@/domain/grid'
import { applyMaxVisible, reconcileItems, visibleWorksOfSeries } from '@/domain/series'
import type { AreaRef, ContentStatus, GridRect, ShelfItem } from '@/domain/types'
import { isSeriesVisible, isWorkVisible } from '@/domain/visibility'
import { assertShelfFits, minShelfColumns } from '@/domain/work-size'

import type { VisualView, WorkCard } from './shared'

/** richText de Lexical tal como lo guarda Payload (se dibuja con `RichText`). */
export type RichTextValue = { root: Record<string, unknown> } & Record<string, unknown>

// ------------------------------------------------------------ lo que se dibuja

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
  custom: RichTextValue | null
  anchor: TextAnchor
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
  series: { id: number; title: string; slug: string; status: ContentStatus }
  /** D-14: las primeras `maxVisible` de las visibles. */
  works: ShelfWork[]
  /** Total de obras visibles (el N de "ver toda la serie (N)"). */
  total: number
  hasMore: boolean
}

export type ShelfView = WorkShelfView | SeriesShelfView

// ------------------------------------------------------------ lo que se edita

/** Cartela con sus campos crudos (el contenido se edita en el admin: decisión tomada 2). */
export interface EditShelfText {
  mode: 'auto' | 'custom'
  /** Si la cartela se dibuja (auto con descripción, o custom no vacío). Sin contenido no ocupa celdas. */
  hasContent: boolean
  custom: RichTextValue | null
  anchor: TextAnchor
  span: number | null
  freeGrid: Partial<GridRect> | null
}

/** Un estante con sus campos crudos, tal como lo edita el modo edición. */
export interface EditShelf {
  id: number
  kind: 'work' | 'series'
  work: number | null
  series: number | null
  grid: GridRect
  text: EditShelfText
  /** Ajuste de cada obra, en el orden del estante (decisión tomada 1). */
  items: ShelfItem[]
  maxVisible: number | null
  /** `null` = el tipo por defecto del área. */
  shelfType: number | null
}

/** Obra del catálogo: la tarjeta más su área (para la visibilidad, R-16). */
export interface CatalogWork extends WorkCard {
  area: number | null
}

export interface CatalogSeries {
  id: number
  title: string
  slug: string
  status: ContentStatus
  /** Todas las obras de la serie, en su orden (R-07), de cualquier estado. */
  works: number[]
  shortDescription: string | null
}

/** Lo que la proyección necesita, ya resuelto (sin Payload). */
export interface ProjectionCatalog {
  area: AreaRef
  works: Record<number, CatalogWork>
  series: Record<number, CatalogSeries>
  /** Objetos visuales que se pueden dibujar (activos y con estados), por id. */
  visuals: Record<number, VisualView>
  defaultShelfType: VisualView | null
}

/** Quién mira la proyección: el visitante (R-16) o el editor (ve todo, con su `status`). */
export type ProjectionViewer = 'visitor' | 'editor'

// ------------------------------------------------------------------ helpers

/** Un richText vacío: sin hijos, o solo párrafos sin contenido. */
export function isRichTextEmpty(value: unknown): boolean {
  const root = (value as { root?: { children?: unknown[] } } | null | undefined)?.root
  const children = root?.children
  if (!children || children.length === 0) return true
  return children.every((c) => {
    const node = c as { type?: string; children?: unknown[] }
    return node.type === 'paragraph' && (node.children ?? []).length === 0
  })
}

/** Descripción automática de la cartela: la de la obra (estante de obra) o la de la serie. */
export function autoDescription(shelf: EditShelf, catalog: ProjectionCatalog): string | null {
  if (shelf.kind === 'work') {
    return shelf.work === null ? null : (catalog.works[shelf.work]?.shortDescription ?? null)
  }
  return shelf.series === null ? null : (catalog.series[shelf.series]?.shortDescription ?? null)
}

/** Si la cartela tiene algo que dibujar ("cartela vacía = sin cartela", AC-dom-09). */
export function textHasContent(
  text: Pick<EditShelfText, 'mode' | 'custom'>,
  auto: string | null,
): boolean {
  return text.mode === 'auto' ? !!auto : !isRichTextEmpty(text.custom)
}

function toTextView(text: EditShelfText, auto: string | null): ShelfTextView | null {
  if (!textHasContent(text, auto)) return null
  return {
    mode: text.mode,
    shortDescription: text.mode === 'auto' ? auto : null,
    custom: text.mode === 'custom' ? text.custom : null,
    anchor: text.anchor,
    span: text.span,
    freeGrid: text.freeGrid,
  }
}

function card(work: CatalogWork, item: ShelfItem): ShelfWork {
  const { area: _area, ...rest } = work
  return { ...rest, scale: item.scale, offsetX: item.offsetX, offsetY: item.offsetY }
}

/**
 * A-43: lo que se dibuja de un estante para `viewer`, o `null` si no se dibuja.
 * - Estante de obra: la obra tiene que existir en el catálogo; el visitante solo la ve publicada y
 *   en un área activa (R-16).
 * - Estante de serie: el visitante solo ve series publicadas (R-16) y, dentro, las obras publicadas
 *   en el orden de la serie (R-12); el editor ve todas. Luego `reconcileItems` + `applyMaxVisible`
 *   (A-11, D-14).
 * - Tipo de estante: el propio si se puede dibujar; si no, el por defecto del área (V-07).
 */
export function projectShelf(
  shelf: EditShelf,
  catalog: ProjectionCatalog,
  viewer: ProjectionViewer,
): ShelfView | null {
  const editor = viewer === 'editor'
  const base = {
    id: shelf.id,
    grid: shelf.grid,
    shelfType:
      (shelf.shelfType === null ? undefined : catalog.visuals[shelf.shelfType]) ??
      catalog.defaultShelfType,
    text: toTextView(shelf.text, autoDescription(shelf, catalog)),
  }

  if (shelf.kind === 'work') {
    const w = shelf.work === null ? undefined : catalog.works[shelf.work]
    if (!w) return null
    // R-16: borrador o archivada no se dibuja (el editor la ve con su status)
    const visible =
      editor ||
      isWorkVisible({
        work: { id: w.id, area: w.area ?? catalog.area.id, status: w.status },
        area: catalog.area,
        seriesOfWork: [],
      }).visible
    if (!visible) return null
    const item = reconcileItems([w.id], shelf.items)[0]!
    return { ...base, kind: 'work', work: card(w, item) }
  }

  const s = shelf.series === null ? undefined : catalog.series[shelf.series]
  // R-16: serie no publicada no se dibuja
  if (!s || (!editor && !isSeriesVisible({ status: s.status }))) return null
  const refs = s.works.flatMap((wid) => {
    const w = catalog.works[wid]
    return w ? [{ id: w.id, area: w.area ?? 0, status: w.status }] : []
  })
  // R-12: visibles en el orden de la serie (el editor ve también las no publicadas)
  const visibleIds = editor
    ? refs.map((r) => r.id)
    : visibleWorksOfSeries({ id: s.id, status: s.status, works: s.works }, refs)
  // A-11 / D-14
  const { shown, total, hasMore } = applyMaxVisible(
    reconcileItems(visibleIds, shelf.items),
    shelf.maxVisible,
  )
  return {
    ...base,
    kind: 'series',
    series: { id: s.id, title: s.title, slug: s.slug, status: s.status },
    works: shown.flatMap((item) => {
      const w = catalog.works[item.work]
      return w ? [card(w, item)] : []
    }),
    total,
    hasMore,
  }
}

/** Ancho / alto de la imagen principal de una obra (sin medidas: cuadrada, como `workSizes`). */
export function workAspect(work: Pick<ShelfWork, 'image'>): number {
  const m = work.image?.media
  return m?.width && m.height ? m.width / m.height : 1
}

/**
 * D-18 / AC-dom-68: columnas mínimas del estante proyectado: su obra más ancha (en una serie, de las
 * que se ven), con su escala. Pura: la usan el reducer del editor y el `GridEditor` (`minW`).
 */
export function shelfMinColumns(view: ShelfView): number {
  const works = view.kind === 'work' ? [view.work] : view.works
  return minShelfColumns(works.map((w) => ({ scale: w.scale, aspect: workAspect(w) })))
}

/** Lo mismo como aserción (`SHELF_TOO_NARROW`), para validar un gesto del editor o el guardado. */
export function assertViewFits(view: ShelfView, width: number, label: string): void {
  const works = view.kind === 'work' ? [view.work] : view.works
  assertShelfFits(
    width,
    works.map((w) => ({ scale: w.scale, aspect: workAspect(w) })),
    label,
  )
}
