import { getPayload, type Payload } from 'payload'
import config from '@/payload.config'
import { factory } from '../helpers/factory'
import { resetContent } from '../helpers/reset'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'

let payload: Payload
let f: ReturnType<typeof factory>

const inUse = { status: 400, data: { code: 'MEDIA_IN_USE' } }

describe('media hooks', () => {
  beforeAll(async () => {
    payload = await getPayload({ config: await config })
    f = factory(payload)
  })
  afterAll(async () => {
    await payload?.updateGlobal({ slug: 'site', data: { title: 'Sitio', seo: { image: null } } })
    // Borrar los medios borra también los archivos del disco local
    await payload?.delete({ collection: 'media', where: { id: { exists: true } } })
    await resetContent(payload)
    await payload?.destroy()
  })
  beforeEach(async () => {
    await payload.updateGlobal({ slug: 'site', data: { title: 'Sitio', seo: { image: null } } })
    await payload.delete({ collection: 'media', where: { id: { exists: true } } })
    await resetContent(payload)
  })

  it('AC-dom-52: an unused medium can be deleted', async () => {
    const m = await f.media()
    await expect(payload.delete({ collection: 'media', id: m.id })).resolves.toBeDefined()
  })

  it('AC-dom-52: a medium used by a work cannot be deleted, and the error lists the work', async () => {
    const a = await f.area()
    const m = await f.media()
    await f.work('Mi obra', a.id, { images: [{ media: m.id, role: 'principal' }] })
    await expect(payload.delete({ collection: 'media', id: m.id })).rejects.toMatchObject(inUse)
    await expect(payload.delete({ collection: 'media', id: m.id })).rejects.toThrow(/Mi obra/)
    expect((await payload.findByID({ collection: 'media', id: m.id })).id).toBe(m.id)
  })

  it('AC-dom-52: a medium used by a series cover cannot be deleted', async () => {
    const m = await f.media()
    await f.series('S', { cover: m.id })
    await expect(payload.delete({ collection: 'media', id: m.id })).rejects.toMatchObject(inUse)
  })

  it('AC-dom-52: a medium used by a visual object (state, shelf part, layer, audio) cannot be deleted', async () => {
    const [state, part, layer, audio] = await Promise.all([
      f.media('a.png'),
      f.media('b.png'),
      f.media('c.png'),
      f.media('d.png'),
    ])
    await f.create('visual-objects', {
      name: 'V',
      category: 'shelf',
      states: [{ name: 'idle', media: state.id }],
      shelfParts: { left: part.id },
      layers: [{ media: layer.id }],
      audio: audio.id,
    })
    for (const m of [state, part, layer, audio]) {
      await expect(payload.delete({ collection: 'media', id: m.id })).rejects.toMatchObject(inUse)
    }
  })

  it('AC-dom-52: a medium used by the site SEO image cannot be deleted', async () => {
    const m = await f.media()
    await payload.updateGlobal({ slug: 'site', data: { title: 'Sitio', seo: { image: m.id } } })
    await expect(payload.delete({ collection: 'media', id: m.id })).rejects.toMatchObject(inUse)
  })

  it('AC-dom-52: once the usage is gone the medium can be deleted', async () => {
    const m = await f.media()
    const s = await f.series('S', { cover: m.id })
    await expect(payload.delete({ collection: 'media', id: m.id })).rejects.toBeDefined()
    await payload.update({ collection: 'series', id: s.id, data: { cover: null } })
    await expect(payload.delete({ collection: 'media', id: m.id })).resolves.toBeDefined()
  })
})
