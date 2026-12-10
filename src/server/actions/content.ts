'use server'

/**
 * Acciones del servidor de los flujos de contenido (spec `content-flows.md`; F-01…F-08, A-50, A-15').
 *
 * Delgadas a propósito, igual que `saveAreaLayout`:
 *   1. `requireEditor` PRIMERO (A-50): sin sesión, `UNAUTHORIZED` sin leer nada;
 *   2–3. el `run*` del núcleo (`src/server/content/`): parseo estricto, transacción + CAS;
 *   4. con éxito, `updateTag` de cada etiqueta DESPUÉS del commit (el núcleo vuelve con la
 *      transacción confirmada); `tags` no viaja al cliente;
 *   5. nunca lanza hacia el cliente.
 * Las acciones de lectura hacen 1–3 (sin caché).
 */

import config from '@payload-config'
import { updateTag } from 'next/cache'
import { getPayload, type Payload } from 'payload'

import { requireEditor } from '@/server/auth'
import { runArchiveWork, type ArchiveWorkData } from '@/server/content/archive'
import { runCreateSeriesAt, type CreateSeriesAtData } from '@/server/content/create-series'
import { runCreateWorkAt, type CreateWorkAtData } from '@/server/content/create-work'
import { formatLog } from '@/server/content/log'
import { runPlaceSeries, runPlaceWork, type PlaceData } from '@/server/content/place'
import { runRestoreWork, type RestoreWorkData } from '@/server/content/restore'
import {
  INTERNAL_MESSAGE,
  type ContentFailure,
  type ContentResult,
  type EditorUser,
  type ReadResult,
} from '@/server/content/room-tx'
import {
  runListUnplaced,
  runLoadContentFormOptions,
  runLoadPlacementTarget,
  runLoadRoomEditState,
  runSearchWorks,
  type PlacementTarget,
  type SearchHit,
  type UnplacedSeries,
  type UnplacedWork,
} from '@/server/content/search'
import { runUpdateSeriesWorks, type UpdateSeriesWorksData } from '@/server/content/series-works'
import type { AreaEditState } from '@/server/queries/area-edit'
import { isActionError } from '@/server/errors'

/** Lo que recibe el cliente de una acción de escritura (sin `tags`). */
export type ContentActionResult<T> =
  { ok: true; data: T; state: AreaEditState | null } | ContentFailure

type Runner<R> = (args: { payload: Payload; user: EditorUser; raw: unknown }) => Promise<R>

/** Pasos 1–3 comunes. `null` = sin sesión (ya convertido en resultado). */
async function start<R>(
  action: string,
  raw: unknown,
  run: Runner<R>,
): Promise<{ ok: true; result: R } | ContentFailure> {
  let user: EditorUser
  try {
    user = (await requireEditor(action)) as EditorUser
  } catch (error) {
    if (isActionError(error)) return { ok: false, code: error.code, message: error.message }
    throw error
  }
  const payload = await getPayload({ config })
  return { ok: true, result: await run({ payload, user, raw }) }
}

function internal(action: string, error: unknown): ContentFailure {
  const message = error instanceof Error ? error.message : String(error)
  console.error(formatLog(action, 'error', { code: 'INTERNAL', message }))
  return { ok: false, code: 'INTERNAL', message: INTERNAL_MESSAGE }
}

async function writeAction<T>(
  action: string,
  raw: unknown,
  run: Runner<ContentResult<T>>,
): Promise<ContentActionResult<T>> {
  try {
    const started = await start(action, raw, run)
    if (!started.ok) return started
    const result = started.result
    if (!result.ok) return result
    // 4. A-15': después del commit; lo escrito ya está confirmado aunque una etiqueta falle
    // las de las cascadas también (los hooks no las mandan con 'max': ver `cascadeTags`)
    for (const t of [...result.tags, ...(result.cascadeTags ?? [])]) {
      try {
        updateTag(t)
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error)
        console.error(formatLog(action, 'update-tag-failed', { tag: t, message }))
      }
    }
    return { ok: true, data: result.data, state: result.state }
  } catch (error) {
    return internal(action, error)
  }
}

async function readAction<T>(
  action: string,
  raw: unknown,
  run: Runner<ReadResult<T>>,
): Promise<ReadResult<T>> {
  try {
    const started = await start(action, raw, run)
    return started.ok ? started.result : started
  } catch (error) {
    return internal(action, error)
  }
}

// ------------------------------------------------------------------ escritura

/** F-01 (R-01): obra nueva + su estante en `grid`. */
export async function createWorkAt(input: unknown): Promise<ContentActionResult<CreateWorkAtData>> {
  return writeAction('createWorkAt', input, runCreateWorkAt)
}

/** F-02 (R-07…R-09): serie nueva (obras existentes y nuevas) + su estante. */
export async function createSeriesAt(
  input: unknown,
): Promise<ContentActionResult<CreateSeriesAtData>> {
  return writeAction('createSeriesAt', input, runCreateSeriesAt)
}

/** F-03 (R-03, R-04): estante para una obra sin ubicar de esta sala. */
export async function placeWork(input: unknown): Promise<ContentActionResult<PlaceData>> {
  return writeAction('placeWork', input, runPlaceWork)
}

/** F-05 (R-05, R-06): estante para una serie que ya existe. */
export async function placeSeries(input: unknown): Promise<ContentActionResult<PlaceData>> {
  return writeAction('placeSeries', input, runPlaceSeries)
}

/** F-04 (R-10, A-11): membresía y orden de la serie. */
export async function updateSeriesWorks(
  input: unknown,
): Promise<ContentActionResult<UpdateSeriesWorksData>> {
  return writeAction('updateSeriesWorks', input, runUpdateSeriesWorks)
}

/** F-07 (R-12): archivar con la elección del depósito. */
export async function archiveWork(input: unknown): Promise<ContentActionResult<ArchiveWorkData>> {
  return writeAction('archiveWork', input, runArchiveWork)
}

/** F-08 (R-12): restaurar, con lugar o sin ubicar. */
export async function restoreWork(input: unknown): Promise<ContentActionResult<RestoreWorkData>> {
  return writeAction('restoreWork', input, runRestoreWork)
}

// ------------------------------------------------------------------ lectura

export async function searchWorks(input: unknown): Promise<ReadResult<{ works: SearchHit[] }>> {
  return readAction('searchWorks', input, runSearchWorks)
}

export async function listUnplaced(
  input: unknown,
): Promise<ReadResult<{ works: UnplacedWork[]; series: UnplacedSeries[] }>> {
  return readAction('listUnplaced', input, runListUnplaced)
}

export async function loadPlacementTarget(input: unknown): Promise<ReadResult<PlacementTarget>> {
  return readAction('loadPlacementTarget', input, runLoadPlacementTarget)
}

/** P4.T4: la sala de nuevo (tras un `CONFLICT` de una acción de contenido), sin recargar la página. */
export async function loadRoomEditState(input: unknown): Promise<ReadResult<AreaEditState>> {
  return readAction('loadRoomEditState', input, runLoadRoomEditState)
}

export async function loadContentFormOptions(
  input?: unknown,
): Promise<ReadResult<{ areas: Array<{ id: number; name: string }> }>> {
  return readAction('loadContentFormOptions', input, runLoadContentFormOptions)
}
