/**
 * Entrada de `saveEntranceScene` (spec `entrance-editor.md`, paso 2; AC-ee-07): zod estricto, números
 * finitos (zod 4 rechaza `Infinity`/`NaN`) y los topes de ES-01. Lo que no pasa → `INVALID_INPUT`
 * antes de tocar la base. Lo que depende de la base (ES-02…07) lo valida el core.
 */

import { z } from 'zod'

import { SCENE_ASPECTS, SCENE_LIMITS, type EntranceDoc } from '@/domain/scene'
import { ActionError } from '@/server/errors'

const objectSchema = z.strictObject({
  visual: z.number().int().min(1),
  x: z.number(),
  y: z.number(),
  width: z.number().min(SCENE_LIMITS.minWidth).max(SCENE_LIMITS.maxWidth),
  z: z.number(),
  link: z.string().max(2048).nullable(),
})

const layerSchema = z.strictObject({
  depth: z.number(),
  objects: z.array(objectSchema).max(SCENE_LIMITS.objects),
})

const spotSchema = z.strictObject({
  x: z.number().min(0).max(100),
  y: z.number().min(0).max(100),
  side: z.enum(['left', 'right', 'bottom']),
})

const docSchema = z.strictObject({
  scene: z.strictObject({
    aspect: z.enum(SCENE_ASPECTS),
    bleed: z.number().min(0).max(SCENE_LIMITS.maxBleed),
    layers: z.array(layerSchema).max(SCENE_LIMITS.layers),
  }),
  mascotSpots: z.array(spotSchema).max(SCENE_LIMITS.spots),
  mascotEnabled: z.boolean(),
})

const inputSchema = docSchema.extend({ expectedVersion: z.number().int().min(0) })

/** La escena bien formada (el borrador local del editor), o `null`. */
export function parseEntranceDoc(raw: unknown): EntranceDoc | null {
  const parsed = docSchema.safeParse(raw)
  return parsed.success ? parsed.data : null
}

export interface SaveEntranceSceneInput extends EntranceDoc {
  expectedVersion: number
}

export function parseEntranceInput(raw: unknown): SaveEntranceSceneInput {
  const parsed = inputSchema.safeParse(raw)
  if (!parsed.success) {
    throw new ActionError(
      'INVALID_INPUT',
      'El pedido para guardar la entrada no tiene el formato esperado.',
      { issues: parsed.error.issues.slice(0, 5).map((i) => i.path.join('.')) },
    )
  }
  const total = parsed.data.scene.layers.reduce((n, l) => n + l.objects.length, 0)
  if (total > SCENE_LIMITS.objects) {
    throw new ActionError(
      'INVALID_INPUT',
      `La escena tiene ${total} objetos; el máximo es ${SCENE_LIMITS.objects}.`,
    )
  }
  return parsed.data
}
