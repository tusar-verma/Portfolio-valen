/** Consulta de la entrada `/` (spec `page-entrance.md`). */

import type { Payload } from 'payload'

import { entrancePageTags } from '@/lib/page-tags'

import {
  buildScene,
  fetchVisuals,
  readSite,
  sceneAssets,
  sceneVisualIds,
  unique,
  type LoadResult,
  type RawScene,
  type SceneView,
  type SiteView,
  type Viewer,
} from './shared'

export interface EntranceData {
  site: SiteView
  scene: SceneView
}

/**
 * A-30 / D-01 / V-04: la escena de la fachada. Capas por `depth`, objetos por `x`; salta objetos
 * visuales archivados o sin estados (log `[entrance] skip visual=…`). Siempre hay `data` (nunca 404).
 */
export async function loadEntrance(
  payload: Payload,
  _args: object = {},
  _viewer?: Viewer,
): Promise<LoadResult<EntranceData>> {
  const [global, site] = await Promise.all([
    payload.findGlobal({
      slug: 'entrance',
      depth: 0,
      select: { scene: true },
      overrideAccess: false,
    }),
    readSite(payload),
  ])
  const raw = global.scene as RawScene | undefined
  const visuals = await fetchVisuals(payload, sceneVisualIds(raw))
  const scene = buildScene(raw, visuals, 'entrance')
  const assets = sceneAssets(scene)
  return {
    data: { site, scene },
    tags: entrancePageTags({
      visualIds: assets.visualIds,
      mediaIds: unique([...assets.mediaIds, ...(site.image ? [site.image.id] : [])]),
    }),
  }
}
