import { getPayload, type Payload } from 'payload'
import config from '@/payload.config'
import { seedPlaceholders } from '../../scripts/seed-placeholders-lib'
import { resetContent } from '../helpers/reset'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

let payload: Payload

const COLLECTIONS = ['media', 'visual-objects', 'areas', 'works', 'series', 'shelves'] as const
const counts = async () =>
  Object.fromEntries(
    await Promise.all(
      COLLECTIONS.map(async (c) => [c, (await payload.count({ collection: c })).totalDocs]),
    ),
  )

describe('seed:placeholders', () => {
  beforeAll(async () => {
    payload = await getPayload({ config: await config })
    await resetContent(payload)
  })
  afterAll(async () => {
    await resetContent(payload)
    await payload?.destroy()
  })

  it('AC-cm-09: running the seed twice creates nothing new', async () => {
    const first = await seedPlaceholders(payload)
    expect(first.created.length).toBeGreaterThan(0)
    const after1 = await counts()
    expect(after1).toMatchObject({ areas: 2, works: 4, series: 1, shelves: 6, media: 15 })

    const second = await seedPlaceholders(payload)
    expect(second.created).toEqual([])
    expect(second.skipped.length).toBeGreaterThan(0)
    expect(await counts()).toEqual(after1)
  })

  it('wires globals, areas and a series that mixes both areas', async () => {
    const mascot = await payload.findGlobal({ slug: 'mascot', depth: 0 })
    expect(mascot.visual).toBeTruthy()
    expect(mascot.phrases).toHaveLength(3)
    const hall = await payload.findGlobal({ slug: 'hall', depth: 0 })
    expect(hall.background).toBeTruthy()
    const storage = await payload.findGlobal({ slug: 'storage', depth: 0 })
    expect(storage.door).toBeTruthy()

    const areas = await payload.find({ collection: 'areas', depth: 0, pagination: false })
    expect(areas.docs.map((a) => a.status)).toEqual(['active', 'active'])
    for (const a of areas.docs) {
      expect(a.door && a.background && a.defaultShelfType).toBeTruthy()
      expect(a.hallPlacement?.x).toBeTypeOf('number')
    }
    const series = await payload.find({ collection: 'series', depth: 1, pagination: false })
    const worksAreas = (series.docs[0]!.works as { area: unknown }[]).map((w) => w.area)
    expect(new Set(worksAreas).size).toBe(2)
  })
})
