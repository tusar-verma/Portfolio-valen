/**
 * Entrada de `saveMuseumGraph` (spec `plan-editor.md`, paso 2; AC-pe-09): forma estricta, números
 * finitos y topes del museo. Lo que no pasa → `INVALID_INPUT` antes de tocar la base.
 *
 * `parseMuseumShape` (la del campo `hall.museum`) ignora las claves de más. Acá se exige que el
 * grafo sea **exactamente** lo que esa forma describe: se compara lo que llegó con lo que la forma
 * deja pasar, después de un viaje por JSON (que además convierte `Infinity`/`NaN` en `null`).
 */

import { z } from 'zod'

import { LIMITS } from '@/domain/museum/constants'
import type { MuseumGraph } from '@/domain/museum/types'
import { ActionError } from '@/server/errors'

import { museumShape, parseMuseumShape } from './shape'

export interface SaveMuseumGraphInput {
  expectedVersion: number
  graph: MuseumGraph
}

const envelope = z.object({ expectedVersion: z.number().int().min(0), graph: z.unknown() }).strict()

const invalid = (message: string, details: Record<string, unknown> = {}) =>
  new ActionError('INVALID_INPUT', message, details)

/** Igualdad profunda de valores JSON, sin importar el orden de las claves (jsonb las reordena). */
export function sameJson(a: unknown, b: unknown): boolean {
  if (a === b) return true
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false
  if (Array.isArray(a) !== Array.isArray(b)) return false
  const ka = Object.keys(a).filter((k) => (a as Record<string, unknown>)[k] !== undefined)
  const kb = Object.keys(b).filter((k) => (b as Record<string, unknown>)[k] !== undefined)
  if (ka.length !== kb.length) return false
  return ka.every((k) =>
    sameJson((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k]),
  )
}

export function parseMuseumInput(raw: unknown): SaveMuseumGraphInput {
  const env = envelope.safeParse(raw)
  if (!env.success) throw invalid('El pedido para guardar el museo no tiene el formato esperado.')
  const shape = parseMuseumShape(env.data.graph)
  if (!shape.ok) throw invalid(shape.message)

  // claves de más o números no finitos (en cualquier nivel)
  let roundTrip: unknown
  try {
    roundTrip = JSON.parse(JSON.stringify(env.data.graph))
  } catch {
    throw invalid('El museo no se puede guardar: tiene valores que no son datos.')
  }
  const stripped = museumShape.safeParse(roundTrip)
  if (!stripped.success || !sameJson(stripped.data, env.data.graph)) {
    throw invalid('El museo tiene datos de más o números inválidos.')
  }

  const g = shape.graph
  const counts = {
    nodes: [g.nodes.length, LIMITS.nodes, 'cruces'],
    edges: [g.edges.length, LIMITS.edges, 'tramos'],
    fixtures: [g.fixtures.length, LIMITS.fixtures, 'puertas y decoraciones'],
    mascotSpots: [g.mascotSpots.length, LIMITS.mascotSpots, 'escondites'],
    floors: [g.floors.length, LIMITS.floors, 'pisos'],
  } as const
  for (const [key, [n, max, label]] of Object.entries(counts)) {
    if (n > max) throw invalid(`Demasiados ${label}: hasta ${max}.`, { [key]: n, max })
  }
  return { expectedVersion: env.data.expectedVersion, graph: g }
}
