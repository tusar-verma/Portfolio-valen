import { getPayload, type Payload } from 'payload'
import config from '@/payload.config'
import { seedMuseum } from '@/domain/museum/seed'
import { factory, seedAdmin } from '../helpers/factory'
import { resetPublic } from '../helpers/public'
import type { Viewer } from '@/server/queries/shared'
import { loadMuseum } from '@/server/queries/museum'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'

let payload: Payload
let f: ReturnType<typeof factory>
let editor: Viewer

const quiet = { context: { disableRevalidate: true } }

async function drawn(name: string, category: 'door' | 'decoration') {
  const m = await f.media(`${name}.png`)
  return f.create('visual-objects', { name, category, states: [{ name: 'idle', media: m.id }] })
}

describe('loadMuseum (museum-view, P5.T4/T5)', () => {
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
    await payload.updateGlobal({ slug: 'storage', data: { enabled: false }, ...quiet })
  })

  it('AC-mv-03: without a saved museum, it builds the provisional one with a door per active area', async () => {
    await f.area('Pintura')
    await f.area('Dibujo')
    await f.area('Apagada', 'disabled')
    const r = await loadMuseum(payload)
    expect(r.data?.generated).toBe(true)
    expect(r.data?.doors.map((d) => [d.name, d.href, d.visible])).toEqual([
      ['Pintura', '/area/pintura', true],
      ['Dibujo', '/area/dibujo', true],
    ])
    expect(r.data?.empty).toBe(false)
    expect(r.tags).toEqual(expect.arrayContaining(['hall', 'areas', 'storage']))
  })

  it('AC-mv-02 R-14 R-16: visitors get only visible doors and active areas; the editor gets all, marked', async () => {
    const a = await f.area('Pintura')
    const b = await f.area('Dibujo')
    const museum = seedMuseum({
      areas: [a, b].map((x) => ({ id: x.id, name: x.name, status: 'active' as const })),
      storage: { enabled: true },
    })
    await payload.updateGlobal({ slug: 'hall', data: { museum } as never, ...quiet })
    await payload.update({ collection: 'areas', id: b.id, data: { status: 'disabled' }, ...quiet })

    const r = await loadMuseum(payload)
    expect(r.data?.generated).toBe(false)
    expect(r.data?.doors.map((d) => d.name)).toEqual(['Pintura'])
    expect(r.data?.graph.fixtures.filter((x) => x.kind === 'door')).toHaveLength(1)
    expect(r.data?.ctx.areas.map((x) => x.name)).toEqual(['Pintura'])
    expect(r.data?.issues).toEqual([])

    const e = await loadMuseum(payload, {}, editor)
    expect(e.data?.doors.map((d) => [d.name, d.visible])).toEqual([
      ['Pintura', true],
      ['Dibujo', false],
      ['Depósito', false],
    ])
    // MG-11 (aviso): la puerta del área deshabilitada y la del depósito apagado
    expect(e.data?.issues.map((i) => i.code)).toEqual(expect.arrayContaining(['MG-11']))
  })

  it('AC-mv-02: only the visual objects the museum uses, with their images, aspect and surface', async () => {
    const door = await drawn('Puerta', 'door')
    const frame = await drawn('Cuadro', 'decoration')
    await drawn('Sin usar', 'decoration')
    const a = await f.create('areas', { name: 'Pintura', status: 'active', door: door.id })
    const museum = seedMuseum({
      areas: [{ id: a.id, name: 'Pintura', status: 'active' }],
      storage: { enabled: false },
    })
    museum.fixtures.push({
      id: 'cuadro',
      kind: 'decor',
      visual: frame.id,
      mount: 'wall',
      at: { edge: 'pasillo-oeste', along: 0.5, side: 'L' },
      width: 100,
      base: 150,
    })
    await payload.updateGlobal({ slug: 'hall', data: { museum } as never, ...quiet })
    const r = await loadMuseum(payload)
    expect(r.data?.visuals.map((v) => v.name).sort()).toEqual(['Cuadro', 'Puerta'])
    const v = r.data!.visuals.find((x) => x.name === 'Puerta')!
    expect(v).toMatchObject({ category: 'door', aspect: 1, surface: null, hover: null })
    expect(v.idle?.sizes[0].url).toMatch(/Puerta/)
    expect(r.data?.ctx.areas[0].door).toBe(door.id)
    expect(r.tags).toEqual(expect.arrayContaining([`visual:${door.id}`]))
  })

  it('without active areas nor storage the museum is empty', async () => {
    await f.area('Apagada', 'disabled')
    expect((await loadMuseum(payload)).data?.empty).toBe(true)
  })
})
