/** Ayudas de los tests de componentes de los flujos de contenido (P4.T4): API de mentira y editor completo. */

import { render } from '@testing-library/react'
import { vi, type Mock } from 'vitest'

import type { UploadedMedia } from '@/lib/upload'
import type { AreaEditState } from '@/server/queries/area-edit'

import { AreaEditor } from '../AreaEditor'
import type { ContentApi } from '../ContentFlows/api'
import { ContentFlowsProvider } from '../ContentFlows/ContentFlowsProvider'
import { EditBar } from '../EditBar'
import { EditModeProvider, type SaveLayout } from '../EditModeProvider'
import { catalogWork, editShelf, editState } from './test-fixtures'

export type FakeApi = { [K in keyof ContentApi]: Mock<ContentApi[K]> }

/**
 * La sala después de una acción: la misma + el estante `shelfId` (de la obra `shelfId × 10`, «Nueva»)
 * en `grid`, versión 7.
 */
export function stateWith(
  shelfId: number,
  grid = { x: 0, y: 20, w: 6, h: 4 },
  base: AreaEditState = editState(),
): AreaEditState {
  const work = shelfId * 10
  return {
    ...base,
    area: { ...base.area, layoutVersion: 7 },
    shelves: [...base.shelves, editShelf(shelfId, grid)],
    catalog: {
      ...base.catalog,
      works: { ...base.catalog.works, [work]: catalogWork(work, { title: 'Nueva' }) },
    },
  }
}

export const media = (id: number, over: Partial<UploadedMedia> = {}): UploadedMedia => ({
  id,
  thumbUrl: `/media/thumb-${id}.jpg`,
  width: 1200,
  height: 900,
  ...over,
})

/** Un `File` de imagen (jsdom) de `size` bytes declarados. */
export function imageFile(name: string, size = 1024, type = 'image/jpeg'): File {
  const file = new File(['x'], name, { type })
  Object.defineProperty(file, 'size', { value: size })
  return file
}

let mediaSeq = 100

/** Todo lo que el editor llama, con respuestas felices por defecto. */
export function fakeContentApi(over: Partial<ContentApi> = {}): FakeApi {
  const base: ContentApi = {
    createWorkAt: async () => ({
      ok: true,
      data: { workId: 90, workSlug: 'nueva', shelfId: 9 },
      state: stateWith(9),
    }),
    createSeriesAt: async () => ({
      ok: true,
      data: { seriesId: 60, seriesSlug: 'nueva', shelfId: 9, createdWorkIds: [] },
      state: stateWith(9),
    }),
    placeWork: async () => ({ ok: true, data: { shelfId: 9 }, state: stateWith(9) }),
    placeSeries: async () => ({ ok: true, data: { shelfId: 9 }, state: stateWith(9) }),
    updateSeriesWorks: async () => ({
      ok: true,
      data: { works: [51, 52, 53], createdWorkIds: [] },
      state: stateWith(9),
    }),
    archiveWork: async () => ({
      ok: true,
      data: { removedShelfId: 1, previousGrid: { x: 0, y: 0, w: 6, h: 4 } },
      state: { ...editState(), shelves: editState().shelves.filter((s) => s.id !== 1) },
    }),
    restoreWork: async () => ({ ok: true, data: { shelfId: 9 }, state: stateWith(9) }),
    searchWorks: async () => ({ ok: true, data: { works: [] } }),
    listUnplaced: async () => ({ ok: true, data: { works: [], series: [] } }),
    loadPlacementTarget: async ({ workId }) => ({
      ok: true,
      data: {
        id: workId,
        title: `Obra ${workId}`,
        status: 'published',
        area: { id: 1, slug: 'pintura', name: 'Pintura' },
        thumbUrl: null,
        aspect: 1,
        shelfId: null,
      },
    }),
    loadContentFormOptions: async () => ({
      ok: true,
      data: {
        areas: [
          { id: 1, name: 'Pintura' },
          { id: 2, name: 'Dibujo' },
        ],
      },
    }),
    loadRoomEditState: async () => ({ ok: true, data: stateWith(9) }),
    upload: async () => ({ ok: true, media: media(++mediaSeq) }),
    inspect: async () => ({ ok: true }),
    deleteMedia: async () => true,
    ...over,
  }
  return Object.fromEntries(
    Object.entries(base).map(([k, fn]) => [k, vi.fn(fn as (...a: unknown[]) => unknown)]),
  ) as unknown as FakeApi
}

/** El editor con los flujos de contenido: barra + sala + diálogos. */
export function renderContentEditor(
  opts: { initial?: AreaEditState; api?: FakeApi; onSave?: SaveLayout } = {},
) {
  const api = opts.api ?? fakeContentApi()
  const utils = render(
    <EditModeProvider initial={opts.initial ?? editState()} onSave={opts.onSave}>
      <ContentFlowsProvider api={api} uploadMode="server">
        <EditBar />
        <main>
          <AreaEditor />
        </main>
      </ContentFlowsProvider>
    </EditModeProvider>,
  )
  return { ...utils, api }
}
