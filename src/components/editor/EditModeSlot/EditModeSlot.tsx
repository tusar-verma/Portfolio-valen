/**
 * Ranura del layout `(frontend)` para la barra del modo edición en las páginas que todavía no se
 * editan (spec `edit-mode.md`, decisión 7): entrada, `/museo`, obra, serie, depósito.
 *
 * Componente de servidor: lee `draftMode()` y, solo si está activo, vuelve a validar la sesión
 * (`getEditor()`, A-50). Va dentro de su propio `<Suspense>` en el layout: nunca se espera la sesión
 * en el nivel superior (bloquearía todo el segmento). En el prerender `draftMode()` vale `false` y
 * no dibuja nada: las páginas siguen estáticas para el visitante.
 *
 * Las salas (`/area/…`) traen su propia barra; `EditStatusBar` se oculta ahí (`skipAreaPages`). Se
 * importa por `LazyEditStatusBar`: el código de la barra no viaja a los visitantes (AC-edit-07).
 */

import { draftMode } from 'next/headers'

import { getEditor } from '@/server/auth'

import { LazyEditStatusBar } from '../EditorEntry'

export async function EditModeSlot() {
  const { isEnabled } = await draftMode()
  if (!isEnabled) return null
  const editor = await getEditor()
  return <LazyEditStatusBar kind={editor ? 'navigation' : 'expired'} skipAreaPages />
}
