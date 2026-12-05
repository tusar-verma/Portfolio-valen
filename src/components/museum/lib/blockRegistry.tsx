/**
 * Registro de bloques de la sala (A-45). v1: `work` → `WorkShelf`, `series` → `SeriesShelf`.
 * `EditorControls` y `schema` llegan en la Fase 3; un `kind` nuevo = un `register(...)`.
 */

import type { ReactElement } from 'react'

import { SeriesShelf } from '../SeriesShelf'
import { WorkShelf } from '../WorkShelf'
import type { SeriesShelfView, ShelfView, WorkShelfView } from '@/server/queries/area'

export interface BlockRendererProps<S extends ShelfView = ShelfView> {
  shelf: S
  areaSlug: string
  /** Una de las primeras imágenes de la página: `eager` + `fetchpriority="high"`. */
  priority: boolean
}

export interface BlockDefinition<K extends ShelfView['kind'] = ShelfView['kind']> {
  kind: K
  Renderer: (props: BlockRendererProps<Extract<ShelfView, { kind: K }>>) => ReactElement | null
}

const registry = new Map<string, BlockDefinition>()

/** A-45: registra (o reemplaza) el renderizador de un tipo de bloque. */
export function register<K extends ShelfView['kind']>(definition: BlockDefinition<K>): void {
  registry.set(definition.kind, definition as unknown as BlockDefinition)
}

export function getBlock(kind: string): BlockDefinition | undefined {
  return registry.get(kind)
}

export function registeredKinds(): string[] {
  return [...registry.keys()]
}

/**
 * Dibuja un estante con su renderizador. Un `kind` desconocido no se dibuja y se loguea
 * (`[blockRegistry] unknown kind=…`): la grilla sigue.
 */
export function renderBlock(props: BlockRendererProps): ReactElement | null {
  const block = registry.get(props.shelf.kind)
  if (!block) {
    console.warn(`[blockRegistry] unknown kind=${String(props.shelf.kind)}`)
    return null
  }
  const { Renderer } = block
  return <Renderer {...props} />
}

register<'work'>({
  kind: 'work',
  Renderer: (p: BlockRendererProps<WorkShelfView>) => <WorkShelf {...p} />,
})
register<'series'>({
  kind: 'series',
  Renderer: (p: BlockRendererProps<SeriesShelfView>) => <SeriesShelf {...p} />,
})
