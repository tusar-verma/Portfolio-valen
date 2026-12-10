'use client'

/**
 * Subida de las fotos de un formulario rápido (spec `content-flows.md`, "Subidas"; A-21', A-23',
 * AC-flow-21…23, decisión 15). Las fotos son datos del formulario (`PhotoItem[]`, así sobreviven a un
 * `CONFLICT`); este gancho las sube y actualiza por su clave:
 *
 * - al elegir: `inspect` (tipo y peso: rechazo > 60 MB o tipo ajeno sin subir; aviso > 25 MB foto o
 *   > 3 MB animación) → cola de 2 en paralelo (`createUploadQueue`) → `upload` con progreso;
 * - una que falla no corta las demás; se puede reintentar o quitar;
 * - quitar una subida la borra (`deleteMedia`, best-effort); `discard` (cancelar el formulario)
 *   aborta lo que sube y borra lo subido.
 */

import { useMemo, useState } from 'react'

import { createUploadQueue } from '@/lib/upload'

import type { ContentApi, UploadMode } from '../ContentFlows/api'
import { newKey, type PhotoItem } from './drafts'

export type SetPhotos = (update: (photos: PhotoItem[]) => PhotoItem[]) => void

export interface PhotoUploader {
  add: (files: Iterable<File>) => void
  retry: (item: PhotoItem) => void
  remove: (item: PhotoItem) => void
}

/** Un uploader por lista de fotos; `queue` y los `AbortController` los comparte el formulario. */
export interface UploadSession {
  api: ContentApi
  mode: UploadMode
  queue: ReturnType<typeof createUploadQueue>
  controllers: Map<string, AbortController>
}

/** La sesión de subidas de un formulario (una cola de 2 para todas sus fotos). */
export function useUploadSession(api: ContentApi, mode: UploadMode): UploadSession {
  // una por formulario: `api` y `mode` no cambian mientras está abierto
  const [session] = useState<UploadSession>(() => ({
    api,
    mode,
    queue: createUploadQueue(2),
    controllers: new Map(),
  }))
  return session
}

/** AC-flow-23: aborta lo que sube y borra lo subido (cancelar el formulario). */
export function discardUploads(session: UploadSession, photos: PhotoItem[]): void {
  for (const c of session.controllers.values()) c.abort()
  session.controllers.clear()
  for (const p of photos) if (p.media) void session.api.deleteMedia(p.media.id)
}

const patch = (set: SetPhotos, key: string, over: Partial<PhotoItem>) =>
  set((photos) => photos.map((p) => (p.key === key ? { ...p, ...over } : p)))

function upload(session: UploadSession, set: SetPhotos, key: string, file: File): void {
  patch(set, key, { status: 'queued', error: undefined, loaded: 0, total: file.size })
  void session.queue.add(async () => {
    const controller = new AbortController()
    session.controllers.set(key, controller)
    patch(set, key, { status: 'uploading' })
    const result = await session.api.upload(file, {
      mode: session.mode,
      signal: controller.signal,
      onProgress: (p) => patch(set, key, { status: p.phase, loaded: p.loaded, total: p.total }),
    })
    session.controllers.delete(key)
    if (result.ok) patch(set, key, { status: 'done', media: result.media })
    else if (result.code !== 'ABORTED') patch(set, key, { status: 'error', error: result.message })
  })
}

export function photoUploader(session: UploadSession, set: SetPhotos): PhotoUploader {
  return {
    add(files) {
      for (const file of files) {
        const key = newKey('photo')
        set((photos) => [
          ...photos,
          { key, name: file.name, status: 'checking', loaded: 0, total: file.size, file },
        ])
        void session.api.inspect(file).then((check) => {
          if (!check.ok) {
            // tipo ajeno o > 60 MB: no se sube ni se puede reintentar
            patch(set, key, { status: 'error', error: check.message, file: undefined })
            return
          }
          if (check.warning) patch(set, key, { warning: check.warning })
          upload(session, set, key, file)
        })
      }
    },
    retry(item) {
      if (item.file && item.status === 'error') upload(session, set, item.key, item.file)
    },
    remove(item) {
      session.controllers.get(item.key)?.abort()
      session.controllers.delete(item.key)
      if (item.media) void session.api.deleteMedia(item.media.id)
      set((photos) => photos.filter((p) => p.key !== item.key))
    },
  }
}

/** El uploader de una lista (estable mientras no cambien la sesión ni el setter). */
export function usePhotoUploader(session: UploadSession, set: SetPhotos): PhotoUploader {
  return useMemo(() => photoUploader(session, set), [session, set])
}
