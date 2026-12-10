/**
 * Entradas de las acciones de contenido (spec `content-flows.md`, "Contrato común"; AC-flow-02).
 *
 * Solo FORMA, con zod **estricto** (una clave de más es `INVALID_INPUT`): tipos, enteros, rangos,
 * textos recortados, ids sin repetir. Lo que depende de la base (existe, está archivada, límites de
 * `site.limits`, choques) lo validan los núcleos dentro de la transacción.
 */

import { z } from 'zod'

import { LIMIT_BOUNDS } from '@/lib/limits'
import { ActionError } from '@/server/errors'

const int = (min: number) => z.number().int().min(min)
const id = int(1)
const text = (max: number) => z.string().trim().max(max)

/** Lista de ids sin repetidos. */
const uniqueIds = <T extends z.ZodType<number[]>>(schema: T) =>
  schema.refine((ids) => new Set(ids).size === ids.length, { message: 'Hay ids repetidos.' })

export const gridSchema = z.strictObject({ x: int(0), y: int(0), w: int(1), h: int(1) })
export const roomSchema = z.strictObject({ areaId: id, expectedVersion: int(0) })

const newWorkShape = {
  title: text(200).min(1, 'Falta el título.'),
  // ids de `media` ya subidos (lib/upload); el orden es el de la galería
  images: uniqueIds(z.array(id).min(1, 'Falta al menos una foto.').max(20)),
  date: z.strictObject({ year: int(0).max(9999).nullable(), circa: z.boolean() }).optional(),
  technique: text(200).optional(),
  // D-16: descriptor corto (la cartela)
  shortDescription: text(1000).optional(),
  // decisión 5: publicada salvo "Todavía no mostrar"
  draft: z.boolean().optional(),
}
const newWorkSchema = z.strictObject(newWorkShape)
/** R-08: una obra nueva dentro de una serie elige su área. */
const newSeriesWorkSchema = z.strictObject({ ...newWorkShape, areaId: id })

const seriesWorkSchema = z.union([
  z.strictObject({ id }),
  z.strictObject({ new: newSeriesWorkSchema }),
])

/** Obras de una serie: existentes `{ id }` sin repetir, u obras nuevas `{ new }`. */
const seriesWorks = z
  .array(seriesWorkSchema)
  .max(LIMIT_BOUNDS.maxItemsPerShelf.max)
  .refine(
    (works) => {
      const ids = works.flatMap((w) => ('id' in w ? [w.id] : []))
      return new Set(ids).size === ids.length
    },
    { message: 'Una obra aparece dos veces en la serie.' },
  )

const createWorkAtSchema = z.strictObject({
  room: roomSchema,
  grid: gridSchema,
  work: newWorkSchema,
})

const createSeriesAtSchema = z.strictObject({
  room: roomSchema,
  grid: gridSchema,
  series: z.strictObject({
    title: text(200).min(1, 'Falta el título.'),
    shortDescription: text(1000).optional(),
    works: seriesWorks.refine((w) => w.length > 0, { message: 'Falta al menos una obra.' }),
  }),
})

const placeWorkSchema = z.strictObject({ room: roomSchema, grid: gridSchema, workId: id })
const placeSeriesSchema = z.strictObject({ room: roomSchema, grid: gridSchema, seriesId: id })

const updateSeriesWorksSchema = z.strictObject({
  seriesId: id,
  // vacía se acepta acá: el hook decide (una serie publicada no puede quedar vacía, AC-flow-13)
  works: seriesWorks,
  room: roomSchema.optional(),
})

const archiveWorkSchema = z.strictObject({
  workId: id,
  // decisión 10: elección obligatoria, sin valor por defecto
  showInStorage: z.boolean(),
  room: roomSchema.optional(),
})

const restoreWorkSchema = z.strictObject({
  workId: id,
  place: z.strictObject({ room: roomSchema, grid: gridSchema }).nullable(),
})

const searchWorksSchema = z.strictObject({
  q: text(100),
  exclude: z.array(id).max(LIMIT_BOUNDS.maxItemsPerShelf.max).optional(),
  limit: int(1).max(20).optional(),
})

const listUnplacedSchema = z.strictObject({ areaId: id })
const loadPlacementTargetSchema = z.strictObject({ workId: id })
const loadRoomEditStateSchema = z.strictObject({ areaId: id })

export type GridInput = z.infer<typeof gridSchema>
export type RoomInput = z.infer<typeof roomSchema>
export type NewWorkInput = z.infer<typeof newWorkSchema>
export type NewSeriesWorkInput = z.infer<typeof newSeriesWorkSchema>
export type SeriesWorkInput = z.infer<typeof seriesWorkSchema>
export type CreateWorkAtInput = z.infer<typeof createWorkAtSchema>
export type CreateSeriesAtInput = z.infer<typeof createSeriesAtSchema>
export type PlaceWorkInput = z.infer<typeof placeWorkSchema>
export type PlaceSeriesInput = z.infer<typeof placeSeriesSchema>
export type UpdateSeriesWorksInput = z.infer<typeof updateSeriesWorksSchema>
export type ArchiveWorkInput = z.infer<typeof archiveWorkSchema>
export type RestoreWorkInput = z.infer<typeof restoreWorkSchema>
export type SearchWorksInput = z.infer<typeof searchWorksSchema>
export type ListUnplacedInput = z.infer<typeof listUnplacedSchema>
export type LoadPlacementTargetInput = z.infer<typeof loadPlacementTargetSchema>
export type LoadRoomEditStateInput = z.infer<typeof loadRoomEditStateSchema>

const INVALID = 'Los datos del formulario no son válidos.'

/** AC-flow-02: valida la forma; si no, `ActionError('INVALID_INPUT')` con `details.issues`. */
function parseWith<T>(schema: z.ZodType<T>, raw: unknown): T {
  const parsed = schema.safeParse(raw)
  if (parsed.success) return parsed.data
  const issues = parsed.error.issues.map((i) => ({
    path: i.path.map(String).join('.'),
    message: i.message,
  }))
  const first = issues[0]
  throw new ActionError(
    'INVALID_INPUT',
    first ? `${INVALID} (${first.path || 'entrada'}: ${first.message})` : INVALID,
    { issues },
  )
}

export const parseCreateWorkAtInput = (raw: unknown) => parseWith(createWorkAtSchema, raw)
export const parseCreateSeriesAtInput = (raw: unknown) => parseWith(createSeriesAtSchema, raw)
export const parsePlaceWorkInput = (raw: unknown) => parseWith(placeWorkSchema, raw)
export const parsePlaceSeriesInput = (raw: unknown) => parseWith(placeSeriesSchema, raw)
export const parseUpdateSeriesWorksInput = (raw: unknown) => parseWith(updateSeriesWorksSchema, raw)
export const parseArchiveWorkInput = (raw: unknown) => parseWith(archiveWorkSchema, raw)
export const parseRestoreWorkInput = (raw: unknown) => parseWith(restoreWorkSchema, raw)
export const parseSearchWorksInput = (raw: unknown) => parseWith(searchWorksSchema, raw)
export const parseListUnplacedInput = (raw: unknown) => parseWith(listUnplacedSchema, raw)
export const parseLoadPlacementTargetInput = (raw: unknown) =>
  parseWith(loadPlacementTargetSchema, raw)
export const parseLoadRoomEditStateInput = (raw: unknown) => parseWith(loadRoomEditStateSchema, raw)
