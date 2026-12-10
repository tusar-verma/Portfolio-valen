/**
 * F-07 Archivar obra (`archiveWork`; spec `content-flows.md`; R-12, decisiones 10 y 11).
 *
 * `status: 'archived'` + `showInStorage` elegido. El hook `syncWorkShelf` borra el estante propio
 * (con `req`) y el de `shelves` sube la versión de su sala. La membresía en series no cambia: las
 * series la ocultan (`visibleWorksOfSeries`) y vuelve al restaurarla. Devuelve dónde estaba el
 * estante (`previousGrid`) para "Deshacer archivado" (decisión 11).
 */

import type { Payload } from 'payload'

import { tag } from '@/lib/cache-tags'

import { requireWork } from './helpers'
import { parseArchiveWorkInput, type ArchiveWorkInput, type GridInput } from './input'
import { parseOrFail, runContentTx, type ContentResult, type EditorUser } from './room-tx'

export interface ArchiveWorkData {
  removedShelfId: number | null
  previousGrid: GridInput | null
}

/** F-07 con la entrada ya validada. Nunca lanza. */
export function archiveWorkCore(args: {
  payload: Payload
  user: EditorUser
  input: ArchiveWorkInput
}): Promise<ContentResult<ArchiveWorkData>> {
  const { payload, user, input } = args
  return runContentTx({
    payload,
    user,
    action: 'archiveWork',
    room: input.room ?? null,
    log: { work: input.workId, storage: input.showInStorage },
    body: async (tx) => {
      const work = await requireWork(payload, tx.req, input.workId)
      const wasArchived = work.status === 'archived'
      const own = wasArchived
        ? null
        : ((
            await payload.find({
              collection: 'shelves',
              where: { and: [{ kind: { equals: 'work' } }, { work: { equals: work.id } }] },
              limit: 1,
              depth: 0,
              select: { grid: true },
              req: tx.req,
              overrideAccess: true,
            })
          ).docs[0] ?? null)

      // R-12: el hook borra el estante propio en esta misma transacción
      await payload.update({
        collection: 'works',
        id: work.id,
        data: { status: 'archived', showInStorage: input.showInStorage },
        depth: 0,
        ...tx.write,
      })

      const g = own?.grid
      return {
        data: {
          removedShelfId: own?.id ?? null,
          previousGrid: g ? { x: g.x, y: g.y, w: g.w, h: g.h } : null,
        },
        tags: [
          tag.work(work.id),
          'works',
          'storage',
          ...(work.area !== null ? [tag.area(work.area)] : []),
        ],
        log: { shelf: own?.id ?? null, already: wasArchived || null },
      }
    },
  })
}

export async function runArchiveWork(args: {
  payload: Payload
  user: EditorUser
  raw: unknown
}): Promise<ContentResult<ArchiveWorkData>> {
  const parsed = parseOrFail('archiveWork', args.raw, parseArchiveWorkInput)
  if (!parsed.ok) return parsed
  return archiveWorkCore({ payload: args.payload, user: args.user, input: parsed.input })
}
