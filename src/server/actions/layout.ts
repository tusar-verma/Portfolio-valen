'use server'

/**
 * Acción del servidor `saveAreaLayout` (spec `layout-save.md`, "Pasos"; A-50, A-42, A-44', A-15').
 *
 * Delgada a propósito:
 *   1. `requireEditor` PRIMERO (A-50): sin sesión, `UNAUTHORIZED` sin leer nada;
 *   2–3. `runSaveAreaLayout`: límites de `site.limits`, parseo estricto y el core en una transacción;
 *   4. con éxito y cambios, `updateTag('area:{id}')` UNA vez, después del commit: el visitante
 *      siguiente espera los datos nuevos (read-your-own-writes), nunca ve la sala vieja.
 * Nunca lanza hacia el cliente: siempre devuelve un `SaveAreaLayoutResult`.
 */

import config from '@payload-config'
import { updateTag } from 'next/cache'
import { getPayload } from 'payload'

import { tag } from '@/lib/cache-tags'
import { requireEditor } from '@/server/auth'
import { isActionError } from '@/server/errors'
import {
  runSaveAreaLayout,
  type EditorUser,
  type SaveAreaLayoutResult,
} from '@/server/layout/save-area-layout'

const INTERNAL_MESSAGE = 'No se pudo guardar por un error inesperado. Probá de nuevo en un rato.'

/** El id del área del pedido, solo para los logs (la entrada todavía no se validó). */
function areaOf(input: unknown): string {
  const id = (input as { areaId?: unknown } | null)?.areaId
  return typeof id === 'number' ? String(id) : '?'
}

export async function saveAreaLayout(input: unknown): Promise<SaveAreaLayoutResult> {
  try {
    // 1. A-50: primero la sesión
    let user: EditorUser
    try {
      user = (await requireEditor('saveAreaLayout')) as EditorUser
    } catch (error) {
      if (isActionError(error)) return { ok: false, code: error.code, message: error.message }
      throw error
    }

    // 2–3. límites + parseo + core (transacción)
    const payload = await getPayload({ config })
    const result = await runSaveAreaLayout({ payload, user, raw: input })

    // 4. A-15': después del commit (el core vuelve recién con la transacción confirmada)
    if (result.ok && !result.alreadySaved) {
      const areaId = result.state.area.id
      try {
        updateTag(tag.area(areaId))
      } catch (error) {
        // lo guardado ya está confirmado: no se informa como error al editor
        const message = error instanceof Error ? error.message : String(error)
        console.error(`[saveAreaLayout] update-tag-failed area=${areaId} message=${message}`)
      }
    }
    return result
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    console.error(`[saveAreaLayout] error code=INTERNAL area=${areaOf(input)} message=${message}`)
    return { ok: false, code: 'INTERNAL', message: INTERNAL_MESSAGE }
  }
}
