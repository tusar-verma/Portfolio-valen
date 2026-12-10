/**
 * Detalle de obra (`/obra/[slug]`, spec `page-work.md`). Cache Components (cache.md):
 * - La obra es un componente `'use cache'` (etiquetas de `loadWork`); `notFound()` queda afuera.
 * - `?serie=` (D-12) se lee SOLO en dos ranuras chicas dentro de `<Suspense>`, que el componente
 *   cacheado deja pasar sin tocar (patrón "pass-through" de `use cache`): el "← volver" de la
 *   serie y las flechas. El cascarón de la obra sigue estático; sin `?serie=` las ranuras no
 *   consultan nada. Importante: la ranura se completa al llegar el stream, así que con JS apagado
 *   se ve el "← volver" por defecto y no las flechas.
 * - Modo edición (AC-flow-35): `WorkEditSlot`, hermano del cascarón en su propio `<Suspense>`, lee
 *   `draftMode()` (en el prerender vale `false`, la ruta sigue estática) y con Draft Mode + sesión
 *   suma la barra de ubicar. Es marcado de servidor, sin JS de cliente para el visitante.
 */

import config from '@payload-config'
import type { Metadata } from 'next'
import { cacheLife, cacheTag } from 'next/cache'
import { draftMode } from 'next/headers'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { connection } from 'next/server'
import { getPayload } from 'payload'
import { Suspense, type ReactNode } from 'react'

import { seriesHref, workHref } from '@/components/museum/lib/helpers'
import { MAIN_ID, MuseumNav } from '@/components/museum/MuseumNav'
import { SeriesArrows, WorkEditActions, WorkPage } from '@/components/museum/WorkPage'
import { getEditor } from '@/server/auth'
import { firstText, richTextToPlain, truncate } from '@/lib/plain-text'
import { loadWorkEditEntry } from '@/server/queries/work-edit'
import { loadSeriesNav, loadWork, type WorkData } from '@/server/queries/work'
import { getSiteMeta } from '@/server/site-meta'
import { visibleWorkSlugs } from '@/server/work-slugs'

export async function generateStaticParams() {
  const slugs = await visibleWorkSlugs()
  // Cache Components exige al menos un parámetro; el placeholder responde 404.
  return slugs.length > 0 ? slugs.map((slug) => ({ slug })) : [{ slug: '__vacio__' }]
}

/** Metadatos cacheados con las mismas etiquetas que la página. */
async function getWorkMeta(slug: string) {
  'use cache'
  cacheLife('max')
  const payload = await getPayload({ config })
  const { data, tags } = await loadWork(payload, { slug })
  cacheTag(...tags)
  if (!data) return null
  return {
    title: data.title,
    description: truncate(data.shortDescription?.trim() || richTextToPlain(data.description)),
  }
}

export async function generateMetadata(props: PageProps<'/obra/[slug]'>): Promise<Metadata> {
  const { slug } = await props.params
  const [meta, site] = await Promise.all([getWorkMeta(slug), getSiteMeta()])
  if (!meta) return {}
  return {
    title: meta.title,
    description: firstText(meta.description, site.description),
    // Es la misma obra con o sin `?serie=`
    alternates: { canonical: workHref(slug) },
  }
}

/** Primer valor de un parámetro de búsqueda (`?serie=a&serie=b` toma el primero). */
function firstParam(value: string | string[] | undefined): string | null {
  const v = Array.isArray(value) ? value[0] : value
  return v?.trim() ? v.trim() : null
}

/** D-12: vecinas dentro de la serie de `?serie=`, cacheado por sus argumentos. */
async function getSeriesNav(workSlug: string, seriesSlug: string) {
  'use cache'
  cacheLife('max')
  const payload = await getPayload({ config })
  // La obra se busca por slug (sin su ficha entera): solo hace falta su id
  const work = await payload.find({
    collection: 'works',
    where: { slug: { equals: workSlug } },
    limit: 1,
    depth: 0,
    select: { slug: true },
    overrideAccess: false,
  })
  const workId = work.docs[0]?.id
  if (workId === undefined) {
    cacheTag('works')
    return null
  }
  const { data, tags } = await loadSeriesNav(payload, { seriesSlug, workId })
  cacheTag('works', ...tags)
  return data
}

/** Ranura del "← {serie}" (`<li data-override-back>`, reemplaza al por defecto). */
async function SerieBackSlot({
  workSlug,
  searchParams,
}: {
  workSlug: string
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const serie = firstParam((await searchParams).serie)
  if (!serie) return null
  const nav = await getSeriesNav(workSlug, serie)
  if (!nav) return null // `?serie=` inválido: se ve igual que sin parámetro
  return (
    <li data-override-back>
      <Link href={seriesHref(nav.series.slug)}>← {nav.series.title}</Link>
    </li>
  )
}

/** Ranura de las flechas anterior / siguiente de la serie (D-12). */
async function SerieArrowsSlot({
  workSlug,
  searchParams,
}: {
  workSlug: string
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const serie = firstParam((await searchParams).serie)
  if (!serie) return null
  const nav = await getSeriesNav(workSlug, serie)
  if (!nav) return null
  const link = (w: { slug: string; title: string } | null) =>
    w ? { href: workHref(w.slug, nav.series.slug), title: w.title } : null
  return <SeriesArrows seriesTitle={nav.series.title} prev={link(nav.prev)} next={link(nav.next)} />
}

function defaultBack(data: WorkData): { href: string; label: string } {
  // R-17: sin link a la sala si el área no está activa
  return data.linkToArea && data.area
    ? { href: `/area/${encodeURIComponent(data.area.slug)}`, label: `← ${data.area.name}` }
    : { href: '/museo', label: '← Museo' }
}

async function CachedWork({
  slug,
  backSlot,
  arrowsSlot,
}: {
  slug: string
  /** Pass-through: no se lee acá adentro. */
  backSlot: ReactNode
  arrowsSlot: ReactNode
}) {
  'use cache'
  cacheLife('max')
  const payload = await getPayload({ config })
  const { data, tags } = await loadWork(payload, { slug })
  // Etiquetas DESPUÉS de leer; `works` / `series-list` / `areas` invalidan también el 404.
  cacheTag(...tags)
  if (!data) return null
  return (
    <>
      <MuseumNav back={defaultBack(data)} slot={<Suspense fallback={null}>{backSlot}</Suspense>} />
      <main id={MAIN_ID}>
        <WorkPage work={data} />
        <Suspense fallback={null}>{arrowsSlot}</Suspense>
      </main>
    </>
  )
}

async function Work(props: {
  params: Promise<{ slug: string }>
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const { slug } = await props.params
  const out = await CachedWork({
    slug,
    backSlot: <SerieBackSlot workSlug={slug} searchParams={props.searchParams} />,
    arrowsSlot: <SerieArrowsSlot workSlug={slug} searchParams={props.searchParams} />,
  })
  if (!out) notFound()
  return out
}

/**
 * Modo edición (AC-flow-35): barra "Ubicar en su sala" / "Ver en su sala" / "Restaurar y ubicar".
 * Fuera del componente cacheado (lee la sesión). Con el visitante (`draftMode()` en `false`, también
 * en el prerender) devuelve `null`: la página sigue prerenderizada y sin esa barra.
 */
async function WorkEditSlot({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  const { isEnabled } = await draftMode()
  if (!isEnabled) return null
  // Nunca en el prefetch en tiempo de ejecución: la sesión usa la hora actual (igual que la sala).
  await connection()
  // A-50: la cookie de Draft Mode no es una credencial; sin sesión no hay acciones.
  const editor = await getEditor()
  if (!editor) return null
  const payload = await getPayload({ config })
  const entry = await loadWorkEditEntry(payload, editor, slug)
  return entry ? <WorkEditActions work={entry} /> : null
}

export default function WorkRoute(props: PageProps<'/obra/[slug]'>) {
  return (
    <>
      <Suspense fallback={<MuseumNav />}>
        <Work params={props.params} searchParams={props.searchParams} />
      </Suspense>
      <Suspense fallback={null}>
        <WorkEditSlot params={props.params} />
      </Suspense>
    </>
  )
}
