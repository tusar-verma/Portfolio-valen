import { getPayload, type Payload } from 'payload'
import config from '@/payload.config'
import { factory } from '../helpers/factory'
import { publishedWork, resetPublic } from '../helpers/public'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'

import { loadStorage } from '@/server/queries/storage'

let payload: Payload
let f: ReturnType<typeof factory>
let mediaId: number

async function archive(id: number, showInStorage: boolean) {
  await payload.update({ collection: 'works', id, data: { status: 'archived', showInStorage } })
}

describe('loadStorage', () => {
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
    mediaId = (await f.media()).id
  })

  it('AC-storage-03: disabled storage is null with the storage tag', async () => {
    const r = await loadStorage(payload)
    expect(r.data).toBeNull()
    expect(r.tags).toEqual(['storage'])
  })

  it('AC-storage-01 R-12: only archived works with showInStorage, newest year first', async () => {
    await payload.updateGlobal({ slug: 'storage', data: { enabled: true } })
    const a = await f.area('Sala')
    const shown1 = await publishedWork(f, mediaId, 'Vieja', a.id, { date: { year: 2010 } })
    const shown2 = await publishedWork(f, mediaId, 'Nueva', a.id, { date: { year: 2022 } })
    const hidden = await publishedWork(f, mediaId, 'Sin marca', a.id)
    const published = await publishedWork(f, mediaId, 'Publicada', a.id)
    await archive(shown1.id, true)
    await archive(shown2.id, true)
    await archive(hidden.id, false)
    const r = await loadStorage(payload)
    expect(r.data?.works.map((w) => w.title)).toEqual(['Nueva', 'Vieja'])
    expect(r.data?.works.some((w) => w.id === hidden.id || w.id === published.id)).toBe(false)
    expect(r.data?.works[0]?.image?.media.id).toBe(mediaId)
  })

  it('AC-storage-02 R-16: returned works carry only title, year, technique and image (closed select)', async () => {
    await payload.updateGlobal({ slug: 'storage', data: { enabled: true } })
    const a = await f.area('Sala')
    const w = await publishedWork(f, mediaId, 'Guardada', a.id, {
      technique: 'Grabado',
      shortDescription: 'secreto',
      date: { year: 2001 },
    })
    await archive(w.id, true)
    const r = await loadStorage(payload)
    const item = r.data?.works[0] as unknown as Record<string, unknown>
    expect(Object.keys(item).sort()).toEqual(['id', 'image', 'technique', 'title', 'year'])
    expect(item.technique).toBe('Grabado')
    expect(JSON.stringify(r.data)).not.toContain('secreto')
    expect(JSON.stringify(r.data)).not.toContain(w.slug as string)
  })

  it('AC-storage-05: tags include storage, works and the media drawn', async () => {
    await payload.updateGlobal({ slug: 'storage', data: { enabled: true } })
    const a = await f.area('Sala')
    const w = await publishedWork(f, mediaId, 'G', a.id)
    await archive(w.id, true)
    const r = await loadStorage(payload)
    expect(r.tags).toEqual(['storage', 'works', `media:${mediaId}`])
    // habilitado y vacío: data con lista vacía
    await payload.update({ collection: 'works', id: w.id, data: { showInStorage: false } })
    expect((await loadStorage(payload)).data?.works).toEqual([])
  })
})
