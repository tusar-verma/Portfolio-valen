/**
 * `loadAreaEditState` (spec `edit-mode.md`, AC-edit-09): campos crudos para el modo edición, con
 * borradores (R-16), y la paridad de `projectShelf` con `loadArea` (A-43).
 */

import { getPayload, type Payload } from 'payload'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'

import { readingOrder } from '@/domain/grid'
import config from '@/payload.config'
import { loadArea } from '@/server/queries/area'
import { loadAreaEditState } from '@/server/queries/area-edit'
import { projectShelf } from '@/server/queries/project-shelf'
import type { Viewer } from '@/server/queries/shared'

import { factory, seedAdmin } from '../helpers/factory'
import { publishedWork, resetPublic } from '../helpers/public'

let payload: Payload
let f: ReturnType<typeof factory>
let mediaId: number
let editor: Viewer

const paragraph = (text: string) => ({
  root: {
    type: 'root',
    format: '',
    indent: 0,
    version: 1,
    direction: 'ltr',
    children: [
      {
        type: 'paragraph',
        format: '',
        indent: 0,
        version: 1,
        direction: 'ltr',
        textFormat: 0,
        children: [
          { type: 'text', text, format: 0, detail: 0, mode: 'normal', style: '', version: 1 },
        ],
      },
    ],
  },
})

/** Una sala con un estante de obra en borrador, uno publicado y uno de serie con una obra en borrador. */
async function seedRoom(status: 'active' | 'disabled' = 'active') {
  const a = await f.area('Sala', status)
  const draft = await f.work('Borrador', a.id, { shortDescription: 'Corta del borrador' })
  const draftShelf = await f.workShelf(a.id, draft.id, { x: 0, y: 0, w: 6, h: 4 })
  const ok = await publishedWork(f, mediaId, 'Visible', a.id) // sin descripción
  const okShelf = await f.workShelf(a.id, ok.id, { x: 12, y: 0, w: 6, h: 4 })
  const w1 = await publishedWork(f, mediaId, 'Uno', a.id, { shortDescription: 'Uno corta' })
  const w2 = await f.work('Dos borrador', a.id)
  const w3 = await publishedWork(f, mediaId, 'Tres', a.id)
  const s = await f.series('Serie', {
    status: 'published',
    works: [w1.id, w2.id, w3.id],
    shortDescription: 'De la serie',
  })
  const seriesShelf = await f.seriesShelf(a.id, s.id, { x: 0, y: 8, w: 12, h: 4 })
  await payload.update({
    collection: 'shelves',
    id: seriesShelf.id,
    data: { maxVisible: 2, items: [{ work: w3.id, scale: 1.5, offsetX: 3, offsetY: -1 }] },
  })
  return { a, draft, draftShelf, ok, okShelf, w1, w2, w3, s, seriesShelf }
}

describe('loadAreaEditState', () => {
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

  it('AC-edit-09 A-44: returns the area with its layoutVersion, and null for a missing slug', async () => {
    const { a } = await seedRoom()
    const state = await loadAreaEditState(payload, { slug: a.slug as string }, editor)
    expect(state?.area).toMatchObject({ id: a.id, slug: a.slug, name: 'Sala', status: 'active' })
    expect(typeof state?.area.layoutVersion).toBe('number')
    expect(await loadAreaEditState(payload, { slug: 'no-existe' }, editor)).toBeNull()
  })

  it('AC-edit-09 R-16: shows drafts with their status, and a disabled area too', async () => {
    const { a, draft, draftShelf, w2, s } = await seedRoom('disabled')
    const state = await loadAreaEditState(payload, { slug: a.slug as string }, editor)
    expect(state?.area.status).toBe('disabled')
    expect(state?.shelves).toHaveLength(3)
    expect(state?.shelves.find((x) => x.id === draftShelf.id)?.work).toBe(draft.id)
    expect(state?.catalog.works[draft.id]?.status).toBe('draft')
    expect(state?.catalog.works[w2.id]?.status).toBe('draft')
    // todas las obras de la serie, en su orden, de cualquier estado
    expect(state?.catalog.series[s.id]?.works).toHaveLength(3)
    expect(state?.catalog.series[s.id]?.works[1]).toBe(w2.id)
  })

  it('AC-edit-09: returns the raw plaque even when it is empty, and the raw items and maxVisible', async () => {
    const { a, okShelf, draftShelf, seriesShelf, w1, w2, w3 } = await seedRoom()
    await payload.update({
      collection: 'shelves',
      id: draftShelf.id,
      data: {
        text: { mode: 'custom', custom: paragraph('Hola') as never, anchor: 'right', span: 3 },
      },
    })
    const state = await loadAreaEditState(payload, { slug: a.slug as string }, editor)
    const byId = (id: number) => state!.shelves.find((x) => x.id === id)!

    // auto sin descripción: no se dibuja, pero el editor recibe la cartela cruda
    expect(byId(okShelf.id).text).toEqual({
      mode: 'auto',
      hasContent: false,
      custom: null,
      anchor: 'below',
      span: null,
      freeGrid: null,
    })
    expect(byId(draftShelf.id).text).toMatchObject({
      mode: 'custom',
      hasContent: true,
      anchor: 'right',
      span: 3,
    })
    // los items guardados tal cual (el hook del estante ya los reconcilia con la serie)
    const series = byId(seriesShelf.id)
    expect(series).toMatchObject({
      kind: 'series',
      maxVisible: 2,
      text: { mode: 'auto', hasContent: true },
    })
    // AC-dom-13: w3 ya estaba en items (va primero); w1 y w2 se agregan al final
    expect(series.items.map((i) => i.work)).toEqual([w3.id, w1.id, w2.id])
    expect(series.items.find((i) => i.work === w3.id)).toEqual({
      work: w3.id,
      scale: 1.5,
      offsetX: 3,
      offsetY: -1,
    })
  })

  it('AC-edit-09 F-12: lists the non-archived shelf types that can be drawn', async () => {
    const { a } = await seedRoom()
    const states = [{ name: 'idle', media: mediaId }]
    const t1 = await f.create('visual-objects', { name: 'B Tabla', category: 'shelf', states })
    const t2 = await f.create('visual-objects', { name: 'A Repisa', category: 'shelf', states })
    // archivar al crear choca con el guardia de uso (id todavía sin asignar): se archiva después
    const old = await f.create('visual-objects', { name: 'Vieja', category: 'shelf', states })
    await payload.update({ collection: 'visual-objects', id: old.id, data: { status: 'archived' } })
    await f.create('visual-objects', { name: 'Puerta', category: 'door', states })
    await f.create('visual-objects', { name: 'Sin estados', category: 'shelf' })
    // V-07: un estante dibujado con sus partes (sin estados, como el del seed) también se dibuja
    const parts = await f.create('visual-objects', {
      name: 'C Partes',
      category: 'shelf',
      shelfParts: { left: mediaId, middle: mediaId, right: mediaId, supportLineY: 40 },
    })

    const state = await loadAreaEditState(payload, { slug: a.slug as string }, editor)
    expect(state?.catalog.shelfTypes.map((t) => t.id)).toEqual([t2.id, t1.id, parts.id])
  })

  it('AC-edit-09: is never cached: a change written by the Local API shows up on the next call', async () => {
    const { a, okShelf } = await seedRoom()
    const before = await loadAreaEditState(payload, { slug: a.slug as string }, editor)
    expect(before?.shelves.find((x) => x.id === okShelf.id)?.grid.x).toBe(12)
    await payload.update({
      collection: 'shelves',
      id: okShelf.id,
      data: { grid: { x: 18, y: 0, w: 6, h: 4 } },
    })
    const after = await loadAreaEditState(payload, { slug: a.slug as string }, editor)
    expect(after?.shelves.find((x) => x.id === okShelf.id)?.grid.x).toBe(18)
  })

  it('AC-edit-09 A-43: projectShelf over the edit state equals loadArea, for the visitor and the editor', async () => {
    const { a } = await seedRoom()
    const state = (await loadAreaEditState(payload, { slug: a.slug as string }, editor))!
    const project = (viewer: 'visitor' | 'editor') =>
      readingOrder(state.shelves.flatMap((s) => projectShelf(s, state.catalog, viewer) ?? []))

    const asEditor = await loadArea(payload, { slug: a.slug as string }, editor)
    expect(project('editor')).toEqual(asEditor.data?.shelves)

    const asVisitor = await loadArea(payload, { slug: a.slug as string })
    expect(asVisitor.data?.shelves.length).toBe(2) // sin el estante en borrador
    expect(project('visitor')).toEqual(asVisitor.data?.shelves)
  })
})
