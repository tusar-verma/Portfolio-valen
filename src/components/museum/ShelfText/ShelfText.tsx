/** Cartela del estante (`ctx-plaque`): descripción corta (`auto`) o richText (`custom`). */

import { RichText } from '@payloadcms/richtext-lexical/react'
import type { SerializedEditorState } from '@payloadcms/richtext-lexical/lexical'

import { cx } from '../lib/helpers'
import type { ShelfTextView } from '@/server/queries/area'
import styles from './ShelfText.module.css'

export interface ShelfTextProps {
  text: ShelfTextView
  className?: string
}

export function ShelfText({ text, className }: ShelfTextProps) {
  return (
    <aside className={cx('ctx-plaque', styles.plaque, className)} data-text-mode={text.mode}>
      {text.mode === 'custom' && text.custom ? (
        <RichText data={text.custom as unknown as SerializedEditorState} />
      ) : (
        <p>{text.shortDescription}</p>
      )}
    </aside>
  )
}
