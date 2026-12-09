/**
 * Sala de un área (`/area/[slug]`, spec `page-area.md`): título, intro y la grilla de estantes sobre
 * el fondo. El modo edición dibuja la MISMA sala (A-43) y solo usa las ranuras `before` (aviso de
 * sala cerrada) y `wrapShelf` (foco, selección y badges alrededor de cada estante).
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
}

export function AreaRoom({ area, before, wrapShelf }: AreaRoomProps) {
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
          <ShelfGrid shelves={area.shelves} areaSlug={area.slug} wrapShelf={wrapShelf} />
        ) : (
          <Notice title="Esta sala todavía está vacía">
            <NoticeLink href="/museo">Volver a la sala principal</NoticeLink>
          </Notice>
        )}
      </div>
    </RoomBackground>
  )
}
