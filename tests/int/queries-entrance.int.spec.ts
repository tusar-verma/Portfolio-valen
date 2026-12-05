import { getPayload, type Payload } from 'payload'
import config from '@/payload.config'
import { factory } from '../helpers/factory'
import { resetPublic } from '../helpers/public'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'

import { loadEntrance } from '@/server/queries/entrance'
import { internalLink } from '@/server/queries/shared'

let payload: Payload
let f: ReturnType<typeof factory>

async function visual(name: string, extra: Record<string, unknown> = {}) {
  const m = await f.media(`${name}.png`)
  const v = await f.create('visual-objects', {
    name,
    category: 'decoration',
    states: [{ name: 'idle', media: m.id }],
    ...extra,
  })
  return { v, m }
}

describe('loadEntrance', () => {
  beforeAll(async () => {
    payload = await getPayload({ config: await config })
    f = factory(payload)
  })
  afterAll(async () => {
    await resetPublic(payload)
    await payload?.destroy()
  })
  beforeEach(async () => {
    await resetPublic(payload)
  })

  it('AC-entrance-01: layers by depth with objects by x, states resolved; archived visuals are skipped', async () => {
    const a = await visual('puerta')
    const b = await visual('fondo')
    const old = await visual('vieja')
    await payload.update({
      collection: 'visual-objects',
      id: old.v.id,
      data: { status: 'archived' },
    })
    await payload.updateGlobal({
      slug: 'entrance',
      data: {
        scene: {
          aspect: '3/2',
          layers: [
            {
              depth: 5,
              objects: [
                { visual: a.v.id, x: 60, y: 10, width: 20, z: 1, link: '/museo' },
                { visual: b.v.id, x: 5, y: 10, link: 'https://example.com' },
                { visual: old.v.id, x: 1, y: 1 },
              ],
            },
            { depth: 1, objects: [{ visual: b.v.id, x: 0, y: 0 }] },
            { depth: 9, objects: [{ visual: old.v.id, x: 0, y: 0 }] },
          ],
        },
      },
    })
    const r = await loadEntrance(payload)
    expect(r.data?.scene.aspect).toBe('3/2')
    expect(r.data?.scene.layers.map((l) => l.depth)).toEqual([1, 5])
    const objs = r.data?.scene.layers[1]?.objects ?? []
    expect(objs.map((o) => [o.visual.name, o.x, o.link])).toEqual([
      ['fondo', 5, null],
      ['puerta', 60, '/museo'],
    ])
    expect(objs[1]?.visual.states[0]).toMatchObject({ name: 'idle', loop: false })
    expect(objs[1]?.visual.states[0]?.media.id).toBe(a.m.id)
    expect(objs[1]?.width).toBe(20)
  })

  it('AC-entrance-02: tags include entrance, site and the visuals and media drawn', async () => {
    const a = await visual('puerta')
    await payload.updateGlobal({
      slug: 'entrance',
      data: { scene: { layers: [{ depth: 0, objects: [{ visual: a.v.id, x: 1, y: 1 }] }] } },
    })
    const r = await loadEntrance(payload)
    expect(r.tags).toEqual(['entrance', 'site', `visual:${a.v.id}`, `media:${a.m.id}`])
    expect(r.data?.site.title).toBe('Museo')
  })

  it('AC-entrance-03: an empty global still answers with the site title and no layers', async () => {
    const r = await loadEntrance(payload)
    expect(r.data?.scene.layers).toEqual([])
    expect(r.data?.site.title).toBe('Museo')
  })

  it('AC-entrance-10: only internal links survive', () => {
    expect(internalLink('/museo')).toBe('/museo')
    expect(internalLink(' /museo ')).toBe('/museo')
    for (const bad of ['https://x.com', '//evil.com', 'museo', '/a\\b', '', null, 5]) {
      expect(internalLink(bad)).toBeNull()
    }
  })
})
