/**
 * Estado del editor de la entrada (spec `entrance-editor.md`, "Datos del editor"), sin caché (Draft
 * Mode): la escena (`EntranceDoc`), `layoutVersion`, las áreas no archivadas para el selector de
 * links, el depósito, la biblioteca (`door`, `decoration`, `frame`, `background` no archivados) y
 * los dibujos resueltos (para dibujar el lienzo y saber la proporción de cada objeto).
 */

import type { Payload } from 'payload'

import {
  SCENE_ASPECTS,
  validateEntranceScene,
  type EntranceDoc,
  type EntranceSpot,
  type SceneAspect,
  type SceneIssue,
} from '@/domain/scene'
import { relId } from '@/hooks/relId'
import type { User } from '@/payload-types'
import { fetchVisuals, isDrawable, type VisualView } from '@/server/queries/shared'

import { loadSceneContext } from './context'

export interface EntranceEditArea {
  id: number
  name: string
  slug: string
  status: 'active' | 'disabled' | 'archived'
}

export interface EntranceEditState {
  doc: EntranceDoc
  layoutVersion: number
  areas: EntranceEditArea[]
  storageEnabled: boolean
  /** Dibujos de la escena y de la biblioteca, por id. */
  visuals: Record<number, VisualView>
  /** Ids de la biblioteca, en orden de nombre. */
  library: number[]
  /** Ancho ÷ alto de cada dibujo (`null` si no se sabe): el alto de los objetos (ES-02). */
  ratios: Record<number, number | null>
  issues: SceneIssue[]
}

/** Ancho por defecto de un objeto sin ancho cargado (el mismo de `SceneStage`). */
const DEFAULT_WIDTH = 20
const LIBRARY = ['door', 'decoration', 'frame', 'background'] as const

type RawObject = {
  visual: unknown
  x?: number | null
  y?: number | null
  width?: number | null
  z?: number | null
  link?: string | null
}

/** Lo guardado → la forma del editor (y de `saveEntranceScene`). */
export function toEntranceDoc(raw: {
  scene?: {
    aspect?: string | null
    bleed?: number | null
    layers?: Array<{ depth?: number | null; objects?: RawObject[] | null }> | null
  } | null
  mascotSpots?: Array<{ x?: number | null; y?: number | null; side?: string | null }> | null
  mascotEnabled?: boolean | null
}): EntranceDoc {
  const aspect = (SCENE_ASPECTS as readonly string[]).includes(raw.scene?.aspect ?? '')
    ? (raw.scene!.aspect as SceneAspect)
    : '16/9'
  return {
    scene: {
      aspect,
      bleed: Number(raw.scene?.bleed ?? 0),
      layers: (raw.scene?.layers ?? []).map((l) => ({
        depth: Number(l.depth ?? 0),
        objects: (l.objects ?? []).flatMap((o) => {
          const visual = relId(o.visual)
          if (visual === null) return []
          return [
            {
              visual,
              x: Number(o.x ?? 0),
              y: Number(o.y ?? 0),
              width: Number(o.width ?? DEFAULT_WIDTH),
              z: Number(o.z ?? 0),
              link: o.link ? o.link : null,
            },
          ]
        }),
      })),
    },
    mascotSpots: (raw.mascotSpots ?? []).map((s): EntranceSpot => ({
      x: Number(s.x ?? 0),
      y: Number(s.y ?? 0),
      side: s.side === 'left' || s.side === 'right' ? s.side : 'bottom',
    })),
    mascotEnabled: raw.mascotEnabled ?? true,
  }
}

export async function loadEntranceEditState(
  payload: Payload,
  user: User & { collection: 'users' },
): Promise<EntranceEditState> {
  const [entrance, areaRes, libRes] = await Promise.all([
    payload.findGlobal({
      slug: 'entrance',
      depth: 0,
      select: { scene: true, mascotSpots: true, mascotEnabled: true, layoutVersion: true },
      overrideAccess: true,
    }),
    payload.find({
      collection: 'areas',
      depth: 0,
      pagination: false,
      sort: 'name',
      where: { status: { not_equals: 'archived' } },
      select: { name: true, slug: true, status: true },
      overrideAccess: false,
      user,
    }),
    payload.find({
      collection: 'visual-objects',
      depth: 0,
      pagination: false,
      sort: 'name',
      where: {
        and: [{ category: { in: [...LIBRARY] } }, { status: { not_equals: 'archived' } }],
      },
      select: { name: true },
      overrideAccess: false,
      user,
    }),
  ])
  const doc = toEntranceDoc(entrance as Parameters<typeof toEntranceDoc>[0])
  const sceneIds = doc.scene.layers.flatMap((l) => l.objects.map((o) => o.visual))
  const libIds = (libRes.docs as unknown as Array<{ id: number }>).map((d) => d.id)
  const [views, ctx] = await Promise.all([
    fetchVisuals(payload, [...sceneIds, ...libIds]),
    loadSceneContext(payload, doc),
  ])
  const visuals: Record<number, VisualView> = {}
  for (const [id, v] of views) visuals[id] = v
  const ratios: Record<number, number | null> = {}
  for (const [id, v] of views) {
    const idle = v.states.find((s) => s.name === 'idle') ?? v.states[0]
    const m = idle?.media
    ratios[id] = m?.width && m.height ? m.width / m.height : (ctx.visuals.get(id)?.ratio ?? null)
  }
  const storage = await payload.findGlobal({
    slug: 'storage',
    depth: 0,
    select: { enabled: true },
    overrideAccess: true,
  })
  return {
    doc,
    layoutVersion: Number((entrance as { layoutVersion?: number | null }).layoutVersion ?? 0),
    areas: (areaRes.docs as unknown as EntranceEditArea[]).map((a) => ({
      id: a.id,
      name: String(a.name ?? ''),
      slug: String(a.slug ?? ''),
      status: a.status ?? 'disabled',
    })),
    storageEnabled: Boolean((storage as { enabled?: boolean | null }).enabled),
    visuals,
    library: libIds.filter((id) => isDrawable(views.get(id))),
    ratios,
    issues: validateEntranceScene(doc, ctx),
  }
}
