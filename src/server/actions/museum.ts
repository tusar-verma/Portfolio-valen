'use server'

/**
 * Acción del servidor `saveMuseumGraph` (spec `plan-editor.md`; A-50, A-42, A-44', A-15').
 *   1. `requireEditor` PRIMERO: sin sesión, `UNAUTHORIZED` sin leer nada (AC-pe-06);
 *   2–3. `runSaveMuseumGraph`: entrada estricta y el core en una transacción;
 *   4. con éxito y cambios, `updateTag('hall')` una vez, después del commit (AC-pe-10).
 * Nunca lanza hacia el cliente.
 */

import config from '@payload-config'
import { updateTag } from 'next/cache'
import { getPayload } from 'payload'

import { requireEditor } from '@/server/auth'
import { isActionError } from '@/server/errors'
import type { EditorUser } from '@/server/layout/save-area-layout'
import { runSaveMuseumGraph, type SaveMuseumGraphResult } from '@/server/museum/save-museum-graph'

const INTERNAL_MESSAGE = 'No se pudo guardar por un error inesperado. Probá de nuevo en un rato.'

export async function saveMuseumGraph(input: unknown): Promise<SaveMuseumGraphResult> {
  try {
    let user: EditorUser
    try {
      user = (await requireEditor('saveMuseumGraph')) as EditorUser
    } catch (error) {
      if (isActionError(error) && error.code === 'UNAUTHORIZED') {
        return { ok: false, code: 'UNAUTHORIZED', message: error.message }
      }
      throw error
    }
    const payload = await getPayload({ config })
    const result = await runSaveMuseumGraph({ payload, user, raw: input })
    if (result.ok && !result.alreadySaved) {
      try {
        updateTag('hall')
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error)
        console.error(`[saveMuseumGraph] update-tag-failed message=${message}`)
      }
    }
    return result
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    console.error(`[saveMuseumGraph] error code=INTERNAL message=${message}`)
    return { ok: false, code: 'INTERNAL', message: INTERNAL_MESSAGE }
  }
}
