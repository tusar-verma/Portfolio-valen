/**
 * Piezas compartidas de los núcleos de contenido (spec `content-flows.md`): límites, medios, obras
 * nuevas y estantes nuevos. Todo dentro de la transacción (`req`).
 */

import type { Payload, PayloadRequest } from 'payload'

import { relId } from '@/hooks/relId'
import type { EditorLimits } from '@/lib/limits'
import { ActionError } from '@/server/errors'

import type { GridInput, NewWorkInput } from './input'
import type { TxContext } from './room-tx'

const WHERE_LIMITS = 'Se cambia en Ajustes › Sitio › Límites del editor y las salas.'

/** Lectura de soporte dentro de la transacción (los chequeos no dependen del acceso). */
const read = (req: PayloadRequest) => ({ req, overrideAccess: true, depth: 0 }) as const

/** AC-flow-06: un estante más no puede pasar `maxShelvesPerArea` de la sala. */
export async function assertRoomHasSpace(
  payload: Payload,
  req: PayloadRequest,
  areaId: number,
  limits: EditorLimits,
): Promise<void> {
  const { totalDocs } = await payload.count({
    collection: 'shelves',
    where: { area: { equals: areaId } },
    req,
    overrideAccess: true,
  })
  if (totalDocs >= limits.maxShelvesPerArea) {
    throw new ActionError(
      'INVALID_INPUT',
      `La sala ya tiene ${totalDocs} estantes y el máximo es ${limits.maxShelvesPerArea}. ${WHERE_LIMITS}`,
      { limit: { name: 'maxShelvesPerArea', value: limits.maxShelvesPerArea } },
    )
  }
}

/** AC-flow-06: una serie no puede tener más obras que `maxItemsPerShelf` (un item por obra). */
export function assertSeriesSize(count: number, limits: EditorLimits): void {
  if (count > limits.maxItemsPerShelf) {
    throw new ActionError(
      'INVALID_INPUT',
      `La serie tendría ${count} obras y el máximo por estante es ${limits.maxItemsPerShelf}. ${WHERE_LIMITS}`,
      { limit: { name: 'maxItemsPerShelf', value: limits.maxItemsPerShelf } },
    )
  }
}

/** AC-flow-07: los `media` existen y son imágenes; si no, `INVALID_INPUT` con `details.media`. */
export async function assertImages(
  payload: Payload,
  req: PayloadRequest,
  mediaIds: number[],
): Promise<void> {
  const wanted = [...new Set(mediaIds)]
  if (wanted.length === 0) return
  const found = await payload.find({
    collection: 'media',
    where: { id: { in: wanted } },
    pagination: false,
    select: { mimeType: true },
    ...read(req),
  })
  const images = new Set(
    found.docs.filter((m) => (m.mimeType ?? '').startsWith('image/')).map((m) => m.id),
  )
  const bad = wanted.filter((id) => !images.has(id))
  if (bad.length > 0) {
    throw new ActionError(
      'INVALID_INPUT',
      'Hay fotos que no se subieron bien o no son imágenes. Quitalas y volvé a subirlas.',
      { media: bad },
    )
  }
}

/** R-08: las áreas de las obras nuevas existen y no están archivadas (`details.areaId`). */
export async function assertAreasOpen(
  payload: Payload,
  req: PayloadRequest,
  areaIds: number[],
): Promise<void> {
  const wanted = [...new Set(areaIds)]
  if (wanted.length === 0) return
  const found = await payload.find({
    collection: 'areas',
    where: { id: { in: wanted } },
    pagination: false,
    select: { status: true },
    ...read(req),
  })
  const open = new Set(found.docs.filter((a) => a.status !== 'archived').map((a) => a.id))
  const bad = wanted.find((id) => !open.has(id))
  if (bad !== undefined) {
    throw new ActionError('INVALID_INPUT', 'El área elegida no existe o está archivada.', {
      areaId: bad,
    })
  }
}

/** Una obra de la base, con lo que miran los núcleos. */
export interface WorkRow {
  id: number
  title: string
  status: 'draft' | 'published' | 'archived'
  area: number | null
}

export async function findWorks(
  payload: Payload,
  req: PayloadRequest,
  ids: number[],
): Promise<Map<number, WorkRow>> {
  if (ids.length === 0) return new Map()
  const found = await payload.find({
    collection: 'works',
    where: { id: { in: [...new Set(ids)] } },
    pagination: false,
    select: { title: true, status: true, area: true },
    ...read(req),
  })
  return new Map(
    found.docs.map((w) => [
      w.id,
      { id: w.id, title: w.title, status: w.status, area: relId(w.area) },
    ]),
  )
}

/** La obra o `NOT_FOUND`. */
export async function requireWork(
  payload: Payload,
  req: PayloadRequest,
  id: number,
): Promise<WorkRow> {
  const work = (await findWorks(payload, req, [id])).get(id)
  if (!work) throw new ActionError('NOT_FOUND', 'La obra ya no existe.', { workId: id })
  return work
}

/**
 * Crea una obra (R-03: con el área que se le pasa). Publicada salvo `draft` (decisión 5); el hook
 * exige imágenes para publicar (`WORK_PUBLISH_NO_IMAGES`). Las imágenes entran como `principal` en
 * el orden dado (la galería, D-13, ordena por rol y después por ese orden).
 */
export async function createWork(
  payload: Payload,
  tx: TxContext,
  work: NewWorkInput,
  areaId: number,
): Promise<{ id: number; slug: string }> {
  const doc = await payload.create({
    collection: 'works',
    data: {
      title: work.title,
      area: areaId,
      status: work.draft ? 'draft' : 'published',
      images: work.images.map((media) => ({ media, role: 'principal' as const })),
      ...(work.date ? { date: { year: work.date.year, circa: work.date.circa } } : {}),
      ...(work.technique ? { technique: work.technique } : {}),
      ...(work.shortDescription ? { shortDescription: work.shortDescription } : {}),
    },
    depth: 0,
    ...tx.write,
  })
  return { id: doc.id, slug: doc.slug ?? '' }
}

/**
 * Crea un estante en la sala. Los hooks validan R-02…R-06 y A-31 (choques con estantes y cartelas)
 * y reconcilian `items` (A-11). La cartela arranca `auto` + `below` (AC-dom-09).
 */
export async function createShelf(
  payload: Payload,
  tx: TxContext,
  shelf: { area: number; grid: GridInput } & (
    { kind: 'work'; work: number } | { kind: 'series'; series: number }
  ),
): Promise<{ id: number }> {
  const doc = await payload.create({
    collection: 'shelves',
    data: {
      area: shelf.area,
      kind: shelf.kind,
      ...(shelf.kind === 'work' ? { work: shelf.work } : { series: shelf.series }),
      grid: shelf.grid,
      text: { mode: 'auto', anchor: 'below' },
    },
    depth: 0,
    ...tx.write,
  })
  return { id: doc.id }
}
