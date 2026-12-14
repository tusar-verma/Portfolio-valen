/**
 * AC-pe-16 / R-18 (spec `plan-editor.md`): los usos de un objeto visual incluyen el museo 3D
 * (acabados y puertas del grafo), y un objeto usado ahí no se puede archivar ni borrar.
 */
import { getPayload, type Payload } from 'payload'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('next/cache', async (importOriginal) => ({
  ...(await importOriginal<typeof import('next/cache')>()),
  revalidateTag: vi.fn(),
  updateTag: vi.fn(),
}))

import { seedMuseum } from '@/domain/museum/seed'
import { MUSEUM_TRUSTED } from '@/hooks/museum/museum'
import config from '@/payload.config'
import { visualObjectUsages } from '@/server/queries/usages'

import { factory } from '../helpers/factory'
import { resetContent } from '../helpers/reset'

let payload: Payload
let f: ReturnType<typeof factory>

describe('AC-pe-16: R-18 usages of a visual object in the 3D museum', () => {
  beforeAll(async () => {
    payload = await getPayload({ config: await config })
    f = factory(payload)
  })
  beforeEach(async () => {
    await resetContent(payload)
    vi.spyOn(console, 'log').mockImplementation(() => {})
  })
  afterAll(async () => {
    await resetContent(payload)
    await payload?.destroy()
  })

  it('AC-pe-16: a finish of the museum is listed as "Museo 3D"; one not used is not', async () => {
    const wall = await f.create('visual-objects', {
      name: 'Pared de ladrillo',
      category: 'surface',
      surface: { kind: 'wall', repeat: 240 },
    })
    const other = await f.create('visual-objects', {
      name: 'Piso de madera',
      category: 'surface',
      surface: { kind: 'floor', repeat: 120 },
    })
    const graph = seedMuseum({ areas: [], storage: { enabled: false } })
    graph.finishes = { ...graph.finishes, wall: wall.id as number }
    await payload.updateGlobal({
      slug: 'hall',
      data: { museum: graph as unknown as Record<string, unknown> },
      context: { [MUSEUM_TRUSTED]: true, disableRevalidate: true },
    })
    const uses = await visualObjectUsages(payload, wall.id as number)
    expect(uses).toContainEqual(
      expect.objectContaining({ label: 'Museo 3D', field: 'acabado del museo' }),
    )
    expect(
      (await visualObjectUsages(payload, other.id as number)).filter((u) => u.label === 'Museo 3D'),
    ).toEqual([])
  })
})
