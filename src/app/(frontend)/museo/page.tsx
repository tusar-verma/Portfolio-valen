/**
 * Sala principal (`/museo`, spec `museum-view.md`; reemplaza a `page-hall.md`): el museo 3D.
 * El servidor dibuja el plano (funciona sin JS: buscadores, lectores de pantalla, sin WebGL) y el
 * recorrido 3D aparece encima en el cliente (`MuseumStage`). Página cacheada con las etiquetas de
 * `loadMuseum`; nunca da 404.
 *
 * Modo edición (Draft Mode + sesión, A-41'/A-50): sin caché, con las puertas que el visitante no ve
 * (marcadas "no publicado") y los avisos de `validateMuseum` en el plano. Arriba, la barra con
 * "Editar el museo", que abre el editor de plano (plan-editor.md).
 */

import config from '@payload-config'
import type { Metadata } from 'next'
import { cacheLife, cacheTag } from 'next/cache'
import { draftMode } from 'next/headers'
import { connection } from 'next/server'
import { getPayload } from 'payload'
import { Suspense } from 'react'

import { LazyEditStatusBar, LazyMuseumEditor } from '@/components/editor/EditorEntry'
import { MAIN_ID, MuseumNav } from '@/components/museum/MuseumNav'
import { MuseumPlan } from '@/components/museum/MuseumPlan'
import { MuseumStage } from '@/components/museum/MuseumView'
import { Notice, NoticeLink, SrOnly } from '@/components/museum/PageParts'
import { firstText } from '@/lib/plain-text'
import { getEditor } from '@/server/auth'
import { loadMuseumEditState } from '@/server/museum/edit-state'
import { loadMascot, type MascotData } from '@/server/queries/mascot'
import { loadMuseum, type MuseumData } from '@/server/queries/museum'
import { getSiteMeta } from '@/server/site-meta'

export async function generateMetadata(): Promise<Metadata> {
  const site = await getSiteMeta()
  return { title: 'Sala principal', description: firstText(site.description) }
}

const EXIT = { href: '/', label: 'Salir del museo' }

function Museum({
  data,
  editor,
  mascot = null,
}: {
  data: MuseumData
  editor: boolean
  mascot?: MascotData | null
}) {
  return (
    <>
      <MuseumNav back={EXIT} />
      <main id={MAIN_ID}>
        <SrOnly as="h1">Sala principal</SrOnly>
        <MuseumStage
          graph={data.graph}
          ctx={data.ctx}
          visuals={data.visuals}
          doors={data.doors}
          mascot={mascot}
          allowTestMode={
            editor || process.env.NODE_ENV !== 'production' || process.env.MUSEUM_TEST_MODE === '1'
          }
        >
          <MuseumPlan
            graph={data.graph}
            ctx={data.ctx}
            doors={data.doors}
            issues={editor ? data.issues : []}
          />
        </MuseumStage>
        {data.empty ? (
          <Notice title="El museo se está armando. Volvé pronto.">
            <NoticeLink href="/">Volver a la entrada</NoticeLink>
          </Notice>
        ) : null}
      </main>
    </>
  )
}

async function CachedMuseum() {
  'use cache'
  cacheLife('max')
  const payload = await getPayload({ config })
  const [{ data, tags }, mascot] = await Promise.all([
    loadMuseum(payload),
    loadMascot(payload, { kind: 'museum' }),
  ])
  cacheTag(...tags, ...mascot.tags)
  if (!data) return null
  return <Museum data={data} editor={false} mascot={mascot.data?.mascot ?? null} />
}

/** Rama de edición: nunca se cachea (lee la sesión). */
async function EditableMuseum() {
  await connection()
  const editor = await getEditor()
  if (!editor) {
    return (
      <>
        <LazyEditStatusBar kind="expired" />
        <CachedMuseum />
      </>
    )
  }
  const payload = await getPayload({ config })
  const [{ data }, state] = await Promise.all([
    loadMuseum(
      payload,
      {},
      {
        kind: 'editor',
        user: editor as unknown as Record<string, unknown>,
      },
    ),
    loadMuseumEditState(payload, editor as Parameters<typeof loadMuseumEditState>[1]),
  ])
  console.info(`[edit] render museum user=${editor.id}`)
  return (
    <>
      <LazyMuseumEditor state={state} />
      {data ? <Museum data={data} editor /> : null}
    </>
  )
}

async function MuseumRoute() {
  // en el prerender vale `false` sin volver dinámica la ruta
  const { isEnabled } = await draftMode()
  if (isEnabled) return <EditableMuseum />
  return <CachedMuseum />
}

export default function MuseumPage() {
  return (
    <Suspense fallback={<MuseumNav back={EXIT} />}>
      <MuseumRoute />
    </Suspense>
  )
}
