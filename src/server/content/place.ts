/**
 * F-03 Ubicar una obra en su sala (`placeWork`; R-03, R-04, R-09, R-16) y F-05 Ubicar una serie en
 * esta sala (`placeSeries`; R-05, R-06). Spec `content-flows.md`. El estante lo validan los hooks
 * (R-03 otra área, R-04 / R-06 segundo estante con `details.shelfId`, A-31 choques).
 */

import type { Payload } from 'payload'

import { tag } from '@/lib/cache-tags'
import { ActionError } from '@/server/errors'

import { assertRoomHasSpace, createShelf, requireWork } from './helpers'
import {
  parsePlaceSeriesInput,
  parsePlaceWorkInput,
  type PlaceSeriesInput,
  type PlaceWorkInput,
} from './input'
import { parseOrFail, runContentTx, type ContentResult, type EditorUser } from './room-tx'

export interface PlaceData {
  shelfId: number
}

/** F-03 con la entrada ya validada. Nunca lanza. */
export function placeWorkCore(args: {
  payload: Payload
  user: EditorUser
  input: PlaceWorkInput
}): Promise<ContentResult<PlaceData>> {
  const { payload, user, input } = args
  const areaId = input.room.areaId
  return runContentTx({
    payload,
    user,
    action: 'placeWork',
    room: input.room,
    log: { work: input.workId },
    body: async (tx) => {
      const work = await requireWork(payload, tx.req, input.workId)
      // R-16: una archivada no se ubica sin restaurarla (F-08)
      if (work.status === 'archived') {
        throw new ActionError(
          'INVALID_INPUT',
          `«${work.title}» está archivada: restaurala primero.`,
          { workId: work.id },
        )
      }
      await assertRoomHasSpace(payload, tx.req, areaId, tx.limits)
      // R-03 / R-04: los valida el hook del estante
      const shelf = await createShelf(payload, tx, {
        area: areaId,
        kind: 'work',
        work: work.id,
        grid: input.grid,
      })
      return {
        data: { shelfId: shelf.id },
        tags: [tag.area(areaId), tag.work(work.id)],
        log: { shelf: shelf.id },
      }
    },
  })
}

/** F-05 con la entrada ya validada. Nunca lanza. */
export function placeSeriesCore(args: {
  payload: Payload
  user: EditorUser
  input: PlaceSeriesInput
}): Promise<ContentResult<PlaceData>> {
  const { payload, user, input } = args
  const areaId = input.room.areaId
  return runContentTx({
    payload,
    user,
    action: 'placeSeries',
    room: input.room,
    log: { series: input.seriesId },
    body: async (tx) => {
      const found = await payload.find({
        collection: 'series',
        where: { id: { equals: input.seriesId } },
        limit: 1,
        depth: 0,
        select: { title: true, status: true },
        req: tx.req,
        overrideAccess: true,
      })
      const series = found.docs[0]
      if (!series) {
        throw new ActionError('NOT_FOUND', 'La serie ya no existe.', { seriesId: input.seriesId })
      }
      if (series.status === 'archived') {
        throw new ActionError(
          'INVALID_INPUT',
          `«${series.title}» está archivada: restaurala desde el admin primero.`,
          { seriesId: series.id },
        )
      }
      await assertRoomHasSpace(payload, tx.req, areaId, tx.limits)
      // R-05: cualquier sala; R-06: el hook rechaza un segundo estante en la misma sala
      const shelf = await createShelf(payload, tx, {
        area: areaId,
        kind: 'series',
        series: series.id,
        grid: input.grid,
      })
      return {
        data: { shelfId: shelf.id },
        tags: [tag.area(areaId), tag.series(series.id)],
        log: { shelf: shelf.id },
      }
    },
  })
}

export async function runPlaceWork(args: {
  payload: Payload
  user: EditorUser
  raw: unknown
}): Promise<ContentResult<PlaceData>> {
  const parsed = parseOrFail('placeWork', args.raw, parsePlaceWorkInput)
  if (!parsed.ok) return parsed
  return placeWorkCore({ payload: args.payload, user: args.user, input: parsed.input })
}

export async function runPlaceSeries(args: {
  payload: Payload
  user: EditorUser
  raw: unknown
}): Promise<ContentResult<PlaceData>> {
  const parsed = parseOrFail('placeSeries', args.raw, parsePlaceSeriesInput)
  if (!parsed.ok) return parsed
  return placeSeriesCore({ payload: args.payload, user: args.user, input: parsed.input })
}
