import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { getPayload, type Payload } from 'payload'
import config from '@/payload.config'
import { formatIssue, importDir } from '../../scripts/seed/import-lib'
import { TINY_PNG } from '../helpers/factory'
import { resetContent } from '../helpers/reset'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'

const FIXTURE = path.join(process.cwd(), 'tests', 'fixtures', 'import')

let payload: Payload
const total = async () =>
  (await payload.count({ collection: 'works' })).totalDocs +
  (await payload.count({ collection: 'areas' })).totalDocs +
  (await payload.count({ collection: 'media' })).totalDocs +
  (await payload.count({ collection: 'tags' })).totalDocs

describe('seed:import', () => {
  beforeAll(async () => {
    payload = await getPayload({ config: await config })
  })
  afterAll(async () => {
    await resetContent(payload)
    await payload?.destroy()
  })
  beforeEach(async () => {
    await resetContent(payload)
  })

  it('A-24: imports areas (disabled), works, images, tags and Lexical descriptions', async () => {
    const r = await importDir(payload, FIXTURE)
    expect(r.issues).toEqual([])

    const areas = await payload.find({ collection: 'areas', depth: 0, pagination: false })
    expect(areas.docs.map((a) => [a.slug, a.status]).sort()).toEqual([
      ['dibujo', 'disabled'],
      ['pintura', 'disabled'],
    ])

    const mar = (
      await payload.find({ collection: 'works', where: { slug: { equals: 'mar-azul' } }, depth: 1 })
    ).docs[0]!
    expect(mar.status).toBe('published')
    expect(mar.images).toHaveLength(2)
    expect(mar.images?.[0]).toMatchObject({ role: 'principal', caption: 'Vista general' })
    expect(mar.date).toMatchObject({ year: 2024, month: 5 })
    expect(mar.tags).toHaveLength(2)
    const root = (mar.description as { root: { children: unknown[] } }).root
    expect(root.children).toHaveLength(2)

    // sin images: en el yml → todas por orden, la primera principal, el resto detalle
    const boceto = (
      await payload.find({
        collection: 'works',
        where: { slug: { equals: 'boceto-uno' } },
        depth: 0,
      })
    ).docs[0]!
    expect(boceto.status).toBe('draft')
    expect(boceto.images?.map((i) => i.role)).toEqual(['principal', 'detalle'])
    expect(boceto.date?.circa).toBe(true)
  })

  it('A-24: importing twice is idempotent by work slug', async () => {
    await importDir(payload, FIXTURE)
    const before = await total()
    const again = await importDir(payload, FIXTURE)
    expect(again.created).toBe(0)
    expect(again.plan.filter((p) => p.kind === 'work').every((p) => p.action === 'skip')).toBe(true)
    expect(await total()).toBe(before)
  })

  it('AC-cm-10: --dry-run reports the plan and writes nothing', async () => {
    const before = await total()
    const r = await importDir(payload, FIXTURE, { dryRun: true })
    expect(r.dryRun).toBe(true)
    expect(r.created).toBeGreaterThan(0)
    expect(r.plan.filter((p) => p.kind === 'work' && p.action === 'create')).toHaveLength(2)
    expect(await total()).toBe(before)
    expect(before).toBe(0)
  })

  describe('invalid obra.yml', () => {
    let tmp: string
    beforeEach(() => {
      tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'import-'))
      const mk = (work: string, yml: string, images = ['a.png']) => {
        const d = path.join(tmp, 'sala', work)
        fs.mkdirSync(d, { recursive: true })
        fs.writeFileSync(path.join(d, 'obra.yml'), yml)
        for (const i of images) fs.writeFileSync(path.join(d, i), TINY_PNG)
      }
      mk('sin-titulo', 'status: draft\n')
      mk('mes-roto', 'title: Mes roto\ndate:\n  year: 2024\n  month: 13\n')
      mk('imagen-fantasma', 'title: Fantasma\nimages:\n  - file: nada.png\n    role: principal\n')
      mk('buena', 'title: Buena\n')
    })

    it('AC-cm-10: names the file and the field, and keeps importing the valid ones', async () => {
      const r = await importDir(payload, tmp)
      const text = r.issues.map(formatIssue)
      expect(text).toContainEqual(
        expect.stringContaining('sala/sin-titulo/obra.yml: campo "title"'),
      )
      expect(text).toContainEqual(
        expect.stringContaining('sala/mes-roto/obra.yml: campo "date.month"'),
      )
      expect(text).toContainEqual(
        expect.stringContaining('sala/imagen-fantasma/obra.yml: campo "images.0.file"'),
      )
      expect(r.issues).toHaveLength(3)
      const works = await payload.find({ collection: 'works', depth: 0, pagination: false })
      expect(works.docs.map((w) => w.slug)).toEqual(['buena'])
    })

    it('reports a missing obra.yml and broken YAML', async () => {
      fs.mkdirSync(path.join(tmp, 'sala', 'vacia'))
      fs.mkdirSync(path.join(tmp, 'sala', 'roto'))
      fs.writeFileSync(path.join(tmp, 'sala', 'roto', 'obra.yml'), 'title: [sin cerrar\n')
      const r = await importDir(payload, tmp, { dryRun: true })
      const files = r.issues.map((i) => i.file)
      expect(files).toContain('sala/vacia/obra.yml')
      expect(files).toContain('sala/roto/obra.yml')
    })
  })
})
