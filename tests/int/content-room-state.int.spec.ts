/**
 * Acción de lectura `loadRoomEditState` contra `pg-test` (P4.T4; spec `content-flows.md`,
 * "Conflictos": recargar la sala sin recargar la página). Se prueba la ACCIÓN de verdad (no solo el
 * núcleo) con las cabeceras del pedido simuladas: `requireEditor` primero (A-50, AC-flow-01) y la
 * misma forma de `AreaEditState` que arma la página del editor (`loadAreaEditState`).
 */

import { getPayload, type Payload } from 'payload'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

// `requireEditor` lee las cabeceras con `next/headers`: acá se simulan (como `auth.int.spec.ts`)
let requestHeaders = new Headers()
vi.mock('next/headers', () => ({ headers: async () => requestHeaders }))
vi.mock('next/cache', async (importOriginal) => ({
  ...(await importOriginal<typeof import('next/cache')>()),
  revalidateTag: vi.fn(),
  updateTag: vi.fn(),
}))

import config from '@/payload.config'
import { loadRoomEditState } from '@/server/actions/content'
import { loadAreaEditState } from '@/server/queries/area-edit'

import { factory, seedAdmin } from '../helpers/factory'
import { publishedWork, resetPublic } from '../helpers/public'

let payload: Payload
let f: ReturnType<typeof factory>

const EMAIL = 'admin@test.dev'
const PASSWORD = 'secret-123'

async function signIn(): Promise<void> {
  const res = await payload.login({
    collection: 'users',
    data: { email: EMAIL, password: PASSWORD },
  })
  if (!res.token) throw new Error('login sin token')
  requestHeaders = new Headers({ cookie: `payload-token=${res.token}` })
}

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
  requestHeaders = new Headers()
})

describe('loadRoomEditState (P4.T4, A-50)', () => {
  it('AC-flow-01: without a session → UNAUTHORIZED, without reading the room', async () => {
    const sala = await f.area('Sala')
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const find = vi.spyOn(payload, 'find')
    const result = await loadRoomEditState({ areaId: sala.id })
    expect(result).toMatchObject({ ok: false, code: 'UNAUTHORIZED' })
    expect(warn).toHaveBeenCalledWith('[auth] unauthorized action=loadRoomEditState')
    // no leyó la sala (los hooks de lo sembrado pueden seguir leyendo otras cosas en paralelo)
    expect(find.mock.calls.filter(([args]) => args.collection === 'areas')).toEqual([])
    find.mockRestore()
    warn.mockRestore()
  })

  it('AC-flow-02: extra keys → INVALID_INPUT', async () => {
    await seedAdmin(payload)
    await signIn()
    const sala = await f.area('Sala')
    expect(await loadRoomEditState({ areaId: sala.id, x: 1 })).toMatchObject({
      ok: false,
      code: 'INVALID_INPUT',
    })
  })

  it('R-16: returns the same AreaEditState as the editor page (drafts and disabled rooms included); unknown room → NOT_FOUND', async () => {
    const admin = await seedAdmin(payload)
    await signIn()
    const sala = await f.area('Sala', 'disabled')
    const mediaId = (await f.media()).id
    const work = await publishedWork(f, mediaId, 'Publicada', sala.id)
    const draft = await f.work('Borrador', sala.id, {
      images: [{ media: mediaId, role: 'principal' }],
    })
    await f.workShelf(sala.id, work.id, { x: 0, y: 0, w: 6, h: 4 })
    await f.workShelf(sala.id, draft.id, { x: 12, y: 0, w: 6, h: 4 })

    const result = await loadRoomEditState({ areaId: sala.id })
    expect(result.ok).toBe(true)
    if (!result.ok) return
    const expected = await loadAreaEditState(
      payload,
      { slug: sala.slug! },
      { kind: 'editor', user: admin as unknown as Record<string, unknown> },
    )
    expect(result.data).toEqual(expected)
    expect(result.data.area).toMatchObject({ id: sala.id, status: 'disabled' })
    expect(result.data.shelves).toHaveLength(2)
    expect(result.data.catalog.works[draft.id]?.status).toBe('draft')

    expect(await loadRoomEditState({ areaId: 999_999 })).toMatchObject({
      ok: false,
      code: 'NOT_FOUND',
    })
  })
})
