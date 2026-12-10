/**
 * F-01 Crear obra en un lugar de la sala (`createWorkAt`; spec `content-flows.md`; R-01, R-03, A-13,
 * A-25). La obra y su estante en UNA transacción: si el estante falla, no queda la obra (R-01).
 */

import type { Payload } from 'payload'

import { tag } from '@/lib/cache-tags'

import { assertImages, assertRoomHasSpace, createShelf, createWork } from './helpers'
import { parseCreateWorkAtInput, type CreateWorkAtInput } from './input'
import { parseOrFail, runContentTx, type ContentResult, type EditorUser } from './room-tx'

export interface CreateWorkAtData {
  workId: number
  workSlug: string
  shelfId: number
}

/** Pasos del servidor de F-01 con la entrada ya validada. Nunca lanza. */
export function createWorkAtCore(args: {
  payload: Payload
  user: EditorUser
  input: CreateWorkAtInput
}): Promise<ContentResult<CreateWorkAtData>> {
  const { payload, user, input } = args
  const areaId = input.room.areaId
  return runContentTx({
    payload,
    user,
    action: 'createWorkAt',
    room: input.room,
    log: { images: input.work.images.length },
    body: async (tx) => {
      await assertRoomHasSpace(payload, tx.req, areaId, tx.limits)
      await assertImages(payload, tx.req, input.work.images)
      // R-03: la obra nueva toma el área de la sala
      const work = await createWork(payload, tx, input.work, areaId)
      // R-01 / A-13: su estante en la misma transacción
      const shelf = await createShelf(payload, tx, {
        area: areaId,
        kind: 'work',
        work: work.id,
        grid: input.grid,
      })
      return {
        data: { workId: work.id, workSlug: work.slug, shelfId: shelf.id },
        tags: [tag.area(areaId), tag.work(work.id), 'works'],
        log: { work: work.id, shelf: shelf.id },
      }
    },
  })
}

/** Parseo estricto (INVALID_INPUT) + núcleo. Lo llama la acción después de `requireEditor`. */
export async function runCreateWorkAt(args: {
  payload: Payload
  user: EditorUser
  raw: unknown
}): Promise<ContentResult<CreateWorkAtData>> {
  const parsed = parseOrFail('createWorkAt', args.raw, parseCreateWorkAtInput)
  if (!parsed.ok) return parsed
  return createWorkAtCore({ payload: args.payload, user: args.user, input: parsed.input })
}
