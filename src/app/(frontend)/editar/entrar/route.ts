/**
 * Entrar al modo edición: `GET /editar/entrar?a=<ruta>` (A-41', spec `edit-mode.md`).
 *
 * Se llega desde los botones "Editar en el museo" del admin (`<a>` comunes, sin prefetch).
 * - Con sesión de Payload: activa Draft Mode (cookie `__prerender_bypass`) y redirige (307) a `a`.
 * - Sin sesión: **no** activa nada y manda al login del admin, que vuelve acá al iniciar sesión.
 *
 * `a` pasa por `safeReturnPath` (nada de redirecciones abiertas). La cookie de Draft Mode no es
 * una credencial: cada render en modo edición y cada acción vuelven a validar la sesión (A-50).
 * Usa `GET` porque es un link del admin; lo peor que logra un sitio ajeno es que la dueña, con
 * sesión, vea su propia sala en modo edición.
 */

import config from '@payload-config'
import { draftMode } from 'next/headers'
import { getPayload } from 'payload'

import { loginRedirectHref, safeReturnPath } from '@/lib/edit-path'
import { editorFromHeaders } from '@/server/auth'

/** Redirección sin cuerpo y sin caché (la respuesta depende de la sesión). */
function redirectTo(location: string): Response {
  return new Response(null, {
    status: 307,
    headers: { Location: location, 'Cache-Control': 'private, no-store' },
  })
}

export async function GET(request: Request): Promise<Response> {
  // Leer la URL del pedido vuelve dinámica la ruta (Cache Components no la prerenderiza).
  const path = safeReturnPath(new URL(request.url).searchParams.get('a'))

  const payload = await getPayload({ config })
  // A-41' / A-50: el modo edición solo se activa con una sesión válida del admin.
  const editor = await editorFromHeaders(payload, request.headers)
  if (!editor) {
    console.info(`[edit] enter-denied path=${path}`)
    return redirectTo(loginRedirectHref(path))
  }

  ;(await draftMode()).enable()
  console.info(`[edit] enter user=${editor.id} path=${path}`)
  return redirectTo(path)
}
