/**
 * Forma de `hall.museum` antes de pasarlo al dominio (AC-mg-17). El JSON puede llegar de
 * cualquier lado (admin, Local API, `saveMuseumGraph`): sin esta capa, `validateMuseum` leería
 * propiedades de algo que no es un objeto. Solo mira tipos; las reglas (grilla, referencias, pisos,
 * topes…) son de MG-01 en el dominio.
 */

import { z } from 'zod'

import type { MuseumGraph } from '@/domain/museum/types'

const id = z.number().int().positive()
const side = z.enum(['N', 'E', 'S', 'W'])
const finishes = z.object({
  wall: id.optional(),
  floor: id.optional(),
  ceiling: id.optional(),
  runner: id.nullable().optional(),
})
const end = z.object({ node: z.string(), side })
const wallSpot = z.union([
  z.object({ edge: z.string(), along: z.number(), side: z.enum(['L', 'R']) }),
  z.object({ node: z.string(), side, shift: z.number().optional() }),
])
const floorSpot = z.union([
  z.object({ edge: z.string(), along: z.number(), offset: z.number() }),
  z.object({ node: z.string(), dx: z.number(), dz: z.number() }),
])
const door = z.object({
  id: z.string(),
  kind: z.literal('door'),
  target: z.union([z.object({ area: id }), z.object({ storage: z.literal(true) })]),
  visual: id.optional(),
  at: wallSpot,
  width: z.number().optional(),
})
const decor = z.object({
  id: z.string(),
  kind: z.literal('decor'),
  visual: id,
  mount: z.enum(['wall', 'floor', 'floorFlat', 'ceiling', 'ceilingFlat']),
  at: z.union([wallSpot, floorSpot]),
  width: z.number(),
  base: z.number().optional(),
  drop: z.number().optional(),
  rotation: z.number().optional(),
})

export const museumShape = z.object({
  schema: z.literal(1),
  floors: z.array(z.object({ level: z.number(), name: z.string() })),
  nodes: z.array(
    z.object({
      id: z.string(),
      x: z.number(),
      z: z.number(),
      level: z.number(),
      name: z.string().optional(),
      finishes: finishes.optional(),
    }),
  ),
  edges: z.array(
    z.object({
      id: z.string(),
      kind: z.enum(['hall', 'curve', 'stairs']),
      a: end,
      b: end,
      name: z.string().optional(),
      bend: z.number().optional(),
      finishes: finishes.optional(),
    }),
  ),
  finishes,
  fixtures: z.array(z.union([door, decor])),
  mascotSpots: z.array(
    z.object({
      id: z.string(),
      at: wallSpot,
      height: z.number(),
      side: z.enum(['left', 'right', 'bottom']),
    }),
  ),
  entry: z.object({ node: z.string(), facing: side }),
})

export type MuseumShapeResult = { ok: true; graph: MuseumGraph } | { ok: false; message: string }

/** El grafo tal como llegó, si tiene la forma esperada; si no, dónde falla (en español). */
export function parseMuseumShape(raw: unknown): MuseumShapeResult {
  const res = museumShape.safeParse(raw)
  if (res.success) return { ok: true, graph: raw as MuseumGraph }
  const first = res.error.issues[0]
  const where = first.path.length ? ` en "${first.path.join('.')}"` : ''
  return { ok: false, message: `El museo no tiene el formato esperado${where}.` }
}
