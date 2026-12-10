'use client'

/**
 * Contexto de los flujos de contenido del editor (P4.T4). Liviano a propósito: lo importan la
 * `EditBar`, el `ShelfPanel` y el `AreaEditor` para dibujar sus botones solo si hay
 * `ContentFlowsProvider` (los tests de la Fase 3 montan el editor sin él y no cambian).
 */

import { createContext, useContext } from 'react'

import type { GridRect } from '@/domain/types'

import type { MessageAction } from '../EditModeProvider/reducer'

/** Lo que se ubica (F-03, F-05, F-08). `known` evita leer la obra otra vez (bandeja). */
export type PlaceRequest =
  | {
      kind: 'work'
      id: number
      known?: { title: string; aspect: number | null }
    }
  | { kind: 'series'; id: number; title: string }

export interface ContentFlowsValue {
  /** Hay un diálogo de contenido abierto (el fantasma no se muestra). */
  dialogOpen: boolean
  /** Una acción de contenido corre (modo ubicar: botones y clic deshabilitados). */
  busy: boolean
  /** "Sin ubicar (N)"; `null` hasta leerlo. */
  unplacedCount: number | null
  /** Fantasma fijo mientras el menú de "Agregar…" está abierto. */
  pinned: GridRect | null
  /** "+ acá": clic en un lugar libre (abre el menú de cuatro opciones). */
  addAt: (grid: GridRect) => void
  /** "Agregar…" de la barra: el primer lugar libre desde la fila visible (A-30). */
  addFromBar: () => void
  openTray: () => void
  startPlacing: (request: PlaceRequest) => void
  /** Modo ubicar: clic en un lugar válido. */
  placeAt: (grid: GridRect) => void
  placeFirstFree: () => void
  /** F-08: "Restaurar sin ubicar". */
  restoreWithoutPlace: () => void
  cancelPlacing: () => void
  openArchive: (workId: number) => void
  openSeriesWorks: (seriesId: number) => void
  runMessageAction: (action: MessageAction) => void
}

export const ContentFlowsContext = createContext<ContentFlowsValue | null>(null)

/** `null` sin `ContentFlowsProvider` (el editor sin flujos de contenido). */
export function useOptionalContentFlows(): ContentFlowsValue | null {
  return useContext(ContentFlowsContext)
}
