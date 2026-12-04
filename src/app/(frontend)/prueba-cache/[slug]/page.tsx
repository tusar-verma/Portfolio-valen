/** Spike P2.T0 (TEMPORAL, se borra tras verificar en Vercel): Cache Components + etiquetas. */

import config from '@payload-config'
import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { cacheLife, cacheTag } from 'next/cache'
import { getPayload } from 'payload'
import { Suspense } from 'react'

import { tag } from '@/lib/cache-tags'
import { loadAreaBySlug } from '@/server/queries/spike'

export const metadata: Metadata = { robots: { index: false, follow: false } }

export async function generateStaticParams() {
  const payload = await getPayload({ config })
  const res = await payload.find({
    collection: 'areas',
    where: { status: { equals: 'active' } },
    depth: 0,
    pagination: false,
    select: { slug: true },
  })
  const slugs = res.docs.map((a) => a.slug).filter((s): s is string => !!s)
  // Cache Components exige al menos un parámetro; el placeholder responde 404.
  return slugs.length > 0 ? slugs.map((slug) => ({ slug })) : [{ slug: '__vacio__' }]
}

async function CachedArea({ slug }: { slug: string }) {
  'use cache'
  cacheLife('max')
  const payload = await getPayload({ config })
  const area = await loadAreaBySlug(payload, slug)
  // Las etiquetas se calculan DESPUÉS de leer; la lista `areas` invalida también los 404.
  cacheTag('areas')
  if (area) cacheTag(tag.area(area.id))
  if (!area) return null
  return (
    <main>
      <h1 data-testid="area-name">{area.name}</h1>
      <p data-testid="layout-version">{area.layoutVersion}</p>
      <p data-testid="rendered-at">{new Date().toISOString()}</p>
    </main>
  )
}

async function Area({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  const out = await CachedArea({ slug })
  if (!out) notFound()
  return out
}

export default function PruebaCachePage(props: PageProps<'/prueba-cache/[slug]'>) {
  return (
    <Suspense fallback={<p>Cargando…</p>}>
      <Area params={props.params} />
    </Suspense>
  )
}
