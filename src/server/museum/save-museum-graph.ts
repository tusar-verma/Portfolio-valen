/**
 * Guardado del museo entero (spec `plan-editor.md`, "Guardar: saveMuseumGraph"; A-42, A-44', A-50).
 * Mismo patrón que `saveAreaLayout`:
 *   a. transacción propia (contexto `museumSave`: el hook no sube la versión otra vez);
 *   b. compare-and-swap de `hall.layout_version` con SQL en la conexión de la transacción;
 *   c–d. contexto (áreas, depósito, objetos visuales) y `validateMuseum`: con errores, nada;
 *   e. reemplaza `hall.museum` con `req`;
 *   f. commit, y el estado nuevo del editor.
 * Nunca lanza: devuelve siempre un `SaveMuseumGraphResult`. `updateTag('hall')` es de la acción.
 */

import { sql } from '@payloadcms/db-postgres'
import {
  commitTransaction,
  createLocalReq,
  initTransaction,
  killTransaction,
  type Payload,
  type PayloadRequest,
} from 'payload'

import { validateMuseum } from '@/domain/museum/validate'
import type { MuseumIssue } from '@/domain/museum/types'
import { rowsOf, transactionDb } from '@/server/layout/session-db'
import type { EditorUser } from '@/server/layout/save-area-layout'
import { isActionError } from '@/server/errors'

import { loadMuseumContext } from './context'
import { loadMuseumEditState, type MuseumEditState } from './edit-state'
import { parseMuseumInput, sameJson, type SaveMuseumGraphInput } from './save-input'

export type SaveMuseumErrorCode =
  'UNAUTHORIZED' | 'INVALID_INPUT' | 'CONFLICT' | 'MUSEUM_INVALID' | 'INTERNAL'

export type SaveMuseumGraphResult =
  | {
      ok: true
      layoutVersion: number
      alreadySaved: boolean
      state: MuseumEditState
      warnings: MuseumIssue[]
    }
  | { ok: false; code: SaveMuseumErrorCode; message: string; details?: Record<string, unknown> }

/** Lo leen los hooks de `hall`: no subir la versión (ya la subió el CAS), no validar de nuevo. */
export const MUSEUM_SAVE_CONTEXT = {
  museumSave: true,
  museumTrusted: true,
  disableRevalidate: true,
} as const

const CONFLICT_MESSAGE =
  'El museo cambió mientras lo editabas (otra pestaña o el admin). Recargá para ver la versión actual.'
const INVALID_MESSAGE = 'El museo tiene problemas para resolver antes de guardar.'
const INTERNAL_MESSAGE = 'No se pudo guardar por un error inesperado. Probá de nuevo en un rato.'

/** La fila del global existe recién después del primer guardado: se crea si falta (fuera de la transacción). */
async function ensureHallRow(payload: Payload): Promise<void> {
  const rows = rowsOf<{ id: number }>(
    await (payload.db.drizzle as unknown as { execute: (q: unknown) => Promise<unknown> }).execute(
      sql`SELECT id FROM hall LIMIT 1`,
    ),
  )
  if (rows.length === 0) {
    await payload.updateGlobal({ slug: 'hall', data: {}, context: { disableRevalidate: true } })
  }
}

async function current(payload: Payload) {
  const h = await payload.findGlobal({
    slug: 'hall',
    depth: 0,
    select: { museum: true, layoutVersion: true },
    overrideAccess: true,
  })
  return { museum: h.museum ?? null, version: Number(h.layoutVersion ?? 0) }
}

export interface SaveMuseumGraphCoreArgs {
  payload: Payload
  user: EditorUser
  input: SaveMuseumGraphInput
}

export async function saveMuseumGraphCore({
  payload,
  user,
  input,
}: SaveMuseumGraphCoreArgs): Promise<SaveMuseumGraphResult> {
  const started = Date.now()
  const { expectedVersion, graph } = input
  let req: PayloadRequest | null = null
  try {
    await ensureHallRow(payload)
    // a. transacción propia
    req = await createLocalReq({ user, context: { ...MUSEUM_SAVE_CONTEXT } }, payload)
    await initTransaction(req)
    const db = await transactionDb(payload, req)

    // b. CAS: bloquea la fila del global hasta el commit
    const cas = rowsOf<{ layout_version: string | number }>(
      await db.execute(
        sql`UPDATE hall SET layout_version = COALESCE(layout_version, 0) + 1, updated_at = now() WHERE COALESCE(layout_version, 0) = ${expectedVersion} RETURNING layout_version`,
      ),
    )
    if (cas.length === 0) {
      await killTransaction(req)
      req = null
      const now = await current(payload)
      if (sameJson(now.museum, graph)) {
        console.info(`[saveMuseumGraph] already-saved version=${now.version}`)
        const state = await loadMuseumEditState(payload, user)
        return { ok: true, layoutVersion: now.version, alreadySaved: true, state, warnings: [] }
      }
      console.warn(`[saveMuseumGraph] conflict expected=${expectedVersion} current=${now.version}`)
      return {
        ok: false,
        code: 'CONFLICT',
        message: CONFLICT_MESSAGE,
        details: { currentVersion: now.version },
      }
    }
    const layoutVersion = Number(cas[0].layout_version)

    // c–d. el servidor manda: valida de nuevo con lo que hay en la base
    const ctx = await loadMuseumContext(payload, graph, req)
    const issues = validateMuseum(graph, ctx)
    const errors = issues.filter((i) => i.level === 'error')
    if (errors.length > 0) {
      await killTransaction(req)
      req = null
      console.warn(`[saveMuseumGraph] error code=MUSEUM_INVALID issues=${errors.length}`)
      return { ok: false, code: 'MUSEUM_INVALID', message: INVALID_MESSAGE, details: { issues } }
    }

    // e. el grafo entero reemplaza al guardado
    await payload.updateGlobal({
      slug: 'hall',
      data: { museum: graph as unknown as Record<string, unknown> },
      req,
      overrideAccess: false,
      user,
    })

    // f. commit
    await commitTransaction(req)
    req = null
    console.info(
      `[saveMuseumGraph] ok version=${layoutVersion} nodes=${graph.nodes.length} edges=${graph.edges.length} fixtures=${graph.fixtures.length} ms=${Date.now() - started}`,
    )
    const state = await loadMuseumEditState(payload, user)
    return {
      ok: true,
      layoutVersion,
      alreadySaved: false,
      state,
      warnings: issues.filter((i) => i.level === 'warning'),
    }
  } catch (error) {
    if (req) await killTransaction(req)
    const message = error instanceof Error ? error.message : String(error)
    console.error(`[saveMuseumGraph] error code=INTERNAL message=${message}`)
    return { ok: false, code: 'INTERNAL', message: INTERNAL_MESSAGE }
  }
}

export interface RunSaveMuseumGraphArgs {
  payload: Payload
  user: EditorUser
  /** Lo que mandó el cliente, sin validar. */
  raw: unknown
}

/** Paso 2 de la acción (entrada estricta → INVALID_INPUT) + el core. */
export async function runSaveMuseumGraph({
  payload,
  user,
  raw,
}: RunSaveMuseumGraphArgs): Promise<SaveMuseumGraphResult> {
  let input: SaveMuseumGraphInput
  try {
    input = parseMuseumInput(raw)
  } catch (error) {
    if (isActionError(error)) {
      console.warn(`[saveMuseumGraph] error code=${error.code}`)
      return { ok: false, code: 'INVALID_INPUT', message: error.message, details: error.details }
    }
    throw error
  }
  return saveMuseumGraphCore({ payload, user, input })
}
