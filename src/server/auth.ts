/**
 * Sesión de la editora para el modo edición y las acciones del servidor (A-50, A-41').
 *
 * - `editorFromHeaders(payload, headers)`: la base, sin Next (se prueba con la Local API).
 * - `getEditor()`: el usuario del pedido actual o `null` (para renderizar el modo edición).
 * - `requireEditor(action)`: lo mismo, pero sin sesión lanza `ActionError('UNAUTHORIZED')`.
 *   **Toda acción del servidor lo llama primero** (CLAUDE.md, convención 6): nunca se confía en
 *   que la UI estaba oculta ni en la cookie de Draft Mode, que no es una credencial.
 *
 * Ninguna de estas funciones se llama dentro de `'use cache'`: leen las cabeceras del pedido.
 */

import config from '@payload-config'
import { headers as requestHeaders } from 'next/headers'
import { getPayload, type Payload } from 'payload'

import type { User } from '@/payload-types'
import { ActionError } from '@/server/errors'

/** La única colección con acceso al admin (A-51: todos sus usuarios son `admin`). */
const EDITOR_COLLECTION = 'users'

/**
 * Valida la sesión de Payload que viene en `headers` (cookie `payload-token` o
 * `Authorization: JWT …`). Devuelve el usuario, o `null` si no hay sesión, el token es inválido
 * o venció, o el usuario es de otra colección. Nunca lanza: un error de Payload cuenta como "sin
 * sesión", así una cookie rota no tira la página.
 */
export async function editorFromHeaders(payload: Payload, headers: Headers): Promise<User | null> {
  try {
    const { user } = await payload.auth({ headers })
    // A-50: solo los usuarios del admin editan.
    if (!user || user.collection !== EDITOR_COLLECTION) return null
    return user as User
  } catch {
    return null
  }
}

/** Editora del pedido actual, o `null`. Para ramificar el render del modo edición. */
export async function getEditor(): Promise<User | null> {
  const payload = await getPayload({ config })
  return editorFromHeaders(payload, await requestHeaders())
}

/**
 * A-50: primera línea de toda acción del servidor. Devuelve la editora o lanza `UNAUTHORIZED`
 * (la acción lo convierte en su resultado `{ ok: false, code: 'UNAUTHORIZED' }`).
 * `action` es el nombre de la acción, para el log.
 */
export async function requireEditor(action: string): Promise<User> {
  const user = await getEditor()
  if (user) return user
  console.warn(`[auth] unauthorized action=${action}`)
  throw new ActionError(
    'UNAUTHORIZED',
    'Tu sesión venció. Iniciá sesión en el admin (pestaña nueva) y volvé a intentarlo.',
    { action },
  )
}
