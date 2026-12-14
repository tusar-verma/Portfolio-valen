/**
 * `saveMuseumGraphCore` contra la base de pruebas con la Local API (spec `plan-editor.md`,
 * AC-pe-07…AC-pe-10). La acción (`requireEditor`, `updateTag`) se prueba aparte, con dobles.
 */
import { getPayload, type Payload } from 'payload'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

const cache = vi.hoisted(() => ({ revalidateTag: vi.fn(), updateTag: vi.fn() }))
vi.mock('next/cache', async (importOriginal) => ({
  ...(await importOriginal<typeof import('next/cache')>()),
  revalidateTag: cache.revalidateTag,
  updateTag: cache.updateTag,
}))

import type { MuseumGraph } from '@/domain/museum/types'
import config from '@/payload.config'
import { loadMuseumEditState } from '@/server/museum/edit-state'
import { runSaveMuseumGraph, saveMuseumGraphCore } from '@/server/museum/save-museum-graph'
import { loadMuseum } from '@/server/queries/museum'

import { factory, seedAdmin } from '../helpers/factory'
import { resetContent } from '../helpers/reset'

let payload: Payload
let f: ReturnType<typeof factory>
let user: Awaited<ReturnType<typeof seedAdmin>>

const hall = async () =>
  payload.findGlobal({ slug: 'hall', depth: 0, select: { museum: true, layoutVersion: true } })
const save = (expectedVersion: number, graph: MuseumGraph) =>
  saveMuseumGraphCore({ payload, user, input: { expectedVersion, graph } })

describe('saveMuseumGraphCore', () => {
  beforeAll(async () => {
    payload = await getPayload({ config: await config })
    f = factory(payload)
    user = await seedAdmin(payload)
  })
  beforeEach(async () => {
    await resetContent(payload)
    await f.area('Pintura', 'active')
    await f.area('Dibujo', 'active')
    vi.spyOn(console, 'info').mockImplementation(() => {})
    vi.spyOn(console, 'warn').mockImplementation(() => {})
  })
  afterAll(async () => {
    await resetContent(payload)
    await payload?.destroy()
  })

  it('AC-pe-10: saving the generated museum stores it and moves layoutVersion by one', async () => {
    const state = await loadMuseumEditState(payload, user)
    expect(state.generated).toBe(true)
    const before = state.layoutVersion
    const result = await save(before, state.graph)
    expect(result).toMatchObject({ ok: true, alreadySaved: false, layoutVersion: before + 1 })
    const h = await hall()
    expect(h.layoutVersion).toBe(before + 1)
    expect(h.museum).toEqual(state.graph)
    if (result.ok) expect(result.state.generated).toBe(false)
    // el visitante siguiente ve las puertas guardadas
    const { data } = await loadMuseum(payload)
    expect(data!.generated).toBe(false)
    expect(
      data!.doors
        .filter((d) => d.visible)
        .map((d) => d.name)
        .sort(),
    ).toEqual(['Dibujo', 'Pintura'])
  })

  it('AC-pe-07: A-44 an old version with the same graph → alreadySaved; with another graph → CONFLICT without writing', async () => {
    const state = await loadMuseumEditState(payload, user)
    const v0 = state.layoutVersion
    await save(v0, state.graph)
    // doble clic / reintento
    expect(await save(v0, state.graph)).toMatchObject({
      ok: true,
      alreadySaved: true,
      layoutVersion: v0 + 1,
    })
    const other = structuredClone(state.graph)
    other.edges[0].name = 'Otro nombre'
    expect(await save(v0, other)).toMatchObject({
      ok: false,
      code: 'CONFLICT',
      details: { currentVersion: v0 + 1 },
    })
    const h = await hall()
    expect(h.layoutVersion).toBe(v0 + 1)
    expect(h.museum).toEqual(state.graph)
  })

  it('AC-pe-08: a graph with an MG error → MUSEUM_INVALID with its issues; hall unchanged (CAS rolled back)', async () => {
    const state = await loadMuseumEditState(payload, user)
    const v0 = state.layoutVersion
    const bad = structuredClone(state.graph)
    // dos puertas en el mismo lugar de la misma pared (MG-13)
    const doors = bad.fixtures.filter((x) => x.kind === 'door')
    doors[1].at = structuredClone(doors[0].at)
    const result = await save(v0, bad)
    expect(result).toMatchObject({ ok: false, code: 'MUSEUM_INVALID' })
    if (!result.ok) {
      const issues = (result.details?.issues ?? []) as { level: string }[]
      expect(issues.some((i) => i.level === 'error')).toBe(true)
    }
    const h = await hall()
    expect(h.layoutVersion ?? 0).toBe(v0)
    expect(h.museum ?? null).toBeNull()
  })

  it('AC-pe-09: runSaveMuseumGraph rejects a malformed input before touching the database', async () => {
    const state = await loadMuseumEditState(payload, user)
    expect(
      await runSaveMuseumGraph({
        payload,
        user,
        raw: { expectedVersion: 0, graph: state.graph, x: 1 },
      }),
    ).toMatchObject({ ok: false, code: 'INVALID_INPUT' })
  })

  it('AC-pe-10: warnings (an active area without a door) do not block saving', async () => {
    const state = await loadMuseumEditState(payload, user)
    const graph = structuredClone(state.graph)
    graph.fixtures = graph.fixtures.filter(
      (x) => !(x.kind === 'door' && 'area' in x.target && x.target.area === state.ctx.areas[0].id),
    )
    const result = await save(state.layoutVersion, graph)
    expect(result).toMatchObject({ ok: true })
    if (result.ok) expect(result.warnings.map((w) => w.code)).toContain('MG-10')
  })

  it('AC-mas-12: MG-16 a hiding spot on stairs → MUSEUM_INVALID; on a hall wall it is saved', async () => {
    const state = await loadMuseumEditState(payload, user)
    const withStairs = structuredClone(state.graph)
    // una escalera desde un lado libre del primer cruce de la entrada
    const entry = withStairs.nodes.find((n) => n.id === withStairs.entry.node)!
    const used = new Set(
      withStairs.edges
        .flatMap((e) => [e.a, e.b])
        .filter((x) => x.node === entry.id)
        .map((x) => x.side),
    )
    const side = (['S', 'E', 'W', 'N'] as const).find((x) => !used.has(x))!
    const v = { N: [0, -1], S: [0, 1], E: [1, 0], W: [-1, 0] }[side]
    withStairs.floors.push({ level: 1, name: 'Primer piso' })
    withStairs.nodes.push({
      id: 'arriba-x',
      x: entry.x + v[0]! * 2200,
      z: entry.z + v[1]! * 2200,
      level: 1,
    })
    withStairs.edges.push({
      id: 'esc-x',
      kind: 'stairs',
      a: { node: entry.id, side },
      b: { node: 'arriba-x', side: ({ N: 'S', S: 'N', E: 'W', W: 'E' } as const)[side] },
    })
    withStairs.mascotSpots = [
      {
        id: 'en-escalera',
        at: { edge: 'esc-x', along: 0.5, side: 'L' },
        height: 100,
        side: 'left',
      },
    ]
    const bad = await save(state.layoutVersion, withStairs)
    expect(bad).toMatchObject({ ok: false, code: 'MUSEUM_INVALID' })
    if (!bad.ok) {
      const issues = (bad.details?.issues ?? []) as { code: string }[]
      expect(issues.map((i) => i.code)).toContain('MG-16')
    }

    const good = structuredClone(state.graph)
    const wallEdge = good.edges.find((e) => e.kind !== 'stairs')!
    good.mascotSpots = [
      {
        id: 'en-pared',
        at: { edge: wallEdge.id, along: 0.95, side: 'R' },
        height: 100,
        side: 'bottom',
      },
    ]
    const ok = await save(state.layoutVersion, good)
    expect(ok).toMatchObject({ ok: true })
    expect(((await hall()).museum as { mascotSpots: unknown[] }).mascotSpots).toHaveLength(1)
  })
})
