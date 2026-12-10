'use client'

/**
 * La sala en modo edición completa (spec `edit-mode.md`): `EditModeProvider` + `EditBar` + la sala
 * editable. La navegación del museo (componente de servidor) entra como `children`, entre la barra y
 * el `<main>`. Se carga solo con `LazyAreaEditor` (`EditorEntry`): el visitante nunca baja este
 * módulo ni lo que importa (AC-edit-07).
 *
 * Guardar (P3.T5): por defecto, la acción del servidor `saveAreaLayout` (`lib/saveLayout`). La
 * página (componente de servidor) no puede pasar funciones del cliente: el puente vive acá.
 *
 * P4.T4: `ContentFlowsProvider` (flujos de contenido: "+ acá", formularios, modo ubicar, bandeja,
 * archivar) con las acciones de `src/server/actions/content.ts`. `uploadMode` lo decide el servidor
 * (`usesR2(env)`): `client` sube directo a R2, `server` por `/api/media`.
 */

import type { ReactNode } from 'react'

import { MAIN_ID } from '@/components/museum/MuseumNav'
import type { AreaEditState } from '@/server/queries/area-edit'

import { AreaEditor } from '../AreaEditor'
import {
  ContentFlowsProvider,
  serverContentApi,
  type ContentApi,
  type UploadMode,
} from '../ContentFlows'
import { EditBar } from '../EditBar'
import { EditModeProvider, type SaveLayout } from '../EditModeProvider'
import { saveLayoutWithAction } from '../lib/saveLayout'

export interface AreaEditorShellProps {
  initial: AreaEditState
  onSave?: SaveLayout
  /** Cómo se suben las fotos (lo decide el servidor: con R2, `client`). */
  uploadMode?: UploadMode
  /** Las acciones de contenido (los tests pasan dobles). */
  contentApi?: ContentApi
  /** La navegación del museo (`MuseumNav`). */
  children?: ReactNode
}

export function AreaEditorShell({
  initial,
  onSave = saveLayoutWithAction,
  uploadMode = 'server',
  contentApi = serverContentApi,
  children,
}: AreaEditorShellProps) {
  return (
    <EditModeProvider initial={initial} onSave={onSave}>
      <ContentFlowsProvider api={contentApi} uploadMode={uploadMode}>
        <EditBar />
        {children}
        <main id={MAIN_ID}>
          <AreaEditor />
        </main>
      </ContentFlowsProvider>
    </EditModeProvider>
  )
}
