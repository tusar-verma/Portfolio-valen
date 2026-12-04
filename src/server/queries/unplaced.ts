/** Consulta R-11: obras publicadas sin estante propio ("sin ubicar"). */

import type { Payload, PayloadRequest } from 'payload'

import { unplacedWorks } from '@/domain/lifecycle'
import { relId } from '@/hooks/relId'

/** R-11: obras publicadas sin estante propio ("sin ubicar"). Devuelve sus ids. */
export async function findUnplacedWorks(payload: Payload, req?: PayloadRequest): Promise<number[]> {
  const works = await payload.find({
    collection: 'works',
    where: { status: { equals: 'published' } },
    depth: 0,
    pagination: false,
    select: { area: true, status: true },
    req,
    overrideAccess: true,
  })
  const shelves = await payload.find({
    collection: 'shelves',
    where: { kind: { equals: 'work' } },
    depth: 0,
    pagination: false,
    select: { work: true },
    req,
    overrideAccess: true,
  })
  return unplacedWorks({
    works: works.docs.map((w) => ({ id: w.id, area: relId(w.area) as number, status: w.status })),
    shelvedWorkIds: shelves.docs
      .map((s) => relId(s.work))
      .filter((id): id is number => id !== null),
  })
}
