/**
 * Ubicar o restaurar una obra desde fuera de la sala: `GET /editar/ubicar?obra={id}[&restaurar=1]`
 * (spec `content-flows.md`, "Entradas desde fuera de la sala"; F-03, F-08; AC-flow-34).
 *
 * Se llega desde los botones del admin, la barra de la página de la obra y el depósito (`<a>`
 * comunes, sin prefetch).
 * - Sin sesión: no activa nada y manda al login del admin, que vuelve acá (igual que `entrar`).
 * - Con sesión: activa Draft Mode, lee la obra (`loadPlacementTarget`: mismas reglas de acceso que
 *   el editor) y redirige (307) a `/area/{slug}?ubicar=obra:{id}[&restaurar=1]`; el editor de la
 *   sala lee ese parámetro y entra en modo ubicar. Así el admin no necesita conocer el slug del área.
 * - Obra inexistente, id inválido o sin área → `/museo`.
 * `restaurar` se decide por el estado real de la obra (ver `placeDestination`). Con el ancho < 1024
 * px (D-15) la sala dice "Editá desde una computadora" y conserva el parámetro.
 */

import config from '@payload-config'
import { draftMode } from 'next/headers'
import { getPayload } from 'payload'

import { DEFAULT_RETURN_PATH, loginRedirectHref } from '@/lib/edit-path'
import { parseWorkId, placeDestination, placeLoginHref } from '@/lib/place-path'
import { editorFromHeaders } from '@/server/auth'
import { loadPlacementTarget } from '@/server/actions/content'

/** Redirección sin cuerpo y sin caché (la respuesta depende de la sesión). */
function redirectTo(location: string): Response {
  return new Response(null, {
    status: 307,
    headers: { Location: location, 'Cache-Control': 'private, no-store' },
  })
}

export async function GET(request: Request): Promise<Response> {
  // Leer la URL del pedido vuelve dinámica la ruta (Cache Components no la prerenderiza).
  const params = new URL(request.url).searchParams
  const workId = parseWorkId(params.get('obra'))
  const restore = params.get('restaurar') === '1'

  const payload = await getPayload({ config })
  // A-41' / A-50: el modo edición solo se activa con una sesión válida del admin.
  const editor = await editorFromHeaders(payload, request.headers)
  if (!editor) {
    console.info(`[edit] place-denied work=${workId ?? 'invalid'}`)
    // Sin id válido no hay nada que ubicar: después de loguearse caería en `/museo` igual.
    return redirectTo(
      workId === null ? loginRedirectHref(DEFAULT_RETURN_PATH) : placeLoginHref(workId, restore),
    )
  }
  if (workId === null) {
    console.info(`[edit] place user=${editor.id} work=invalid`)
    return redirectTo(DEFAULT_RETURN_PATH)
  }

  // La lectura vuelve a validar la sesión (`requireEditor`) y respeta el acceso de la editora.
  const target = await loadPlacementTarget({ workId })
  if (!target.ok) {
    console.info(`[edit] place user=${editor.id} work=${workId} result=${target.code}`)
    return redirectTo(DEFAULT_RETURN_PATH)
  }

  ;(await draftMode()).enable()
  const destination = placeDestination(target.data)
  console.info(`[edit] place user=${editor.id} work=${workId} to=${destination}`)
  return redirectTo(destination)
}
