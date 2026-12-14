'use server'

/**
 * Acción del servidor `saveEntranceScene` (spec `entrance-editor.md`; A-50, A-42, A-44', A-15').
 *   1. `requireEditor` PRIMERO: sin sesión, `UNAUTHORIZED` sin leer nada (AC-ee-05);
 *   2–6. `runSaveEntranceScene`: entrada estricta y el core en una transacción;
 *   7. con éxito y cambios, `updateTag('entrance')` después del commit (AC-ee-08).
 * Nunca lanza hacia el cliente.
 */

import config from '@payload-config'
import { updateTag } from 'next/cache'
import { getPayload } from 'payload'

import { requireEditor } from '@/server/auth'
import {
  runSaveEntranceScene,
  type SaveEntranceResult,
} from '@/server/entrance/save-entrance-scene'
import { isActionError } from '@/server/errors'
import type { EditorUser } from '@/server/layout/save-area-layout'

const INTERNAL_MESSAGE = 'No se pudo guardar por un error inesperado. Probá de nuevo en un rato.'

export async function saveEntranceScene(input: unknown): Promise<SaveEntranceResult> {
  try {
    let user: EditorUser
    try {
      user = (await requireEditor('saveEntranceScene')) as EditorUser
    } catch (error) {
      if (isActionError(error) && error.code === 'UNAUTHORIZED') {
        return { ok: false, code: 'UNAUTHORIZED', message: error.message }
      }
      throw error
    }
    const payload = await getPayload({ config })
    const result = await runSaveEntranceScene({ payload, user, raw: input })
    if (result.ok && !result.alreadySaved) {
      try {
        updateTag('entrance')
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error)
        console.error(`[saveEntranceScene] update-tag-failed message=${message}`)
      }
    }
    return result
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    console.error(`[saveEntranceScene] error code=INTERNAL message=${message}`)
    return { ok: false, code: 'INTERNAL', message: INTERNAL_MESSAGE }
  }
}
