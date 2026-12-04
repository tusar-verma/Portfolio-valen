import { getPayload, type Payload } from 'payload'
import config from '@/payload.config'
import { factory } from '../helpers/factory'
import { resetContent } from '../helpers/reset'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'

let payload: Payload
let f: ReturnType<typeof factory>

const inUse = { status: 400, data: { code: 'R-18_VIOLATION' } }

describe('visual-objects hooks', () => {
  beforeAll(async () => {
    payload = await getPayload({ config: await config })
    f = factory(payload)
  })
  afterAll(async () => {
    await resetContent(payload)
    await payload?.updateGlobal({ slug: 'hall', data: { background: null, scene: { layers: [] } } })
    await payload?.updateGlobal({ slug: 'storage', data: { door: null } })
    await payload?.updateGlobal({ slug: 'mascot', data: { visual: null } })
    await payload?.updateGlobal({ slug: 'entrance', data: { scene: { layers: [] } } })
    await payload?.destroy()
  })
  beforeEach(async () => {
    await resetContent(payload)
    await payload.updateGlobal({ slug: 'hall', data: { background: null, scene: { layers: [] } } })
    await payload.updateGlobal({ slug: 'storage', data: { door: null } })
    await payload.updateGlobal({ slug: 'mascot', data: { visual: null } })
    await payload.updateGlobal({ slug: 'entrance', data: { scene: { layers: [] } } })
  })

  it('AC-dom-50: R-18 an unused visual object can be deleted', async () => {
    const v = await f.visual('Libre', 'door')
    await expect(payload.delete({ collection: 'visual-objects', id: v.id })).resolves.toBeDefined()
  })

  it('AC-dom-50: R-18 deleting one used by an area is rejected and lists the usage', async () => {
    const door = await f.visual('Puerta', 'door')
    const bg = await f.visual('Fondo', 'background')
    const shelf = await f.visual('Estante', 'shelf')
    await f.create('areas', {
      name: 'Sala',
      door: door.id,
      background: bg.id,
      defaultShelfType: shelf.id,
    })
    for (const v of [door, bg, shelf]) {
      await expect(
        payload.delete({ collection: 'visual-objects', id: v.id }),
      ).rejects.toMatchObject(inUse)
    }
    await expect(payload.delete({ collection: 'visual-objects', id: door.id })).rejects.toThrow(
      /Sala/,
    )
  })

  it('AC-dom-50: R-18 deleting one used by a shelf is rejected', async () => {
    const a = await f.area()
    const s = await f.series('S')
    const type = await f.visual('Estante', 'shelf')
    await f.create('shelves', {
      area: a.id,
      kind: 'series',
      series: s.id,
      shelfType: type.id,
    })
    await expect(
      payload.delete({ collection: 'visual-objects', id: type.id }),
    ).rejects.toMatchObject(inUse)
  })

  it('AC-dom-50: R-18 deleting one used by a global is rejected', async () => {
    const bg = await f.visual('Fondo', 'background')
    const door = await f.visual('Puerta', 'door')
    const mascot = await f.visual('Bichito', 'mascot')
    const deco = await f.visual('Deco', 'decoration')
    const deco2 = await f.visual('Deco 2', 'decoration')
    await payload.updateGlobal({ slug: 'hall', data: { background: bg.id } })
    await payload.updateGlobal({ slug: 'storage', data: { door: door.id } })
    await payload.updateGlobal({ slug: 'mascot', data: { visual: mascot.id } })
    await payload.updateGlobal({
      slug: 'entrance',
      data: { scene: { layers: [{ depth: 0, objects: [{ visual: deco.id }] }] } },
    })
    await payload.updateGlobal({
      slug: 'hall',
      data: { scene: { layers: [{ depth: 0, objects: [{ visual: deco2.id }] }] } },
    })
    for (const v of [bg, door, mascot, deco, deco2]) {
      await expect(
        payload.delete({ collection: 'visual-objects', id: v.id }),
      ).rejects.toMatchObject(inUse)
    }
  })

  it('AC-dom-51: R-18 archiving one in use is rejected; unused it archives', async () => {
    const door = await f.visual('Puerta', 'door')
    const free = await f.visual('Libre', 'door')
    await f.create('areas', { name: 'Sala', door: door.id })
    await expect(
      payload.update({ collection: 'visual-objects', id: door.id, data: { status: 'archived' } }),
    ).rejects.toMatchObject(inUse)
    const archived = await payload.update({
      collection: 'visual-objects',
      id: free.id,
      data: { status: 'archived' },
    })
    expect(archived.status).toBe('archived')
  })

  it('AC-dom-51: an in-use object can still be edited without archiving', async () => {
    const door = await f.visual('Puerta', 'door')
    await f.create('areas', { name: 'Sala', door: door.id })
    const renamed = await payload.update({
      collection: 'visual-objects',
      id: door.id,
      data: { name: 'Puerta nueva' },
    })
    expect(renamed.name).toBe('Puerta nueva')
  })
})
