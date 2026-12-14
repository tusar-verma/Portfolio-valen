/**
 * Entrada de `saveAreaLayout` (spec `layout-save.md`, "Contrato"; AC-save-03).
 *
 * Validación de FORMA con zod, antes de tocar la base: tipos, enteros, rangos, `freeGrid` con la
 * cartela libre, ids sin repetir y los límites de `site.limits` (`lib/limits`). El esquema es
 * **estricto**: una clave de más (`kind`, `work`, `area`, `text.mode`…) es `INVALID_INPUT`. Así el
 * modo edición solo puede cambiar la ubicación y el ajuste visual, nunca el contenido de un estante.
 *
 * Lo que depende de la base (pertenencia al área, choques, tipos de estante) lo valida
 * `saveAreaLayoutCore` con el dominio.
 */

import { z } from 'zod'

import { textRect } from '@/domain/grid'
import { OFFSET_LIMIT, SCALE_MAX, SCALE_MIN } from '@/domain/work-size'
import type { EditorLimits } from '@/lib/limits'
import { ActionError } from '@/server/errors'
import type { EditShelf } from '@/server/queries/project-shelf'

const int = (min: number) => z.number().int().min(min)
const positiveId = int(1)

const gridSchema = z.strictObject({ x: int(0), y: int(0), w: int(1), h: int(1) })

const textSchema = z
  .strictObject({
    anchor: z.enum(['left', 'right', 'below', 'free']),
    span: int(1).nullable(),
    freeGrid: gridSchema.nullable(),
  })
  // la cartela libre necesita su caja
  .refine((t) => t.anchor !== 'free' || t.freeGrid !== null, {
    message: 'La cartela libre necesita su caja (freeGrid).',
    path: ['freeGrid'],
  })

// A-11 / D-18: escala = tamaño propio de la obra; el corrimiento en % de su caja. `OFFSET_LIMIT` es
// la red de seguridad del editor (el límite real es el área de las obras, AC-edit-39).
const itemSchema = z.strictObject({
  work: positiveId,
  scale: z.number().min(SCALE_MIN).max(SCALE_MAX),
  offsetX: z.number().min(-OFFSET_LIMIT).max(OFFSET_LIMIT),
  offsetY: z.number().min(-OFFSET_LIMIT).max(OFFSET_LIMIT),
})

const shelfSchema = z
  .strictObject({
    // Fase 3: obligatorio (crear estantes llega en la Fase 4)
    id: positiveId,
    grid: gridSchema,
    text: textSchema,
    items: z.array(itemSchema),
    maxVisible: int(1).nullable(),
    shelfType: positiveId.nullable(),
  })
  .refine((s) => new Set(s.items.map((i) => i.work)).size === s.items.length, {
    message: 'Una obra aparece dos veces en el mismo estante.',
    path: ['items'],
  })

/** Escondites del bichito de la sala (F-14, P5.T7; mascot.md): en % de la escena, hasta 12. */
export const MAX_AREA_SPOTS = 12
const percent = z.number().min(0).max(100)
const spotSchema = z.strictObject({
  x: percent,
  y: percent,
  side: z.enum(['left', 'right', 'bottom']),
})

const inputSchema = z.strictObject({
  areaId: positiveId,
  expectedVersion: int(0),
  shelves: z.array(shelfSchema),
  // opcional: sin la clave, los escondites guardados no se tocan
  mascotSpots: z.array(spotSchema).max(MAX_AREA_SPOTS).optional(),
})

export type AreaSpotInput = z.infer<typeof spotSchema>

export type LayoutShelfInput = z.infer<typeof shelfSchema>
export type SaveAreaLayoutInput = z.infer<typeof inputSchema>

const INVALID = 'No se pudo guardar: los datos de la sala no son válidos.'
const WHERE_LIMITS = 'Se cambia en Ajustes › Sitio › Límites del editor y las salas.'

/** Ids que aparecen más de una vez, en orden de aparición. */
function repeated(values: number[]): number[] {
  const seen = new Set<number>()
  const out = new Set<number>()
  for (const v of values) (seen.has(v) ? out : seen).add(v)
  return [...out]
}

/**
 * AC-save-03: valida y devuelve la entrada tipada. Lanza `ActionError('INVALID_INPUT')` con
 * `details.issues` (camino + motivo), `details.shelfIds` (ids repetidos) o `details.limit`
 * (`{ name, value }` del límite que se pasó).
 */
export function parseLayoutInput(raw: unknown, limits: EditorLimits): SaveAreaLayoutInput {
  const parsed = inputSchema.safeParse(raw)
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => ({
      path: i.path.map(String).join('.'),
      message: i.message,
    }))
    const first = issues[0]
    throw new ActionError('INVALID_INPUT', first ? `${INVALID} (${first.path})` : INVALID, {
      issues,
    })
  }
  const input = parsed.data

  const dupes = repeated(input.shelves.map((s) => s.id))
  if (dupes.length > 0) {
    throw new ActionError('INVALID_INPUT', `${INVALID} Hay estantes repetidos.`, {
      shelfIds: dupes,
    })
  }

  // Límites configurables (decisión tomada 1)
  if (input.shelves.length > limits.maxShelvesPerArea) {
    throw new ActionError(
      'INVALID_INPUT',
      `La sala tiene ${input.shelves.length} estantes y el máximo por guardado es ${limits.maxShelvesPerArea}. ${WHERE_LIMITS}`,
      { limit: { name: 'maxShelvesPerArea', value: limits.maxShelvesPerArea } },
    )
  }
  const crowded = input.shelves.find((s) => s.items.length > limits.maxItemsPerShelf)
  if (crowded) {
    throw new ActionError(
      'INVALID_INPUT',
      `Un estante tiene ${crowded.items.length} obras ajustadas y el máximo es ${limits.maxItemsPerShelf}. ${WHERE_LIMITS}`,
      {
        limit: { name: 'maxItemsPerShelf', value: limits.maxItemsPerShelf },
        shelfId: crowded.id,
      },
    )
  }
  return input
}

/**
 * Del layout del editor (`EditShelf[]`) a la entrada de `saveAreaLayout`: solo lo que se puede
 * cambiar (sin `kind`, obra, serie ni texto de la cartela). Pura: la usan el cliente al guardar y los
 * tests.
 * - La caja libre viaja solo con la cartela en `free`, y completa: lo que falte sale de `textRect`
 *   (lo mismo que se dibuja).
 * - `maxVisible` solo en estantes de serie.
 */
export function toLayoutInput(
  areaId: number,
  expectedVersion: number,
  shelves: EditShelf[],
  mascotSpots?: AreaSpotInput[],
): SaveAreaLayoutInput {
  return {
    areaId,
    expectedVersion,
    ...(mascotSpots ? { mascotSpots: mascotSpots.map(({ x, y, side }) => ({ x, y, side })) } : {}),
    shelves: shelves.map((s) => ({
      id: s.id,
      grid: { x: s.grid.x, y: s.grid.y, w: s.grid.w, h: s.grid.h },
      text: {
        anchor: s.text.anchor,
        span: s.text.span ?? null,
        freeGrid:
          s.text.anchor === 'free' ? textRect(s.grid, 'free', s.text.span, s.text.freeGrid) : null,
      },
      items: s.items.map((i) => ({
        work: i.work,
        scale: i.scale,
        offsetX: i.offsetX,
        offsetY: i.offsetY,
      })),
      maxVisible: s.kind === 'series' ? (s.maxVisible ?? null) : null,
      shelfType: s.shelfType ?? null,
    })),
  }
}
