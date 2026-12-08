/**
 * Salir del modo edición: `POST /editar/salir` (A-41', spec `edit-mode.md`).
 *
 * Lo manda un `<form method="post" action="/editar/salir">` con el campo `a` (la página actual),
 * nunca un `<Link>`: el prefetch de un link borraría la cookie antes del clic (guía de Draft Mode
 * de Next 16). Solo hay `POST`: un `GET` responde 405 y no desactiva nada.
 *
 * No pide sesión (salir siempre se puede). Desactiva Draft Mode y redirige con 303 (el navegador
 * pide la página con `GET`), así la página pública vuelve a salir de la caché.
 */

import { draftMode } from 'next/headers'

import { safeReturnPath } from '@/lib/edit-path'

/** Lee `a` del formulario; un cuerpo que no es formulario cuenta como "sin ruta". */
async function returnPathFrom(request: Request): Promise<string> {
  try {
    const value = (await request.formData()).get('a')
    return safeReturnPath(typeof value === 'string' ? value : null)
  } catch {
    return safeReturnPath(null)
  }
}

export async function POST(request: Request): Promise<Response> {
  const path = await returnPathFrom(request)
  ;(await draftMode()).disable()
  console.info(`[edit] exit path=${path}`)
  return new Response(null, {
    status: 303,
    headers: { Location: path, 'Cache-Control': 'private, no-store' },
  })
}
