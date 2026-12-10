/**
 * Piezas comunes de la capa de consultas públicas (`docs/specs/public-shared.md`).
 * Todo se lee con `depth: 0` y los medios / objetos visuales se resuelven en LOTE (una consulta por
 * colección, sin N+1). Sin `'use cache'`: la caché vive en el componente de cada página.
 */

import type { Payload, Where } from 'payload'

import { sortGallery } from '@/domain/gallery'
import type { ContentStatus, ImageRole } from '@/domain/types'
import { relId } from '@/hooks/relId'
import type { Media, VisualObject, Work } from '@/payload-types'

/** Quién mira: sin `viewer` o `visitor` = visitante sin sesión; `editor` = modo edición (Fase 3). */
export type Viewer = { kind: 'visitor' } | { kind: 'editor'; user: Record<string, unknown> }

/**
 * Resultado de toda consulta. `data: null` = 404 (o el depósito apagado). `tags` siempre viene:
 * un 404 también se cachea y se invalida con sus etiquetas (p. ej. `areas` cuando aparece el área).
 */
export interface LoadResult<T> {
  data: T | null
  tags: string[]
}

export function isEditor(viewer?: Viewer): boolean {
  return viewer?.kind === 'editor'
}

/** Opciones de la Local API: siempre `overrideAccess: false`; el editor además pasa su `user`. */
export function readOptions(viewer?: Viewer) {
  return viewer?.kind === 'editor'
    ? { overrideAccess: false as const, user: viewer.user }
    : { overrideAccess: false as const }
}

export type Row<T> = Partial<T> & { id: number }

export function rows<T>(res: { docs: unknown[] }): Row<T>[] {
  return res.docs as Row<T>[]
}

export function unique<T>(items: Iterable<T>): T[] {
  return [...new Set(items)]
}

export function ids(values: Iterable<unknown>): number[] {
  const out: number[] = []
  for (const v of values) {
    const id = relId(v)
    if (id !== null) out.push(id)
  }
  return unique(out)
}

// ---------------------------------------------------------------- medios

export interface MediaSizeView {
  url: string
  width: number | null
  height: number | null
}

/** Un medio con lo que `ArtImage` necesita (A-22', A-25). */
export interface MediaView {
  id: number
  url: string | null
  width: number | null
  height: number | null
  mimeType: string | null
  alt: string | null
  credit: string | null
  sizes: Partial<Record<'thumb' | 'shelf' | 'detail', MediaSizeView>>
  /** AC-pub-18: primer cuadro fijo de un medio animado (para `prefers-reduced-motion`); `null` si no es animado. */
  poster: MediaSizeView | null
}

// `prefix` y `_objectKey` hacen falta aunque no se usen: el afterRead de storage-s3 rearma cada URL
// con la carpeta del objeto (`prefix/_objectKey/archivo`). Las subidas desde el navegador
// (clientUploads, P4.T2) guardan el archivo en una carpeta `_objectKey`; sin estos campos en el
// `select`, la URL sale sin la carpeta y la imagen da 404 en R2.
const MEDIA_SELECT = {
  prefix: true,
  _objectKey: true,
  alt: true,
  credit: true,
  url: true,
  width: true,
  height: true,
  mimeType: true,
  sizes: true,
} as const

function toMediaView(m: Row<Media>): MediaView {
  const sizes: MediaView['sizes'] = {}
  for (const name of ['thumb', 'shelf', 'detail'] as const) {
    const s = m.sizes?.[name]
    if (s?.url) sizes[name] = { url: s.url, width: s.width ?? null, height: s.height ?? null }
  }
  const poster = m.sizes?.poster
  return {
    id: m.id,
    url: m.url ?? null,
    width: m.width ?? null,
    height: m.height ?? null,
    mimeType: m.mimeType ?? null,
    alt: m.alt ?? null,
    credit: m.credit ?? null,
    sizes,
    poster: poster?.url
      ? { url: poster.url, width: poster.width ?? null, height: poster.height ?? null }
      : null,
  }
}

/** Medios por id en una sola consulta. Un id que no existe simplemente no está en el mapa. */
export async function fetchMedia(
  payload: Payload,
  mediaIds: number[],
): Promise<Map<number, MediaView>> {
  const wanted = unique(mediaIds)
  if (wanted.length === 0) return new Map()
  const res = await payload.find({
    collection: 'media',
    where: { id: { in: wanted } },
    depth: 0,
    pagination: false,
    select: MEDIA_SELECT,
    overrideAccess: false,
  })
  return new Map(rows<Media>(res).map((m) => [m.id, toMediaView(m)]))
}

// ---------------------------------------------------------- objetos visuales

export interface VisualStateView {
  name: string
  media: MediaView
  loop: boolean
}

/** Un objeto visual con sus medios resueltos (V-04, V-07, V-08). */
export interface VisualView {
  id: number
  name: string
  category: VisualObject['category']
  status: 'active' | 'archived'
  states: VisualStateView[]
  shelfParts: {
    left: MediaView | null
    middle: MediaView | null
    right: MediaView | null
    supportLineY: number | null
  } | null
  backgroundMode: 'repeat-y' | 'cover' | 'layers' | null
  layers: Array<{ depth: number; media: MediaView }>
}

const VISUAL_SELECT = {
  name: true,
  category: true,
  status: true,
  states: true,
  shelfParts: true,
  backgroundMode: true,
  layers: true,
} as const

/**
 * Se dibuja si está activo y tiene al menos un estado con medio (V-04) o, si es un estante, alguna
 * de sus partes (V-07: el estante dibujado no usa estados; mismo criterio que `ShelfFrame`).
 */
export function isDrawable(visual: VisualView | null | undefined): visual is VisualView {
  if (!visual || visual.status !== 'active') return false
  const parts = visual.shelfParts
  const hasParts = !!parts && !!(parts.left || parts.middle || parts.right)
  return visual.states.length > 0 || (visual.category === 'shelf' && hasParts)
}

/** Ids de todos los medios que un objeto visual dibuja (para etiquetar `media:{id}`). */
export function visualMediaIds(visual: VisualView): number[] {
  const parts = visual.shelfParts
  const all = [
    ...visual.states.map((s) => s.media),
    ...visual.layers.map((l) => l.media),
    ...(parts ? [parts.left, parts.middle, parts.right] : []),
  ]
  return unique(all.flatMap((m) => (m ? [m.id] : [])))
}

/** Objetos visuales por id, con todos sus medios, en dos consultas (visuales + medios). */
export async function fetchVisuals(
  payload: Payload,
  visualIds: number[],
): Promise<Map<number, VisualView>> {
  const wanted = unique(visualIds)
  if (wanted.length === 0) return new Map()
  const res = await payload.find({
    collection: 'visual-objects',
    where: { id: { in: wanted } },
    depth: 0,
    pagination: false,
    select: VISUAL_SELECT,
    overrideAccess: false,
  })
  const docs = rows<VisualObject>(res)
  const mediaIds = docs.flatMap((v) => [
    ...(v.states ?? []).map((s) => relId(s.media)),
    ...(v.layers ?? []).map((l) => relId(l.media)),
    relId(v.shelfParts?.left),
    relId(v.shelfParts?.middle),
    relId(v.shelfParts?.right),
  ])
  const media = await fetchMedia(
    payload,
    mediaIds.filter((id): id is number => id !== null),
  )
  const get = (value: unknown) => {
    const id = relId(value)
    return id === null ? null : (media.get(id) ?? null)
  }
  const out = new Map<number, VisualView>()
  for (const v of docs) {
    const states: VisualStateView[] = []
    for (const s of v.states ?? []) {
      const m = get(s.media)
      if (m) states.push({ name: s.name, media: m, loop: s.loop ?? false })
    }
    const layers: VisualView['layers'] = []
    for (const l of v.layers ?? []) {
      const m = get(l.media)
      if (m) layers.push({ depth: l.depth ?? 0, media: m })
    }
    out.set(v.id, {
      id: v.id,
      name: v.name ?? '',
      category: v.category as VisualObject['category'],
      status: v.status === 'archived' ? 'archived' : 'active',
      states,
      shelfParts: v.shelfParts
        ? {
            left: get(v.shelfParts.left),
            middle: get(v.shelfParts.middle),
            right: get(v.shelfParts.right),
            supportLineY: v.shelfParts.supportLineY ?? null,
          }
        : null,
      backgroundMode: v.backgroundMode ?? null,
      layers,
    })
  }
  return out
}

// ------------------------------------------------------------------- sitio

export interface SiteView {
  title: string
  description: string | null
  image: MediaView | null
}

/** Global `site`: título y SEO. Sin título cargado devuelve cadena vacía. */
export async function readSite(payload: Payload): Promise<SiteView> {
  const site = await payload.findGlobal({
    slug: 'site',
    depth: 0,
    select: { title: true, seo: true },
    overrideAccess: false,
  })
  const imageId = relId(site.seo?.image)
  const media = await fetchMedia(payload, imageId === null ? [] : [imageId])
  return {
    title: site.title ?? '',
    description: site.seo?.description ?? null,
    image: imageId === null ? null : (media.get(imageId) ?? null),
  }
}

// ----------------------------------------------------------------- escena

export interface SceneObjectView {
  visual: VisualView
  x: number
  y: number
  width: number | null
  z: number
  /** Solo links internos (`/…`); cualquier otra cosa se ignora (spec de la entrada). */
  link: string | null
}

export interface SceneLayerView {
  depth: number
  objects: SceneObjectView[]
}

export interface SceneView {
  aspect: string
  layers: SceneLayerView[]
}

/** Solo rutas internas: empiezan con `/` y no son `//host` ni llevan `\`. */
export function internalLink(link: unknown): string | null {
  if (typeof link !== 'string') return null
  const value = link.trim()
  if (!value.startsWith('/') || value.startsWith('//') || value.includes('\\')) return null
  return value
}

/** Escena tal como la guarda el global (con `depth: 0`, `visual` es un id). */
export interface RawScene {
  aspect?: string | null
  layers?: Array<{
    depth?: number | null
    objects?: Array<{
      visual: unknown
      x?: number | null
      y?: number | null
      width?: number | null
      z?: number | null
      link?: string | null
    }> | null
  }> | null
}

/** Ids de los objetos visuales de una escena sin resolver. */
export function sceneVisualIds(scene: RawScene | null | undefined): number[] {
  return ids((scene?.layers ?? []).flatMap((l) => (l.objects ?? []).map((o) => o.visual)))
}

/**
 * Escena resuelta: capas por `depth` ascendente; dentro de cada una, por `x` (orden del DOM y del
 * Tab). Salta objetos visuales archivados o sin estados y las capas que quedan vacías.
 */
export function buildScene(
  scene: RawScene | null | undefined,
  visuals: Map<number, VisualView>,
  logTag: string,
): SceneView {
  const layers: SceneLayerView[] = []
  const sortedLayers = [...(scene?.layers ?? [])].sort((a, b) => (a.depth ?? 0) - (b.depth ?? 0))
  for (const layer of sortedLayers) {
    const objects: SceneObjectView[] = []
    for (const o of layer.objects ?? []) {
      const id = relId(o.visual)
      const visual = id === null ? undefined : visuals.get(id)
      if (!isDrawable(visual)) {
        console.warn(`[${logTag}] skip visual=${id ?? 'null'}`)
        continue
      }
      objects.push({
        visual,
        x: o.x ?? 0,
        y: o.y ?? 0,
        width: o.width ?? null,
        z: o.z ?? 0,
        link: internalLink(o.link),
      })
    }
    if (objects.length === 0) continue
    objects.sort((a, b) => a.x - b.x)
    layers.push({ depth: layer.depth ?? 0, objects })
  }
  return { aspect: scene?.aspect ?? '16/9', layers }
}

/** Ids de visuales y de medios dibujados por una escena (para las etiquetas). */
export function sceneAssets(scene: SceneView): { visualIds: number[]; mediaIds: number[] } {
  const visuals = scene.layers.flatMap((l) => l.objects.map((o) => o.visual))
  return {
    visualIds: unique(visuals.map((v) => v.id)),
    mediaIds: unique(visuals.flatMap(visualMediaIds)),
  }
}

// ------------------------------------------------------------------ obras

export interface GalleryImage {
  media: MediaView
  role: ImageRole
  caption: string | null
}

/** Tarjeta de una obra: lo mínimo para dibujarla en un estante, una serie o el depósito. */
export interface WorkCard {
  id: number
  title: string
  slug: string
  status: ContentStatus
  shortDescription: string | null
  year: number | null
  /** Imagen principal: la primera tras `sortGallery` (D-13). */
  image: GalleryImage | null
}

export const WORK_CARD_SELECT = {
  title: true,
  slug: true,
  status: true,
  area: true,
  shortDescription: true,
  date: true,
  images: true,
} as const

/** Imágenes de la obra con su medio resuelto, en orden de galería (D-13). Salta medios que no existen. */
export function toGallery(
  images: Work['images'] | null | undefined,
  media: Map<number, MediaView>,
): GalleryImage[] {
  const resolved: GalleryImage[] = []
  for (const img of images ?? []) {
    const id = relId(img.media)
    const m = id === null ? undefined : media.get(id)
    if (m) resolved.push({ media: m, role: img.role, caption: img.caption ?? null })
  }
  return sortGallery(resolved)
}

export function workMediaIds(works: Array<Row<Work>>): number[] {
  return ids(works.flatMap((w) => (w.images ?? []).map((i) => i.media)))
}

export function toWorkCard(work: Row<Work>, media: Map<number, MediaView>): WorkCard {
  return {
    id: work.id,
    title: work.title ?? '',
    slug: work.slug ?? '',
    status: work.status ?? 'draft',
    shortDescription: work.shortDescription ?? null,
    year: work.date?.year ?? null,
    image: toGallery(work.images, media)[0] ?? null,
  }
}

// ---------------------------------------------------------------- richText

/** Un richText vacío (vive en `project-shelf.ts`, que el cliente también usa). */
export { isRichTextEmpty } from './project-shelf'

/** Filtro `id in [...]`. */
export function idIn(values: number[]): Where {
  return { id: { in: values } }
}
