/**
 * Depósito (`/deposito`, spec `page-storage.md`): obras archivadas marcadas para mostrar, con visor.
 * `storage.enabled = false` → 404 (con las etiquetas de `loadStorage` para que se invalide al habilitarlo).
 * `notFound()` va FUERA del componente cacheado (cache.md).
 * Modo edición (AC-flow-35): `StorageEditSlot`, hermano en su propio `<Suspense>`, lee `draftMode()`
 * (en el prerender vale `false`: la página sigue estática) y con Draft Mode + sesión ofrece
 * `Restaurar` por obra. Marcado de servidor, sin JS de cliente.
 */

import config from '@payload-config'
import type { Metadata } from 'next'
import { cacheLife, cacheTag } from 'next/cache'
import { draftMode } from 'next/headers'
import { notFound } from 'next/navigation'
import { connection } from 'next/server'
import { getPayload } from 'payload'
import { Suspense } from 'react'

import { MAIN_ID, MuseumNav } from '@/components/museum/MuseumNav'
import { StorageEditActions, StoragePage } from '@/components/museum/StoragePage'
import { getEditor } from '@/server/auth'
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
      <MuseumNav back={{ href: '/museo?desde=deposito', label: '← Sala principal' }} />
      <main id={MAIN_ID}>
        <StoragePage data={data} />
      </main>
    </>
  )
}

/** Modo edición: `Restaurar` de cada obra del depósito. Sin Draft Mode o sin sesión, nada. */
async function StorageEditSlot() {
  const { isEnabled } = await draftMode()
  if (!isEnabled) return null
  await connection()
  // A-50: la cookie de Draft Mode no es una credencial.
  if (!(await getEditor())) return null
  const payload = await getPayload({ config })
  const { data } = await loadStorage(payload)
  return data ? <StorageEditActions works={data.works} /> : null
}

export default async function StorageRoute() {
  const out = await CachedStorage()
  if (!out) notFound()
  return (
    <>
      {out}
      <Suspense fallback={null}>
        <StorageEditSlot />
      </Suspense>
    </>
  )
}
