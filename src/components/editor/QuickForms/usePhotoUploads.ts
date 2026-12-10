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
 *
 * Abortar (I1, revisión de subidas): cada foto tiene su `AbortController` desde que **entra a la
 * cola**, así quitar o cancelar también frena las que esperan (nunca arrancan). Una que ya mandó el
 * `POST /api/media` no se corta (el servidor la crearía igual): al volver, si fue abortada, se borra.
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

/**
 * Un uploader por lista de fotos; `queue` y los `AbortController` (uno por foto, desde que entra a la
 * cola hasta que termina) los comparte el formulario.
 */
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

/** AC-flow-23: aborta lo que sube o espera y borra lo subido (cancelar el formulario). */
export function discardUploads(session: UploadSession, photos: PhotoItem[]): void {
  for (const c of session.controllers.values()) c.abort()
  session.controllers.clear()
  for (const p of photos) if (p.media) void session.api.deleteMedia(p.media.id)
}

const patch = (set: SetPhotos, key: string, over: Partial<PhotoItem>) =>
  set((photos) => photos.map((p) => (p.key === key ? { ...p, ...over } : p)))

/** El controlador de una foto, registrado en la sesión (quitar/cancelar lo abortan). */
function track(session: UploadSession, key: string): AbortController {
  const controller = new AbortController()
  session.controllers.set(key, controller)
  return controller
}

function upload(
  session: UploadSession,
  set: SetPhotos,
  key: string,
  file: File,
  // I1: el controlador nace antes de encolar (quitar/cancelar frenan también las que esperan)
  controller: AbortController = track(session, key),
): void {
  const { signal } = controller
  if (signal.aborted) return
  patch(set, key, { status: 'queued', error: undefined, loaded: 0, total: file.size })
  void session.queue.add(async () => {
    if (signal.aborted) return // quitada o formulario cancelado mientras esperaba: no arranca
    patch(set, key, { status: 'uploading' })
    const result = await session.api.upload(file, {
      mode: session.mode,
      signal,
      onProgress: (p) => patch(set, key, { status: p.phase, loaded: p.loaded, total: p.total }),
    })
    // un reintento pudo dejar otro controlador con la misma clave
    if (session.controllers.get(key) === controller) session.controllers.delete(key)
    if (signal.aborted) {
      // abortada con el POST ya mandado: el `media` se creó igual → se borra (AC-flow-23)
      if (result.ok) void session.api.deleteMedia(result.media.id)
      return
    }
    if (result.ok) patch(set, key, { status: 'done', media: result.media })
    else if (result.code !== 'ABORTED') patch(set, key, { status: 'error', error: result.message })
  })
}

export function photoUploader(session: UploadSession, set: SetPhotos): PhotoUploader {
  return {
    add(files) {
      for (const file of files) {
        const key = newKey('photo')
        // desde el chequeo: quitarla o cancelar mientras se revisa tampoco la sube
        const controller = track(session, key)
        set((photos) => [
          ...photos,
          { key, name: file.name, status: 'checking', loaded: 0, total: file.size, file },
        ])
        void session.api.inspect(file).then((check) => {
          if (controller.signal.aborted) return
          if (!check.ok) {
            session.controllers.delete(key)
            // tipo ajeno o > 60 MB: no se sube ni se puede reintentar
            patch(set, key, { status: 'error', error: check.message, file: undefined })
            return
          }
          if (check.warning) patch(set, key, { warning: check.warning })
          upload(session, set, key, file, controller)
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
