/** Constructores de datos ya resueltos (formas de la capa de consultas) para los tests de componentes. */

import type {
  SeriesShelfView,
  ShelfTextView,
  ShelfView,
  ShelfWork,
  WorkShelfView,
} from '@/server/queries/area'
import type { MediaView, VisualView } from '@/server/queries/shared'

export function media(id: number, over: Partial<MediaView> = {}): MediaView {
  return {
    id,
    url: `/api/media/file/m${id}.png`,
    width: 2400,
    height: 1800,
    mimeType: 'image/webp',
    alt: `alt ${id}`,
    credit: null,
    sizes: {
      thumb: { url: `/api/media/file/m${id}-400x300.webp`, width: 400, height: 300 },
      shelf: { url: `/api/media/file/m${id}-800x600.webp`, width: 800, height: 600 },
      detail: { url: `/api/media/file/m${id}-1600x1200.webp`, width: 1600, height: 1200 },
    },
    poster: null,
    ...over,
  }
}

export function visual(
  id: number,
  states: Array<{ name: string; media?: MediaView }> = [{ name: 'idle' }],
  over: Partial<VisualView> = {},
): VisualView {
  return {
    id,
    name: `Visual ${id}`,
    category: 'door',
    status: 'active',
    states: states.map((s, i) => ({
      name: s.name,
      media: s.media ?? media(id * 10 + i),
      loop: false,
    })),
    shelfParts: null,
    backgroundMode: null,
    layers: [],
    ...over,
  }
}

export function work(id: number, over: Partial<ShelfWork> = {}): ShelfWork {
  return {
    id,
    title: `Obra ${id}`,
    slug: `obra-${id}`,
    status: 'published',
    shortDescription: `Descripción ${id}`,
    year: 2020,
    image: { media: media(id, { alt: null }), role: 'principal', caption: null },
    scale: 1,
    offsetX: 0,
    offsetY: 0,
    ...over,
  }
}

const baseText: ShelfTextView = {
  mode: 'auto',
  shortDescription: null,
  custom: null,
  anchor: 'below',
  span: null,
  freeGrid: null,
}

export function text(over: Partial<ShelfTextView> = {}): ShelfTextView {
  return { ...baseText, ...over }
}

export function workShelf(
  id: number,
  grid: { x: number; y: number; w: number; h: number },
  over: Partial<WorkShelfView> = {},
): WorkShelfView {
  return { id, kind: 'work', grid, shelfType: null, text: null, work: work(id), ...over }
}

export function seriesShelf(
  id: number,
  grid: { x: number; y: number; w: number; h: number },
  over: Partial<SeriesShelfView> = {},
): SeriesShelfView {
  const works = [work(id * 100 + 1), work(id * 100 + 2), work(id * 100 + 3)]
  return {
    id,
    kind: 'series',
    grid,
    shelfType: null,
    text: null,
    series: { id, title: `Serie ${id}`, slug: `serie-${id}`, status: 'published' },
    works,
    total: works.length,
    hasMore: false,
    ...over,
  }
}

export const shelfOrder = (shelves: ShelfView[]) => shelves.map((s) => s.id)
