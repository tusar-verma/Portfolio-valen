/**
 * Cuerpo de `/deposito` (spec `page-storage.md`): las obras archivadas marcadas para mostrar, en una
 * grilla automática. No enlazan a `/obra/…` (R-16): abren un visor con la imagen grande y su cartela.
 */

import { ArtImage } from '../ArtImage'
import { detailSource } from '../lib/helpers'
import { Notice } from '../PageParts'
import { Plaque } from '../Plaque'
import { StorageViewer, type StorageItem } from '../StorageViewer'
import type { StorageData } from '@/server/queries/storage'
import styles from './StoragePage.module.css'

export function StoragePage({ data }: { data: StorageData }) {
  const title = (
    <Plaque
      as="header"
      headingLevel={1}
      title="Depósito"
      meta="Obras guardadas"
      className={styles.title}
    />
  )
  if (data.works.length === 0) {
    return (
      <div className={styles.storage}>
        {title}
        <Notice title="El depósito está vacío por ahora" headingLevel={2} />
      </div>
    )
  }
  const items: StorageItem[] = data.works.map((work, i) => {
    const meta = [work.year ? String(work.year) : null, work.technique].filter(Boolean).join(' · ')
    const full = work.image ? detailSource(work.image.media) : null
    return {
      id: work.id,
      title: work.title,
      meta,
      thumb: work.image ? (
        <ArtImage
          media={work.image.media}
          fallbackAlt={work.title}
          sizes="(max-width: 767px) 50vw, 20vw"
          maxSize="shelf"
          priority={i < 4}
          frame="code"
          decorative
        />
      ) : null,
      full: full ? { src: full, alt: work.image?.media.alt?.trim() || work.title } : null,
    }
  })
  return (
    <div className={styles.storage}>
      {title}
      <StorageViewer items={items} />
    </div>
  )
}
