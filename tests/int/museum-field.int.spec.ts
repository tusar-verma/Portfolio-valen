import { sql } from '@payloadcms/db-postgres'
import { getPayload, type Payload } from 'payload'
import config from '@/payload.config'
import { seedMuseum } from '@/domain/museum/seed'
import type { Decor, MuseumGraph } from '@/domain/museum/types'
import { seedMuseumGraph } from '../../scripts/seed/seed-museum-lib'
import { factory } from '../helpers/factory'
import { resetContent } from '../helpers/reset'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'

let payload: Payload
let f: ReturnType<typeof factory>

const quiet = { context: { disableRevalidate: true } }

const hall = async () =>
  (await payload.findGlobal({ slug: 'hall', depth: 0 })) as unknown as {
    museum: MuseumGraph | null
    layoutVersion: number
  }
/** El detalle de un rechazo de validación (Payload lo deja en `data.errors`). */
const rejection = (p: Promise<unknown>) =>
  p.then(
    () => '',
    (e: { data?: unknown }) => JSON.stringify(e.data),
  )
const saveMuseum = (museum: unknown) =>
  payload.updateGlobal({ slug: 'hall', data: { museum } as never, ...quiet })

/** Un museo válido con una puerta por área (el provisorio). */
async function validMuseum(names = ['Pintura', 'Dibujo']): Promise<MuseumGraph> {
  const areas = []
  for (const n of names) areas.push(await f.area(n))
  return seedMuseum({
    areas: areas.map((a) => ({ id: a.id, name: a.name, status: 'active' as const })),
    storage: { enabled: false },
  })
}

const wallDecor = (visual: number): Decor => ({
  id: 'cuadro',
  kind: 'decor',
  visual,
  mount: 'wall',
  at: { edge: 'pasillo-oeste', along: 0.5, side: 'L' },
  width: 100,
  base: 150,
})

describe('hall.museum (P5.T3)', () => {
  beforeAll(async () => {
    payload = await getPayload({ config: await config })
    f = factory(payload)
  })
  afterAll(async () => {
    await resetContent(payload)
    await payload?.destroy()
  })
  beforeEach(async () => {
    await resetContent(payload)
  })

  it('AC-mg-17: a valid museum is saved as it is', async () => {
    const g = await validMuseum()
    await saveMuseum(g)
    expect((await hall()).museum).toEqual(g)
  })

  it('AC-mg-17: something that is not a museum is rejected (Local API)', async () => {
    await expect(saveMuseum({ schema: 1 })).rejects.toMatchObject({ status: 400 })
    await expect(saveMuseum({ schema: 1 })).rejects.toThrow(/Museo 3D/)
    expect((await hall()).museum ?? null).toBeNull()
  })

  it('AC-mg-17: R-19 a museum with domain errors is rejected with the rule and the piece', async () => {
    const g = await validMuseum()
    g.nodes[1].x = 50
    await expect(saveMuseum(g)).rejects.toMatchObject({ status: 400 })
    expect(await rejection(saveMuseum(g))).toMatch(/MG-01, cruce cruce/)
  })

  it('AC-mg-17: R-27 two doors to the same area are rejected', async () => {
    const g = await validMuseum()
    const doors = g.fixtures.filter((x) => x.kind === 'door')
    doors[1].target = doors[0].target
    await expect(saveMuseum(g)).rejects.toMatchObject({ status: 400 })
  })

  it('A-44: changing the museum bumps hall.layoutVersion; other hall fields do not', async () => {
    const v0 = (await hall()).layoutVersion ?? 0
    await saveMuseum(await validMuseum())
    expect((await hall()).layoutVersion).toBe(v0 + 1)
    await payload.updateGlobal({ slug: 'hall', data: { mascotEnabled: false }, ...quiet })
    expect((await hall()).layoutVersion).toBe(v0 + 1)
  })

  it('an unchanged museum does not block saving other hall fields', async () => {
    await saveMuseum(await validMuseum())
    // el área desaparece sin pasar por sus hooks: la puerta queda apuntando a la nada
    await payload.db.drizzle.execute(sql.raw(`DELETE FROM "areas" WHERE "id" = 1`))
    await expect(
      payload.updateGlobal({ slug: 'hall', data: { mascotEnabled: true }, ...quiet }),
    ).resolves.toBeDefined()
  })

  it('R-33: a finish must be a surface of the right kind', async () => {
    const wall = await f.create('visual-objects', {
      name: 'Paneles',
      category: 'surface',
      surface: { kind: 'wall', repeat: 240 },
    })
    const floor = await f.create('visual-objects', {
      name: 'Baldosas',
      category: 'surface',
      surface: { kind: 'floor', repeat: 120 },
    })
    const g = await validMuseum()
    await saveMuseum({ ...g, finishes: { wall: wall.id } })
    expect(await rejection(saveMuseum({ ...g, finishes: { wall: floor.id } }))).toMatch(/MG-15/)
  })

  it('R-33: a surface visual object needs its kind', async () => {
    await expect(
      f.create('visual-objects', { name: 'Sin tipo', category: 'surface' }),
    ).rejects.toMatchObject({ status: 400 })
    await expect(
      f.create('visual-objects', { name: 'Puerta', category: 'door' }),
    ).resolves.toBeDefined()
  })

  it('R-18: a visual object used by the museum cannot be deleted or archived; the usage is listed', async () => {
    const frame = await f.visual('Cuadro', 'decoration')
    const g = await validMuseum()
    await saveMuseum({ ...g, fixtures: [...g.fixtures, wallDecor(frame.id)] })
    await expect(
      payload.delete({ collection: 'visual-objects', id: frame.id }),
    ).rejects.toMatchObject({ status: 400, data: { code: 'R-18_VIOLATION' } })
    await expect(payload.delete({ collection: 'visual-objects', id: frame.id })).rejects.toThrow(
      /Museo 3D \(decoración "cuadro"\)/,
    )
    await expect(
      payload.update({ collection: 'visual-objects', id: frame.id, data: { status: 'archived' } }),
    ).rejects.toMatchObject({ data: { code: 'R-18_VIOLATION' } })
  })

  it('AC-mg-15: the seed builds the provisional museum with every active area once, and keeps an existing one', async () => {
    const names = ['A1', 'A2', 'A3', 'A4', 'A5', 'A6', 'A7', 'A8']
    for (const n of names) await f.area(n)
    await f.area('Apagada', 'disabled')
    await payload.updateGlobal({ slug: 'storage', data: { enabled: true }, ...quiet })
    const first = await seedMuseumGraph(payload)
    expect(first.created).toEqual(['global:hall.museum'])
    const g = (await hall()).museum!
    const doors = g.fixtures.filter((x) => x.kind === 'door')
    expect(doors).toHaveLength(names.length + 1)
    expect(g.floors.map((x) => x.level)).toEqual([0, 1])
    const second = await seedMuseumGraph(payload)
    expect(second.skipped).toEqual(['global:hall.museum'])
    expect((await hall()).museum).toEqual(g)
    await payload.updateGlobal({ slug: 'storage', data: { enabled: false }, ...quiet })
  })
})
