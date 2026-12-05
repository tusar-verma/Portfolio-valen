/**
 * Lectura cacheada del tema para el layout público (spec `theme.md`, "Cómo se aplica").
 * `'use cache'` + `cacheLife('max')` + `cacheTag('theme')`: guardar el global emite `theme`
 * (`revalidateGlobal('theme')`) y se regenera el cascarón de todas las páginas.
 */

import config from '@payload-config'
import { cacheLife, cacheTag } from 'next/cache'
import { getPayload } from 'payload'

import { resolveTheme, type ResolvedTheme } from '@/domain/theme'

export async function getTheme(): Promise<ResolvedTheme> {
  'use cache'
  cacheTag('theme')
  try {
    const payload = await getPayload({ config })
    // Visitante: sin usuario y con acceso de Payload (lectura pública del global).
    const doc = await payload.findGlobal({ slug: 'theme', overrideAccess: false, depth: 0 })
    cacheLife('max')
    return resolveTheme(doc)
  } catch (error) {
    // Si falla la lectura, el sitio se ve con Clásico y no se guarda por mucho tiempo.
    console.error(`[theme] load failed error=${error instanceof Error ? error.message : error}`)
    cacheLife('seconds')
    return resolveTheme(null)
  }
}
