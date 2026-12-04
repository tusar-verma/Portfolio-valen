/** Hook `beforeChange` de `shelves`: arma los datos y llama a `domain/shelves` (R-02..R-06, A-31). */

import type { CollectionBeforeChangeHook, Where } from 'payload'

import { validateShelf } from '@/domain/shelves'
import type { GridRect, ShelfKind, ShelfRef, WorkRef } from '@/domain/types'
import { relId } from '../relId'
import { withDomainErrors } from '../toPayloadError'

type Doc = Record<string, unknown>

const num = (v: unknown, fallback: number) => (typeof v === 'number' ? v : fallback)

function toGrid(g: unknown): GridRect {
  const grid = (g ?? {}) as Partial<GridRect>
  return { x: num(grid.x, 0), y: num(grid.y, 0), w: num(grid.w, 6), h: num(grid.h, 4) }
}

function toShelfRef(doc: Doc, id?: number): ShelfRef {
  return {
    id,
    area: relId(doc.area) as number,
    kind: doc.kind as ShelfKind,
    work: relId(doc.work),
    series: relId(doc.series),
    grid: toGrid(doc.grid),
  }
}

/** Solo estos campos pasan por el dominio; un cambio de etiqueta o de ajustes visuales no. */
const same = (a: ShelfRef, b: ShelfRef) =>
  a.area === b.area &&
  a.kind === b.kind &&
  a.work === b.work &&
  a.series === b.series &&
  a.grid.x === b.grid.x &&
  a.grid.y === b.grid.y &&
  a.grid.w === b.grid.w &&
  a.grid.h === b.grid.h

/**
 * R-02..R-06, A-31: valida el estante contra el dominio antes de guardar.
 * `context.layoutValidated` (saveAreaLayout, Fase 3) saltea solo el chequeo de superposición.
 */
export const validateShelfHook: CollectionBeforeChangeHook = async ({
  data,
  originalDoc,
  req,
  context,
}) => {
  const merged = { ...(originalDoc as Doc | undefined), ...data } as Doc
  const selfId = originalDoc ? (originalDoc as { id: number }).id : undefined
  const shelf = toShelfRef(merged, selfId)
  if (originalDoc && same(shelf, toShelfRef(originalDoc as Doc, selfId))) return data

  await withDomainErrors(async () => {
    const orFilters: Where[] = [{ area: { equals: shelf.area } }]
    if (shelf.work != null) orFilters.push({ work: { equals: shelf.work } })
    // Con área faltante, el dominio igual rechaza más abajo; la base exige `area`.
    const existingDocs =
      shelf.area == null
        ? []
        : (
            await req.payload.find({
              collection: 'shelves',
              where: { or: orFilters },
              depth: 0,
              pagination: false,
              select: { area: true, kind: true, work: true, series: true, grid: true },
              req,
              overrideAccess: true,
            })
          ).docs
    const existing = existingDocs.map((d) => toShelfRef(d as unknown as Doc, d.id))

    let work: WorkRef | null = null
    if (shelf.kind === 'work' && shelf.work != null) {
      const found = await req.payload.find({
        collection: 'works',
        where: { id: { equals: shelf.work } },
        limit: 1,
        depth: 0,
        select: { area: true, status: true },
        req,
        overrideAccess: true,
      })
      const w = found.docs[0]
      if (w) work = { id: w.id, area: relId(w.area) as number, status: w.status }
    }

    validateShelf({
      shelf,
      work,
      existing,
      checkOverlap: context.layoutValidated !== true,
    })
  })
  return data
}
