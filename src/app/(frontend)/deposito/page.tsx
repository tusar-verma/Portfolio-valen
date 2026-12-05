/**
 * Depósito (`/deposito`, spec `page-storage.md`): obras archivadas marcadas para mostrar, con visor.
 * `storage.enabled = false` → 404 (con las etiquetas de `loadStorage` para que se invalide al habilitarlo).
 * `notFound()` va FUERA del componente cacheado (cache.md).
 */

import config from '@payload-config'
import type { Metadata } from 'next'
import { cacheLife, cacheTag } from 'next/cache'
import { notFound } from 'next/navigation'
import { getPayload } from 'payload'

import { MAIN_ID, MuseumNav } from '@/components/museum/MuseumNav'
import { StoragePage } from '@/components/museum/StoragePage'
import { loadStorage } from '@/server/queries/storage'
import { getSiteMeta } from '@/server/site-meta'

// Obras retiradas de la exhibición: no se indexan (decisión del dueño).
export async function generateMetadata(): Promise<Metadata> {
  const site = await getSiteMeta()
  return {
    title: 'Depósito',
    description: `Obras guardadas · ${site.title || 'Museo'}`,
    robots: { index: false, follow: false },
  }
}

async function CachedStorage() {
  'use cache'
  cacheLife('max')
  const payload = await getPayload({ config })
  const { data, tags } = await loadStorage(payload)
  cacheTag(...tags)
  if (!data) return null
  return (
    <>
      <MuseumNav back={{ href: '/museo', label: '← Sala principal' }} />
      <main id={MAIN_ID}>
        <StoragePage data={data} />
      </main>
    </>
  )
}

export default async function StorageRoute() {
  const out = await CachedStorage()
  if (!out) notFound()
  return out
}
