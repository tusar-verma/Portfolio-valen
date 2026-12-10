/**
 * Lo que necesita la barra de la página de la obra en modo edición (spec `content-flows.md`,
 * "Entradas desde fuera de la sala"; AC-flow-35): id, estado, si ya tiene estante propio (R-04) y
 * el slug de su área (`Archivar…`, F-07).
 *
 * Sin caché y con el usuario de la editora (ve borradores y archivadas, R-16). Quien la llama ya
 * validó la sesión (`getEditor`).
 */

import type { Payload } from 'payload'

import { relId } from '@/hooks/relId'
import type { WorkStatus } from '@/lib/place-path'
import type { User } from '@/payload-types'

export interface WorkEditEntry {
  id: number
  status: WorkStatus
  hasShelf: boolean
  /** Slug del área de la obra (`Archivar…` lleva a su sala, F-07); `''` sin área. */
  areaSlug: string
}

/** La obra por slug, o `null` si no existe. */
export async function loadWorkEditEntry(
  payload: Payload,
  user: User,
  slug: string,
): Promise<WorkEditEntry | null> {
  const found = await payload.find({
    collection: 'works',
    where: { slug: { equals: slug } },
    limit: 1,
    depth: 0,
    select: { status: true, area: true },
    overrideAccess: false,
    user,
  })
  const work = found.docs[0]
  if (!work) return null
  const shelf = await payload.find({
    collection: 'shelves',
    where: { and: [{ kind: { equals: 'work' } }, { work: { equals: work.id } }] },
    limit: 1,
    depth: 0,
    select: { work: true },
    overrideAccess: false,
    user,
  })
  const areaId = relId(work.area)
  const area =
    areaId === null
      ? null
      : ((
          await payload.find({
            collection: 'areas',
            where: { id: { equals: areaId } },
            limit: 1,
            depth: 0,
            select: { slug: true },
            overrideAccess: false,
            user,
          })
        ).docs[0] ?? null)
  return {
    id: work.id,
    status: work.status,
    hasShelf: shelf.docs.length > 0,
    areaSlug: area?.slug ?? '',
  }
}
