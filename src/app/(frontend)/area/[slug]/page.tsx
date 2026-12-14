/**
 * Sala de un área (`/area/[slug]`, spec `page-area.md`). Cache Components (cache.md):
 * - `generateStaticParams` con los slugs de las áreas activas (`__vacio__` si no hay: 404).
 * - `await params` DENTRO de `<Suspense>`; el componente `'use cache'` etiqueta lo que lee.
 * - `notFound()` FUERA del componente cacheado; el 404 también lleva etiquetas (`areas`).
 *
 * Modo edición (spec `edit-mode.md`, "Cómo se renderiza en modo edición"; A-41', A-50, R-16):
 * dentro del mismo `<Suspense>` se lee `draftMode()`. Durante el prerender vale `false` sin volver
 * dinámica la ruta, así que el visitante sigue recibiendo la sala prerenderizada. Con Draft Mode:
 * - se vuelve a validar la sesión (`getEditor()`, fuera de todo `'use cache'`);
 * - sin sesión: la sala pública + la barra "Tu sesión venció";
 * - con sesión: `loadAreaEditState` (sin caché, ve borradores) → `EditModeProvider` + `AreaEditor`.
 */

import config from '@payload-config'
import type { Metadata } from 'next'
import { cacheLife, cacheTag } from 'next/cache'
import { draftMode } from 'next/headers'
import { connection } from 'next/server'
import { notFound } from 'next/navigation'
import { getPayload } from 'payload'
import { Suspense } from 'react'

import { LazyAreaEditor, LazyEditStatusBar } from '@/components/editor/EditorEntry'
import { AreaRoom } from '@/components/museum/AreaRoom'
import { MascotSlot } from '@/components/museum/Mascot'
import { MAIN_ID, MuseumNav } from '@/components/museum/MuseumNav'
import { parseEnv, usesR2 } from '@/lib/env'
import { firstText, richTextToPlain, truncate } from '@/lib/plain-text'
import { getEditor } from '@/server/auth'
import { loadArea } from '@/server/queries/area'
import { loadAreaEditState } from '@/server/queries/area-edit'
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

/** museum-view.md: volver deja al visitante frente a la puerta de esta sala. */
const backToHall = (slug: string) => ({
  href: `/museo?desde=${encodeURIComponent(slug)}`,
  label: '← Sala principal',
})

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
      <MuseumNav back={backToHall(slug)} />
      <main id={MAIN_ID}>
        <AreaRoom area={data} mascot={<MascotSlot place={{ kind: 'area', id: data.id }} />} />
      </main>
    </>
  )
}

/**
 * Rama de edición: nunca se cachea (lee la sesión). A-50: la cookie de Draft Mode no es una
 * credencial; sin sesión de Payload se ve la sala pública con la barra "Tu sesión venció".
 */
async function EditableArea({ slug }: { slug: string }) {
  // Nunca en el prefetch en tiempo de ejecución (`partialPrefetching`): la sesión y las consultas
  // sin caché usan la hora actual y Next lo rechaza ("unstable value `new Date()`").
  await connection()
  const editor = await getEditor()
  if (!editor) {
    const out = await CachedArea({ slug })
    if (!out) notFound()
    return (
      <>
        <LazyEditStatusBar kind="expired" />
        {out}
      </>
    )
  }
  const payload = await getPayload({ config })
  // R-16: la editora ve la sala aunque esté cerrada, con borradores y su `status`
  const state = await loadAreaEditState(
    payload,
    { slug },
    { kind: 'editor', user: editor as unknown as Record<string, unknown> },
  )
  if (!state) notFound()
  console.info(`[edit] render area=${state.area.id} user=${editor.id}`)
  return (
    // P4.T4: con R2 las fotos van directo al bucket (A-21'); sin R2, por `/api/media`
    <LazyAreaEditor
      initial={state}
      uploadMode={usesR2(parseEnv(process.env)) ? 'client' : 'server'}
    >
      <MuseumNav back={backToHall(slug)} />
    </LazyAreaEditor>
  )
}

async function Area({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  // en el prerender vale `false` sin volver dinámica la ruta
  const { isEnabled } = await draftMode()
  if (isEnabled) return <EditableArea slug={slug} />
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
