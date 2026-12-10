import { describe, expect, it } from 'vitest'

import {
  isRichTextEmpty,
  projectShelf,
  type CatalogWork,
  type EditShelf,
  type ProjectionCatalog,
} from './project-shelf'
import type { VisualView } from './shared'

const shelfType = (id: number): VisualView => ({
  id,
  name: `Tipo ${id}`,
  category: 'shelf',
  status: 'active',
  states: [],
  shelfParts: null,
  backgroundMode: null,
  layers: [],
})

const work = (id: number, over: Partial<CatalogWork> = {}): CatalogWork => ({
  id,
  title: `Obra ${id}`,
  slug: `obra-${id}`,
  status: 'published',
  shortDescription: `Descripción ${id}`,
  year: 2020,
  image: null,
  area: 1,
  ...over,
})

const richText = (text: string) => ({
  root: {
    type: 'root',
    children: [{ type: 'paragraph', children: [{ type: 'text', text }] }],
  },
})

function catalog(over: Partial<ProjectionCatalog> = {}): ProjectionCatalog {
  return {
    area: { id: 1, status: 'active' },
    works: {
      10: work(10),
      11: work(11, { status: 'draft' }),
      21: work(21),
      22: work(22, { status: 'archived' }),
      23: work(23),
      24: work(24),
    },
    series: {
      5: {
        id: 5,
        title: 'Serie',
        slug: 'serie',
        status: 'published',
        works: [21, 22, 23, 24],
        shortDescription: 'De la serie',
      },
      6: {
        id: 6,
        title: 'Borrador',
        slug: 'borrador',
        status: 'draft',
        works: [21],
        shortDescription: null,
      },
    },
    visuals: { 7: shelfType(7), 8: shelfType(8) },
    defaultShelfType: shelfType(8),
    ...over,
  }
}

function shelf(over: Partial<EditShelf> = {}): EditShelf {
  return {
    id: 1,
    kind: 'work',
    work: 10,
    series: null,
    grid: { x: 0, y: 0, w: 6, h: 4 },
    text: {
      mode: 'auto',
      hasContent: true,
      custom: null,
      anchor: 'below',
      span: null,
      freeGrid: null,
    },
    items: [],
    maxVisible: null,
    shelfType: null,
    ...over,
  }
}

describe('projectShelf (A-43: one projection for the public room and the editor)', () => {
  it('AC-edit-09: a work shelf becomes a WorkShelfView with item adjustments and the auto text', () => {
    const view = projectShelf(
      shelf({ items: [{ work: 10, scale: 1.5, offsetX: 4, offsetY: -2 }] }),
      catalog(),
      'visitor',
    )
    expect(view).toMatchObject({
      id: 1,
      kind: 'work',
      grid: { x: 0, y: 0, w: 6, h: 4 },
      work: { id: 10, title: 'Obra 10', scale: 1.5, offsetX: 4, offsetY: -2 },
      text: { mode: 'auto', shortDescription: 'Descripción 10', anchor: 'below' },
    })
    // la tarjeta no arrastra el área (solo la usa la visibilidad)
    expect(view?.kind === 'work' && 'area' in view.work).toBe(false)
  })

  it('AC-edit-09 R-16: a draft work shelf is hidden for the visitor and drawn for the editor', () => {
    const s = shelf({ work: 11 })
    expect(projectShelf(s, catalog(), 'visitor')).toBeNull()
    const editor = projectShelf(s, catalog(), 'editor')
    expect(editor?.kind === 'work' && editor.work.status).toBe('draft')
  })

  it('AC-edit-09 R-16: a work shelf of a missing work is not drawn', () => {
    expect(projectShelf(shelf({ work: 99 }), catalog(), 'editor')).toBeNull()
    expect(projectShelf(shelf({ work: null }), catalog(), 'editor')).toBeNull()
  })

  it('AC-edit-09 R-16: in a non-active area the visitor sees no work shelf', () => {
    const c = catalog({ area: { id: 1, status: 'disabled' } })
    expect(projectShelf(shelf(), c, 'visitor')).toBeNull()
    expect(projectShelf(shelf(), c, 'editor')).not.toBeNull()
  })

  it('AC-edit-09 R-12 D-14: a series shelf hides unpublished works for the visitor, keeps order, applies maxVisible', () => {
    const s = shelf({
      id: 2,
      kind: 'series',
      work: null,
      series: 5,
      maxVisible: 2,
      // como lo deja el hook: un item por obra, en el orden del estante (AC-dom-16)
      items: [
        { work: 21, scale: 1, offsetX: 0, offsetY: 0 },
        { work: 22, scale: 1, offsetX: 0, offsetY: 0 },
        { work: 23, scale: 2, offsetX: 1, offsetY: 1 },
      ],
    })
    const visitor = projectShelf(s, catalog(), 'visitor')
    expect(visitor?.kind).toBe('series')
    if (visitor?.kind !== 'series') return
    expect(visitor.works.map((w) => w.id)).toEqual([21, 23])
    expect(visitor.works[1]).toMatchObject({ scale: 2, offsetX: 1, offsetY: 1 })
    expect(visitor.total).toBe(3)
    expect(visitor.hasMore).toBe(true)
    expect(visitor.series).toEqual({ id: 5, title: 'Serie', slug: 'serie', status: 'published' })
    expect(visitor.text?.shortDescription).toBe('De la serie')

    const editor = projectShelf(s, catalog(), 'editor')
    if (editor?.kind !== 'series') throw new Error('expected series')
    // el editor ve también la archivada, en su lugar
    expect(editor.works.map((w) => w.id)).toEqual([21, 22])
    expect(editor.total).toBe(4)
  })

  it('AC-edit-09 D-14: a series shelf draws its works in the shelf order, new ones at the end', () => {
    const s = shelf({
      id: 2,
      kind: 'series',
      work: null,
      series: 5,
      items: [{ work: 23, scale: 2, offsetX: 0, offsetY: 0 }],
    })
    const visitor = projectShelf(s, catalog(), 'visitor')
    if (visitor?.kind !== 'series') throw new Error('expected series')
    expect(visitor.works[0]).toMatchObject({ id: 23, scale: 2 })
    expect(visitor.works.map((w) => w.id).slice(1)).toEqual(
      visitor.works
        .map((w) => w.id)
        .slice(1)
        .sort((a, b) => a - b),
    )
  })

  it('AC-edit-09 R-16: a draft series shelf is hidden for the visitor, drawn for the editor', () => {
    const s = shelf({ kind: 'series', work: null, series: 6 })
    expect(projectShelf(s, catalog(), 'visitor')).toBeNull()
    expect(projectShelf(s, catalog(), 'editor')?.kind).toBe('series')
    expect(projectShelf(shelf({ kind: 'series', series: 404 }), catalog(), 'editor')).toBeNull()
  })

  it('AC-edit-09: series works missing from the catalog are skipped (the visitor cannot read them)', () => {
    const c = catalog()
    delete c.works[21]
    const v = projectShelf(shelf({ kind: 'series', work: null, series: 5 }), c, 'visitor')
    expect(v?.kind === 'series' && v.works.map((w) => w.id)).toEqual([23, 24])
  })

  it('AC-edit-09: an empty text is no plaque (auto without description, custom empty)', () => {
    const noAuto = catalog()
    noAuto.works[10] = work(10, { shortDescription: null })
    expect(projectShelf(shelf(), noAuto, 'visitor')?.text).toBeNull()

    const emptyCustom = shelf({
      text: {
        ...shelf().text,
        mode: 'custom',
        custom: { root: { type: 'root', children: [] } } as never,
      },
    })
    expect(projectShelf(emptyCustom, catalog(), 'visitor')?.text).toBeNull()

    const custom = shelf({
      text: {
        ...shelf().text,
        mode: 'custom',
        custom: richText('Hola') as never,
        anchor: 'free',
        span: 3,
        freeGrid: { x: 1, y: 2 },
      },
    })
    expect(projectShelf(custom, catalog(), 'visitor')?.text).toEqual({
      mode: 'custom',
      shortDescription: null,
      custom: richText('Hola'),
      anchor: 'free',
      span: 3,
      freeGrid: { x: 1, y: 2 },
    })
  })

  it('AC-edit-09 V-07: the shelf type falls back to the area default; an unknown type too', () => {
    expect(projectShelf(shelf({ shelfType: 7 }), catalog(), 'visitor')?.shelfType?.id).toBe(7)
    expect(projectShelf(shelf({ shelfType: null }), catalog(), 'visitor')?.shelfType?.id).toBe(8)
    expect(projectShelf(shelf({ shelfType: 99 }), catalog(), 'visitor')?.shelfType?.id).toBe(8)
    const noDefault = catalog({ defaultShelfType: null })
    expect(projectShelf(shelf(), noDefault, 'visitor')?.shelfType).toBeNull()
  })

  it('AC-edit-09: does not mutate its inputs', () => {
    const s = shelf({ kind: 'series', work: null, series: 5 })
    const c = catalog()
    const before = JSON.stringify([s, c])
    projectShelf(s, c, 'editor')
    expect(JSON.stringify([s, c])).toBe(before)
  })
})

describe('isRichTextEmpty', () => {
  it('treats a missing root, no children or only empty paragraphs as empty', () => {
    expect(isRichTextEmpty(null)).toBe(true)
    expect(isRichTextEmpty({ root: { children: [] } })).toBe(true)
    expect(isRichTextEmpty({ root: { children: [{ type: 'paragraph', children: [] }] } })).toBe(
      true,
    )
    expect(isRichTextEmpty(richText('x'))).toBe(false)
  })
})
