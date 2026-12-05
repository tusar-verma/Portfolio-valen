import { getPayload, type Payload } from 'payload'
import config from '@/payload.config'
import { factory, seedAdmin } from '../helpers/factory'
import { resetPublic } from '../helpers/public'
import type { Viewer } from '@/server/queries/shared'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'

import { loadHall } from '@/server/queries/hall'

let payload: Payload
let f: ReturnType<typeof factory>
let editor: Viewer

async function door(name: string) {
  const m = await f.media(`${name}.png`)
  return f.create('visual-objects', {
    name,
    category: 'door',
    states: [{ name: 'idle', media: m.id }],
  })
}

describe('loadHall', () => {
  beforeAll(async () => {
    payload = await getPayload({ config: await config })
    f = factory(payload)
    editor = {
      kind: 'editor',
      user: (await seedAdmin(payload)) as unknown as Record<string, unknown>,
    }
  })
  afterAll(async () => {
    await resetPublic(payload)
    await payload?.destroy()
  })
  beforeEach(async () => {
    await resetPublic(payload)
  })

  it('AC-hall-01 R-14 R-16: visitors get only active areas; disabled and archived have no door', async () => {
    await f.area('Activa', 'active')
    await f.area('Apagada', 'disabled')
    await f.area('Vieja', 'archived')
    const r = await loadHall(payload)
    expect(r.data?.doors.map((d) => d.name)).toEqual(['Activa'])
    expect(r.data?.doors[0]).toMatchObject({ kind: 'area', href: '/area/activa', visual: null })
    const e = await loadHall(payload, {}, editor)
    expect(e.data?.doors.map((d) => [d.name, d.status]).sort()).toEqual([
      ['Activa', 'active'],
      ['Apagada', 'disabled'],
    ])
  })

  it('AC-hall-02: the storage door appears only with storage.enabled', async () => {
    await f.area('Sala')
    expect((await loadHall(payload)).data?.doors.some((d) => d.kind === 'storage')).toBe(false)
    await payload.updateGlobal({ slug: 'storage', data: { enabled: true } })
    const r = await loadHall(payload)
    expect(r.data?.storageEnabled).toBe(true)
    expect(r.data?.doors.find((d) => d.kind === 'storage')).toMatchObject({
      name: 'Depósito',
      href: '/deposito',
      slug: null,
    })
  })

  it('AC-hall-03 AC-hall-09 A-30: loaded positions are kept and the rest get a free spot', async () => {
    const d = await door('Puerta A')
    await f.create('areas', {
      name: 'Fija',
      status: 'active',
      door: d.id,
      hallPlacement: { x: 30, y: 40, width: 15, z: 2, layer: 0 },
    })
    await f.area('Auto', 'active')
    const r = await loadHall(payload)
    const fixed = r.data?.doors.find((x) => x.name === 'Fija')
    const auto = r.data?.doors.find((x) => x.name === 'Auto')
    expect(fixed).toMatchObject({ x: 30, y: 40, width: 15, z: 2, auto: false })
    expect(fixed?.visual?.id).toBe(d.id)
    expect(auto?.auto).toBe(true)
    // por x creciente
    const xs = r.data?.doors.map((x) => x.x) ?? []
    expect(xs).toEqual([...xs].sort((a, b) => a - b))
  })

  it('AC-hall-04 A-30: tags and scene (archived/empty visuals are skipped, links must be internal)', async () => {
    const bgMedia = await f.media('bg.png')
    const bg = await f.create('visual-objects', {
      name: 'Fondo',
      category: 'background',
      states: [{ name: 'idle', media: bgMedia.id }],
    })
    const deco = await door('Deco')
    const empty = await f.visual('Sin estados', 'decoration')
    await payload.updateGlobal({
      slug: 'hall',
      data: {
        background: bg.id,
        scene: {
          aspect: '4/3',
          layers: [
            {
              depth: 0,
              objects: [
                { visual: deco.id, x: 10, y: 10, link: '/museo' },
                { visual: empty.id, x: 20, y: 20 },
              ],
            },
          ],
        },
      },
    })
    const a = await f.area('Sala')
    const r = await loadHall(payload)
    expect(r.data?.background?.id).toBe(bg.id)
    expect(r.data?.scene.aspect).toBe('4/3')
    expect(r.data?.scene.layers[0]?.objects).toHaveLength(1)
    expect(r.data?.scene.layers[0]?.objects[0]?.link).toBe('/museo')
    expect(r.tags).toEqual(
      expect.arrayContaining([
        'hall',
        'areas',
        'storage',
        'site',
        `visual:${bg.id}`,
        `visual:${deco.id}`,
        `media:${bgMedia.id}`,
      ]),
    )
    expect(r.tags).not.toContain(`visual:${empty.id}`)
    expect(r.data?.doors[0]?.id).toBe(a.id)
  })

  it('AC-hall-08: with no active areas nor storage the hall is empty (and still 200)', async () => {
    const r = await loadHall(payload)
    expect(r.data?.empty).toBe(true)
    expect(r.data?.doors).toEqual([])
  })
})
