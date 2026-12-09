'use client'

/**
 * Puertas de entrada al código del editor desde las páginas (AC-edit-07): el visitante no baja nada
 * del modo edición.
 *
 * Next agrega al paquete de cada página los componentes de cliente que importan su layout y su
 * página, se dibujen o no. Si el layout importara `EditStatusBar` o la página `EditModeProvider`,
 * todo el editor viajaría con la sala pública. Estos envoltorios son lo único que se importa: cargan
 * el editor con `next/dynamic` (un chunk aparte que se pide solo cuando se dibuja, es decir, con
 * Draft Mode). Con SSR: el HTML de la sala en edición ya viene completo.
 */

import dynamic from 'next/dynamic'

import type { AreaEditorShellProps } from '../AreaEditorShell'
import type { EditStatusBarProps } from '../EditBar'

const AreaEditorShell = dynamic(() => import('../AreaEditorShell').then((m) => m.AreaEditorShell))
const EditStatusBar = dynamic(() => import('../EditBar').then((m) => m.EditStatusBar))

/** La sala en modo edición (rama de Draft Mode de `/area/[slug]`). */
export function LazyAreaEditor(props: AreaEditorShellProps) {
  return <AreaEditorShell {...props} />
}

/** Barra "solo navegación" o "Tu sesión venció" (layout y sala sin sesión). */
export function LazyEditStatusBar(props: EditStatusBarProps) {
  return <EditStatusBar {...props} />
}
