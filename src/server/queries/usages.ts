/** Consultas de "dónde se usa" un objeto visual (R-18) o un medio (AC-dom-52). Siempre con `req` (misma transacción). */

import type { CollectionSlug, GlobalSlug, Payload, PayloadRequest, Where } from 'payload'

import type { Usage } from '@/domain/usage'
import { visualUsesInMuseum } from '@/domain/museum/refs'
import type { MuseumGraph } from '@/domain/museum/types'
import { relId } from '@/hooks/relId'

/** Consultas de "dónde se usa" (R-18, AC-dom-52). Siempre con `req` y sin control de acceso. */

async function find(
  payload: Payload,
  req: PayloadRequest | undefined,
  collection: CollectionSlug,
  where: Where,
) {
  const res = await payload.find({
    collection,
    where,
    depth: 0,
    pagination: false,
    req,
    overrideAccess: true,
  })
  return res.docs as unknown as Record<string, unknown>[]
}

async function global(payload: Payload, req: PayloadRequest | undefined, slug: GlobalSlug) {
  return (await payload.findGlobal({
    slug,
    depth: 0,
    req,
    overrideAccess: true,
  })) as unknown as Record<string, unknown>
}

type Scene = { layers?: { objects?: { visual?: unknown }[] }[] }

function sceneUses(scene: Scene | undefined, id: number): boolean {
  return (scene?.layers ?? []).some((l) => (l.objects ?? []).some((o) => relId(o.visual) === id))
}

/** Dónde se usa un objeto visual: áreas, estantes y globales (los objetos visuales no se referencian entre sí). */
export async function visualObjectUsages(
  payload: Payload,
  id: number,
  req?: PayloadRequest,
): Promise<Usage[]> {
  const usages: Usage[] = []

  const areas = await find(payload, req, 'areas', {
    or: [
      { door: { equals: id } },
      { background: { equals: id } },
      { defaultShelfType: { equals: id } },
    ],
  })
  for (const a of areas) {
    const field =
      relId(a.door) === id ? 'puerta' : relId(a.background) === id ? 'fondo' : 'estante por defecto'
    usages.push({ kind: 'area', id: a.id as number, label: `Área "${a.name}"`, field })
  }

  const shelves = await find(payload, req, 'shelves', { shelfType: { equals: id } })
  for (const s of shelves) {
    usages.push({
      kind: 'shelf',
      id: s.id as number,
      label: `Estante "${s.label ?? s.id}"`,
      field: 'tipo de estante',
    })
  }

  const [hall, storage, mascot, entrance] = await Promise.all([
    global(payload, req, 'hall'),
    global(payload, req, 'storage'),
    global(payload, req, 'mascot'),
    global(payload, req, 'entrance'),
  ])
  if (relId(hall.background) === id) {
    usages.push({ kind: 'global', label: 'Sala principal', field: 'fondo' })
  }
  if (sceneUses(hall.scene as Scene, id)) {
    usages.push({ kind: 'global', label: 'Sala principal', field: 'escena' })
  }
  // R-18: puertas, decoraciones y acabados del museo 3D
  const museum = hall.museum as MuseumGraph | null | undefined
  if (museum && Array.isArray(museum.fixtures)) {
    for (const field of visualUsesInMuseum(museum, id)) {
      usages.push({ kind: 'global', label: 'Museo 3D', field })
    }
  }
  if (relId(storage.door) === id) {
    usages.push({ kind: 'global', label: 'Depósito', field: 'puerta' })
  }
  if (relId(mascot.visual) === id) {
    usages.push({ kind: 'global', label: 'Bichito', field: 'objeto visual' })
  }
  if (sceneUses(entrance.scene as Scene, id)) {
    usages.push({ kind: 'global', label: 'Entrada', field: 'escena' })
  }
  return usages
}

/** Dónde se usa un medio: obras, series, objetos visuales y el SEO del sitio. */
export async function mediaUsages(
  payload: Payload,
  id: number,
  req?: PayloadRequest,
): Promise<Usage[]> {
  const usages: Usage[] = []

  for (const w of await find(payload, req, 'works', { 'images.media': { equals: id } })) {
    usages.push({ kind: 'work', id: w.id as number, label: `Obra "${w.title}"`, field: 'imágenes' })
  }
  for (const s of await find(payload, req, 'series', { cover: { equals: id } })) {
    usages.push({
      kind: 'series',
      id: s.id as number,
      label: `Serie "${s.title}"`,
      field: 'portada',
    })
  }
  const visuals = await find(payload, req, 'visual-objects', {
    or: [
      { 'states.media': { equals: id } },
      { 'shelfParts.left': { equals: id } },
      { 'shelfParts.middle': { equals: id } },
      { 'shelfParts.right': { equals: id } },
      { 'layers.media': { equals: id } },
      { audio: { equals: id } },
    ],
  })
  for (const v of visuals) {
    const shelfParts = (v.shelfParts ?? {}) as Record<string, unknown>
    const field = (v.states as { media?: unknown }[] | undefined)?.some(
      (s) => relId(s.media) === id,
    )
      ? 'estados'
      : ['left', 'middle', 'right'].some((k) => relId(shelfParts[k]) === id)
        ? 'partes del estante'
        : relId(v.audio) === id
          ? 'audio'
          : 'capas'
    usages.push({
      kind: 'visual-object',
      id: v.id as number,
      label: `Objeto visual "${v.name}"`,
      field,
    })
  }
  const site = await global(payload, req, 'site')
  if (relId((site.seo as { image?: unknown } | undefined)?.image) === id) {
    usages.push({ kind: 'global', label: 'Sitio', field: 'imagen para redes' })
  }
  return usages
}
