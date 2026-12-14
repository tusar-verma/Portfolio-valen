/**
 * Datos del modo edición de una sala (spec `edit-mode.md`, "Datos del editor"; R-16, A-44').
 *
 * `loadAreaEditState` devuelve los campos CRUDOS de cada estante (la cartela aunque esté vacía, todos
 * los `items`, `maxVisible`, el tipo elegido) y un catálogo con TODO lo que la sala puede llegar a
 * dibujar, con su `status`: el editor ve borradores y archivadas (R-16) y proyecta en el cliente con
 * `projectShelf` (A-43).
 *
 * **Nunca se cachea:** se llama solo desde la rama de edición de la página (Draft Mode, fuera de todo
 * `'use cache'`) y, en P3.T5, desde `saveAreaLayout`. Siempre con la editora (`viewer`).
 */

import type { Payload } from 'payload'

import type { AreaStatus } from '@/domain/types'

import { readAreaSource } from './area'
import type { EditShelf, ProjectionCatalog, RichTextValue } from './project-shelf'
import { ids, rows, type Viewer, type VisualView } from './shared'

export interface AreaEditState {
  area: {
    id: number
    slug: string
    name: string
    status: AreaStatus
    /** A-44': la versión con la que se cargó (será el `expectedVersion` al guardar). */
    layoutVersion: number
    /** Para el encabezado de la sala (igual que `AreaRoom`). */
    intro: RichTextValue | null
  }
  /** En el orden de la base; la vista los ordena para leer (D-03). */
  shelves: EditShelf[]
  /** Escondites del bichito (F-14, P5.T7), en % de la escena. */
  mascotSpots: Array<{ x: number; y: number; side: 'left' | 'right' | 'bottom' }>
  catalog: ProjectionCatalog & {
    /** Selector de tipo de estante: objetos `shelf` no archivados que se pueden dibujar. */
    shelfTypes: VisualView[]
    background: VisualView | null
  }
}

/** Ids de los objetos visuales `shelf` no archivados (el selector de tipo, F-12). */
async function shelfTypeIds(payload: Payload, viewer: Viewer): Promise<number[]> {
  const res = await payload.find({
    collection: 'visual-objects',
    where: { and: [{ category: { equals: 'shelf' } }, { status: { not_equals: 'archived' } }] },
    depth: 0,
    pagination: false,
    sort: 'name',
    select: { name: true },
    overrideAccess: false,
    ...(viewer.kind === 'editor' ? { user: viewer.user } : {}),
  })
  return ids(rows<{ name: string }>(res).map((v) => v.id))
}

/**
 * R-16: el editor ve la sala aunque esté deshabilitada o archivada, y cada estante y obra con su
 * `status`. `null` si el área no existe (la página responde 404).
 */
export async function loadAreaEditState(
  payload: Payload,
  args: { slug: string },
  viewer: Viewer,
): Promise<AreaEditState | null> {
  const typeIds = await shelfTypeIds(payload, viewer)
  const source = await readAreaSource(payload, args.slug, viewer, typeIds)
  if (!source) return null
  const { area, catalog, shelves } = source
  return {
    area: {
      id: area.id,
      slug: area.slug,
      name: area.name,
      status: area.status,
      layoutVersion: area.layoutVersion,
      intro: (area.intro as RichTextValue | null) ?? null,
    },
    shelves,
    mascotSpots: area.mascotSpots,
    catalog: {
      ...catalog,
      shelfTypes: typeIds.flatMap((id) => catalog.visuals[id] ?? []),
      background: area.background,
    },
  }
}
