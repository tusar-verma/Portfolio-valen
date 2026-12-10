/**
 * Transacción compartida de las acciones de contenido (spec `content-flows.md`, "Patrón de las
 * acciones de escritura"; A-13, A-44', R-01, A-50).
 *
 * `runContentTx` hace, en este orden:
 *   a. `req` propio (`createLocalReq` con la editora) + `initTransaction`;
 *   b. si hay sala (`room`): CAS de `areas.layout_version` en la conexión de la transacción
 *      (`casAreaVersion`, el mismo SQL que `saveAreaLayout`). 0 filas → NOT_FOUND o CONFLICT, sin
 *      escribir. **No hay camino `alreadySaved`**: crear no es idempotente, así que repetir un pedido
 *      con la versión vieja (doble clic, reintento) es CONFLICT;
 *   c–d. el cuerpo de la acción: lecturas y escrituras con `req`, `user` y `overrideAccess: false`
 *      (convención 5, A-50). Los hooks de `shelves` suben la versión otra vez (sin `layoutSave`):
 *      la versión puede subir más de 1 y el cliente la toma del `state`;
 *   e. `commitTransaction`;
 *   f. `state` = `loadAreaEditState` de la sala, fuera de la transacción (si hubo sala).
 * Cualquier error → `killTransaction`: no queda nada (ni la versión). Nunca lanza.
 *
 * A diferencia de `saveAreaLayout`, **no** pasa `disableRevalidate`: las cascadas de los hooks
 * (archivar borra el estante, cambiar una serie re-guarda sus estantes en otras salas) mandan sus
 * etiquetas después del commit; la acción suma `updateTag` de lo que la editora mira enseguida.
 */

import {
  APIError,
  ValidationError,
  commitTransaction,
  createLocalReq,
  initTransaction,
  killTransaction,
  type Payload,
  type PayloadRequest,
} from 'payload'

import { isDomainError } from '@/domain/errors'
import { getLimits, type EditorLimits } from '@/lib/limits'
import { isActionError, type ActionErrorCode } from '@/server/errors'
import { casAreaVersion, transactionDb } from '@/server/layout/session-db'
import { loadAreaEditState, type AreaEditState } from '@/server/queries/area-edit'
import type { EditorUser } from '@/server/layout/save-area-layout'

import type { RoomInput } from './input'
import { formatLog, type LogFields } from './log'

export type { EditorUser }

// ------------------------------------------------------------------ contrato

export type ContentErrorCode =
  | ActionErrorCode
  | 'CONFLICT'
  | 'GRID_OUT_OF_BOUNDS'
  | 'GRID_OVERLAP'
  | 'R-02_VIOLATION'
  | 'R-03_VIOLATION'
  | 'R-04_VIOLATION'
  | 'R-05_VIOLATION'
  | 'R-06_VIOLATION'
  | 'WORK_PUBLISH_NO_IMAGES'
  | 'SERIES_PUBLISH_EMPTY'

export interface ContentFailure {
  ok: false
  code: ContentErrorCode
  /** En español, para mostrar tal cual. */
  message: string
  details?: Record<string, unknown>
}

/** Lo que devuelve un núcleo. `tags` no viaja al cliente: la acción lo saca (AC-flow-16). */
export type ContentResult<T> =
  | {
      ok: true
      data: T
      /** `loadAreaEditState` de la sala después del commit (si hubo sala): el punto de partida nuevo. */
      state: AreaEditState | null
      tags: string[]
      /**
       * Etiquetas que mandaron los hooks de las cascadas (`revalidateTags` con
       * `context.collectTags`): la acción las invalida con `updateTag`, igual que `tags`. Sin esto
       * los hooks harían `revalidateTag(…, 'max')` en un `after()` DESPUÉS del `updateTag` de la
       * acción y la etiqueta quedaría "vieja pero servible": el visitante siguiente vería la sala
       * vieja una vez (bug encontrado en P4.T6, AC-flow-37).
       */
      cascadeTags?: string[]
    }
  | ContentFailure

/** Lo que devuelve una acción de lectura (sin transacción ni caché). */
export type ReadResult<T> = { ok: true; data: T } | ContentFailure

/** Códigos de dominio que la acción devuelve tal cual (lo demás es INTERNAL). */
const DOMAIN_CODES: ReadonlySet<string> = new Set<ContentErrorCode>([
  'CONFLICT',
  'GRID_OUT_OF_BOUNDS',
  'GRID_OVERLAP',
  'R-02_VIOLATION',
  'R-03_VIOLATION',
  'R-04_VIOLATION',
  'R-05_VIOLATION',
  'R-06_VIOLATION',
  'WORK_PUBLISH_NO_IMAGES',
  'SERIES_PUBLISH_EMPTY',
])

export const CONFLICT_MESSAGE =
  'La sala cambió desde que la abriste (en otra pestaña o en el admin). La recargamos: revisá si lo que querías ya está y, si no, probá de nuevo.'
export const INTERNAL_MESSAGE =
  'No se pudo completar por un error inesperado. Probá de nuevo en un rato.'

// ------------------------------------------------------------------ errores

/**
 * Un error cualquiera → resultado. Los hooks traducen el `DomainError` a `APIError` (400) con el
 * código en `data.code` y sus detalles (por ejemplo `shelfId` de R-04 / R-06).
 */
export function toContentFailure(error: unknown, action: string): ContentFailure {
  if (isActionError(error) && error.code !== 'INTERNAL') {
    return { ok: false, code: error.code, message: error.message, details: error.details }
  }
  if (isDomainError(error) && DOMAIN_CODES.has(error.code)) {
    return {
      ok: false,
      code: error.code as ContentErrorCode,
      message: error.message,
      details: error.details,
    }
  }
  if (error instanceof APIError && !(error instanceof ValidationError)) {
    const data = (error.data ?? {}) as Record<string, unknown>
    const code = typeof data.code === 'string' ? data.code : null
    if (code && DOMAIN_CODES.has(code)) {
      const { code: _code, ...details } = data
      return { ok: false, code: code as ContentErrorCode, message: error.message, details }
    }
  }
  if (error instanceof ValidationError) {
    return {
      ok: false,
      code: 'INVALID_INPUT',
      message: `No se pudo guardar: ${error.message}`,
      details: { errors: error.data?.errors ?? [] },
    }
  }
  const message = error instanceof Error ? error.message : String(error)
  const cause = isDomainError(error) ? error.code : isActionError(error) ? error.code : null
  console.error(formatLog(action, 'error', { code: 'INTERNAL', message, cause }))
  // INTERNAL: el cliente recibe solo un mensaje genérico (como AC-save-18)
  return { ok: false, code: 'INTERNAL', message: INTERNAL_MESSAGE }
}

/** Parsea la entrada; un error de forma es un resultado (nunca lanza). */
export function parseOrFail<I>(
  action: string,
  raw: unknown,
  parse: (raw: unknown) => I,
): { ok: true; input: I } | ContentFailure {
  try {
    return { ok: true, input: parse(raw) }
  } catch (error) {
    const failure = toContentFailure(error, action)
    console.warn(formatLog(action, 'error', { code: failure.code }))
    return failure
  }
}

// ------------------------------------------------------------------ transacción

export interface TxContext {
  req: PayloadRequest
  limits: EditorLimits
  /** Escrituras con el acceso de Payload (A-50, convención 5). */
  write: { req: PayloadRequest; user: EditorUser; overrideAccess: false }
}

export interface TxOutcome<T> {
  data: T
  tags: string[]
  /** Campos del log `ok` (`work=41 shelf=88`). */
  log?: LogFields
}

export interface RunContentTxArgs<T> {
  payload: Payload
  user: EditorUser
  action: string
  room: RoomInput | null
  /** Campos extra del log `start` (`images=2`, `work=41`). */
  log?: LogFields
  body: (tx: TxContext) => Promise<TxOutcome<T>>
}

/** El CAS no coincidió: ¿la sala no existe (NOT_FOUND) o cambió (CONFLICT)? No escribe. */
async function mismatch(
  payload: Payload,
  user: EditorUser,
  action: string,
  room: RoomInput,
): Promise<ContentFailure> {
  const found = await payload.find({
    collection: 'areas',
    where: { id: { equals: room.areaId } },
    limit: 1,
    depth: 0,
    select: { layoutVersion: true },
    overrideAccess: false,
    user,
  })
  const area = found.docs[0]
  if (!area) {
    console.warn(formatLog(action, 'error', { code: 'NOT_FOUND', area: room.areaId }))
    return { ok: false, code: 'NOT_FOUND', message: 'La sala ya no existe.' }
  }
  const current = Number(area.layoutVersion ?? 0)
  console.warn(
    formatLog(action, 'conflict', {
      area: room.areaId,
      expected: room.expectedVersion,
      current,
    }),
  )
  return {
    ok: false,
    code: 'CONFLICT',
    message: CONFLICT_MESSAGE,
    details: { currentVersion: current },
  }
}

/** Pasos a…f del patrón. Nunca lanza. */
export async function runContentTx<T>({
  payload,
  user,
  action,
  room,
  log,
  body,
}: RunContentTxArgs<T>): Promise<ContentResult<T>> {
  const started = Date.now()
  console.info(
    formatLog(action, 'start', {
      area: room?.areaId,
      expected: room?.expectedVersion,
      user: user.id,
      ...log,
    }),
  )

  let req: PayloadRequest | null = null
  try {
    // a. transacción propia; `contentAction` queda en el contexto para los logs de los hooks y
    // `collectTags` junta las etiquetas de los hooks (se invalidan con `updateTag`, ver `cascadeTags`)
    const collectTags = new Set<string>()
    req = await createLocalReq({ user, context: { contentAction: action, collectTags } }, payload)
    await initTransaction(req)

    // b. CAS: bloquea la fila del área hasta el commit (AC-save-17: la conexión de la transacción)
    let slug: string | null = null
    if (room) {
      const cas = await casAreaVersion(
        await transactionDb(payload, req),
        room.areaId,
        room.expectedVersion,
      )
      if (!cas) {
        await killTransaction(req)
        return await mismatch(payload, user, action, room)
      }
      slug = cas.slug
    }

    // c–d. el cuerpo, con `req` (convención 5)
    const limits = await getLimits(payload, req)
    const outcome = await body({ req, limits, write: { req, user, overrideAccess: false } })

    // e. commit
    await commitTransaction(req)

    // f. el punto de partida nuevo del editor (fuera de la transacción)
    let state: AreaEditState | null = null
    if (slug !== null) {
      state = await loadAreaEditState(
        payload,
        { slug },
        { kind: 'editor', user: user as unknown as Record<string, unknown> },
      )
    }
    console.info(
      formatLog(action, 'ok', {
        area: room?.areaId,
        ...outcome.log,
        version: state?.area.layoutVersion,
        ms: Date.now() - started,
      }),
    )
    const tags = [...new Set(outcome.tags)]
    const cascadeTags = [...collectTags].filter((t) => !tags.includes(t))
    return { ok: true, data: outcome.data, state, tags, cascadeTags }
  } catch (error) {
    if (req) await killTransaction(req)
    const failure = toContentFailure(error, action)
    if (failure.code !== 'INTERNAL') {
      console.warn(formatLog(action, 'error', { code: failure.code, area: room?.areaId }))
    }
    return failure
  }
}
