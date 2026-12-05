/**
 * Entrada del museo (`/`, spec `page-entrance.md`): la fachada como escena con parallax (D-01).
 * Cache Components: el componente de página es `'use cache'` con `cacheLife('max')` y las etiquetas
 * que devolvió la consulta (`entrance`, `site`, `visual:`/`media:`); nunca da 404.
 */

import config from '@payload-config'
import type { Metadata } from 'next'
import { cacheLife, cacheTag } from 'next/cache'
import { getPayload } from 'payload'

import { SkipLink, MAIN_ID } from '@/components/museum/MuseumNav'
import { Notice, NoticeLink, SrOnly } from '@/components/museum/PageParts'
import { SceneStage } from '@/components/museum/SceneStage'
import { firstText } from '@/lib/plain-text'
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
            <SceneStage scene={data.scene} label={title} />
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

export default function EntrancePage() {
  return <CachedEntrance />
}
