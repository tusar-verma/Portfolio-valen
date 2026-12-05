/** Sala de un área (`/area/[slug]`, spec `page-area.md`): título, intro y la grilla de estantes sobre el fondo. */

import { RichText } from '@payloadcms/richtext-lexical/react'
import type { SerializedEditorState } from '@payloadcms/richtext-lexical/lexical'

import { Notice, NoticeLink } from '../PageParts'
import { Plaque } from '../Plaque'
import { RoomBackground } from '../RoomBackground'
import { ShelfGrid } from '../ShelfGrid'
import type { AreaData } from '@/server/queries/area'
import styles from './AreaRoom.module.css'

export function AreaRoom({ area }: { area: AreaData }) {
  return (
    <RoomBackground background={area.background} className={styles.room}>
      <div className={styles.inner}>
        <Plaque as="header" headingLevel={1} title={area.name} className={styles.header}>
          {area.intro ? (
            <div className={styles.intro}>
              <RichText data={area.intro as unknown as SerializedEditorState} />
            </div>
          ) : null}
        </Plaque>
        {area.shelves.length > 0 ? (
          <ShelfGrid shelves={area.shelves} areaSlug={area.slug} />
        ) : (
          <Notice title="Esta sala todavía está vacía">
            <NoticeLink href="/museo">Volver a la sala principal</NoticeLink>
          </Notice>
        )}
      </div>
    </RoomBackground>
  )
}
