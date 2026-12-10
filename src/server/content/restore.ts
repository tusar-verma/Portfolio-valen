/**
 * F-08 Restaurar obra (`restoreWork`; spec `content-flows.md`; R-12, R-16, decisión 11).
 *
 * Publica la obra archivada y, si hay lugar, crea su estante en la misma transacción (como
 * `placeWork`). Vuelve sola a sus series (R-12) y sale del depósito (R-16). `showInStorage` queda
 * como estaba. Con `place: null` queda publicada sin estante ("Sin ubicar", R-11).
 */

import type { Payload } from 'payload'

import { tag } from '@/lib/cache-tags'
import { ActionError } from '@/server/errors'

import { assertRoomHasSpace, createShelf, requireWork } from './helpers'
import { parseRestoreWorkInput, type RestoreWorkInput } from './input'
import { parseOrFail, runContentTx, type ContentResult, type EditorUser } from './room-tx'

export interface RestoreWorkData {
  shelfId: number | null
}

/** F-08 con la entrada ya validada. Nunca lanza. */
export function restoreWorkCore(args: {
  payload: Payload
  user: EditorUser
  input: RestoreWorkInput
}): Promise<ContentResult<RestoreWorkData>> {
  const { payload, user, input } = args
  const place = input.place
  return runContentTx({
    payload,
    user,
    action: 'restoreWork',
    room: place?.room ?? null,
    log: { work: input.workId },
    body: async (tx) => {
      const work = await requireWork(payload, tx.req, input.workId)
      if (work.status !== 'archived') {
        throw new ActionError('INVALID_INPUT', `«${work.title}» no está archivada.`, {
          workId: work.id,
        })
      }
      if (place) await assertRoomHasSpace(payload, tx.req, place.room.areaId, tx.limits)
      // sin imágenes no se publica (WORK_PUBLISH_NO_IMAGES): no cambia nada
      await payload.update({
        collection: 'works',
        id: work.id,
        data: { status: 'published' },
        depth: 0,
        ...tx.write,
      })
      const shelf = place
        ? await createShelf(payload, tx, {
            area: place.room.areaId,
            kind: 'work',
            work: work.id,
            grid: place.grid,
          })
        : null
      return {
        data: { shelfId: shelf?.id ?? null },
        tags: [
          tag.work(work.id),
          'works',
          'storage',
          ...(work.area !== null ? [tag.area(work.area)] : []),
        ],
        log: { shelf: shelf?.id ?? null },
      }
    },
  })
}

export async function runRestoreWork(args: {
  payload: Payload
  user: EditorUser
  raw: unknown
}): Promise<ContentResult<RestoreWorkData>> {
  const parsed = parseOrFail('restoreWork', args.raw, parseRestoreWorkInput)
  if (!parsed.ok) return parsed
  return restoreWorkCore({ payload: args.payload, user: args.user, input: parsed.input })
}
