/** Ayudas de los tests de integración de las acciones de contenido (`content-*.int.spec.ts`, P4.T3). */

import { sql } from '@payloadcms/db-postgres'
import type { Payload } from 'payload'

import type { EditorUser } from '@/server/content/room-tx'

import type { factory } from './factory'

type Factory = ReturnType<typeof factory>

/** La versión actual de una sala (A-44'). */
export async function versionOf(payload: Payload, areaId: number): Promise<number> {
  const area = await payload.findByID({ collection: 'areas', id: areaId, depth: 0 })
  return Number(area.layoutVersion ?? 0)
}

/** `room` de una acción con la versión actual de la sala. */
export async function roomOf(payload: Payload, areaId: number) {
  return { areaId, expectedVersion: await versionOf(payload, areaId) }
}

export async function count(payload: Payload, collection: 'works' | 'series' | 'shelves') {
  return (await payload.count({ collection, overrideAccess: true })).totalDocs
}

/** El estante propio de una obra, o `null`. */
export async function ownShelf(payload: Payload, workId: number) {
  const res = await payload.find({
    collection: 'shelves',
    where: { and: [{ kind: { equals: 'work' } }, { work: { equals: workId } }] },
    depth: 0,
    limit: 1,
    overrideAccess: true,
  })
  return res.docs[0] ?? null
}

/** Un `media` que no es imagen, por debajo de los hooks (la colección solo acepta imágenes). */
export async function nonImageMedia(payload: Payload, f: Factory): Promise<number> {
  const media = await f.media('not-an-image.png')
  await payload.db.drizzle.execute(
    sql`UPDATE media SET mime_type = 'application/pdf' WHERE id = ${media.id}`,
  )
  return media.id
}

/** El usuario como lo devuelve `payload.auth` (con su colección). */
export const asEditor = (user: { collection: 'users' }) => user as EditorUser
