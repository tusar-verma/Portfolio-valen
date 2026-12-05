/**
 * Tipos del dominio, independientes de Payload (docs/design.md §2 y §5).
 * Los hooks traducen los documentos de Payload a estas formas mínimas antes de llamar al dominio:
 * cada función recibe solo los campos que necesita.
 */

import type { TextSpec } from './grid'

/** IDs de Postgres (Payload con db-postgres usa enteros). */
export type Id = number

export type AreaStatus = 'active' | 'disabled' | 'archived'
export type ContentStatus = 'draft' | 'published' | 'archived'
export type ShelfKind = 'work' | 'series'
export type ImageRole = 'principal' | 'detalle' | 'proceso' | 'ambiente'
export type VisualCategory = 'door' | 'shelf' | 'background' | 'mascot' | 'decoration' | 'frame'

/** Rectángulo en unidades de grilla (A-31): x en [0, 24), w ≥ 1, h ≥ 1. */
export interface GridRect {
  x: number
  y: number
  w: number
  h: number
}

export interface AreaRef {
  id: Id
  status: AreaStatus
}

export interface WorkRef {
  id: Id
  area: Id
  status: ContentStatus
}

export interface SeriesRef {
  id: Id
  status: ContentStatus
  /** Orden de la serie (R-07). */
  works: Id[]
}

export interface ShelfItem {
  work: Id
  scale: number
  offsetX: number
  offsetY: number
}

export interface ShelfRef {
  id?: Id
  area: Id
  kind: ShelfKind
  work?: Id | null
  series?: Id | null
  grid: GridRect
  /** Cartela que se dibuja (A-31); `null`/ausente = sin cartela. */
  text?: TextSpec | null
  /** Título del estante, para los mensajes de error. */
  label?: string
}

export interface WorkImage {
  media: Id
  role: ImageRole
}
