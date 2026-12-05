/**
 * Página de una serie (`/serie/[slug]`, spec `page-series.md`). Cache Components (cache.md):
 * componente de página `'use cache'` con las etiquetas de `loadSeries`; `notFound()` afuera;
 * `?desde=` (a dónde vuelve "← volver") se lee solo en una ranura dentro de `<Suspense>` que el
 * componente cacheado deja pasar sin tocar. Sin `?desde=` la ranura no consulta nada y el
 * "← volver" por defecto va a `/museo` (con JS apagado la ranura no llega: queda el por defecto).
 */

import config from '@payload-config'
import type { Metadata } from 'next'
import { cacheLife, cacheTag } from 'next/cache'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { getPayload } from 'payload'
import { Suspense, type ReactNode } from 'react'

import { MAIN_ID, MuseumNav } from '@/components/museum/MuseumNav'
import { SeriesPage } from '@/components/museum/SeriesPage'
import { firstText, richTextToPlain, truncate } from '@/lib/plain-text'
import { loadSeries } from '@/server/queries/series'
import { getSiteMeta } from '@/server/site-meta'

export async function generateStaticParams() {
  const payload = await getPayload({ config })
  const res = await payload.find({
    collection: 'series',
    where: { status: { equals: 'published' } },
    depth: 0,
    pagination: false,
    select: { slug: true },
  })
  const slugs = res.docs.map((s) => s.slug).filter((s): s is string => !!s)
  // Cache Components exige al menos un parámetro; el placeholder responde 404.
  return slugs.length > 0 ? slugs.map((slug) => ({ slug })) : [{ slug: '__vacio__' }]
}

/** Metadatos cacheados con las mismas etiquetas que la página. */
async function getSeriesMeta(slug: string) {
  'use cache'
  cacheLife('max')
  const payload = await getPayload({ config })
  const { data, tags } = await loadSeries(payload, { slug })
  cacheTag(...tags)
  if (!data) return null
  // OG: la portada o la principal de la primera obra visible
  const media = data.cover ?? data.works[0]?.image?.media ?? null
  const size = media?.sizes.detail ?? media?.sizes.shelf
  return {
    title: data.title,
    description: truncate(data.shortDescription?.trim() || richTextToPlain(data.description)),
    image: size?.url ? { url: size.url } : null,
  }
}

export async function generateMetadata(props: PageProps<'/serie/[slug]'>): Promise<Metadata> {
  const { slug } = await props.params
  const [meta, site] = await Promise.all([getSeriesMeta(slug), getSiteMeta()])
  if (!meta) return {}
  return {
    title: meta.title,
    description: firstText(meta.description, site.description),
    ...(meta.image ? { openGraph: { title: meta.title, images: [meta.image] } } : {}),
  }
}

/** Área activa por slug (el destino de `?desde=`); cacheado, con las etiquetas que lo invalidan. */
async function getActiveArea(areaSlug: string) {
  'use cache'
  cacheLife('max')
  const payload = await getPayload({ config })
  const res = await payload.find({
    collection: 'areas',
    where: { and: [{ slug: { equals: areaSlug } }, { status: { equals: 'active' } }] },
    limit: 1,
    depth: 0,
    select: { name: true, slug: true },
    overrideAccess: false,
  })
  const area = res.docs[0]
  cacheTag('areas', ...(area ? [`area:${area.id}`] : []))
  return area ? { name: area.name ?? '', slug: area.slug ?? areaSlug } : null
}

/** Ranura del "← volver" a la sala de `?desde=`: solo si esa área está activa (AC-series-10). */
async function BackSlot({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const raw = (await searchParams).desde
  const desde = (Array.isArray(raw) ? raw[0] : raw)?.trim()
  if (!desde) return null
  const area = await getActiveArea(desde)
  if (!area) return null // área inactiva o inexistente: se ve el "← volver" por defecto
  return (
    <li data-override-back>
      <Link href={`/area/${encodeURIComponent(area.slug)}`}>← Volver a {area.name}</Link>
    </li>
  )
}

async function CachedSeries({ slug, backSlot }: { slug: string; backSlot: ReactNode }) {
  'use cache'
  cacheLife('max')
  const payload = await getPayload({ config })
  const { data, tags } = await loadSeries(payload, { slug })
  cacheTag(...tags)
  if (!data) return null
  return (
    <>
      <MuseumNav
        back={{ href: '/museo', label: '← Volver' }}
        slot={<Suspense fallback={null}>{backSlot}</Suspense>}
      />
      <main id={MAIN_ID}>
        <SeriesPage series={data} />
      </main>
    </>
  )
}

async function Series(props: {
  params: Promise<{ slug: string }>
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const { slug } = await props.params
  const out = await CachedSeries({
    slug,
    backSlot: <BackSlot searchParams={props.searchParams} />,
  })
  if (!out) notFound()
  return out
}

export default function SeriesRoute(props: PageProps<'/serie/[slug]'>) {
  return (
    <Suspense fallback={<MuseumNav />}>
      <Series params={props.params} searchParams={props.searchParams} />
    </Suspense>
  )
}
