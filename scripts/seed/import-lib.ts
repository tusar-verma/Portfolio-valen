/**
 * Lógica de `pnpm seed:import <dir> [--dry-run]` (A-24).
 *
 * Estructura: `<dir>/<area>/<obra>/*.{jpg,jpeg,png,webp,gif,avif}` + `obra.yml` (+ `area.yml` opcional
 * en la carpeta del área). Idempotente por slug de la obra. Un `obra.yml` inválido NO corta la carga:
 * se informa (archivo + campo) y se sigue con las demás; el CLI sale con código 1 al final.
 */
import fs from 'node:fs'
import path from 'node:path'
import type { Payload } from 'payload'
import { parse as parseYaml } from 'yaml'
import { z } from 'zod'

import { slugify } from '../../src/domain/slug'
import { writeOpts, findOne, lexicalFromText } from './seed-lib'

export const IMAGE_EXTENSIONS = ['.jpg', '.jpeg', '.png', '.webp', '.gif', '.avif']
const ROLES = ['principal', 'detalle', 'proceso', 'ambiente'] as const

const optionalText = z.string().trim().min(1).optional()

export const obraSchema = z.object({
  title: z.string({ error: 'es obligatorio' }).trim().min(1, 'no puede estar vacío'),
  status: z.enum(['draft', 'published']).default('draft'),
  date: z
    .object({
      year: z.number().int().min(0).max(9999),
      month: z.number().int().min(1).max(12).optional(),
      circa: z.boolean().optional(),
    })
    .optional(),
  technique: optionalText,
  materials: optionalText,
  dimensions: optionalText,
  shortDescription: optionalText,
  description: optionalText,
  tags: z.array(z.string().trim().min(1)).optional(),
  images: z
    .array(
      z.object({
        file: z.string().min(1),
        role: z.enum(ROLES),
        caption: optionalText,
      }),
    )
    .optional(),
})
export type Obra = z.infer<typeof obraSchema>

export const areaSchema = z.object({ name: z.string().trim().min(1) })

export interface ImportIssue {
  /** Ruta del archivo con el problema (relativa a <dir>). */
  file: string
  /** Campo del yml (`date.year`, `images.0.file`) o `(archivo)` si es el archivo entero. */
  field: string
  message: string
}

export interface PlanItem {
  kind: 'area' | 'work' | 'tag'
  action: 'create' | 'skip'
  key: string
  detail?: string
}

export interface ImportResult {
  dryRun: boolean
  plan: PlanItem[]
  issues: ImportIssue[]
  created: number
  skipped: number
}

export const formatIssue = (i: ImportIssue) => `${i.file}: campo "${i.field}": ${i.message}`

const rel = (dir: string, p: string) => path.relative(dir, p).split(path.sep).join('/')

/** Lee y valida un yml; devuelve datos o los problemas (nunca lanza por contenido inválido). */
function readYaml<T>(
  baseDir: string,
  file: string,
  schema: z.ZodType<T>,
): { ok: true; data: T } | { ok: false; issues: ImportIssue[] } {
  const name = rel(baseDir, file)
  let raw: unknown
  try {
    raw = parseYaml(fs.readFileSync(file, 'utf8'))
  } catch (e) {
    return {
      ok: false,
      issues: [
        {
          file: name,
          field: '(archivo)',
          message: `YAML inválido: ${(e as Error).message.split('\n')[0]}`,
        },
      ],
    }
  }
  const parsed = schema.safeParse(raw ?? {})
  if (parsed.success) return { ok: true, data: parsed.data }
  return {
    ok: false,
    issues: parsed.error.issues.map((i) => ({
      file: name,
      field: i.path.length > 0 ? i.path.join('.') : '(archivo)',
      message: i.message,
    })),
  }
}

const subdirs = (dir: string) =>
  fs
    .readdirSync(dir, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => d.name)
    .sort()

const imagesIn = (dir: string) =>
  fs
    .readdirSync(dir, { withFileTypes: true })
    .filter((d) => d.isFile() && IMAGE_EXTENSIONS.includes(path.extname(d.name).toLowerCase()))
    .map((d) => d.name)
    .sort()

const humanize = (folder: string) => {
  const s = folder.replace(/[-_]+/g, ' ').trim()
  return s.charAt(0).toUpperCase() + s.slice(1)
}

export async function importDir(
  payload: Payload,
  dir: string,
  opts: { dryRun?: boolean; log?: (line: string) => void } = {},
): Promise<ImportResult> {
  const dryRun = opts.dryRun ?? false
  const log = opts.log ?? (() => undefined)
  const root = path.resolve(dir)
  if (!fs.existsSync(root) || !fs.statSync(root).isDirectory()) {
    throw new Error(`No existe la carpeta: ${root}`)
  }

  const result: ImportResult = { dryRun, plan: [], issues: [], created: 0, skipped: 0 }
  const note = (item: PlanItem) => {
    result.plan.push(item)
    if (item.action === 'create') result.created++
    else result.skipped++
    log(
      `[import] ${dryRun ? 'plan ' : ''}${item.action} ${item.kind}=${item.key}${item.detail ? ` (${item.detail})` : ''}`,
    )
  }

  const areaIds = new Map<string, number | null>() // slug → id (null = se crearía en dry-run)
  const tagIds = new Map<string, number | null>()
  const plannedWorks = new Set<string>()

  const ensureArea = async (slug: string, name: string): Promise<number | null> => {
    if (areaIds.has(slug)) return areaIds.get(slug)!
    const found = await findOne(payload, 'areas', 'slug', slug)
    if (found) {
      note({ kind: 'area', action: 'skip', key: slug, detail: 'ya existe' })
      areaIds.set(slug, found.id)
      return found.id
    }
    note({ kind: 'area', action: 'create', key: slug, detail: 'deshabilitada (F-10)' })
    if (dryRun) {
      areaIds.set(slug, null)
      return null
    }
    // F-10: el área nace `disabled`; se activa a mano desde el admin.
    const doc = await payload.create({
      collection: 'areas',
      data: { name, status: 'disabled' },
      ...writeOpts(),
    })
    areaIds.set(slug, doc.id)
    return doc.id
  }

  const ensureTag = async (name: string): Promise<number | null> => {
    const slug = slugify(name)
    if (tagIds.has(slug)) return tagIds.get(slug)!
    const found = await findOne(payload, 'tags', 'slug', slug)
    if (found) {
      tagIds.set(slug, found.id)
      return found.id
    }
    note({ kind: 'tag', action: 'create', key: slug })
    if (dryRun) {
      tagIds.set(slug, null)
      return null
    }
    const doc = await payload.create({ collection: 'tags', data: { name }, ...writeOpts() })
    tagIds.set(slug, doc.id)
    return doc.id
  }

  for (const areaFolder of subdirs(root)) {
    const areaPath = path.join(root, areaFolder)
    let areaName = humanize(areaFolder)
    const areaYml = path.join(areaPath, 'area.yml')
    if (fs.existsSync(areaYml)) {
      const r = readYaml(root, areaYml, areaSchema)
      if (r.ok) areaName = r.data.name
      else {
        result.issues.push(...r.issues)
        continue
      }
    }
    const areaSlug = slugify(areaName)

    for (const workFolder of subdirs(areaPath)) {
      const workPath = path.join(areaPath, workFolder)
      const ymlPath = path.join(workPath, 'obra.yml')
      if (!fs.existsSync(ymlPath)) {
        result.issues.push({
          file: rel(root, ymlPath),
          field: '(archivo)',
          message: 'falta obra.yml',
        })
        continue
      }
      const parsed = readYaml(root, ymlPath, obraSchema)
      if (!parsed.ok) {
        result.issues.push(...parsed.issues)
        continue
      }
      const obra = parsed.data

      // imágenes: las del yml (deben existir) o todas por orden alfabético
      const present = imagesIn(workPath)
      const images: NonNullable<Obra['images']> =
        obra.images ??
        present.map((file, i) => ({
          file,
          role: i === 0 ? ('principal' as const) : ('detalle' as const),
        }))
      const missing = images.flatMap((img, i) =>
        present.includes(img.file)
          ? []
          : [
              {
                file: rel(root, ymlPath),
                field: `images.${i}.file`,
                message: `no existe la imagen "${img.file}" en la carpeta`,
              },
            ],
      )
      if (missing.length > 0) {
        result.issues.push(...missing)
        continue
      }
      if (obra.status === 'published' && images.length === 0) {
        result.issues.push({
          file: rel(root, ymlPath),
          field: 'status',
          message: 'una obra publicada necesita al menos una imagen',
        })
        continue
      }

      const workSlug = slugify(obra.title)
      if (plannedWorks.has(workSlug) || (await findOne(payload, 'works', 'slug', workSlug))) {
        note({ kind: 'work', action: 'skip', key: workSlug, detail: 'ya existe' })
        continue
      }
      plannedWorks.add(workSlug)

      const areaId = await ensureArea(areaSlug, areaName)
      const tagList = obra.tags ?? []
      const tags: number[] = []
      for (const t of tagList) {
        const id = await ensureTag(t)
        if (id !== null) tags.push(id)
      }
      note({
        kind: 'work',
        action: 'create',
        key: workSlug,
        detail: `${obra.status}, ${images.length} imagen(es), área ${areaSlug}`,
      })
      if (dryRun) continue

      const uploaded: { media: number; role: string; caption?: string }[] = []
      for (const img of images) {
        const m = await payload.create({
          collection: 'media',
          data: { alt: obra.title },
          filePath: path.join(workPath, img.file),
          ...writeOpts(),
        })
        uploaded.push({
          media: m.id,
          role: img.role,
          ...(img.caption ? { caption: img.caption } : {}),
        })
      }
      await payload.create({
        collection: 'works',
        data: {
          title: obra.title,
          area: areaId as number,
          status: obra.status,
          images: uploaded,
          ...(obra.date ? { date: obra.date } : {}),
          technique: obra.technique,
          materials: obra.materials,
          dimensions: obra.dimensions,
          shortDescription: obra.shortDescription,
          ...(obra.description ? { description: lexicalFromText(obra.description) } : {}),
          ...(tags.length > 0 ? { tags } : {}),
        },
        ...writeOpts(),
      } as never)
    }
  }
  return result
}
