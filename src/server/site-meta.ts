/**
 * Metadatos del sitio para el layout público (título del sitio, descripción, imagen para redes).
 * `'use cache'` + `cacheLife('max')` + `cacheTag(...)`: guardar el global `site` emite `site`
 * (y `media:{id}` si cambia la imagen) y se regenera el cascarón.
 */

import config from '@payload-config'
import { cacheLife, cacheTag } from 'next/cache'
import { getPayload } from 'payload'

import { loadSite } from '@/server/queries/site'

export interface SiteMeta {
  title: string
  description: string | null
  /** URL de la imagen para redes (`detail` si existe, si no `shelf`); `null` = sin imagen. */
  image: { url: string; width: number | null; height: number | null } | null
}

export async function getSiteMeta(): Promise<SiteMeta> {
  'use cache'
  cacheTag('site')
  try {
    const payload = await getPayload({ config })
    const { data, tags } = await loadSite(payload)
    cacheTag(...tags)
    cacheLife('max')
    const sizes = data?.image?.sizes
    const size = sizes?.detail ?? sizes?.shelf
    return {
      title: data?.title ?? '',
      description: data?.description ?? null,
      image: size?.url ? { url: size.url, width: size.width, height: size.height } : null,
    }
  } catch (error) {
    // Si falla la lectura, el sitio sigue con valores por defecto y no se guarda por mucho tiempo.
    console.error(`[site-meta] load failed error=${error instanceof Error ? error.message : error}`)
    cacheLife('seconds')
    return { title: '', description: null, image: null }
  }
}
