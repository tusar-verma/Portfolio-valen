/** Helper de e2e: dos áreas (una activa, una archivada) para probar el listado del admin (R-14). */

import { getPayload } from 'payload'
import config from '../../src/payload.config.js'

export const e2eAreas = { active: 'E2E Sala activa', archived: 'E2E Sala archivada' }

export async function seedAreas(): Promise<void> {
  const payload = await getPayload({ config })
  await cleanupAreas()
  await payload.create({ collection: 'areas', data: { name: e2eAreas.active, status: 'active' } })
  await payload.create({
    collection: 'areas',
    data: { name: e2eAreas.archived, status: 'archived' },
  })
}

export async function cleanupAreas(): Promise<void> {
  const payload = await getPayload({ config })
  await payload.delete({
    collection: 'areas',
    where: { name: { in: Object.values(e2eAreas) } },
  })
}
