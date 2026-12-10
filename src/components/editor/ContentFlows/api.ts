/**
 * Lo que usan los flujos de contenido del editor (P4.T4, spec `content-flows.md`): las acciones del
 * servidor de `src/server/actions/content.ts` y la subida de `src/lib/upload.ts`, detrás de una
 * interfaz para que los tests de componentes pasen dobles.
 *
 * Lo importa solo `AreaEditorShell` (chunk del editor, `next/dynamic`): el visitante no baja nada de
 * esto (AC-edit-07).
 */

import {
  archiveWork,
  createSeriesAt,
  createWorkAt,
  listUnplaced,
  loadContentFormOptions,
  loadPlacementTarget,
  loadRoomEditState,
  placeSeries,
  placeWork,
  restoreWork,
  searchWorks,
  updateSeriesWorks,
  type ContentActionResult,
} from '@/server/actions/content'
import {
  deleteMedia,
  inspectFile,
  uploadMedia,
  type CheckResult,
  type UploadOptions,
} from '@/lib/upload'
import type { UploadResult } from '@/lib/upload'
import type { ArchiveWorkData } from '@/server/content/archive'
import type { CreateSeriesAtData } from '@/server/content/create-series'
import type { CreateWorkAtData } from '@/server/content/create-work'
import type {
  ArchiveWorkInput,
  CreateSeriesAtInput,
  CreateWorkAtInput,
  PlaceSeriesInput,
  PlaceWorkInput,
  RestoreWorkInput,
  SearchWorksInput,
  UpdateSeriesWorksInput,
} from '@/server/content/input'
import type { PlaceData } from '@/server/content/place'
import type { RestoreWorkData } from '@/server/content/restore'
import type { ReadResult } from '@/server/content/room-tx'
import type {
  PlacementTarget,
  SearchHit,
  UnplacedSeries,
  UnplacedWork,
} from '@/server/content/search'
import type { UpdateSeriesWorksData } from '@/server/content/series-works'
import type { AreaEditState } from '@/server/queries/area-edit'

export type { ContentActionResult, ReadResult }
export type { PlacementTarget, SearchHit, UnplacedSeries, UnplacedWork }

export type UploadMode = UploadOptions['mode']

export interface ContentApi {
  createWorkAt(input: CreateWorkAtInput): Promise<ContentActionResult<CreateWorkAtData>>
  createSeriesAt(input: CreateSeriesAtInput): Promise<ContentActionResult<CreateSeriesAtData>>
  placeWork(input: PlaceWorkInput): Promise<ContentActionResult<PlaceData>>
  placeSeries(input: PlaceSeriesInput): Promise<ContentActionResult<PlaceData>>
  updateSeriesWorks(
    input: UpdateSeriesWorksInput,
  ): Promise<ContentActionResult<UpdateSeriesWorksData>>
  archiveWork(input: ArchiveWorkInput): Promise<ContentActionResult<ArchiveWorkData>>
  restoreWork(input: RestoreWorkInput): Promise<ContentActionResult<RestoreWorkData>>
  searchWorks(input: SearchWorksInput): Promise<ReadResult<{ works: SearchHit[] }>>
  listUnplaced(input: {
    areaId: number
  }): Promise<ReadResult<{ works: UnplacedWork[]; series: UnplacedSeries[] }>>
  loadPlacementTarget(input: { workId: number }): Promise<ReadResult<PlacementTarget>>
  loadContentFormOptions(): Promise<ReadResult<{ areas: Array<{ id: number; name: string }> }>>
  loadRoomEditState(input: { areaId: number }): Promise<ReadResult<AreaEditState>>
  /** Subida de una foto (`src/lib/upload.ts`). */
  upload(file: File, opts: UploadOptions): Promise<UploadResult>
  /** Tipo y peso (lee la cabecera de un WebP para saber si es animado). */
  inspect(file: File): Promise<CheckResult>
  /** Al cancelar: borra un `media` subido (best-effort). */
  deleteMedia(id: number): Promise<boolean>
}

/** La de verdad: acciones del servidor + subida del navegador. */
export const serverContentApi: ContentApi = {
  createWorkAt,
  createSeriesAt,
  placeWork,
  placeSeries,
  updateSeriesWorks,
  archiveWork,
  restoreWork,
  searchWorks,
  listUnplaced,
  loadPlacementTarget,
  loadContentFormOptions: () => loadContentFormOptions(),
  loadRoomEditState,
  upload: (file, opts) => uploadMedia(file, opts),
  inspect: inspectFile,
  deleteMedia: (id) => deleteMedia(id),
}
