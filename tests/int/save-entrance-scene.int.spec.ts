/**
 * `saveEntranceSceneCore` contra la base de pruebas (spec `entrance-editor.md`, AC-ee-06/07/08) y el
 * hook que sube `entrance.layoutVersion` desde el admin. La acción (`requireEditor`, `updateTag`) se
 * prueba con dobles en `src/server/actions/entrance.test.ts` (AC-ee-05).
 */
import { getPayload, type Payload } from 'payload'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

const cache = vi.hoisted(() => ({ revalidateTag: vi.fn(), updateTag: vi.fn() }))
vi.mock('next/cache', async (importOriginal) => ({
  ...(await importOriginal<typeof import('next/cache')>()),
  revalidateTag: cache.revalidateTag,
  updateTag: cache.updateTag,
}))

import type { EntranceDoc } from '@/domain/scene'
import config from '@/payload.config'
import { loadEntranceEditState } from '@/server/entrance/edit-state'
import { runSaveEntranceScene, saveEntranceSceneCore } from '@/server/entrance/save-entrance-scene'
import { loadEntrance } from '@/server/queries/entrance'

import { factory, seedAdmin } from '../helpers/factory'
import { resetContent } from '../helpers/reset'

let payload: Payload
let f: ReturnType<typeof factory>
let user: Awaited<ReturnType<typeof seedAdmin>>
let door: number

const entrance = () =>
  payload.findGlobal({
    slug: 'entrance',
    depth: 0,
    select: { scene: true, mascotSpots: true, mascotEnabled: true, layoutVersion: true },
  })
const version = async () => Number((await entrance()).layoutVersion ?? 0)
const save = (expectedVersion: number, doc: EntranceDoc) =>
  saveEntranceSceneCore({ payload, user, input: { expectedVersion, ...doc } })

const docWith = (
  over: Partial<EntranceDoc['scene']['layers'][number]['objects'][number]> = {},
): EntranceDoc => ({
  scene: {
    aspect: '16/9',
    bleed: 0,
    layers: [
      {
        depth: 0,
        objects: [{ visual: door, x: 45, y: 90, width: 10, z: 0, link: '/museo', ...over }],
      },
    ],
  },
  mascotSpots: [{ x: 10, y: 80, side: 'left' }],
  mascotEnabled: true,
})

describe('saveEntranceSceneCore', () => {
  beforeAll(async () => {
    payload = await getPayload({ config: await config })
    f = factory(payload)
    user = await seedAdmin(payload)
  })
  beforeEach(async () => {
    await resetContent(payload)
    await payload.updateGlobal({
      slug: 'entrance',
      data: { scene: { aspect: '16/9', bleed: 0, layers: [] }, mascotSpots: [] },
      context: { disableRevalidate: true },
    })
    const media = await f.media('puerta.png')
    door = (
      await f.create('visual-objects', {
        name: 'Puerta',
        category: 'door',
        states: [{ name: 'idle', media: media.id }],
      })
    ).id as number
    cache.updateTag.mockClear()
    vi.spyOn(console, 'info').mockImplementation(() => {})
    vi.spyOn(console, 'warn').mockImplementation(() => {})
  })
  afterAll(async () => {
    await resetContent(payload)
    await payload?.destroy()
  })

  it('AC-ee-06: saving moves layoutVersion by one and stores scene, spots and the switch', async () => {
    const v0 = await version()
    const result = await save(v0, docWith())
    expect(result).toMatchObject({ ok: true, alreadySaved: false, layoutVersion: v0 + 1 })
    expect(await version()).toBe(v0 + 1)
    if (result.ok) {
      expect(result.state.doc).toEqual(docWith())
      expect(result.state.layoutVersion).toBe(v0 + 1)
    }
    // AC-ee-08: el visitante siguiente lee la escena nueva
    const { data } = await loadEntrance(payload)
    expect(data!.scene.layers[0]!.objects[0]).toMatchObject({ x: 45, link: '/museo' })
  })

  it("AC-ee-06: A-44' an old version with the same scene → alreadySaved; with another → CONFLICT without writing", async () => {
    const v0 = await version()
    await save(v0, docWith())
    expect(await save(v0, docWith())).toMatchObject({ ok: true, alreadySaved: true })
    expect(await save(v0, docWith({ x: 30 }))).toMatchObject({
      ok: false,
      code: 'CONFLICT',
      details: { currentVersion: v0 + 1 },
    })
    expect((await entrance()).scene?.layers?.[0]?.objects?.[0]?.x).toBe(45)
  })

  it('AC-ee-06: a change from the admin moves layoutVersion; saving another global or nothing does not', async () => {
    const v0 = await version()
    await payload.updateGlobal({
      slug: 'entrance',
      data: { mascotEnabled: false },
      context: { disableRevalidate: true },
    })
    expect(await version()).toBe(v0 + 1)
    await payload.updateGlobal({
      slug: 'entrance',
      data: { mascotEnabled: false },
      context: { disableRevalidate: true },
    })
    await payload.updateGlobal({
      slug: 'site',
      data: { title: 'Otro título' },
      context: { disableRevalidate: true },
    })
    expect(await version()).toBe(v0 + 1)
    // el editor abierto con la versión vieja ahora da conflicto
    expect(await save(v0, docWith())).toMatchObject({ ok: false, code: 'CONFLICT' })
  })

  it('AC-ee-07: with errors → SCENE_INVALID and the entrance stays (rollback)', async () => {
    const v0 = await version()
    const result = await save(v0, docWith({ x: 95 }))
    expect(result).toMatchObject({ ok: false, code: 'SCENE_INVALID' })
    if (!result.ok) expect(JSON.stringify(result.details)).toContain('ES-02')
    expect(await version()).toBe(v0)
    expect((await entrance()).scene?.layers ?? []).toEqual([])
    // ES-04: un dibujo que no existe
    expect(await save(v0, docWith({ visual: 9999 }))).toMatchObject({ code: 'SCENE_INVALID' })
  })

  it('AC-ee-07: an extra key or a non-finite number → INVALID_INPUT', async () => {
    const v0 = await version()
    const extra = { expectedVersion: v0, ...docWith(), title: 'x' }
    expect(await runSaveEntranceScene({ payload, user, raw: extra })).toMatchObject({
      ok: false,
      code: 'INVALID_INPUT',
    })
    const inf = { expectedVersion: v0, ...docWith({ x: Number.POSITIVE_INFINITY }) }
    expect(await runSaveEntranceScene({ payload, user, raw: inf })).toMatchObject({
      code: 'INVALID_INPUT',
    })
    const spots = {
      expectedVersion: v0,
      ...docWith(),
      mascotSpots: Array.from({ length: 13 }, () => ({ x: 1, y: 1, side: 'left' })),
    }
    expect(await runSaveEntranceScene({ payload, user, raw: spots })).toMatchObject({
      code: 'INVALID_INPUT',
    })
    expect(await version()).toBe(v0)
  })

  it('loadEntranceEditState: library, ratios and issues (ES-05 without a link to the museum)', async () => {
    const v0 = await version()
    await save(v0, docWith({ link: null }))
    const state = await loadEntranceEditState(payload, user)
    expect(state.library).toContain(door)
    expect(state.ratios[door]).toBeGreaterThan(0)
    expect(state.issues.map((i) => i.rule)).toContain('ES-05')
  })
})
