/**
 * Guardado de la entrada (spec `entrance-editor.md`, "Guardar: saveEntranceScene"; A-42, A-44', A-50).
 * Mismo patrón que `saveMuseumGraph`:
 *   a. transacción propia (contexto `entranceSave`: el hook no sube la versión otra vez);
 *   b. compare-and-swap de `entrance.layout_version` con SQL en la conexión de la transacción;
 *   c. contexto (dibujos, áreas, depósito) con `req` y `validateEntranceScene`: con errores, nada;
 *   d. reemplaza escena, escondites y el interruptor del bichito con `req`;
 *   e. commit, y el estado nuevo del editor.
 * Nunca lanza. `updateTag('entrance')` es de la acción.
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

import { validateEntranceScene, type EntranceDoc, type SceneIssue } from '@/domain/scene'
import { ENTRANCE_SAVE, sameEntranceValue } from '@/hooks/entrance/entrance'
import { isActionError } from '@/server/errors'
import { rowsOf, transactionDb } from '@/server/layout/session-db'
import type { EditorUser } from '@/server/layout/save-area-layout'

import { loadSceneContext } from './context'
import { loadEntranceEditState, toEntranceDoc, type EntranceEditState } from './edit-state'
import { parseEntranceInput, type SaveEntranceSceneInput } from './save-input'

export type SaveEntranceErrorCode =
  'UNAUTHORIZED' | 'INVALID_INPUT' | 'CONFLICT' | 'SCENE_INVALID' | 'INTERNAL'

export type SaveEntranceResult =
  | {
      ok: true
      layoutVersion: number
      alreadySaved: boolean
      state: EntranceEditState
      warnings: SceneIssue[]
    }
  | { ok: false; code: SaveEntranceErrorCode; message: string; details?: Record<string, unknown> }

export const ENTRANCE_SAVE_CONTEXT = { [ENTRANCE_SAVE]: true, disableRevalidate: true } as const

const CONFLICT_MESSAGE =
  'La entrada cambió mientras la editabas (otra pestaña o el admin). Recargá para ver la versión actual.'
const INVALID_MESSAGE = 'La entrada tiene problemas para resolver antes de guardar.'
const INTERNAL_MESSAGE = 'No se pudo guardar por un error inesperado. Probá de nuevo en un rato.'

type Exec = { execute: (q: unknown) => Promise<unknown> }

/** La fila del global existe recién después del primer guardado: se crea si falta. */
async function ensureEntranceRow(payload: Payload): Promise<void> {
  const rows = rowsOf<{ id: number }>(
    await (payload.db.drizzle as unknown as Exec).execute(sql`SELECT id FROM entrance LIMIT 1`),
  )
  if (rows.length === 0) {
    await payload.updateGlobal({ slug: 'entrance', data: {}, context: { disableRevalidate: true } })
  }
}

async function current(payload: Payload) {
  const e = await payload.findGlobal({
    slug: 'entrance',
    depth: 0,
    select: { scene: true, mascotSpots: true, mascotEnabled: true, layoutVersion: true },
    overrideAccess: true,
  })
  return {
    doc: toEntranceDoc(e as Parameters<typeof toEntranceDoc>[0]),
    version: Number(e.layoutVersion ?? 0),
  }
}

const docOf = ({ scene, mascotSpots, mascotEnabled }: SaveEntranceSceneInput): EntranceDoc => ({
  scene,
  mascotSpots,
  mascotEnabled,
})

export interface SaveEntranceSceneCoreArgs {
  payload: Payload
  user: EditorUser
  input: SaveEntranceSceneInput
}

export async function saveEntranceSceneCore({
  payload,
  user,
  input,
}: SaveEntranceSceneCoreArgs): Promise<SaveEntranceResult> {
  const started = Date.now()
  const { expectedVersion } = input
  const doc = docOf(input)
  let req: PayloadRequest | null = null
  try {
    await ensureEntranceRow(payload)
    // a. transacción propia
    req = await createLocalReq({ user, context: { ...ENTRANCE_SAVE_CONTEXT } }, payload)
    await initTransaction(req)
    const db = await transactionDb(payload, req)

    // b. CAS: bloquea la fila del global hasta el commit
    const cas = rowsOf<{ layout_version: string | number }>(
      await db.execute(
        sql`UPDATE entrance SET layout_version = COALESCE(layout_version, 0) + 1, updated_at = now() WHERE COALESCE(layout_version, 0) = ${expectedVersion} RETURNING layout_version`,
      ),
    )
    if (cas.length === 0) {
      await killTransaction(req)
      req = null
      const now = await current(payload)
      if (sameEntranceValue(now.doc, doc)) {
        console.info(`[saveEntranceScene] already-saved version=${now.version}`)
        const state = await loadEntranceEditState(payload, user)
        return { ok: true, layoutVersion: now.version, alreadySaved: true, state, warnings: [] }
      }
      console.warn(
        `[saveEntranceScene] conflict expected=${expectedVersion} current=${now.version}`,
      )
      return {
        ok: false,
        code: 'CONFLICT',
        message: CONFLICT_MESSAGE,
        details: { currentVersion: now.version },
      }
    }
    const layoutVersion = Number(cas[0].layout_version)

    // c. el servidor manda: valida con lo que hay en la base
    const issues = validateEntranceScene(doc, await loadSceneContext(payload, doc, req))
    const errors = issues.filter((i) => i.level === 'error')
    if (errors.length > 0) {
      await killTransaction(req)
      req = null
      console.warn(`[saveEntranceScene] error code=SCENE_INVALID issues=${errors.length}`)
      return { ok: false, code: 'SCENE_INVALID', message: INVALID_MESSAGE, details: { issues } }
    }

    // d. todo junto o nada
    await payload.updateGlobal({
      slug: 'entrance',
      data: {
        scene: doc.scene,
        mascotSpots: doc.mascotSpots,
        mascotEnabled: doc.mascotEnabled,
      },
      req,
      overrideAccess: false,
      user,
    })

    // e. commit
    await commitTransaction(req)
    req = null
    const objects = doc.scene.layers.reduce((n, l) => n + l.objects.length, 0)
    console.info(
      `[saveEntranceScene] ok version=${layoutVersion} layers=${doc.scene.layers.length} objects=${objects} ms=${Date.now() - started}`,
    )
    const state = await loadEntranceEditState(payload, user)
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
    console.error(`[saveEntranceScene] error code=INTERNAL message=${message}`)
    return { ok: false, code: 'INTERNAL', message: INTERNAL_MESSAGE }
  }
}

/** Paso 2 de la acción (entrada estricta → INVALID_INPUT) + el core. */
export async function runSaveEntranceScene({
  payload,
  user,
  raw,
}: {
  payload: Payload
  user: EditorUser
  raw: unknown
}): Promise<SaveEntranceResult> {
  let input: SaveEntranceSceneInput
  try {
    input = parseEntranceInput(raw)
  } catch (error) {
    if (isActionError(error)) {
      console.warn(`[saveEntranceScene] error code=${error.code}`)
      return { ok: false, code: 'INVALID_INPUT', message: error.message, details: error.details }
    }
    throw error
  }
  return saveEntranceSceneCore({ payload, user, input })
}
