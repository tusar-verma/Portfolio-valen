/**
 * El museo 3D en `hall.museum` (spec `museum-graph.md`, P5.T3):
 *
 * - `validateMuseumField`: validación del campo. Forma (zod) y después `validateMuseum` con el
 *   contexto de la base. Corre venga de donde venga el cambio: admin, Local API o acción (AC-mg-17).
 * - `bumpHallVersionOnMuseum`: un cambio del museo sube `hall.layoutVersion` (A-44'), así el editor
 *   de plano ve también lo que se cambió desde el admin.
 * - `removeAreaDoors`: R-15, borrar un área quita su puerta del museo en la misma transacción
 *   (AC-mg-16).
 */

import type { CollectionBeforeDeleteHook, GlobalBeforeChangeHook, Validate } from 'payload'

import { issuesMessage, withoutAreaDoors } from '@/domain/museum/refs'
import type { MuseumGraph } from '@/domain/museum/types'
import { hasErrors, validateMuseum } from '@/domain/museum/validate'
import { loadMuseumContext } from '@/server/museum/context'
import { parseMuseumShape } from '@/server/museum/shape'

/** Con esto en `context` no se vuelve a validar (el que escribe ya lo hizo). */
export const MUSEUM_TRUSTED = 'museumTrusted'

const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null)

export const validateMuseumField: Validate = async (value, { req, previousValue }) => {
  // Vacío: todavía no hay museo (lo arma el seed o el editor).
  if (value === null || value === undefined) return true
  if (req.context?.[MUSEUM_TRUSTED]) return true
  // Sin cambios no se valida: otro guardado del global (el fondo, la escena) no queda bloqueado por
  // algo que cambió afuera del museo.
  if (previousValue !== undefined && same(value, previousValue)) return true
  const shape = parseMuseumShape(value)
  if (!shape.ok) return shape.message
  const issues = validateMuseum(shape.graph, await loadMuseumContext(req.payload, shape.graph, req))
  if (hasErrors(issues)) {
    console.warn(`[museum] invalid errors=${issues.filter((i) => i.level === 'error').length}`)
    return issuesMessage(issues)
  }
  return true
}

/** A-44': el museo cambió → `layoutVersion` + 1 (salvo que el que escribe ya la haya subido). */
export const bumpHallVersionOnMuseum: GlobalBeforeChangeHook = ({ data, originalDoc, req }) => {
  if (!('museum' in data) || same(data.museum, originalDoc?.museum)) return data
  if (req.context?.museumSave) return data
  return { ...data, layoutVersion: Number(originalDoc?.layoutVersion ?? 0) + 1 }
}

/** R-15 / AC-mg-16: el área que se borra deja de tener puerta en el museo. */
export const removeAreaDoors: CollectionBeforeDeleteHook = async ({ id, req }) => {
  const hall = await req.payload.findGlobal({
    slug: 'hall',
    depth: 0,
    select: { museum: true },
    overrideAccess: true,
    req,
  })
  const museum = hall.museum as MuseumGraph | null | undefined
  if (!museum || !Array.isArray(museum.fixtures)) return
  const next = withoutAreaDoors(museum, Number(id))
  if (next === museum) return
  // R-15
  await req.payload.updateGlobal({
    slug: 'hall',
    data: { museum: next as unknown as Record<string, unknown> },
    overrideAccess: true,
    // quitar una puerta no rompe nada; el resto del museo ya era válido
    context: { [MUSEUM_TRUSTED]: true },
    req,
  })
  console.log(`[museum] area-deleted area=${id} doors-removed`)
}
