/**
 * Puente entre el editor y la acción del servidor `saveAreaLayout` (P3.T5, spec `layout-save.md`).
 *
 * Arma la entrada estricta (`toLayoutInput`: solo ubicación y ajuste visual) y traduce el resultado
 * a lo que espera `EditModeProvider` (`SaveResult`). La acción nunca lanza; si la red falla, el
 * `save()` del provider lo muestra como error y conserva los cambios.
 *
 * Lo importa solo `AreaEditorShell` (chunk del editor): el visitante nunca lo baja (AC-edit-07).
 */

import { saveAreaLayout } from '@/server/actions/layout'
import { toLayoutInput } from '@/server/layout/input'
import type { SaveAreaLayoutResult } from '@/server/layout/save-area-layout'

import type { SaveInput, SaveResult } from '../EditModeProvider'

/** `SaveAreaLayoutResult` (servidor) → `SaveResult` (editor). Pura. */
export function toSaveResult(result: SaveAreaLayoutResult): SaveResult {
  if (result.ok) {
    return {
      ok: true,
      state: result.state,
      unplaced: result.unplaced,
      alreadySaved: result.alreadySaved,
    }
  }
  const current = result.details?.currentVersion
  return {
    ok: false,
    code: result.code,
    message: result.message,
    ...(typeof current === 'number' ? { currentVersion: current } : {}),
  }
}

/** `onSave` del editor: la acción del servidor. */
export async function saveLayoutWithAction({
  areaId,
  expectedVersion,
  shelves,
  mascotSpots,
}: SaveInput): Promise<SaveResult> {
  return toSaveResult(
    await saveAreaLayout(toLayoutInput(areaId, expectedVersion, shelves, mascotSpots)),
  )
}
