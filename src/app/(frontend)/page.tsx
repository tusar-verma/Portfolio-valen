/**
 * Entrada del museo (`/`, spec `page-entrance.md`): la fachada como escena con parallax (D-01).
 * Cache Components: el componente de página es `'use cache'` con `cacheLife('max')` y las etiquetas
 * que devolvió la consulta (`entrance`, `site`, `visual:`/`media:`); nunca da 404.
 *
 * Modo edición (Draft Mode + sesión, A-41'/A-50; P5.T10): sin caché, el editor de la escena
 * (`entrance-editor.md`) ocupa la pantalla encima de la entrada.
 */

import config from '@payload-config'
import type { Metadata } from 'next'
import { cacheLife, cacheTag } from 'next/cache'
import { draftMode } from 'next/headers'
import { connection } from 'next/server'
import { getPayload } from 'payload'
import { Suspense } from 'react'

import { LazyEditStatusBar, LazyEntranceEditor } from '@/components/editor/EditorEntry'
import { SkipLink, MAIN_ID } from '@/components/museum/MuseumNav'
import { Notice, NoticeLink, SrOnly } from '@/components/museum/PageParts'
import { MascotSlot } from '@/components/museum/Mascot'
import { SceneStage } from '@/components/museum/SceneStage'
import { firstText } from '@/lib/plain-text'
import { getEditor } from '@/server/auth'
import { loadEntranceEditState } from '@/server/entrance/edit-state'
import { loadEntrance } from '@/server/queries/entrance'
import { getSiteMeta } from '@/server/site-meta'

// La página es lo que ve el visitante al llegar: título del sitio sin plantilla (spec, Metadata).
export async function generateMetadata(): Promise<Metadata> {
  const site = await getSiteMeta()
  return {
    title: { absolute: site.title || 'Museo' },
    description: firstText(site.description),
  }
}

async function CachedEntrance() {
  'use cache'
  cacheLife('max')
  const payload = await getPayload({ config })
  const { data, tags } = await loadEntrance(payload)
  cacheTag(...tags)
  if (!data) return null
  const title = data.site.title || 'Museo'
  // Sin escena o sin objetos con link: cartela con el título y "Entrar al museo" (spec, "Sin escena cargada").
  const hasLink = data.scene.layers.some((layer) => layer.objects.some((o) => o.link))

  return (
    <>
      <SkipLink />
      <main id={MAIN_ID}>
        {hasLink ? (
          <>
            <SrOnly as="h1">{title}</SrOnly>
            <SceneStage
              scene={data.scene}
              label={title}
              mascot={<MascotSlot place={{ kind: 'entrance' }} />}
            />
          </>
        ) : (
          <Notice title={title} headingLevel={1}>
            <NoticeLink href="/museo">Entrar al museo</NoticeLink>
          </Notice>
        )}
      </main>
    </>
  )
}

/** Rama de edición: nunca se cachea (lee la sesión). */
async function EditableEntrance() {
  await connection()
  const editor = await getEditor()
  if (!editor) {
    return (
      <>
        <LazyEditStatusBar kind="expired" />
        <CachedEntrance />
      </>
    )
  }
  const payload = await getPayload({ config })
  const state = await loadEntranceEditState(
    payload,
    editor as Parameters<typeof loadEntranceEditState>[1],
  )
  console.info(`[edit] render entrance user=${editor.id}`)
  return (
    <>
      <LazyEntranceEditor state={state} />
      <CachedEntrance />
    </>
  )
}

async function EntranceRoute() {
  // en el prerender vale `false` sin volver dinámica la ruta
  const { isEnabled } = await draftMode()
  if (isEnabled) return <EditableEntrance />
  return <CachedEntrance />
}

export default function EntrancePage() {
  return (
    <Suspense fallback={null}>
      <EntranceRoute />
    </Suspense>
  )
}
