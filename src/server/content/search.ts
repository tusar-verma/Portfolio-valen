/**
 * Acciones de lectura de los flujos de contenido (spec `content-flows.md`, "Acciones de lectura";
 * AC-flow-18, R-08, R-11, decisión 14). Sin transacción ni caché; con el acceso de la editora
 * (`overrideAccess: false`, A-50: ve borradores y archivadas).
 */

import type { Payload } from 'payload'

import { relId } from '@/hooks/relId'
import type { Media, Work } from '@/payload-types'
import { ActionError } from '@/server/errors'
import { loadAreaEditState, type AreaEditState } from '@/server/queries/area-edit'

import {
  parseListUnplacedInput,
  parseLoadPlacementTargetInput,
  parseLoadRoomEditStateInput,
  parseSearchWorksInput,
  type ListUnplacedInput,
  type LoadPlacementTargetInput,
  type LoadRoomEditStateInput,
  type SearchWorksInput,
} from './input'
import { formatLog } from './log'
import { parseOrFail, toContentFailure, type EditorUser, type ReadResult } from './room-tx'

type ContentStatus = Work['status']

/** Sin tildes ni mayúsculas, con los espacios de los bordes recortados ("Canción" → "cancion"). */
export function normalizeSearch(value: string): string {
  return value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim()
}

const byTitle = (a: { title: string }, b: { title: string }) =>
  a.title.localeCompare(b.title, 'es', { sensitivity: 'base' })

// ------------------------------------------------------------------ miniaturas

interface Thumb {
  thumbUrl: string | null
  /** Ancho / alto de la primera imagen (D-18: el ancho mínimo del estante); `null` sin imagen. */
  aspect: number | null
}

type RawImage = { media?: unknown; role?: string | null }

/** La imagen de la cartela y el estante: la primera `principal` (D-13) o, si no hay, la primera. */
function firstImage(images: unknown): number | null {
  const list = (Array.isArray(images) ? images : []) as RawImage[]
  const main = list.find((i) => (i.role ?? 'principal') === 'principal') ?? list[0]
  return main ? relId(main.media) : null
}

async function thumbs(
  payload: Payload,
  user: EditorUser,
  mediaIds: number[],
): Promise<Map<number, Thumb>> {
  const wanted = [...new Set(mediaIds)]
  if (wanted.length === 0) return new Map()
  const res = await payload.find({
    collection: 'media',
    where: { id: { in: wanted } },
    depth: 0,
    pagination: false,
    // prefix y _objectKey: la URL de R2 incluye la carpeta del objeto (ver MEDIA_SELECT en queries/shared.ts)
    select: { prefix: true, _objectKey: true, url: true, width: true, height: true, sizes: true },
    overrideAccess: false,
    user,
  })
  return new Map(
    (res.docs as Media[]).map((m) => [
      m.id,
      {
        thumbUrl: m.sizes?.thumb?.url ?? m.url ?? null,
        aspect: m.width && m.height ? m.width / m.height : null,
      },
    ]),
  )
}

const NO_THUMB: Thumb = { thumbUrl: null, aspect: null }

// ------------------------------------------------------------------ searchWorks

export interface SearchHit extends Thumb {
  id: number
  title: string
  status: ContentStatus
  area: { id: number; name: string } | null
}

/** F-02 / F-04: obras no archivadas de cualquier área (R-08) por parte del título. */
async function searchWorksCore(
  payload: Payload,
  user: EditorUser,
  input: SearchWorksInput,
): Promise<{ works: SearchHit[] }> {
  const q = normalizeSearch(input.q)
  const exclude = new Set(input.exclude ?? [])
  const res = await payload.find({
    collection: 'works',
    where: { status: { not_equals: 'archived' } },
    depth: 0,
    pagination: false,
    select: { title: true, status: true, area: true, images: true },
    overrideAccess: false,
    user,
  })
  // sin tildes: se filtra acá (Postgres no tiene `unaccent` por defecto); el museo tiene cientos
  const hits = res.docs
    .filter((w) => !exclude.has(w.id) && normalizeSearch(w.title).includes(q))
    .sort(byTitle)
    .slice(0, input.limit ?? 20)

  const areaIds = [...new Set(hits.flatMap((w) => relId(w.area) ?? []))]
  const areas = new Map<number, string>()
  if (areaIds.length > 0) {
    const found = await payload.find({
      collection: 'areas',
      where: { id: { in: areaIds } },
      depth: 0,
      pagination: false,
      select: { name: true },
      overrideAccess: false,
      user,
    })
    for (const a of found.docs) areas.set(a.id, a.name)
  }
  const media = await thumbs(
    payload,
    user,
    hits.flatMap((w) => firstImage(w.images) ?? []),
  )
  return {
    works: hits.map((w) => {
      const areaId = relId(w.area)
      const image = firstImage(w.images)
      return {
        id: w.id,
        title: w.title,
        status: w.status,
        area: areaId !== null ? { id: areaId, name: areas.get(areaId) ?? '' } : null,
        ...((image !== null && media.get(image)) || NO_THUMB),
      }
    }),
  }
}

// ------------------------------------------------------------------ listUnplaced

export interface UnplacedWork extends Thumb {
  id: number
  title: string
  /** Decisión 14: las series publicadas en que está ("también en «Serie»", R-09). */
  series: Array<{ id: number; title: string }>
}

export interface UnplacedSeries {
  id: number
  title: string
  /** F-05: el selector "Serie que ya existe" muestra también los borradores (con badge). */
  status: 'published' | 'draft'
}

/**
 * R-11: obras publicadas del área sin estante propio (con sus series publicadas) y series sin
 * estante en esta sala (F-05): publicadas y borradores, nunca archivadas. La bandeja "Sin ubicar"
 * (y su "(N)") cuenta solo las publicadas; el selector de F-05 lista las dos (con badge). En orden
 * de título.
 */
async function listUnplacedCore(
  payload: Payload,
  user: EditorUser,
  input: ListUnplacedInput,
): Promise<{ works: UnplacedWork[]; series: UnplacedSeries[] }> {
  const opts = { depth: 0, pagination: false, overrideAccess: false, user } as const
  const area = await payload.find({
    collection: 'areas',
    where: { id: { equals: input.areaId } },
    limit: 1,
    depth: 0,
    select: { name: true },
    overrideAccess: false,
    user,
  })
  if (area.docs.length === 0) throw new ActionError('NOT_FOUND', 'La sala ya no existe.')

  const works = (
    await payload.find({
      collection: 'works',
      where: {
        and: [{ area: { equals: input.areaId } }, { status: { equals: 'published' } }],
      },
      select: { title: true, images: true },
      ...opts,
    })
  ).docs
  const workIds = works.map((w) => w.id)
  const shelved = new Set<number>()
  if (workIds.length > 0) {
    const own = await payload.find({
      collection: 'shelves',
      where: { and: [{ kind: { equals: 'work' } }, { work: { in: workIds } }] },
      select: { work: true },
      ...opts,
    })
    for (const s of own.docs) {
      const id = relId(s.work)
      if (id !== null) shelved.add(id)
    }
  }
  const loose = works.filter((w) => !shelved.has(w.id)).sort(byTitle)

  const candidates = (
    await payload.find({
      collection: 'series',
      where: { status: { in: ['published', 'draft'] } },
      select: { title: true, works: true, status: true },
      ...opts,
    })
  ).docs
  const published = candidates.filter((s) => s.status === 'published')
  const seriesShelves = await payload.find({
    collection: 'shelves',
    where: { and: [{ kind: { equals: 'series' } }, { area: { equals: input.areaId } }] },
    select: { series: true },
    ...opts,
  })
  const inRoom = new Set(seriesShelves.docs.flatMap((s) => relId(s.series) ?? []))

  const media = await thumbs(
    payload,
    user,
    loose.flatMap((w) => firstImage(w.images) ?? []),
  )
  return {
    works: loose.map((w) => {
      const image = firstImage(w.images)
      return {
        id: w.id,
        title: w.title,
        ...((image !== null && media.get(image)) || NO_THUMB),
        series: published
          .filter((s) => ((s.works ?? []) as unknown[]).some((m) => relId(m) === w.id))
          .sort(byTitle)
          .map((s) => ({ id: s.id, title: s.title })),
      }
    }),
    series: candidates
      .filter((s) => !inRoom.has(s.id))
      .sort(byTitle)
      .map((s) => ({ id: s.id, title: s.title, status: s.status as UnplacedSeries['status'] })),
  }
}

// ------------------------------------------------------------------ loadPlacementTarget

export interface PlacementTarget extends Thumb {
  id: number
  title: string
  status: ContentStatus
  area: { id: number; slug: string; name: string } | null
  /** R-04: si ya tiene estante propio, el editor lo selecciona en vez de entrar al modo ubicar. */
  shelfId: number | null
}

/** Lo que necesita el modo ubicar (F-03, F-08). */
async function loadPlacementTargetCore(
  payload: Payload,
  user: EditorUser,
  input: LoadPlacementTargetInput,
): Promise<PlacementTarget> {
  const found = await payload.find({
    collection: 'works',
    where: { id: { equals: input.workId } },
    limit: 1,
    depth: 0,
    select: { title: true, status: true, area: true, images: true },
    overrideAccess: false,
    user,
  })
  const work = found.docs[0]
  if (!work) throw new ActionError('NOT_FOUND', 'La obra ya no existe.', { workId: input.workId })
  const areaId = relId(work.area)
  const area =
    areaId === null
      ? null
      : ((
          await payload.find({
            collection: 'areas',
            where: { id: { equals: areaId } },
            limit: 1,
            depth: 0,
            select: { slug: true, name: true },
            overrideAccess: false,
            user,
          })
        ).docs[0] ?? null)
  const shelf = await payload.find({
    collection: 'shelves',
    where: { and: [{ kind: { equals: 'work' } }, { work: { equals: work.id } }] },
    limit: 1,
    depth: 0,
    select: { work: true },
    overrideAccess: false,
    user,
  })
  const image = firstImage(work.images)
  const media = await thumbs(payload, user, image === null ? [] : [image])
  return {
    id: work.id,
    title: work.title,
    status: work.status,
    area: area ? { id: area.id, slug: area.slug ?? '', name: area.name } : null,
    shelfId: shelf.docs[0]?.id ?? null,
    ...((image !== null && media.get(image)) || NO_THUMB),
  }
}

// ------------------------------------------------------------------ loadRoomEditState

/**
 * P4.T4 (spec "Conflictos"): con `CONFLICT` en una acción de contenido, el editor recarga la sala
 * **sin recargar la página** (el formulario conserva lo escrito). Mismo `loadAreaEditState` que la
 * página en modo edición (sin caché, con la editora).
 */
async function loadRoomEditStateCore(
  payload: Payload,
  user: EditorUser,
  input: LoadRoomEditStateInput,
): Promise<AreaEditState> {
  const found = await payload.find({
    collection: 'areas',
    where: { id: { equals: input.areaId } },
    limit: 1,
    depth: 0,
    select: { slug: true },
    overrideAccess: false,
    user,
  })
  const slug = found.docs[0]?.slug
  const state = slug
    ? await loadAreaEditState(
        payload,
        { slug },
        { kind: 'editor', user: user as unknown as Record<string, unknown> },
      )
    : null
  if (!state) throw new ActionError('NOT_FOUND', 'La sala ya no existe.')
  return state
}

// ------------------------------------------------------------------ loadContentFormOptions

/** Selector de área de las obras nuevas (R-08): áreas no archivadas, por nombre. */
async function loadContentFormOptionsCore(
  payload: Payload,
  user: EditorUser,
): Promise<{ areas: Array<{ id: number; name: string }> }> {
  const res = await payload.find({
    collection: 'areas',
    where: { status: { not_equals: 'archived' } },
    depth: 0,
    pagination: false,
    sort: 'name',
    select: { name: true },
    overrideAccess: false,
    user,
  })
  return { areas: res.docs.map((a) => ({ id: a.id, name: a.name })) }
}

// ------------------------------------------------------------------ runners

interface RunArgs {
  payload: Payload
  user: EditorUser
  raw: unknown
}

/** Parseo estricto + núcleo; un error es un resultado (nunca lanza). */
async function runRead<I, T>(
  action: string,
  args: RunArgs,
  parse: (raw: unknown) => I,
  core: (payload: Payload, user: EditorUser, input: I) => Promise<T>,
): Promise<ReadResult<T>> {
  const parsed = parseOrFail(action, args.raw, parse)
  if (!parsed.ok) return parsed
  try {
    return { ok: true, data: await core(args.payload, args.user, parsed.input) }
  } catch (error) {
    const failure = toContentFailure(error, action)
    if (failure.code !== 'INTERNAL')
      console.warn(formatLog(action, 'error', { code: failure.code }))
    return failure
  }
}

export const runSearchWorks = (args: RunArgs) =>
  runRead('searchWorks', args, parseSearchWorksInput, searchWorksCore)

export const runListUnplaced = (args: RunArgs) =>
  runRead('listUnplaced', args, parseListUnplacedInput, listUnplacedCore)

export const runLoadPlacementTarget = (args: RunArgs) =>
  runRead('loadPlacementTarget', args, parseLoadPlacementTargetInput, loadPlacementTargetCore)

export const runLoadRoomEditState = (args: RunArgs) =>
  runRead('loadRoomEditState', args, parseLoadRoomEditStateInput, loadRoomEditStateCore)

/** Sin entrada (acepta `undefined` o `{}`). */
export const runLoadContentFormOptions = (args: RunArgs) =>
  runRead(
    'loadContentFormOptions',
    args,
    (raw) => {
      if (
        raw !== undefined &&
        raw !== null &&
        (typeof raw !== 'object' || Object.keys(raw).length > 0)
      ) {
        throw new ActionError('INVALID_INPUT', 'Los datos del formulario no son válidos.')
      }
      return null
    },
    (payload, user) => loadContentFormOptionsCore(payload, user),
  )
