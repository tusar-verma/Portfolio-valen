/**
 * Registro de controles del editor por tipo de bloque (A-45, AC-edit-44; spec `edit-mode.md`,
 * "Capa de edición").
 *
 * Vive aparte de `blockRegistry` (que es del museo público) para que el JS del editor no entre en el
 * paquete del visitante: solo lo importan componentes del modo edición, que se cargan con
 * `EditorEntry` (`next/dynamic`). Un `kind` nuevo = un `registerEditor(...)` acá y un `register(...)`
 * en `blockRegistry`; un test asegura que ningún `kind` público se quede sin entrada.
 *
 * v1: `work` (sin controles propios: solo las secciones comunes del panel) y `series` ("Obras
 * visibles" + qué obras y en qué orden, D-14).
 */

import type { ComponentType } from 'react'
import { z } from 'zod'

import type { EditShelf, ShelfView } from '@/server/queries/project-shelf'

import type { EditAction, EditState } from '../EditModeProvider/reducer'
import { maxVisibleSchema, SeriesControls } from '../SeriesControls'

export interface EditorControlsProps {
  shelf: EditShelf
  /** Lo que se dibuja del estante (con la visibilidad del editor). */
  view: ShelfView | null
  state: EditState
  dispatch: (action: EditAction) => void
  /** La fila de obras es más larga que el estante (carrusel, D-17/D-18, precisada el 2026-12-10). */
  overflowing?: boolean
}

export interface EditorDefinition {
  kind: EditShelf['kind']
  /** Nombre del tipo en el panel. */
  label: string
  /** Controles propios del tipo; `null` = solo las secciones comunes. */
  EditorControls: ComponentType<EditorControlsProps> | null
  /** Forma de los campos propios del tipo (lo que sus controles pueden escribir). */
  schema: z.ZodType
}

const registry = new Map<string, EditorDefinition>()

/** A-45: registra (o reemplaza) los controles del editor de un tipo de bloque. */
export function registerEditor(definition: EditorDefinition): void {
  registry.set(definition.kind, definition)
}

export function getEditorEntry(kind: string): EditorDefinition | undefined {
  return registry.get(kind)
}

export function registeredEditorKinds(): string[] {
  return [...registry.keys()]
}

registerEditor({
  kind: 'work',
  label: 'Estante de obra',
  EditorControls: null,
  schema: z.object({}),
})
registerEditor({
  kind: 'series',
  label: 'Estante de serie',
  EditorControls: SeriesControls,
  schema: z.object({ maxVisible: maxVisibleSchema, order: z.array(z.number().int()) }),
})
