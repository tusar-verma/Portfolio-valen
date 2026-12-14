/**
 * Sala de un área (`/area/[slug]`, spec `page-area.md`): título, intro y la grilla de estantes sobre
 * el fondo. El modo edición dibuja la MISMA sala (A-43) y solo usa las ranuras `before` (aviso de
 * sala cerrada), `wrapShelf` (foco, selección y badges alrededor de cada estante) y `grid` (el
 * `GridEditor`, que envuelve los mismos renderizadores con react-grid-layout).
 */

import { RichText } from '@payloadcms/richtext-lexical/react'
import type { ReactNode } from 'react'
import type { SerializedEditorState } from '@payloadcms/richtext-lexical/lexical'

import { Notice, NoticeLink } from '../PageParts'
import { Plaque } from '../Plaque'
import { RoomBackground } from '../RoomBackground'
import { ShelfGrid, type ShelfGridProps } from '../ShelfGrid'
import type { AreaData } from '@/server/queries/area'
import styles from './AreaRoom.module.css'

export interface AreaRoomProps {
  area: AreaData
  /** Algo antes del encabezado, dentro de la sala. */
  before?: ReactNode
  wrapShelf?: ShelfGridProps['wrapShelf']
  /**
   * Grilla que reemplaza a la pública (el `GridEditor` del modo edición, A-07': react-grid-layout
   * envolviendo los mismos renderizadores). Sin ella, `ShelfGrid`.
   */
  grid?: ReactNode
  /** El bichito de la sala (`MascotSlot`, mascot.md); solo para el visitante. */
  mascot?: ReactNode
}

export function AreaRoom({ area, before, wrapShelf, grid, mascot }: AreaRoomProps) {
  return (
    <RoomBackground background={area.background} className={styles.room}>
      <div className={styles.inner}>
        {before}
        <Plaque as="header" headingLevel={1} title={area.name} className={styles.header}>
          {area.intro ? (
            <div className={styles.intro}>
              <RichText data={area.intro as unknown as SerializedEditorState} />
            </div>
          ) : null}
        </Plaque>
        {area.shelves.length > 0 ? (
          (grid ?? <ShelfGrid shelves={area.shelves} areaSlug={area.slug} wrapShelf={wrapShelf} />)
        ) : (
          <Notice title="Esta sala todavía está vacía">
            <NoticeLink href="/museo">Volver a la sala principal</NoticeLink>
          </Notice>
        )}
      </div>
      {mascot}
    </RoomBackground>
  )
}
