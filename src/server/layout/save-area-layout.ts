/**
 * Guardado atómico del layout de una sala (spec `layout-save.md`; A-42, A-44', A-31, A-11, R-11).
 *
 * `saveAreaLayoutCore` recibe `payload`, la editora y la entrada YA validada en su forma, y hace todo
 * dentro de UNA transacción de Payload:
 *   b. compare-and-swap de `areas.layout_version` con SQL directo en la conexión de la transacción
 *      (Postgres toma el lock de la fila: dos guardados de la misma sala se ordenan solos);
 *   c–e. lee lo guardado y valida el layout FINAL completo con el dominio antes de escribir;
 *   f–g. aplica el diff (borrar / actualizar) con `req`, `user` y `overrideAccess: false`;
 *   i. commit. Cualquier error → `killTransaction`: no queda nada cambiado, ni la versión.
 * Nunca lanza: devuelve siempre un `SaveAreaLayoutResult`. La caché (`updateTag`) es de la acción,
 * después del commit (`src/server/actions/layout.ts`).
 *
 * `runSaveAreaLayout` suma lo que va antes (límites de `site.limits` + parseo estricto): es lo que
 * llama la acción después de `requireEditor`, y se prueba igual con la Local API.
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

import { DomainError, isDomainError, type DomainErrorCode } from '@/domain/errors'
import { assertLayoutValid, type PlacedRect } from '@/domain/grid'
import { layoutDiff, type EditableShelf, type SavedShelf } from '@/domain/layout-diff'
import { reconcileItems } from '@/domain/series'
import type { GridRect, ShelfItem } from '@/domain/types'
import { relId } from '@/hooks/relId'
import { toTextSpec } from '@/hooks/shelves/validateShelf'
import { getLimits } from '@/lib/limits'
import type { User } from '@/payload-types'
import { ActionError, isActionError, type ActionErrorCode } from '@/server/errors'
import { loadAreaEditState, type AreaEditState } from '@/server/queries/area-edit'

import { parseLayoutInput, type LayoutShelfInput, type SaveAreaLayoutInput } from './input'
import { casAreaVersion, transactionDb } from './session-db'

// ------------------------------------------------------------------ contrato

export type SaveErrorCode =
  | ActionErrorCode
  | 'CONFLICT'
  | 'GRID_OUT_OF_BOUNDS'
  | 'GRID_OVERLAP'
  | 'R-02_VIOLATION'
  | 'R-03_VIOLATION'
  | 'R-04_VIOLATION'
  | 'R-05_VIOLATION'
  | 'R-06_VIOLATION'

export interface UnplacedRef {
  kind: 'work' | 'series'
  id: number
  title: string
}

export type SaveAreaLayoutResult =
  | {
      ok: true
      layoutVersion: number
      alreadySaved: boolean
      /** `loadAreaEditState` tras el commit: el nuevo punto de partida del editor. */
      state: AreaEditState
      /** R-11: lo que quedó sin estante. */
      unplaced: UnplacedRef[]
    }
  | {
      ok: false
      code: SaveErrorCode
      /** En español, para mostrar. */
      message: string
      details?: Record<string, unknown>
    }

/** La editora tal como la devuelve `payload.auth` (con su colección). */
export type EditorUser = User & { collection: 'users' }

/** Contexto de las escrituras de la acción (lo leen los hooks de `shelves`). */
export const LAYOUT_SAVE_CONTEXT = {
  /** `bumpLayoutVersion` no sube la versión otra vez: ya la subió el CAS. */
  layoutSave: true,
  /** `validateShelfHook` saltea el chequeo de superposición uno por uno (se validó todo junto). */
  layoutValidated: true,
  /** A-15': los hooks no envían etiquetas; la acción llama a `updateTag` una vez. */
  disableRevalidate: true,
} as const

const SHELF_CODES: ReadonlySet<string> = new Set<SaveErrorCode>([
  'GRID_OUT_OF_BOUNDS',
  'GRID_OVERLAP',
  'R-02_VIOLATION',
  'R-03_VIOLATION',
  'R-04_VIOLATION',
  'R-05_VIOLATION',
  'R-06_VIOLATION',
  'CONFLICT',
])

const CONFLICT_MESSAGE =
  'Esta sala cambió en otra pestaña o en el admin desde que la abriste. Recargá la sala para seguir.'
const INTERNAL_MESSAGE = 'No se pudo guardar por un error inesperado. Probá de nuevo en un rato.'

// ------------------------------------------------------------------ lo guardado

type Raw = Record<string, unknown>

/** Un estante tal como está en la base (depth 0), con lo que hace falta para validar y escribir. */
interface StoredShelf {
  id: number
  kind: 'work' | 'series'
  work: number | null
  series: number | null
  grid: GridRect
  text: {
    mode: 'auto' | 'custom'
    custom: unknown
    anchor: 'left' | 'right' | 'below' | 'free'
    span: number | null
    freeGrid: Partial<GridRect> | null
  }
  items: ShelfItem[]
  maxVisible: number | null
  shelfType: number | null
}

interface Room {
  shelves: StoredShelf[]
  works: Map<number, { title: string; shortDescription: string | null }>
  series: Map<number, { title: string; shortDescription: string | null; works: number[] }>
}

const num = (v: unknown): number | null => (typeof v === 'number' ? v : null)

/** Solo las claves cargadas de la caja libre (Payload devuelve `null` en las vacías). */
function partialRect(raw: unknown): Partial<GridRect> | null {
  const g = (raw ?? {}) as Raw
  const out: Partial<GridRect> = {}
  for (const key of ['x', 'y', 'w', 'h'] as const) {
    const value = num(g[key])
    if (value !== null) out[key] = value
  }
  return Object.keys(out).length > 0 ? out : null
}

function toStored(doc: Raw): StoredShelf {
  const grid = (doc.grid ?? {}) as Raw
  const text = (doc.text ?? {}) as Raw
  return {
    id: doc.id as number,
    kind: doc.kind === 'series' ? 'series' : 'work',
    work: relId(doc.work),
    series: relId(doc.series),
    grid: { x: num(grid.x) ?? 0, y: num(grid.y) ?? 0, w: num(grid.w) ?? 1, h: num(grid.h) ?? 1 },
    text: {
      mode: text.mode === 'custom' ? 'custom' : 'auto',
      custom: text.custom ?? null,
      anchor: (text.anchor as StoredShelf['text']['anchor']) ?? 'below',
      span: num(text.span),
      freeGrid: partialRect(text.freeGrid),
    },
    items: ((Array.isArray(doc.items) ? doc.items : []) as Raw[]).flatMap((i) => {
      const work = relId(i.work)
      return work === null
        ? []
        : [
            {
              work,
              scale: num(i.scale) ?? 1,
              offsetX: num(i.offsetX) ?? 0,
              offsetY: num(i.offsetY) ?? 0,
            },
          ]
    }),
    maxVisible: num(doc.maxVisible),
    shelfType: relId(doc.shelfType),
  }
}

/**
 * Lee los estantes del área y lo que hace falta para validarlos: títulos (mensajes y `unplaced`),
 * descripciones cortas (¿se dibuja la cartela automática?) y las obras de cada serie (A-11).
 * Con `req`: dentro de la transacción.
 */
async function readRoom(payload: Payload, areaId: number, req?: PayloadRequest): Promise<Room> {
  const shelves = (
    await payload.find({
      collection: 'shelves',
      where: { area: { equals: areaId } },
      depth: 0,
      pagination: false,
      sort: 'id',
      req,
      overrideAccess: true,
    })
  ).docs.map((d) => toStored(d as unknown as Raw))

  const workIds = shelves.flatMap((s) => (s.kind === 'work' && s.work !== null ? [s.work] : []))
  const seriesIds = shelves.flatMap((s) =>
    s.kind === 'series' && s.series !== null ? [s.series] : [],
  )
  const works = new Map<number, { title: string; shortDescription: string | null }>()
  if (workIds.length > 0) {
    const res = await payload.find({
      collection: 'works',
      where: { id: { in: workIds } },
      depth: 0,
      pagination: false,
      select: { title: true, shortDescription: true },
      req,
      overrideAccess: true,
    })
    for (const w of res.docs) {
      works.set(w.id, { title: w.title, shortDescription: w.shortDescription ?? null })
    }
  }
  const series = new Map<
    number,
    { title: string; shortDescription: string | null; works: number[] }
  >()
  if (seriesIds.length > 0) {
    const res = await payload.find({
      collection: 'series',
      where: { id: { in: seriesIds } },
      depth: 0,
      pagination: false,
      select: { title: true, shortDescription: true, works: true },
      req,
      overrideAccess: true,
    })
    for (const s of res.docs) {
      series.set(s.id, {
        title: s.title,
        shortDescription: s.shortDescription ?? null,
        works: ((s.works ?? []) as unknown[]).flatMap((w) => relId(w) ?? []),
      })
    }
  }
  return { shelves, works, series }
}

// ------------------------------------------------------------------ layout final

/** Lo guardado + lo editado (y los items ya reconciliados con las obras del estante, A-11). */
interface FinalShelf extends StoredShelf {
  /** Para los mensajes de error. */
  label: string
}

function titleOf(shelf: StoredShelf, room: Room): string {
  const title =
    shelf.kind === 'work'
      ? shelf.work !== null && room.works.get(shelf.work)?.title
      : shelf.series !== null && room.series.get(shelf.series)?.title
  return title || `Estante ${shelf.id}`
}

/** Las obras de un estante: la propia (obra) o las de la serie, en el orden de la serie. */
function membersOf(shelf: StoredShelf, room: Room): number[] {
  if (shelf.kind === 'work') return shelf.work === null ? [] : [shelf.work]
  return shelf.series === null ? [] : (room.series.get(shelf.series)?.works ?? [])
}

/**
 * e. Campos fijos de lo guardado (kind, obra, serie, texto de la cartela) + lo editado. Los items se
 * reconcilian: los ajenos se descartan, se conserva el orden de la entrada y las obras de la serie
 * que faltan van al final en el orden de la serie (A-11, D-14, AC-dom-13).
 */
function finalShelf(saved: StoredShelf, edit: LayoutShelfInput, room: Room): FinalShelf {
  return {
    ...saved,
    grid: edit.grid,
    text: {
      ...saved.text,
      anchor: edit.text.anchor,
      span: edit.text.span,
      // fuera de `free` la caja guardada se conserva (no se dibuja ni cuenta para el diff)
      freeGrid: edit.text.anchor === 'free' ? edit.text.freeGrid : saved.text.freeGrid,
    },
    items: reconcileItems(membersOf(saved, room), edit.items),
    maxVisible: edit.maxVisible,
    shelfType: edit.shelfType,
    label: titleOf(saved, room),
  }
}

/** Lo que se compara entre lo guardado y lo final (`layoutDiff`): solo lo que se dibuja. */
function comparable(areaId: number, s: StoredShelf): SavedShelf {
  return {
    id: s.id,
    area: areaId,
    kind: s.kind,
    work: s.work,
    series: s.series,
    grid: { x: s.grid.x, y: s.grid.y, w: s.grid.w, h: s.grid.h },
    extra: {
      text: {
        anchor: s.text.anchor,
        span: s.text.span,
        freeGrid: s.text.anchor === 'free' ? s.text.freeGrid : null,
      },
      items: s.items.map((i) => ({
        work: i.work,
        scale: i.scale,
        offsetX: i.offsetX,
        offsetY: i.offsetY,
      })),
      maxVisible: s.maxVisible,
      shelfType: s.shelfType,
    },
  }
}

/** d. Pertenencia: todo id de la entrada tiene que ser un estante de esta sala. */
function assertMembership(input: SaveAreaLayoutInput, room: Room): void {
  const known = new Set(room.shelves.map((s) => s.id))
  const foreign = input.shelves.map((s) => s.id).filter((id) => !known.has(id))
  if (foreign.length > 0) {
    throw new ActionError(
      'INVALID_INPUT',
      'Hay estantes que no son de esta sala o ya no existen. Recargá la sala.',
      { shelfIds: foreign },
    )
  }
}

/** Arma el layout final y el diff contra lo guardado (sin validar). */
function plan(areaId: number, input: SaveAreaLayoutInput, room: Room) {
  assertMembership(input, room)
  const byId = new Map(room.shelves.map((s) => [s.id, s]))
  const final = input.shelves.map((edit) => finalShelf(byId.get(edit.id)!, edit, room))
  const diff = layoutDiff(
    room.shelves.map((s) => comparable(areaId, s)),
    final.map((s): EditableShelf => comparable(areaId, s)),
  )
  return { final, diff }
}

/** e. Validación completa con el dominio, ANTES de escribir. */
async function validateFinal(
  final: FinalShelf[],
  room: Room,
  payload: Payload,
  req: PayloadRequest,
): Promise<void> {
  // maxVisible solo en estantes de serie
  const wrongMax = final.find((s) => s.kind === 'work' && s.maxVisible !== null)
  if (wrongMax) {
    throw new ActionError(
      'INVALID_INPUT',
      `«${wrongMax.label}» es un estante de obra: no tiene "obras visibles".`,
      { shelfId: wrongMax.id },
    )
  }
  // tipo de estante: existe y es de categoría `shelf`
  const typeIds = [...new Set(final.flatMap((s) => (s.shelfType === null ? [] : [s.shelfType])))]
  if (typeIds.length > 0) {
    const found = await payload.find({
      collection: 'visual-objects',
      where: { id: { in: typeIds } },
      depth: 0,
      pagination: false,
      select: { category: true },
      req,
      overrideAccess: true,
    })
    const shelfTypes = new Set(found.docs.filter((v) => v.category === 'shelf').map((v) => v.id))
    const bad = typeIds.find((id) => !shelfTypes.has(id))
    if (bad !== undefined) {
      throw new ActionError(
        'INVALID_INPUT',
        'El tipo de estante elegido no existe o no es un estante.',
        {
          shelfType: bad,
        },
      )
    }
  }
  // A-31 / AC-dom-09: límites y ningún par que se pise, con las cartelas que se dibujan
  const placed: PlacedRect[] = final.map((s) => {
    const auto =
      s.kind === 'work'
        ? s.work !== null
          ? (room.works.get(s.work)?.shortDescription ?? null)
          : null
        : s.series !== null
          ? (room.series.get(s.series)?.shortDescription ?? null)
          : null
    return { id: s.id, grid: s.grid, label: s.label, text: toTextSpec(s.text, auto) }
  })
  assertLayoutValid(placed)
}

// ------------------------------------------------------------------ errores

/** Un error cualquiera → resultado. Los hooks traducen el `DomainError` a `APIError` (400). */
function toFailure(error: unknown, areaId: number): Extract<SaveAreaLayoutResult, { ok: false }> {
  if (isActionError(error) && error.code !== 'INTERNAL') {
    return { ok: false, code: error.code, message: error.message, details: error.details }
  }
  if (isDomainError(error) && SHELF_CODES.has(error.code)) {
    return {
      ok: false,
      code: error.code as SaveErrorCode,
      message: error.message,
      details: error.details,
    }
  }
  if (error instanceof APIError && !(error instanceof ValidationError)) {
    const data = (error.data ?? {}) as Record<string, unknown>
    const code = typeof data.code === 'string' ? data.code : null
    if (code && SHELF_CODES.has(code)) {
      const { code: _code, ...details } = data
      return { ok: false, code: code as SaveErrorCode, message: error.message, details }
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
  const code = isDomainError(error) ? (error.code as DomainErrorCode) : 'INTERNAL'
  console.error(
    `[saveAreaLayout] error code=INTERNAL area=${areaId} message=${message} cause=${code}`,
  )
  // INTERNAL: el cliente recibe solo un mensaje genérico (AC-save-18)
  return { ok: false, code: 'INTERNAL', message: INTERNAL_MESSAGE }
}

// ------------------------------------------------------------------ core

export interface SaveAreaLayoutCoreArgs {
  payload: Payload
  user: EditorUser
  input: SaveAreaLayoutInput
}

/** Estado del editor tras guardar (fuera de la transacción). */
async function editState(payload: Payload, user: EditorUser, slug: string) {
  return loadAreaEditState(
    payload,
    { slug },
    {
      kind: 'editor',
      user: user as unknown as Record<string, unknown>,
    },
  )
}

/**
 * Camino de CONFLICT e idempotencia: el CAS no coincidió (o el área no existe). Se compara la
 * entrada con lo guardado AHORA: si ya es eso (reintento, doble clic), `alreadySaved`; si no,
 * `CONFLICT` con la versión actual. No escribe nada.
 */
async function resolveMismatch(
  payload: Payload,
  user: EditorUser,
  input: SaveAreaLayoutInput,
): Promise<SaveAreaLayoutResult> {
  const found = await payload.find({
    collection: 'areas',
    where: { id: { equals: input.areaId } },
    limit: 1,
    depth: 0,
    select: { slug: true, layoutVersion: true },
    overrideAccess: false,
    user,
  })
  const area = found.docs[0]
  if (!area) {
    console.warn(`[saveAreaLayout] error code=NOT_FOUND area=${input.areaId}`)
    return { ok: false, code: 'NOT_FOUND', message: 'La sala ya no existe.' }
  }
  const current = Number(area.layoutVersion ?? 0)
  const room = await readRoom(payload, input.areaId)
  let same = false
  try {
    const { diff } = plan(input.areaId, input, room)
    same = diff.create.length + diff.update.length + diff.remove.length === 0
    if (same && input.mascotSpots) {
      same = sameSpots(input.mascotSpots, await storedSpots(payload, input.areaId))
    }
  } catch {
    // ids que ya no están: no es lo guardado
  }
  if (same) {
    const state = await editState(payload, user, area.slug as string)
    if (state) {
      console.info(`[saveAreaLayout] already-saved area=${input.areaId} version=${current}`)
      return { ok: true, layoutVersion: current, alreadySaved: true, state, unplaced: [] }
    }
  }
  console.warn(
    `[saveAreaLayout] conflict area=${input.areaId} expected=${input.expectedVersion} current=${current}`,
  )
  return toFailure(conflictError(current), input.areaId)
}

type Spot = NonNullable<SaveAreaLayoutInput['mascotSpots']>[number]

/** Escondites guardados del área (F-14), con `req` si se está en la transacción. */
async function storedSpots(
  payload: Payload,
  areaId: number,
  req?: PayloadRequest,
): Promise<Spot[]> {
  const doc = (await payload.findByID({
    collection: 'areas',
    id: areaId,
    depth: 0,
    select: { mascotSpots: true },
    overrideAccess: true,
    ...(req ? { req } : {}),
  })) as { mascotSpots?: Array<{ x: number; y: number; side?: Spot['side'] | null }> | null }
  return (doc.mascotSpots ?? []).map((m) => ({ x: m.x, y: m.y, side: m.side ?? 'bottom' }))
}

const sameSpots = (a: Spot[], b: Spot[]) =>
  a.length === b.length &&
  a.every((s, i) => s.x === b[i]!.x && s.y === b[i]!.y && s.side === b[i]!.side)

/** Pasos a…j de la spec. Nunca lanza. */
export async function saveAreaLayoutCore({
  payload,
  user,
  input,
}: SaveAreaLayoutCoreArgs): Promise<SaveAreaLayoutResult> {
  const started = Date.now()
  const { areaId, expectedVersion } = input
  console.info(
    `[saveAreaLayout] start area=${areaId} expected=${expectedVersion} user=${user.id} shelves=${input.shelves.length}`,
  )

  let req: PayloadRequest | null = null
  try {
    // a. transacción propia, con el contexto que leen los hooks de `shelves`
    req = await createLocalReq({ user, context: { ...LAYOUT_SAVE_CONTEXT } }, payload)
    await initTransaction(req)
    const db = await transactionDb(payload, req) // AC-save-17: nunca el pool general

    // b. CAS: bloquea la fila del área hasta el commit
    const cas = await casAreaVersion(db, areaId, expectedVersion)
    if (!cas) {
      await killTransaction(req)
      return await resolveMismatch(payload, user, input)
    }
    const { layoutVersion, slug } = cas

    // c–e. lo guardado, el layout final y su validación (antes de escribir)
    const room = await readRoom(payload, areaId, req)
    const { final, diff } = plan(areaId, input, room)
    /* c8 ignore next 3 -- la pertenencia ya rechaza ids nuevos (crear estantes: Fase 4) */
    if (diff.create.length > 0) {
      throw new ActionError('INVALID_INPUT', 'Crear estantes desde el editor todavía no se puede.')
    }
    await validateFinal(final, room, payload, req)

    // F-14 (P5.T7): los escondites viajan con el layout; sin la clave, no se tocan
    const spotsChanged =
      input.mascotSpots !== undefined &&
      !sameSpots(input.mascotSpots, await storedSpots(payload, areaId, req))

    // f. sin cambios: no escribe y deshace el CAS
    if (diff.update.length + diff.remove.length === 0 && !spotsChanged) {
      await killTransaction(req)
      const state = await editState(payload, user, slug)
      if (!state) throw new ActionError('NOT_FOUND', 'La sala ya no existe.')
      console.info(`[saveAreaLayout] already-saved area=${areaId} version=${expectedVersion}`)
      return { ok: true, layoutVersion: expectedVersion, alreadySaved: true, state, unplaced: [] }
    }

    // g. aplicar, siempre con `req` (convención 5) y el acceso de Payload (A-50)
    const byId = new Map(final.map((s) => [s.id, s]))
    const stored = new Map(room.shelves.map((s) => [s.id, s]))
    for (const id of diff.remove) {
      await payload.delete({ collection: 'shelves', id, req, overrideAccess: false, user })
    }
    for (const { id } of diff.update) {
      const s = byId.get(id)!
      await payload.update({
        collection: 'shelves',
        id,
        data: {
          grid: s.grid,
          text: {
            anchor: s.text.anchor,
            span: s.text.span,
            // fuera de `free` la caja guardada no se toca
            ...(s.text.anchor === 'free' && s.text.freeGrid ? { freeGrid: s.text.freeGrid } : {}),
          },
          items: s.items,
          maxVisible: s.maxVisible,
          shelfType: s.shelfType,
        },
        req,
        overrideAccess: false,
        user,
      })
    }

    if (spotsChanged) {
      await payload.update({
        collection: 'areas',
        id: areaId,
        data: { mascotSpots: input.mascotSpots },
        req,
        overrideAccess: false,
        user,
      })
    }

    // h. R-11: lo que quedó sin estante (la obra o la serie no se tocan)
    const unplaced: UnplacedRef[] = diff.remove.map((id) => {
      const s = stored.get(id)!
      return s.kind === 'work'
        ? { kind: 'work', id: s.work as number, title: titleOf(s, room) }
        : { kind: 'series', id: s.series as number, title: titleOf(s, room) }
    })

    // i. commit
    await commitTransaction(req)
    console.info(
      `[saveAreaLayout] ok area=${areaId} version=${layoutVersion} updated=${diff.update.length} removed=${diff.remove.length} spots=${spotsChanged ? input.mascotSpots!.length : '-'} ms=${Date.now() - started}`,
    )

    // j. el nuevo punto de partida del editor (fuera de la transacción)
    const state = await editState(payload, user, slug)
    /* c8 ignore next 4 -- las áreas no se borran (A-41'); por las dudas no se miente */
    if (!state) {
      console.error(
        `[saveAreaLayout] error code=INTERNAL area=${areaId} message=saved-but-no-state`,
      )
      return { ok: false, code: 'INTERNAL', message: INTERNAL_MESSAGE }
    }
    return { ok: true, layoutVersion, alreadySaved: false, state, unplaced }
  } catch (error) {
    if (req) await killTransaction(req)
    const failure = toFailure(error, areaId)
    if (failure.code !== 'INTERNAL') {
      console.warn(`[saveAreaLayout] error code=${failure.code} area=${areaId}`)
    }
    return failure
  }
}

export interface RunSaveAreaLayoutArgs {
  payload: Payload
  user: EditorUser
  /** Lo que mandó el cliente, sin validar. */
  raw: unknown
}

/**
 * Pasos 2–3 de la acción: límites de `site.limits` + parseo estricto (INVALID_INPUT) + el core.
 * La acción la llama después de `requireEditor`.
 */
export async function runSaveAreaLayout({
  payload,
  user,
  raw,
}: RunSaveAreaLayoutArgs): Promise<SaveAreaLayoutResult> {
  let input: SaveAreaLayoutInput
  try {
    const limits = await getLimits(payload)
    input = parseLayoutInput(raw, limits)
  } catch (error) {
    const areaId = (raw as { areaId?: unknown } | null)?.areaId
    const failure = toFailure(error, typeof areaId === 'number' ? areaId : 0)
    console.warn(`[saveAreaLayout] error code=${failure.code} area=${String(areaId ?? '?')}`)
    return failure
  }
  return saveAreaLayoutCore({ payload, user, input })
}

/** A-44': el conflicto es un error del dominio (`CONFLICT`), con la versión actual. */
function conflictError(currentVersion: number): DomainError {
  return new DomainError('CONFLICT', CONFLICT_MESSAGE, { currentVersion })
}
