import { getPayload, type Payload } from 'payload'
import config from '@/payload.config'
import { factory, seedAdmin } from '../helpers/factory'
import { publishedWork, resetPublic } from '../helpers/public'
import type { Viewer } from '@/server/queries/shared'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'

import { loadArea } from '@/server/queries/area'
import { loadSeries } from '@/server/queries/series'
import { loadSite } from '@/server/queries/site'
import { loadWork } from '@/server/queries/work'
import { readFileSync, readdirSync } from 'node:fs'
import path from 'node:path'

let payload: Payload
let f: ReturnType<typeof factory>
let mediaId: number
let editor: Viewer

describe('queries visibility (AC-pub-01, AC-pub-19)', () => {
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
    mediaId = (await f.media()).id
  })

  it('AC-pub-01 R-16: visitors never get hidden content; the editor gets everything with its status', async () => {
    const on = await f.area('Sala')
    const off = await f.area('Off', 'disabled')
    const draft = await f.work('Borrador', on.id)
    const hiddenWork = await publishedWork(f, mediaId, 'Oculta', off.id)
    const draftSeries = await f.series('Serie', { works: [draft.id] })
    for (const [load, slug] of [
      [(v?: Viewer) => loadArea(payload, { slug: off.slug as string }, v), off.slug],
      [(v?: Viewer) => loadWork(payload, { slug: draft.slug as string }, v), draft.slug],
      [(v?: Viewer) => loadWork(payload, { slug: hiddenWork.slug as string }, v), hiddenWork.slug],
      [
        (v?: Viewer) => loadSeries(payload, { slug: draftSeries.slug as string }, v),
        draftSeries.slug,
      ],
    ] as const) {
      expect(slug).toBeTruthy()
      expect((await load()).data).toBeNull()
      expect((await load({ kind: 'visitor' })).data).toBeNull()
      expect((await load(editor)).data).not.toBeNull()
    }
  })

  it('AC-pub-19: the query layer does not use use cache', () => {
    const dir = path.join(process.cwd(), 'src/server/queries')
    for (const file of readdirSync(dir).filter((n) => n.endsWith('.ts'))) {
      expect(readFileSync(path.join(dir, file), 'utf8'), file).not.toMatch(/^\s*['"]use cache['"]/m)
    }
  })

  it('AC-pub-02: loadSite returns the title, description and the site tag', async () => {
    await payload.updateGlobal({
      slug: 'site',
      data: { title: 'Mi museo', seo: { description: 'desc', image: mediaId } },
    })
    const r = await loadSite(payload)
    expect(r.data).toMatchObject({ title: 'Mi museo', description: 'desc' })
    expect(r.data?.image?.id).toBe(mediaId)
    expect(r.tags).toEqual(['site', `media:${mediaId}`])
  })
})
