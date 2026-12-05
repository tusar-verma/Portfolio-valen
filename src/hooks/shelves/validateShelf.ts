/** Hook `beforeChange` de `shelves`: arma los datos y llama a `domain/shelves` (R-02..R-06, A-31). */

import type { CollectionBeforeChangeHook, PayloadRequest, Where } from 'payload'

import type { TextSpec } from '@/domain/grid'
import { validateShelf } from '@/domain/shelves'
import type { GridRect, ShelfKind, ShelfRef, WorkRef } from '@/domain/types'
import { isRichTextEmpty } from '@/server/queries/shared'
import { relId } from '../relId'
import { withDomainErrors } from '../toPayloadError'

type Doc = Record<string, unknown>

const num = (v: unknown, fallback: number) => (typeof v === 'number' ? v : fallback)

function toGrid(g: unknown): GridRect {
  const grid = (g ?? {}) as Partial<GridRect>
  return { x: num(grid.x, 0), y: num(grid.y, 0), w: num(grid.w, 6), h: num(grid.h, 4) }
}

/**
 * A-31 / AC-dom-09: la cartela solo ocupa lugar si se dibuja. Misma regla que la consulta pública
 * (`toText` en server/queries/area.ts): modo `auto` → hace falta la descripción corta de la obra o
 * la serie; modo `custom` → un richText con contenido. Sin cartela → `null`.
 */
export function toTextSpec(
  textGroup: unknown,
  autoText: string | null | undefined,
): TextSpec | null {
  const t = (textGroup ?? {}) as {
    mode?: string
    custom?: unknown
    anchor?: TextSpec['anchor']
    span?: number | null
    freeGrid?: TextSpec['freeGrid']
  }
  const drawn = t.mode === 'custom' ? !isRichTextEmpty(t.custom) : Boolean(autoText)
  return drawn ? { anchor: t.anchor, span: t.span, freeGrid: t.freeGrid } : null
}

/** Descripción corta de la obra o serie que alimenta el texto automático (puede venir poblada). */
const autoTextOf = (doc: Doc): string | null => {
  const rel = (doc.kind === 'work' ? doc.work : doc.series) as { shortDescription?: string } | null
  return typeof rel === 'object' && rel !== null ? (rel.shortDescription ?? null) : null
}

function toShelfRef(doc: Doc, id?: number, autoText?: string | null): ShelfRef {
  return {
    id,
    area: relId(doc.area) as number,
    kind: doc.kind as ShelfKind,
    work: relId(doc.work),
    series: relId(doc.series),
    grid: toGrid(doc.grid),
    text: toTextSpec(doc.text, autoText ?? autoTextOf(doc)),
    label: typeof doc.label === 'string' && doc.label ? doc.label : undefined,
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
  a.grid.h === b.grid.h &&
  // AC-dom-09: la cartela cuenta para el solape, así que un cambio de texto también se valida
  JSON.stringify(a.text ?? null) === JSON.stringify(b.text ?? null)

/** Descripción corta de la obra/serie del estante que se guarda (para saber si su cartela se dibuja). */
async function readAutoText(doc: Doc, req: PayloadRequest): Promise<string | null> {
  const isWork = doc.kind === 'work'
  const id = relId(isWork ? doc.work : doc.series)
  if (id === null) return null
  const found = await req.payload.find({
    collection: isWork ? 'works' : 'series',
    where: { id: { equals: id } },
    limit: 1,
    depth: 0,
    select: { shortDescription: true },
    req,
    overrideAccess: true,
  })
  return found.docs[0]?.shortDescription ?? null
}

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
  // El texto automático sale de la obra/serie del estante: se lee su descripción corta
  const ownAuto = await readAutoText(merged, req)
  const shelf = toShelfRef(merged, selfId, ownAuto)
  if (originalDoc && same(shelf, toShelfRef(originalDoc as Doc, selfId, ownAuto))) return data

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
              pagination: false,
              // depth 1 + populate: trae la descripción corta de cada obra/serie (texto automático)
              depth: 1,
              populate: { works: { shortDescription: true }, series: { shortDescription: true } },
              select: {
                label: true,
                area: true,
                kind: true,
                work: true,
                series: true,
                grid: true,
                text: true,
              },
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
