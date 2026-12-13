/**
 * Museo 3D provisorio (P5.T3, spec `museum-graph.md` → "Museo provisorio"): si `hall.museum` está
 * vacío, lo arma `seedMuseum` con una puerta por área activa y la del depósito (si está
 * habilitado). Va al final del seed, cuando ya existen todas las áreas. No pisa un museo que ya
 * existe (lo puede haber editado el artista).
 */
import type { Payload } from 'payload'

import { seedMuseum } from '../../src/domain/museum/seed'
import type { AreaStatus } from '../../src/domain/types'
import { newReport, writeOpts, type Report } from './seed-lib'

export async function seedMuseumGraph(
  payload: Payload,
  report: Report = newReport(),
): Promise<Report> {
  const hall = await payload.findGlobal({ slug: 'hall', depth: 0, overrideAccess: true })
  if (hall.museum) {
    report.skipped.push('global:hall.museum')
    return report
  }
  const [areas, storage] = await Promise.all([
    payload.find({
      collection: 'areas',
      depth: 0,
      pagination: false,
      sort: 'createdAt',
      select: { name: true, status: true },
      overrideAccess: true,
    }),
    payload.findGlobal({ slug: 'storage', depth: 0, overrideAccess: true }),
  ])
  const museum = seedMuseum({
    areas: areas.docs.map((a) => ({
      id: a.id,
      name: a.name,
      status: (a.status ?? 'disabled') as AreaStatus,
    })),
    storage: { enabled: Boolean(storage.enabled) },
  })
  // Pasa por la validación del campo (AC-mg-17): un seed roto falla acá y no en el visor.
  await payload.updateGlobal({ slug: 'hall', data: { museum }, ...writeOpts() } as never)
  report.created.push('global:hall.museum')
  return report
}
