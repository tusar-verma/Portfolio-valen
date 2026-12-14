/**
 * Consulta del museo 3D `/museo` (spec `museum-view.md` → "Datos"). Reemplaza a `loadHall`.
 *
 * Devuelve el grafo (o el provisorio de `seedMuseum` si `hall.museum` está vacío, AC-mv-03), el
 * contexto que el dominio necesita y los dibujos que usa. Para el visitante (R-14/R-16) saca las
 * puertas que no ve y las áreas que no son activas (AC-mv-02). La geometría la calcula el cliente con
 * las mismas funciones del dominio; acá solo se arma el plano (servidor).
 */

import type { Payload } from 'payload'

import { visibleFixtures } from '@/domain/museum/fixtures'
import { doorLabel } from '@/domain/museum/names'
import { referencedVisuals } from '@/domain/museum/refs'
import { seedMuseum } from '@/domain/museum/seed'
import type { MuseumContext, MuseumGraph, MuseumIssue, SurfaceKind } from '@/domain/museum/types'
import { validateMuseum } from '@/domain/museum/validate'
import type { AreaStatus } from '@/domain/types'
import { relId } from '@/hooks/relId'
import { hallPageTags } from '@/lib/page-tags'
import type { VisualObject } from '@/payload-types'
import { parseMuseumShape } from '@/server/museum/shape'

import {
  fetchVisuals,
  isDrawable,
  isEditor,
  readSite,
  unique,
  visualMediaIds,
  type LoadResult,
  type MediaView,
  type SiteView,
  type Viewer,
  type VisualView,
} from './shared'

/** Una imagen en varios anchos (de menor a mayor) para elegir según el uso y el nivel de calidad. */
export interface MuseumImage {
  sizes: Array<{ url: string; width: number; height: number }>
  /** Primer cuadro fijo de un medio animado (V-04: en el 3D se ve quieto). */
  poster: string | null
}

export interface MuseumVisual {
  id: number
  category: VisualObject['category']
  name: string
  surface: { kind: SurfaceKind; repeat: number } | null
  /** alto / ancho del dibujo `idle`. */
  aspect: number | null
  idle: MuseumImage | null
  hover: MuseumImage | null
}

export interface MuseumDoorLink {
  /** id de la puerta en el grafo. */
  fixture: string
  name: string
  href: string
  /** `false` = el visitante no la ve (solo llega al editor, con la marca "no publicado"). */
  visible: boolean
}

export interface MuseumData {
  site: SiteView
  graph: MuseumGraph
  ctx: MuseumContext
  visuals: MuseumVisual[]
  doors: MuseumDoorLink[]
  /** Solo para el editor: los problemas de `validateMuseum`. */
  issues: MuseumIssue[]
  layoutVersion: number
  /** El museo no estaba guardado: es el provisorio, armado al vuelo (AC-mv-03). */
  generated: boolean
  /** Sin áreas activas ni depósito: "El museo se está armando". */
  empty: boolean
}

type Doc = Record<string, unknown>

function toImage(media: MediaView | undefined): MuseumImage | null {
  if (!media) return null
  const sizes: MuseumImage['sizes'] = []
  for (const s of Object.values(media.sizes)) {
    if (s?.url && s.width && s.height) sizes.push({ url: s.url, width: s.width, height: s.height })
  }
  if (media.url && media.width && media.height) {
    sizes.push({ url: media.url, width: media.width, height: media.height })
  }
  sizes.sort((a, b) => a.width - b.width)
  // un tamaño puede repetir el ancho del original (withoutEnlargement): queda el primero
  const deduped = sizes.filter((s, i) => i === 0 || s.width !== sizes[i - 1].width)
  if (deduped.length === 0) return null
  return { sizes: deduped, poster: media.poster?.url ?? null }
}

export function toMuseumVisual(v: VisualView, surface: Doc | undefined): MuseumVisual {
  const state = (name: string) => v.states.find((s) => s.name === name)?.media
  const idle = state('idle') ?? v.states[0]?.media
  const kind = surface?.kind as SurfaceKind | null | undefined
  return {
    id: v.id,
    category: v.category,
    name: v.name,
    surface: kind ? { kind, repeat: Number(surface?.repeat ?? 240) } : null,
    aspect: idle?.width && idle.height ? idle.height / idle.width : null,
    idle: toImage(idle),
    hover: toImage(state('hover')),
  }
}

export async function loadMuseum(
  payload: Payload,
  _args: object = {},
  viewer?: Viewer,
): Promise<LoadResult<MuseumData>> {
  const editor = isEditor(viewer)
  const [hall, areaRes, storage, site] = await Promise.all([
    payload.findGlobal({
      slug: 'hall',
      depth: 0,
      select: { museum: true, layoutVersion: true },
      overrideAccess: false,
    }),
    // Todas las áreas (con su estado) para que el dominio decida qué puerta se ve. Al visitante
    // solo le llegan las activas (abajo).
    payload.find({
      collection: 'areas',
      depth: 0,
      pagination: false,
      sort: 'createdAt',
      select: { name: true, slug: true, status: true, door: true },
      overrideAccess: true,
    }),
    payload.findGlobal({
      slug: 'storage',
      depth: 0,
      select: { enabled: true, door: true },
      overrideAccess: false,
    }),
    readSite(payload),
  ])

  const allAreas = (areaRes.docs as unknown as Doc[]).map((a) => ({
    id: a.id as number,
    name: String(a.name ?? ''),
    slug: String(a.slug ?? ''),
    status: (a.status ?? 'disabled') as AreaStatus,
    door: relId(a.door),
  }))
  const storageEnabled = (storage as unknown as Doc).enabled === true
  const storageDoor = relId((storage as unknown as Doc).door)

  const fullCtx: MuseumContext = {
    areas: allAreas.map(({ id, name, status, door }) => ({ id, name, status, door })),
    storage: { enabled: storageEnabled, door: storageDoor },
    visuals: [],
  }

  const stored = parseMuseumShape(hall.museum ?? undefined)
  const generated = !stored.ok
  const full: MuseumGraph = stored.ok ? stored.graph : seedMuseum(fullCtx)

  // R-14 / R-16: el visitante no recibe puertas invisibles ni áreas que no son activas
  const visible = new Set(visibleFixtures(full, fullCtx).map((f) => f.id))
  const graph: MuseumGraph = editor
    ? full
    : { ...full, fixtures: full.fixtures.filter((f) => visible.has(f.id)) }
  const areas = editor ? allAreas : allAreas.filter((a) => a.status === 'active')

  // Objetos visuales: los del grafo y las puertas de las áreas y del depósito
  const visualIds = unique([
    ...referencedVisuals(graph),
    ...areas.flatMap((a) => (a.door === null ? [] : [a.door])),
    ...(storageDoor === null ? [] : [storageDoor]),
  ])
  const [visualMap, surfaceRes] = await Promise.all([
    fetchVisuals(payload, visualIds),
    visualIds.length
      ? payload.find({
          collection: 'visual-objects',
          where: { id: { in: visualIds } },
          depth: 0,
          pagination: false,
          select: { surface: true },
          overrideAccess: false,
        })
      : Promise.resolve({ docs: [] }),
  ])
  const surfaces = new Map(
    (surfaceRes.docs as unknown as Doc[]).map((d) => [d.id as number, d.surface as Doc]),
  )
  const drawn = [...visualMap.values()].filter(isDrawable)
  const visuals = drawn.map((v) => toMuseumVisual(v, surfaces.get(v.id)))

  const ctx: MuseumContext = {
    areas: areas.map(({ id, name, status, door }) => ({
      id,
      name,
      status,
      door: door !== null && visualMap.has(door) ? door : null,
    })),
    storage: { enabled: storageEnabled, door: storageDoor },
    visuals: visuals.map((v) => ({
      id: v.id,
      category: v.category,
      ...(v.surface ? { surface: v.surface } : {}),
      ...(v.aspect ? { aspect: v.aspect } : {}),
    })),
  }

  const slugOf = new Map(allAreas.map((a) => [a.id, a.slug]))
  const doors: MuseumDoorLink[] = graph.fixtures.flatMap((f) =>
    f.kind === 'door'
      ? [
          {
            fixture: f.id,
            name: doorLabel(f, ctx),
            href: 'storage' in f.target ? '/deposito' : `/area/${slugOf.get(f.target.area) ?? ''}`,
            visible: visible.has(f.id),
          },
        ]
      : [],
  )

  const issues = editor ? validateMuseum(full, { ...fullCtx, visuals: ctx.visuals }) : []
  const mediaIds = unique([
    ...drawn.flatMap(visualMediaIds),
    ...(site.image ? [site.image.id] : []),
  ])

  return {
    data: {
      site,
      graph,
      ctx,
      visuals,
      doors,
      issues,
      layoutVersion: Number(hall.layoutVersion ?? 0),
      generated,
      empty: !doors.some((d) => d.visible),
    },
    // todos los pedidos (no solo los dibujables): uno que pasa a tener dibujo también invalida
    tags: hallPageTags({ visualIds, mediaIds }),
  }
}
