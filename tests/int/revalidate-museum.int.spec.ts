/**
 * AC-mv-16 (spec `museum-view.md`): lo que cambia el museo invalida `/museo`. La página se etiqueta
 * con lo que devuelve `loadMuseum` (`hall`, `areas`, `visual:{id}` de lo que dibuja); acá se
 * comprueba que activar un área o cambiar el dibujo de una puerta manda una de esas etiquetas.
 * (Guardar desde el editor de plano manda `updateTag('hall')`: `src/server/actions/museum.test.ts`.)
 */
import { getPayload, type Payload } from 'payload'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

const cache = vi.hoisted(() => ({ revalidateTag: vi.fn(), updateTag: vi.fn() }))
vi.mock('next/cache', async (importOriginal) => ({
  ...(await importOriginal<typeof import('next/cache')>()),
  revalidateTag: cache.revalidateTag,
  updateTag: cache.updateTag,
}))

import config from '@/payload.config'
import { loadMuseum } from '@/server/queries/museum'

import { factory } from '../helpers/factory'
import { resetContent } from '../helpers/reset'

let payload: Payload
let f: ReturnType<typeof factory>

const sent = () => cache.revalidateTag.mock.calls.map((c) => c[0] as string)

describe('AC-mv-16: /museo is invalidated by what it draws', () => {
  beforeAll(async () => {
    payload = await getPayload({ config: await config })
    f = factory(payload)
  })
  beforeEach(async () => {
    await resetContent(payload)
    vi.spyOn(console, 'log').mockImplementation(() => {})
  })
  afterAll(async () => {
    await resetContent(payload)
    await payload?.destroy()
  })

  it('AC-mv-16: activating an area sends a tag of the museum page', async () => {
    const area = await f.area('Grabado', 'disabled')
    const { tags } = await loadMuseum(payload)
    cache.revalidateTag.mockClear()
    await payload.update({ collection: 'areas', id: area.id, data: { status: 'active' } })
    await vi.waitFor(() => expect(sent().some((t) => tags.includes(t))).toBe(true))
    expect(sent()).toContain('hall')
  })

  it("AC-mv-16: changing a door's drawing sends its visual tag, which the museum page carries", async () => {
    const media = await f.media('puerta.png')
    const door = await f.create('visual-objects', {
      name: 'Puerta',
      category: 'door',
      states: [{ name: 'idle', media: media.id }],
    })
    await f.create('areas', { name: 'Pintura', status: 'active', door: door.id })
    const { tags } = await loadMuseum(payload)
    // `compactTags` puede juntar los `visual:{id}` en `visual`
    const visualTag = tags.find((t) => t === `visual:${door.id}` || t === 'visual')
    expect(visualTag).toBeDefined()
    cache.revalidateTag.mockClear()
    await payload.update({
      collection: 'visual-objects',
      id: door.id,
      data: { name: 'Puerta nueva' },
    })
    await vi.waitFor(() => expect(sent()).toContain(visualTag))
  })
})
