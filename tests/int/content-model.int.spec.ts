import { getPayload, type CollectionSlug, type DataFromCollectionSlug, type Payload } from 'payload'
import config from '@/payload.config'
import { resetContent } from '../helpers/reset'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'

let payload: Payload
let admin: Awaited<ReturnType<Payload['create']>> & { collection?: string }

// Los campos con default (status, layoutVersion…) salen requeridos en los tipos de create: se saltea.
const create = <S extends CollectionSlug>(collection: S, data: Record<string, unknown>) =>
  payload.create({ collection, data } as never) as Promise<DataFromCollectionSlug<S>>

const newArea = (name = 'Sala') => create('areas', { name })
const newWork = (title: string, area: number) => create('works', { title, area })
const newVisual = (name: string, category: 'door' | 'background' | 'shelf') =>
  create('visual-objects', { name, category })

describe('content model', () => {
  beforeAll(async () => {
    payload = await getPayload({ config: await config })
  })

  afterAll(async () => {
    await resetContent(payload)
    await payload?.destroy()
  })

  beforeEach(async () => {
    await resetContent(payload)
    await payload.delete({ collection: 'users', where: { email: { equals: 'admin@test.dev' } } })
    admin = await create('users', { email: 'admin@test.dev', password: 'secret-123' })
  })

  it('AC-cm-03: slug from title, accents stripped, -2 on duplicate', async () => {
    const area = await newArea()
    const a = await newWork('Árbol de Mañana', area.id)
    const b = await newWork('Árbol de Mañana', area.id)
    expect(a.slug).toBe('arbol-de-manana')
    expect(b.slug).toBe('arbol-de-manana-2')
  })

  it('AC-cm-03: a typed slug is normalized and made unique too', async () => {
    const area = await newArea()
    await newWork('Uno', area.id)
    const w = await create('works', { title: 'Dos', area: area.id, slug: 'Uno' })
    expect(w.slug).toBe('uno-2')
    const updated = await payload.update({ collection: 'works', id: w.id, data: { title: 'Dos' } })
    expect(updated.slug).toBe('uno-2')
  })

  it('AC-cm-04: new area is disabled with layoutVersion 0', async () => {
    const area = await newArea()
    expect(area.status).toBe('disabled')
    expect(area.layoutVersion).toBe(0)
  })

  it('AC-dom-28: R-14 an area moves freely between active, disabled and archived', async () => {
    const area = await newArea()
    for (const status of ['active', 'archived', 'disabled', 'archived', 'active'] as const) {
      const updated = await payload.update({ collection: 'areas', id: area.id, data: { status } })
      expect(updated.status).toBe(status)
    }
  })

  it('AC-cm-02: area door must be a door visual object (filterOptions)', async () => {
    const bg = await newVisual('Fondo', 'background')
    const door = await newVisual('Puerta', 'door')
    await expect(create('areas', { name: 'X', door: bg.id })).rejects.toThrow()
    const ok = await create('areas', { name: 'Y', door: door.id })
    expect(ok.id).toBeDefined()
  })

  it('AC-dom-10: R-07 one work in 12 series -> works.series returns all 12 (S-2)', async () => {
    const area = await newArea()
    const work = await newWork('Obra', area.id)
    for (let i = 0; i < 12; i++) {
      await create('series', { title: `Serie ${i}`, works: [work.id] })
    }
    const found = await payload.findByID({ collection: 'works', id: work.id, depth: 0 })
    expect(found.series?.docs).toHaveLength(12)
  })

  it('AC-dom-03: a second shelf for the same work fails (unique work)', async () => {
    const area = await newArea()
    const work = await newWork('Obra', area.id)
    await create('shelves', { area: area.id, kind: 'work', work: work.id })
    await expect(
      create('shelves', { area: area.id, kind: 'work', work: work.id }),
    ).rejects.toThrow()
  })

  it('AC-dom-05: same series twice in one area fails; in another area succeeds', async () => {
    const a1 = await newArea('A1')
    const a2 = await newArea('A2')
    const series = await create('series', { title: 'S' })
    const make = (area: number) => create('shelves', { area, kind: 'series', series: series.id })
    await make(a1.id)
    await expect(make(a1.id)).rejects.toThrow()
    await expect(make(a2.id)).resolves.toBeDefined()
  })

  it('AC-dom-27: an admin cannot delete works or areas (A-41)', async () => {
    const area = await newArea()
    const work = await newWork('Obra', area.id)
    const user = { ...admin, collection: 'users' } as never
    await expect(
      payload.delete({ collection: 'works', id: work.id, overrideAccess: false, user }),
    ).rejects.toThrow()
    await expect(
      payload.delete({ collection: 'areas', id: area.id, overrideAccess: false, user }),
    ).rejects.toThrow()
  })
})
