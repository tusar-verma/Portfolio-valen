'use client'

/**
 * La sala en modo edición completa (spec `edit-mode.md`): `EditModeProvider` + `EditBar` + la sala
 * editable. La navegación del museo (componente de servidor) entra como `children`, entre la barra y
 * el `<main>`. Se carga solo con `LazyAreaEditor` (`EditorEntry`): el visitante nunca baja este
 * módulo ni lo que importa (AC-edit-07).
 */

import type { ReactNode } from 'react'

import { MAIN_ID } from '@/components/museum/MuseumNav'
import type { AreaEditState } from '@/server/queries/area-edit'

import { AreaEditor } from '../AreaEditor'
import { EditBar } from '../EditBar'
import { EditModeProvider, type SaveLayout } from '../EditModeProvider'

export interface AreaEditorShellProps {
  initial: AreaEditState
  onSave?: SaveLayout
  /** La navegación del museo (`MuseumNav`). */
  children?: ReactNode
}

export function AreaEditorShell({ initial, onSave, children }: AreaEditorShellProps) {
  return (
    <EditModeProvider initial={initial} onSave={onSave}>
      <EditBar />
      {children}
      <main id={MAIN_ID}>
        <AreaEditor />
      </main>
    </EditModeProvider>
  )
}
