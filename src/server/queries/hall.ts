/** Consulta de la sala principal `/museo` (spec `page-hall.md`). */

import type { Payload } from 'payload'

import { placeDoors } from '@/domain/hall'
import { isAreaVisible } from '@/domain/visibility'
import { hallPageTags } from '@/lib/page-tags'
import type { Area } from '@/payload-types'
import { relId } from '@/hooks/relId'

import {
  buildScene,
  fetchVisuals,
  ids,
  isDrawable,
  isEditor,
  readOptions,
  readSite,
  rows,
  sceneAssets,
  sceneVisualIds,
  unique,
  visualMediaIds,
  type LoadResult,
  type RawScene,
  type Row,
  type SceneView,
  type SiteView,
  type Viewer,
  type VisualView,
} from './shared'

export interface HallDoor {
  kind: 'area' | 'storage'
  /** id del área; `null` en la puerta del depósito. */
  id: number | null
  name: string
  /** slug del área; `null` en el depósito. */
  slug: string | null
  href: string
  status: Area['status'] | null
  /** `null` = puerta genérica por código con su nombre. */
  visual: VisualView | null
  x: number
  y: number
  width: number
  z: number
  /** `depth` de la capa de la escena donde va. */
  layer: number
  /** La ubicación la calculó el sistema (A-30). */
  auto: boolean
}

export interface HallData {
  site: SiteView
  background: VisualView | null
  scene: SceneView
  /** Puertas por `x` creciente (orden del DOM y del Tab). */
  doors: HallDoor[]
  storageEnabled: boolean
  /** Sin áreas activas ni depósito: "El museo se está armando". */
  empty: boolean
}

/**
 * R-14 / R-16 / A-30: puertas de las áreas activas (en modo edición, también las deshabilitadas,
 * con su `status`) más la del depósito si está habilitado. Las que no tienen posición se ubican solas.
 * Nunca da 404.
 */
export async function loadHall(
  payload: Payload,
  _args: object = {},
  viewer?: Viewer,
): Promise<LoadResult<HallData>> {
  const opts = readOptions(viewer)
  const [hall, areaRes, storage, site] = await Promise.all([
    payload.findGlobal({
      slug: 'hall',
      depth: 0,
      select: { background: true, scene: true },
      overrideAccess: false,
    }),
    payload.find({
      collection: 'areas',
      // R-14: solo las activas. El editor ve también las deshabilitadas (nunca las archivadas).
      where: isEditor(viewer)
        ? { status: { not_equals: 'archived' } }
        : { status: { equals: 'active' } },
      sort: 'name',
      depth: 0,
      pagination: false,
      select: { name: true, slug: true, status: true, door: true, hallPlacement: true },
      ...opts,
    }),
    payload.findGlobal({
      slug: 'storage',
      depth: 0,
      select: { enabled: true, door: true, hallPlacement: true },
      overrideAccess: false,
    }),
    readSite(payload),
  ])

  // R-16, por defensa en profundidad (el acceso ya filtró)
  const areas = rows<Area>(areaRes).filter(
    (a) => isEditor(viewer) || isAreaVisible({ id: a.id, status: a.status ?? 'disabled' }),
  )
  const rawScene = hall.scene as RawScene | undefined
  const backgroundId = relId(hall.background)

  const visuals = await fetchVisuals(payload, [
    ...(backgroundId === null ? [] : [backgroundId]),
    ...sceneVisualIds(rawScene),
    ...ids(areas.map((a) => a.door)),
    ...ids([storage.door]),
  ])
  const scene = buildScene(rawScene, visuals, 'hall')
  const drawable = (value: unknown) => {
    const id = relId(value)
    const v = id === null ? undefined : visuals.get(id)
    return isDrawable(v) ? v : null
  }
  const background = drawable(hall.background)

  const doorInputs = areas.map((a) => ({
    key: `area:${a.id}`,
    name: a.name ?? '',
    x: a.hallPlacement?.x,
    y: a.hallPlacement?.y,
    width: a.hallPlacement?.width,
    z: a.hallPlacement?.z,
    layer: a.hallPlacement?.layer,
  }))
  const storageEnabled = storage.enabled === true
  if (storageEnabled) {
    doorInputs.push({
      key: 'storage',
      name: 'Depósito',
      x: storage.hallPlacement?.x,
      y: storage.hallPlacement?.y,
      width: storage.hallPlacement?.width,
      z: storage.hallPlacement?.z,
      layer: storage.hallPlacement?.layer,
    })
  }
  const placed = new Map(
    placeDoors(doorInputs, [0, ...scene.layers.map((l) => l.depth)]).map((p) => [p.key, p]),
  )
  const doors: HallDoor[] = []
  for (const a of areas as Array<Row<Area>>) {
    const p = placed.get(`area:${a.id}`)!
    doors.push({
      kind: 'area',
      id: a.id,
      name: a.name ?? '',
      slug: a.slug ?? null,
      href: `/area/${a.slug}`,
      status: a.status ?? null,
      visual: drawable(a.door),
      x: p.x,
      y: p.y,
      width: p.width,
      z: p.z,
      layer: p.layer,
      auto: p.auto,
    })
  }
  if (storageEnabled) {
    const p = placed.get('storage')!
    doors.push({
      kind: 'storage',
      id: null,
      name: 'Depósito',
      slug: null,
      href: '/deposito',
      status: null,
      visual: drawable(storage.door),
      x: p.x,
      y: p.y,
      width: p.width,
      z: p.z,
      layer: p.layer,
      auto: p.auto,
    })
  }
  doors.sort((a, b) => a.x - b.x || a.y - b.y)

  const sceneBits = sceneAssets(scene)
  const drawn = [background, ...doors.map((d) => d.visual)].filter(
    (v): v is VisualView => v !== null,
  )
  const visualIds = unique([...sceneBits.visualIds, ...drawn.map((v) => v.id)])
  const mediaIds = unique([
    ...sceneBits.mediaIds,
    ...drawn.flatMap(visualMediaIds),
    ...(site.image ? [site.image.id] : []),
  ])

  return {
    data: {
      site,
      background,
      scene,
      doors,
      storageEnabled,
      empty: doors.length === 0,
    },
    tags: hallPageTags({ visualIds, mediaIds }),
  }
}
