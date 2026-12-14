/** Constructores del estado del modo edición (forma de `loadAreaEditState`) para los tests del editor. */

import type { AreaEditState } from '@/server/queries/area-edit'
import type { CatalogWork, EditShelf } from '@/server/queries/project-shelf'

export function catalogWork(id: number, over: Partial<CatalogWork> = {}): CatalogWork {
  return {
    id,
    title: `Obra ${id}`,
    slug: `obra-${id}`,
    status: 'published',
    shortDescription: `Descripción ${id}`,
    year: 2020,
    image: null,
    area: 1,
    ...over,
  }
}

export function editShelf(
  id: number,
  grid: { x: number; y: number; w: number; h: number },
  over: Partial<EditShelf> = {},
): EditShelf {
  return {
    id,
    kind: 'work',
    work: id * 10,
    series: null,
    grid,
    text: {
      mode: 'auto',
      hasContent: false,
      custom: null,
      anchor: 'below',
      span: null,
      freeGrid: null,
    },
    items: [],
    maxVisible: null,
    shelfType: null,
    ...over,
  }
}

/**
 * Una sala con: estante 1 (obra 10, publicada) en (0,0) 6×4, estante 2 (obra 20, en borrador) en
 * (12,0) 6×4 y estante 3 (serie 5 publicada con las obras 51 publicada, 52 en borrador y 53
 * publicada) en (0,8) 12×4. Ninguna cartela se dibuja salvo que el test la active.
 */
export function editState(over: Partial<AreaEditState> = {}): AreaEditState {
  return {
    area: {
      id: 1,
      slug: 'pintura',
      name: 'Pintura',
      status: 'active',
      layoutVersion: 3,
      intro: null,
    },
    shelves: [
      editShelf(1, { x: 0, y: 0, w: 6, h: 4 }),
      editShelf(2, { x: 12, y: 0, w: 6, h: 4 }),
      editShelf(3, { x: 0, y: 8, w: 12, h: 4 }, { kind: 'series', work: null, series: 5 }),
    ],
    mascotSpots: [],
    catalog: {
      area: { id: 1, status: 'active' },
      works: {
        10: catalogWork(10, { title: 'Paisaje' }),
        20: catalogWork(20, { title: 'Boceto', status: 'draft' }),
        51: catalogWork(51, { title: 'Uno' }),
        52: catalogWork(52, { title: 'Dos', status: 'draft' }),
        53: catalogWork(53, { title: 'Tres' }),
      },
      series: {
        5: {
          id: 5,
          title: 'Colores',
          slug: 'colores',
          status: 'published',
          works: [51, 52, 53],
          shortDescription: null,
        },
      },
      visuals: {},
      defaultShelfType: null,
      shelfTypes: [],
      background: null,
    },
    ...over,
  }
}
