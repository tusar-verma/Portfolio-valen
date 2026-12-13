import { createLocalReq, getPayload, initTransaction, killTransaction, type Payload } from 'payload'
import config from '@/payload.config'
import { seedMuseum } from '@/domain/museum/seed'
import type { MuseumGraph } from '@/domain/museum/types'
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
const doorAreas = (g: MuseumGraph | null) =>
  (g?.fixtures ?? []).flatMap((x) =>
    x.kind === 'door' && 'area' in x.target ? [x.target.area] : [],
  )

describe('R-15: deleting an area and the museum (AC-mg-16)', () => {
  let a: { id: number }
  let b: { id: number }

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
    a = await f.area('Pintura')
    b = await f.area('Dibujo')
    const museum = seedMuseum({
      areas: [a, b].map((x) => ({ id: x.id, name: 'x', status: 'active' as const })),
      storage: { enabled: false },
    })
    await payload.updateGlobal({ slug: 'hall', data: { museum } as never, ...quiet })
  })

  it('AC-mg-16: R-15 deleting an area removes its door and bumps layoutVersion', async () => {
    const before = await hall()
    expect(doorAreas(before.museum)).toEqual([a.id, b.id])
    await payload.delete({ collection: 'areas', id: a.id, ...quiet })
    const after = await hall()
    expect(doorAreas(after.museum)).toEqual([b.id])
    expect(after.layoutVersion).toBe(before.layoutVersion + 1)
  })

  it('AC-mg-16: R-15 in the same transaction: if the delete is rolled back, the museum does not change', async () => {
    const before = await hall()
    const req = await createLocalReq({ context: { disableRevalidate: true } }, payload)
    await initTransaction(req)
    await payload.delete({ collection: 'areas', id: a.id, req })
    await killTransaction(req)
    const after = await hall()
    expect(after.museum).toEqual(before.museum)
    expect(after.layoutVersion).toBe(before.layoutVersion)
    expect((await payload.count({ collection: 'areas' })).totalDocs).toBe(2)
  })

  it('an area without a door in the museum is deleted without touching it', async () => {
    const c = await f.area('Grabado')
    const before = await hall()
    await payload.delete({ collection: 'areas', id: c.id, ...quiet })
    expect(await hall()).toMatchObject({
      museum: before.museum,
      layoutVersion: before.layoutVersion,
    })
  })
})
