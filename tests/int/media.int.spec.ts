import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { getPayload, type Payload } from 'payload'
import config from '@/payload.config'
import { MAX_UPLOAD_BYTES } from '@/lib/upload-limits'
import { factory, TINY_PNG } from '../helpers/factory'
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

  // M3 (revisión de subidas): el tope de 60 MB lo exigen la URL firmada y el multipart, pero no la
  // Local API ni el `POST /api/media` de clientUploads (el tamaño lo dice el cliente y el archivo ya
  // está en R2). El hook `rejectOversizedUpload` lo exige antes de procesar con sharp.
  describe('media size limit (decision 15, A-50)', () => {
    const tooBig = MAX_UPLOAD_BYTES + 1

    it('AC-flow-45: a file over the limit is rejected with a Spanish message (declared size)', async () => {
      const create = payload.create({
        collection: 'media',
        data: { alt: 'enorme' },
        file: { data: TINY_PNG, mimetype: 'image/png', name: 'enorme.png', size: tooBig },
      })
      await expect(create).rejects.toMatchObject({
        status: 413,
        data: { code: 'MEDIA_TOO_LARGE' },
      })
      await expect(create).rejects.toThrow(/«enorme\.png» pesa .* y el máximo es 60 MB/)
      expect((await payload.count({ collection: 'media' })).totalDocs).toBe(0)
    })

    it('AC-flow-45: the real size on disk counts even if the declared one is small (client upload)', async () => {
      const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'museo-big-'))
      const tempFilePath = path.join(dir, 'grande.png')
      const handle = await fs.open(tempFilePath, 'w')
      await handle.truncate(tooBig)
      await handle.close()
      try {
        await expect(
          payload.create({
            collection: 'media',
            data: { alt: 'grande' },
            file: {
              data: Buffer.alloc(0),
              mimetype: 'image/png',
              name: 'grande.png',
              size: 100,
              tempFilePath,
            },
          }),
        ).rejects.toMatchObject({ status: 413 })
      } finally {
        await fs.rm(dir, { recursive: true, force: true })
      }
    })

    it('AC-flow-45: replacing the file of an existing medium is checked too; within the limit it works', async () => {
      const m = await f.media('chica.png')
      await expect(
        payload.update({
          collection: 'media',
          id: m.id,
          data: {},
          file: { data: TINY_PNG, mimetype: 'image/png', name: 'otra.png', size: tooBig },
        }),
      ).rejects.toMatchObject({ status: 413 })
      expect((await payload.findByID({ collection: 'media', id: m.id })).filename).toBe('chica.png')
    })
  })
})
