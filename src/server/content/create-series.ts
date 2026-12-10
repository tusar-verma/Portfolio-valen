/**
 * F-02 Crear serie en un lugar de la sala (`createSeriesAt`; spec `content-flows.md`; R-01, R-05,
 * R-07, R-08, R-09). Obras nuevas + serie + estante de serie en UNA transacción.
 */

import type { Payload } from 'payload'

import { tag } from '@/lib/cache-tags'

import { assertRoomHasSpace, assertSeriesSize, createShelf } from './helpers'
import { parseCreateSeriesAtInput, type CreateSeriesAtInput } from './input'
import { parseOrFail, runContentTx, type ContentResult, type EditorUser } from './room-tx'
import { resolveSeriesWorks } from './series-shared'

export interface CreateSeriesAtData {
  seriesId: number
  seriesSlug: string
  shelfId: number
  createdWorkIds: number[]
}

/** Pasos del servidor de F-02 con la entrada ya validada. Nunca lanza. */
export function createSeriesAtCore(args: {
  payload: Payload
  user: EditorUser
  input: CreateSeriesAtInput
}): Promise<ContentResult<CreateSeriesAtData>> {
  const { payload, user, input } = args
  const areaId = input.room.areaId
  return runContentTx({
    payload,
    user,
    action: 'createSeriesAt',
    room: input.room,
    log: { works: input.series.works.length },
    body: async (tx) => {
      await assertRoomHasSpace(payload, tx.req, areaId, tx.limits)
      assertSeriesSize(input.series.works.length, tx.limits)
      const works = await resolveSeriesWorks(payload, tx, input.series.works)
      // R-07: el orden de la lista es el de la serie; publicar exige ≥ 1 obra (hook)
      const series = await payload.create({
        collection: 'series',
        data: {
          title: input.series.title,
          ...(input.series.shortDescription
            ? { shortDescription: input.series.shortDescription }
            : {}),
          status: 'published',
          works: works.ids,
        },
        depth: 0,
        ...tx.write,
      })
      // R-01 / R-05: su estante en esta sala, en la misma transacción
      const shelf = await createShelf(payload, tx, {
        area: areaId,
        kind: 'series',
        series: series.id,
        grid: input.grid,
      })
      return {
        data: {
          seriesId: series.id,
          seriesSlug: series.slug ?? '',
          shelfId: shelf.id,
          createdWorkIds: works.createdWorkIds,
        },
        tags: [
          tag.area(areaId),
          tag.series(series.id),
          'series-list',
          'works',
          ...works.createdWorkIds.map((id) => tag.work(id)),
          ...works.createdAreas.map((id) => tag.area(id)),
        ],
        log: { series: series.id, shelf: shelf.id, created: works.createdWorkIds.length },
      }
    },
  })
}

/** Parseo estricto (INVALID_INPUT) + núcleo. */
export async function runCreateSeriesAt(args: {
  payload: Payload
  user: EditorUser
  raw: unknown
}): Promise<ContentResult<CreateSeriesAtData>> {
  const parsed = parseOrFail('createSeriesAt', args.raw, parseCreateSeriesAtInput)
  if (!parsed.ok) return parsed
  return createSeriesAtCore({ payload: args.payload, user: args.user, input: parsed.input })
}
