/**
 * Cartela chica de estado para el modo edición (R-16): "Borrador", "Archivada", "Sala
 * deshabilitada"… La ve solo la editora; "Ver como visitante" la oculta.
 */

import type { CSSProperties } from 'react'

import type { ContentStatus } from '@/domain/types'

import styles from './StatusBadge.module.css'

/** Texto del badge de una obra o una serie que no está publicada. */
export const CONTENT_STATUS_LABEL: Record<Exclude<ContentStatus, 'published'>, string> = {
  draft: 'Borrador',
  archived: 'Archivada',
}

/** El texto del badge para un estado; `null` si está publicada (no lleva badge). */
export function contentStatusLabel(status: ContentStatus): string | null {
  return status === 'published' ? null : CONTENT_STATUS_LABEL[status]
}

export interface StatusBadgeProps {
  label: string
  className?: string
  style?: CSSProperties
}

export function StatusBadge({ label, className, style }: StatusBadgeProps) {
  return (
    <span
      className={`ctx-plaque ${styles.badge} ${className ?? ''}`}
      style={style}
      data-status-badge
    >
      {label}
    </span>
  )
}
