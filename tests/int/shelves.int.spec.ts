import { sql } from '@payloadcms/db-postgres'
import { getPayload, type Payload } from 'payload'
import config from '@/payload.config'
import { findUnplacedWorks } from '@/server/queries/unplaced'
import { factory } from '../helpers/factory'
import { resetContent } from '../helpers/reset'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'

let payload: Payload
let f: ReturnType<typeof factory>

/** El error de dominio llega como APIError 400 con el código en `data.code`. */
const rejectsWith = async (p: Promise<unknown>, code: string) => {
  await expect(p).rejects.toMatchObject({ status: 400, data: { code } })
}

/** Id de una relación (la Local API devuelve el documento poblado con depth por defecto). */
const rid = (v: unknown) => (typeof v === 'object' && v !== null ? (v as { id: number }).id : v)

describe('shelves hooks', () => {
  beforeAll(async () => {
    payload = await getPayload({ config: await config })
    f = factory(payload)
  })
  afterAll(async () => {
    await resetContent(payload)
    await payload?.destroy()
  })
  beforeEach(async () => {
    await resetContent(payload)
  })

  it('AC-dom-01: R-02 a work shelf without work, or with a series, is rejected', async () => {
    const area = await f.area()
    const series = await f.series('S')
    await rejectsWith(f.create('shelves', { area: area.id, kind: 'work' }), 'R-02_VIOLATION')
    const work = await f.work('O', area.id)
    await rejectsWith(
      f.create('shelves', { area: area.id, kind: 'work', work: work.id, series: series.id }),
      'R-02_VIOLATION',
    )
  })

  it('AC-dom-02: R-03 a work shelf in a different area than the work is rejected', async () => {
    const a1 = await f.area('A1')
    const a2 = await f.area('A2')
    const work = await f.work('O', a1.id)
    await rejectsWith(f.workShelf(a2.id, work.id), 'R-03_VIOLATION')
    await expect(f.workShelf(a1.id, work.id)).resolves.toBeDefined()
  })

  it('AC-dom-03: R-04 a second shelf for the same work is rejected', async () => {
    const a = await f.area()
    const work = await f.work('O', a.id)
    await f.workShelf(a.id, work.id)
    await rejectsWith(f.workShelf(a.id, work.id, { x: 12, y: 0, w: 4, h: 4 }), 'R-04_VIOLATION')
  })

  it('AC-dom-04: R-05 a series shelf needs a series and no work; any area is fine', async () => {
    const a = await f.area()
    const work = await f.work('O', a.id)
    const series = await f.series('S')
    await rejectsWith(f.create('shelves', { area: a.id, kind: 'series' }), 'R-05_VIOLATION')
    await rejectsWith(
      f.create('shelves', { area: a.id, kind: 'series', series: series.id, work: work.id }),
      'R-05_VIOLATION',
    )
    const other = await f.area('Otra')
    await expect(f.seriesShelf(other.id, series.id)).resolves.toBeDefined()
  })

  it('AC-dom-05: R-06 same series twice in one area is rejected; in another area accepted', async () => {
    const a1 = await f.area('A1')
    const a2 = await f.area('A2')
    const series = await f.series('S')
    await f.seriesShelf(a1.id, series.id)
    await rejectsWith(f.seriesShelf(a1.id, series.id, { x: 8, y: 0, w: 4, h: 4 }), 'R-06_VIOLATION')
    await expect(f.seriesShelf(a2.id, series.id)).resolves.toBeDefined()
  })

  it('AC-dom-06: the database rejects an incoherent kind/FK even if the hook is skipped', async () => {
    const a = await f.area()
    const series = await f.series('S')
    const shelf = await f.seriesShelf(a.id, series.id)
    // El int-test usa schema push: el CHECK de la migración manual no existe, se agrega solo acá.
    await payload.db.drizzle.execute(
      sql.raw(`ALTER TABLE "shelves" ADD CONSTRAINT "shelves_kind_check_test" CHECK (
        (kind = 'work' AND work_id IS NOT NULL AND series_id IS NULL)
        OR (kind = 'series' AND series_id IS NOT NULL AND work_id IS NULL))`),
    )
    try {
      await expect(
        payload.db.drizzle.execute(
          sql.raw(`UPDATE "shelves" SET series_id = NULL WHERE id = ${shelf.id}`),
        ),
      ).rejects.toThrow()
    } finally {
      await payload.db.drizzle.execute(
        sql.raw(`ALTER TABLE "shelves" DROP CONSTRAINT "shelves_kind_check_test"`),
      )
    }
  })

  it('AC-dom-07: A-31 grid out of 24 columns, w/h < 1 or non-integer is rejected', async () => {
    const a = await f.area()
    const series = await f.series('S')
    const make = (grid: Record<string, number>) =>
      f.create('shelves', { area: a.id, kind: 'series', series: series.id, grid })
    await rejectsWith(make({ x: 20, y: 0, w: 6, h: 4 }), 'GRID_OUT_OF_BOUNDS')
    await rejectsWith(make({ x: 0, y: 0, w: 0, h: 4 }), 'GRID_OUT_OF_BOUNDS')
    await rejectsWith(make({ x: 0, y: 0, w: 6, h: 0 }), 'GRID_OUT_OF_BOUNDS')
    await rejectsWith(make({ x: 0.5, y: 0, w: 6, h: 4 }), 'GRID_OUT_OF_BOUNDS')
    await expect(make({ x: 18, y: 0, w: 6, h: 4 })).resolves.toBeDefined()
  })

  it('AC-dom-08: A-31 overlapping shelves in one area are rejected; in another area accepted', async () => {
    const a1 = await f.area('A1')
    const a2 = await f.area('A2')
    const s1 = await f.series('S1')
    const s2 = await f.series('S2')
    await f.seriesShelf(a1.id, s1.id, { x: 0, y: 0, w: 6, h: 4 })
    await rejectsWith(f.seriesShelf(a1.id, s2.id, { x: 3, y: 2, w: 6, h: 4 }), 'GRID_OVERLAP')
    // tocarse en el borde no es pisarse
    await expect(f.seriesShelf(a1.id, s2.id, { x: 6, y: 0, w: 6, h: 4 })).resolves.toBeDefined()
    const s3 = await f.series('S3')
    await expect(f.seriesShelf(a2.id, s3.id, { x: 0, y: 0, w: 6, h: 4 })).resolves.toBeDefined()
  })

  it('AC-dom-08: moving a shelf onto another is rejected, onto itself is fine', async () => {
    const a = await f.area()
    const s1 = await f.series('S1')
    const s2 = await f.series('S2')
    const one = await f.seriesShelf(a.id, s1.id, { x: 0, y: 0, w: 6, h: 4 })
    const two = await f.seriesShelf(a.id, s2.id, { x: 6, y: 0, w: 6, h: 4 })
    await expect(
      payload.update({ collection: 'shelves', id: one.id, data: { grid: { x: 0, y: 2 } } }),
    ).resolves.toBeDefined()
    await rejectsWith(
      payload.update({ collection: 'shelves', id: two.id, data: { grid: { x: 2, y: 2 } } }),
      'GRID_OVERLAP',
    )
  })

  it('AC-dom-08: context.layoutValidated skips only the overlap check', async () => {
    const a = await f.area()
    const s1 = await f.series('S1')
    const s2 = await f.series('S2')
    await f.seriesShelf(a.id, s1.id, { x: 0, y: 0, w: 6, h: 4 })
    await expect(
      payload.create({
        collection: 'shelves',
        data: { area: a.id, kind: 'series', series: s2.id, grid: { x: 0, y: 0, w: 6, h: 4 } },
        context: { layoutValidated: true },
      } as never),
    ).resolves.toBeDefined()
    // los límites siguen valiendo
    const s3 = await f.series('S3')
    await rejectsWith(
      payload.create({
        collection: 'shelves',
        data: { area: a.id, kind: 'series', series: s3.id, grid: { x: 22, y: 0, w: 6, h: 4 } },
        context: { layoutValidated: true },
      } as never),
      'GRID_OUT_OF_BOUNDS',
    )
  })

  describe('AC-dom-09: A-31 el texto del estante también ocupa lugar', () => {
    /** El mensaje de dominio llega en `message` del APIError. */
    const rejectsOverlap = async (p: Promise<unknown>, text: string) => {
      await expect(p).rejects.toMatchObject({
        status: 400,
        data: { code: 'GRID_OVERLAP' },
        message: expect.stringContaining(text),
      })
    }

    it('a shelf cannot cover the text of another (below), naming it', async () => {
      const a = await f.area()
      const s1 = await f.series('Uno', { shortDescription: 'Texto de uno' })
      const s2 = await f.series('Dos')
      // texto de "Uno": por defecto abajo → filas 4 y 5
      await f.seriesShelf(a.id, s1.id, { x: 0, y: 0, w: 6, h: 4 })
      await rejectsOverlap(
        f.seriesShelf(a.id, s2.id, { x: 0, y: 5, w: 6, h: 4 }),
        'El estante pisa el texto del estante «Serie: Uno».',
      )
      // justo debajo del texto sí entra
      await expect(f.seriesShelf(a.id, s2.id, { x: 0, y: 6, w: 6, h: 4 })).resolves.toBeDefined()
    })

    it('the own text cannot cover another shelf (right)', async () => {
      const a = await f.area()
      const s1 = await f.series('Uno', { shortDescription: 'Texto de uno' })
      const s2 = await f.series('Dos')
      await f.seriesShelf(a.id, s2.id, { x: 6, y: 0, w: 6, h: 4 })
      await rejectsOverlap(
        f.create('shelves', {
          area: a.id,
          kind: 'series',
          series: s1.id,
          grid: { x: 0, y: 0, w: 6, h: 4 },
          text: { anchor: 'right' },
        }),
        'El texto de este estante pisa al estante «Serie: Dos».',
      )
    })

    it('a shelf without a drawn text (no description) leaves its cells free', async () => {
      const a = await f.area()
      const s1 = await f.series('Uno') // sin descripción corta → sin cartela
      const s2 = await f.series('Dos')
      await f.seriesShelf(a.id, s1.id, { x: 0, y: 0, w: 6, h: 4 })
      await expect(f.seriesShelf(a.id, s2.id, { x: 0, y: 4, w: 6, h: 4 })).resolves.toBeDefined()
    })

    it('a custom text counts when it has content; free anchor uses freeGrid', async () => {
      const a = await f.area()
      const s1 = await f.series('Uno')
      const s2 = await f.series('Dos')
      const custom = {
        root: {
          type: 'root',
          version: 1,
          direction: null,
          format: '',
          indent: 0,
          children: [
            {
              type: 'paragraph',
              version: 1,
              direction: null,
              format: '',
              indent: 0,
              children: [{ type: 'text', version: 1, text: 'Hola', format: 0, mode: 'normal' }],
            },
          ],
        },
      }
      await f.create('shelves', {
        area: a.id,
        kind: 'series',
        series: s1.id,
        grid: { x: 0, y: 0, w: 4, h: 2 },
        text: { mode: 'custom', custom, anchor: 'free', freeGrid: { x: 10, y: 0, w: 4, h: 2 } },
      })
      await rejectsOverlap(
        f.seriesShelf(a.id, s2.id, { x: 12, y: 1, w: 4, h: 2 }),
        'El estante pisa el texto del estante',
      )
    })

    it('editing only the text anchor re-validates the overlap', async () => {
      const a = await f.area()
      const s1 = await f.series('Uno', { shortDescription: 'Texto de uno' })
      const s2 = await f.series('Dos')
      const one = await f.seriesShelf(a.id, s1.id, { x: 0, y: 0, w: 6, h: 4 })
      await f.seriesShelf(a.id, s2.id, { x: 6, y: 0, w: 6, h: 4 })
      await rejectsOverlap(
        payload.update({ collection: 'shelves', id: one.id, data: { text: { anchor: 'right' } } }),
        'El texto de este estante pisa al estante',
      )
    })
  })

  it('AC-dom-01: the shelf label follows the work or series title', async () => {
    const a = await f.area()
    const work = await f.work('Vieja', a.id)
    const series = await f.series('Serie vieja')
    const ws = await f.workShelf(a.id, work.id)
    const ss = await f.seriesShelf(a.id, series.id, { x: 8, y: 0, w: 4, h: 4 })
    expect(ws.label).toBe('Obra: Vieja')
    expect(ss.label).toBe('Serie: Serie vieja')
    await payload.update({ collection: 'works', id: work.id, data: { title: 'Nueva' } })
    await payload.update({ collection: 'series', id: series.id, data: { title: 'Serie nueva' } })
    expect((await payload.findByID({ collection: 'shelves', id: ws.id })).label).toBe('Obra: Nueva')
    expect((await payload.findByID({ collection: 'shelves', id: ss.id })).label).toBe(
      'Serie: Serie nueva',
    )
  })

  it('AC-dom-22: R-11 deleting a shelf leaves the work intact and it shows up as unplaced', async () => {
    const a = await f.area()
    const media = await f.media()
    const work = await f.work('O', a.id, {
      status: 'published',
      images: [{ media: media.id, role: 'principal' }],
    })
    const series = await f.series('S', { works: [work.id] })
    const shelf = await f.workShelf(a.id, work.id)
    expect(await findUnplacedWorks(payload)).toEqual([])
    await payload.delete({ collection: 'shelves', id: shelf.id })
    const found = await payload.findByID({ collection: 'works', id: work.id, depth: 0 })
    expect(found.status).toBe('published')
    expect(await findUnplacedWorks(payload)).toEqual([work.id])
    const s = await payload.findByID({ collection: 'series', id: series.id, depth: 0 })
    expect(s.works).toEqual([work.id])
  })

  it('AC-dom-16: A-11 D-14 a series shelf keeps one item per series member, in shelf order, keeping settings', async () => {
    const a = await f.area()
    const [w1, w2, w3] = [
      await f.work('O1', a.id),
      await f.work('O2', a.id),
      await f.work('O3', a.id),
    ]
    const series = await f.series('S', { works: [w1.id, w2.id] })
    // al crear: items vacíos -> un item por miembro con valores por defecto
    const shelf = await f.seriesShelf(a.id, series.id)
    expect(shelf.items?.map((i) => [rid(i.work), i.scale, i.offsetX, i.offsetY])).toEqual([
      [w1.id, 1, 0, 0],
      [w2.id, 1, 0, 0],
    ])
    // items a mano: conserva escala/offset y el orden del estante, descarta los ajenos y agrega al
    // final (en el orden de la serie) los miembros que faltan
    const updated = await payload.update({
      collection: 'shelves',
      id: shelf.id,
      data: {
        items: [
          { work: w3.id, scale: 2 },
          { work: w2.id, scale: 1.5, offsetX: 10, offsetY: -5 },
        ],
      },
    })
    expect(updated.items?.map((i) => [rid(i.work), i.scale, i.offsetX, i.offsetY])).toEqual([
      [w2.id, 1.5, 10, -5],
      [w1.id, 1, 0, 0],
    ])
    // el orden elegido sobrevive a otro guardado
    const again = await payload.update({
      collection: 'shelves',
      id: shelf.id,
      data: { maxVisible: 1 },
    })
    expect(again.items?.map((i) => rid(i.work))).toEqual([w2.id, w1.id])
  })

  it('AC-dom-17: A-11 a work shelf has at most one item, for its own work', async () => {
    const a = await f.area()
    const w = await f.work('O', a.id)
    const other = await f.work('Otra', a.id)
    const shelf = await f.create('shelves', {
      area: a.id,
      kind: 'work',
      work: w.id,
      grid: { x: 0, y: 0, w: 6, h: 4 },
      items: [
        { work: other.id, scale: 3 },
        { work: w.id, scale: 2, offsetX: 4 },
        { work: w.id, scale: 1 },
      ],
    })
    expect(shelf.items?.map((i) => rid(i.work))).toEqual([w.id])
  })

  describe("AC-save-15: A-44' every layout write outside saveAreaLayout bumps layoutVersion", () => {
    /** La versión del área, leída de la base. */
    const version = async (id: number) =>
      Number((await payload.findByID({ collection: 'areas', id, depth: 0 })).layoutVersion ?? 0)

    it('AC-save-15: creating, moving and deleting a shelf from the admin bumps its area', async () => {
      const a = await f.area()
      const work = await f.work('O', a.id)
      expect(await version(a.id)).toBe(0)
      const shelf = await f.workShelf(a.id, work.id)
      expect(await version(a.id)).toBe(1)
      await payload.update({
        collection: 'shelves',
        id: shelf.id,
        data: { grid: { x: 2, y: 0, w: 6, h: 4 } },
      })
      expect(await version(a.id)).toBe(2)
      await payload.update({ collection: 'shelves', id: shelf.id, data: { maxVisible: null } })
      // nada del layout cambió: no sube
      expect(await version(a.id)).toBe(2)
      await payload.update({
        collection: 'shelves',
        id: shelf.id,
        data: { text: { anchor: 'right', span: 3 } },
      })
      expect(await version(a.id)).toBe(3)
      await payload.update({
        collection: 'shelves',
        id: shelf.id,
        data: { items: [{ work: work.id, scale: 2, offsetX: 5, offsetY: 0 }] },
      })
      expect(await version(a.id)).toBe(4)
      await payload.delete({ collection: 'shelves', id: shelf.id })
      expect(await version(a.id)).toBe(5)
    })

    it('AC-save-15: moving a series shelf to another area bumps both areas', async () => {
      const a1 = await f.area('A1')
      const a2 = await f.area('A2')
      const series = await f.series('S')
      const shelf = await f.seriesShelf(a1.id, series.id)
      expect([await version(a1.id), await version(a2.id)]).toEqual([1, 0])
      await payload.update({ collection: 'shelves', id: shelf.id, data: { area: a2.id } })
      expect([await version(a1.id), await version(a2.id)]).toEqual([2, 1])
    })

    it('AC-save-15: a title change (only the label) does not bump; a series membership change does', async () => {
      const a = await f.area()
      const w1 = await f.work('O1', a.id)
      const w2 = await f.work('O2', a.id)
      const series = await f.series('S', { works: [w1.id] })
      await f.workShelf(a.id, w1.id)
      await f.seriesShelf(a.id, series.id, { x: 8, y: 0, w: 6, h: 4 })
      expect(await version(a.id)).toBe(2)
      await payload.update({ collection: 'works', id: w1.id, data: { title: 'Nuevo título' } })
      await payload.update({ collection: 'series', id: series.id, data: { title: 'Serie nueva' } })
      expect(await version(a.id)).toBe(2)
      // AC-dom-18: reconciliar items al cambiar las obras de la serie sí cuenta (decisión 2)
      await payload.update({ collection: 'series', id: series.id, data: { works: [w1.id, w2.id] } })
      expect(await version(a.id)).toBe(3)
    })

    it('AC-save-15: writes with context.layoutSave (saveAreaLayout) do not bump', async () => {
      const a = await f.area()
      const work = await f.work('O', a.id)
      const shelf = await f.workShelf(a.id, work.id)
      expect(await version(a.id)).toBe(1)
      await payload.update({
        collection: 'shelves',
        id: shelf.id,
        data: { grid: { x: 4, y: 0, w: 6, h: 4 } },
        context: { layoutSave: true },
      })
      await payload.delete({ collection: 'shelves', id: shelf.id, context: { layoutSave: true } })
      expect(await version(a.id)).toBe(1)
    })

    it("AC-save-15: A-44' saving the area form (stale layoutVersion) never rolls the version back", async () => {
      const a = await f.area()
      const work = await f.work('O', a.id)
      await f.workShelf(a.id, work.id)
      expect(await version(a.id)).toBe(1)
      await payload.update({
        collection: 'areas',
        id: a.id,
        data: { name: 'Sala renombrada', layoutVersion: 0 },
      })
      expect(await version(a.id)).toBe(1)
    })

    it('AC-save-15: the bump is part of the write transaction (a failed write does not bump)', async () => {
      const a = await f.area()
      const work = await f.work('O', a.id)
      const shelf = await f.workShelf(a.id, work.id)
      await f.workShelf(a.id, (await f.work('P', a.id)).id, { x: 12, y: 0, w: 6, h: 4 })
      const before = await version(a.id)
      // se pisa con el otro estante: el hook de validación rechaza y nada sube
      await rejectsWith(
        payload.update({
          collection: 'shelves',
          id: shelf.id,
          data: { grid: { x: 12, y: 0, w: 6, h: 4 } },
        }),
        'GRID_OVERLAP',
      )
      expect(await version(a.id)).toBe(before)
      // la columna se puede leer como número también con SQL (numeric → string en node-postgres)
      const res = (await payload.db.drizzle.execute(
        sql`SELECT layout_version FROM areas WHERE id = ${a.id}`,
      )) as unknown as { rows: { layout_version: string }[] }
      expect(Number(res.rows[0].layout_version)).toBe(before)
    })
  })
})
