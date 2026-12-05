/**
 * Slugs de las obras visibles (para `generateStaticParams` y el `opengraph-image` de `/obra/[slug]`).
 * Lectura de visitante (`overrideAccess: false`): el acceso de Payload deja solo publicadas de áreas
 * activas o dentro de una serie publicada (R-16 / R-17). No usa `'use cache'`: corre al construir.
 */

import config from '@payload-config'
import { getPayload } from 'payload'

export async function visibleWorkSlugs(): Promise<string[]> {
  const payload = await getPayload({ config })
  const res = await payload.find({
    collection: 'works',
    depth: 0,
    pagination: false,
    select: { slug: true },
    overrideAccess: false,
  })
  return res.docs.map((w) => w.slug).filter((s): s is string => !!s)
}
