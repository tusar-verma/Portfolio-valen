/**
 * F-04 Cambiar las obras de una serie (`updateSeriesWorks`; spec `content-flows.md`; R-10, A-11,
 * D-14). Membresía y orden **de la serie** (decisión 9). El hook `reconcileSeriesShelves` re-guarda
 * todos los estantes de la serie (en todas las salas, con `req`): sus `items` se reconcilian (las
 * agregadas al final del orden de cada estante) y cada sala sube su `layoutVersion`.
 */

import type { Payload } from 'payload'

import { relId } from '@/hooks/relId'
import { tag } from '@/lib/cache-tags'
import { ActionError } from '@/server/errors'

import { assertSeriesSize } from './helpers'
import { parseUpdateSeriesWorksInput, type UpdateSeriesWorksInput } from './input'
import { parseOrFail, runContentTx, type ContentResult, type EditorUser } from './room-tx'
import { resolveSeriesWorks } from './series-shared'

export interface UpdateSeriesWorksData {
  /** Las obras de la serie, en su orden, después del cambio. */
  works: number[]
  createdWorkIds: number[]
}

/** Pasos del servidor de F-04 con la entrada ya validada. Nunca lanza. */
export function updateSeriesWorksCore(args: {
  payload: Payload
  user: EditorUser
  input: UpdateSeriesWorksInput
}): Promise<ContentResult<UpdateSeriesWorksData>> {
  const { payload, user, input } = args
  return runContentTx({
    payload,
    user,
    action: 'updateSeriesWorks',
    room: input.room ?? null,
    log: { series: input.seriesId, works: input.works.length },
    body: async (tx) => {
      const found = await payload.find({
        collection: 'series',
        where: { id: { equals: input.seriesId } },
        limit: 1,
        depth: 0,
        select: { works: true },
        req: tx.req,
        overrideAccess: true,
      })
      const series = found.docs[0]
      if (!series) {
        throw new ActionError('NOT_FOUND', 'La serie ya no existe.', { seriesId: input.seriesId })
      }
      const before = ((series.works ?? []) as unknown[]).flatMap((w) => relId(w) ?? [])
      assertSeriesSize(input.works.length, tx.limits)
      // decisión 8: una archivada que ya era de la serie se conserva (R-12); no se agrega una nueva
      const works = await resolveSeriesWorks(payload, tx, input.works, new Set(before))

      // las salas con un estante de la serie (las re-guarda el hook): etiquetas de caché
      const shelves = await payload.find({
        collection: 'shelves',
        where: { series: { equals: input.seriesId } },
        depth: 0,
        pagination: false,
        select: { area: true },
        req: tx.req,
        overrideAccess: true,
      })
      const rooms = [...new Set(shelves.docs.flatMap((s) => relId(s.area) ?? []))]

      // R-10: quitar no archiva ni borra; una serie publicada no queda vacía (hook)
      await payload.update({
        collection: 'series',
        id: input.seriesId,
        data: { works: works.ids },
        depth: 0,
        ...tx.write,
      })

      const added = works.ids.filter((id) => !before.includes(id))
      const removed = before.filter((id) => !works.ids.includes(id))
      return {
        data: { works: works.ids, createdWorkIds: works.createdWorkIds },
        tags: [
          tag.series(input.seriesId),
          'series-list',
          'works',
          ...[...added, ...removed].map((id) => tag.work(id)),
          ...rooms.map((id) => tag.area(id)),
          ...works.createdAreas.map((id) => tag.area(id)),
        ],
        log: { added: added.length, removed: removed.length, rooms: rooms.length },
      }
    },
  })
}

/** Parseo estricto (INVALID_INPUT) + núcleo. */
export async function runUpdateSeriesWorks(args: {
  payload: Payload
  user: EditorUser
  raw: unknown
}): Promise<ContentResult<UpdateSeriesWorksData>> {
  const parsed = parseOrFail('updateSeriesWorks', args.raw, parseUpdateSeriesWorksInput)
  if (!parsed.ok) return parsed
  return updateSeriesWorksCore({ payload: args.payload, user: args.user, input: parsed.input })
}
