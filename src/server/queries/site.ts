/** Consulta del global `site` (título y SEO). Sin caché: la caché vive en el componente de página. */

import type { Payload } from 'payload'

import { unique, readSite, type LoadResult, type SiteView, type Viewer } from './shared'

/** `site`: título, descripción e imagen para redes. */
export async function loadSite(payload: Payload, _args: object = {}, _viewer?: Viewer) {
  const site = await readSite(payload)
  const result: LoadResult<SiteView> = {
    data: site,
    tags: unique(['site', ...(site.image ? [`media:${site.image.id}`] : [])]),
  }
  return result
}
