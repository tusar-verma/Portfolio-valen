/**
 * Sala de un área (`/area/[slug]`, spec `page-area.md`). Cache Components (cache.md):
 * - `generateStaticParams` con los slugs de las áreas activas (`__vacio__` si no hay: 404).
 * - `await params` DENTRO de `<Suspense>`; el componente `'use cache'` etiqueta lo que lee.
 * - `notFound()` FUERA del componente cacheado; el 404 también lleva etiquetas (`areas`).
 */

import config from '@payload-config'
import type { Metadata } from 'next'
import { cacheLife, cacheTag } from 'next/cache'
import { notFound } from 'next/navigation'
import { getPayload } from 'payload'
import { Suspense } from 'react'

import { AreaRoom } from '@/components/museum/AreaRoom'
import { MAIN_ID, MuseumNav } from '@/components/museum/MuseumNav'
import { firstText, richTextToPlain, truncate } from '@/lib/plain-text'
import { loadArea } from '@/server/queries/area'
import { getSiteMeta } from '@/server/site-meta'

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

/** Metadatos cacheados con las mismas etiquetas que la página (se invalidan juntos). */
async function getAreaMeta(slug: string) {
  'use cache'
  cacheLife('max')
  const payload = await getPayload({ config })
  const { data, tags } = await loadArea(payload, { slug })
  cacheTag(...tags)
  if (!data) return null
  return {
    name: data.name,
    description: truncate(richTextToPlain(data.intro)),
    // OG: imagen de la primera obra en orden de lectura (spec, Metadata); sin obras, solo texto.
    image: firstShelfImage(data),
  }
}

function firstShelfImage(data: NonNullable<Awaited<ReturnType<typeof loadArea>>['data']>) {
  const first = data.shelves[0]
  const work = first ? (first.kind === 'work' ? first.work : first.works[0]) : undefined
  const sizes = work?.image?.media.sizes
  const size = sizes?.detail ?? sizes?.shelf
  return size?.url ? { url: size.url, width: size.width, height: size.height } : null
}

export async function generateMetadata(props: PageProps<'/area/[slug]'>): Promise<Metadata> {
  const { slug } = await props.params
  const [meta, site] = await Promise.all([getAreaMeta(slug), getSiteMeta()])
  if (!meta) return {}
  return {
    title: meta.name,
    description: firstText(meta.description, site.description),
    ...(meta.image ? { openGraph: { title: meta.name, images: [{ url: meta.image.url }] } } : {}),
  }
}

async function CachedArea({ slug }: { slug: string }) {
  'use cache'
  cacheLife('max')
  const payload = await getPayload({ config })
  const { data, tags } = await loadArea(payload, { slug })
  // Las etiquetas se calculan DESPUÉS de leer; `areas` invalida también los 404.
  cacheTag(...tags)
  if (!data) return null
  return (
    <>
      <MuseumNav back={{ href: '/museo', label: '← Sala principal' }} />
      <main id={MAIN_ID}>
        <AreaRoom area={data} />
      </main>
    </>
  )
}

async function Area({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  const out = await CachedArea({ slug })
  if (!out) notFound()
  return out
}

export default function AreaPage(props: PageProps<'/area/[slug]'>) {
  return (
    <Suspense fallback={<MuseumNav />}>
      <Area params={props.params} />
    </Suspense>
  )
}
