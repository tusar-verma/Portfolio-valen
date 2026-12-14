'use client'

/**
 * `/` en modo edición (spec `entrance-editor.md`, "Entrar y salir"): el editor de la escena ocupa la
 * pantalla. Debajo de 1024 px (D-15), una barra con "Editá desde una computadora" y Salir.
 * Se carga con `next/dynamic` sin SSR desde `EditorEntry`.
 */

import { useSyncExternalStore } from 'react'

import type { EntranceEditState } from '@/server/entrance/edit-state'

import controls from '../lib/controls.module.css'
import styles from '../museum/MuseumEditor.module.css'
import { EntranceEditor } from './EntranceEditor'

const WIDE = '(min-width: 1024px)'

function subscribeWide(cb: () => void) {
  const m = window.matchMedia?.(WIDE)
  m?.addEventListener?.('change', cb)
  return () => m?.removeEventListener?.('change', cb)
}
const readWide = () => window.matchMedia?.(WIDE).matches ?? true

export interface EntranceEditorEntryProps {
  state: EntranceEditState
}

export function EntranceEditorEntry({ state }: EntranceEditorEntryProps) {
  const wide = useSyncExternalStore(subscribeWide, readWide, () => true)
  if (wide) return <EntranceEditor initial={state} />
  return (
    <div className={`ctx-plaque ${styles.entryBar}`} data-edit-bar data-entrance-bar>
      <p className={styles.title}>
        <strong>Modo edición</strong> · Entrada
      </p>
      <p className={styles.muted} data-edit-narrow>
        Editá desde una computadora.
      </p>
      <form method="post" action="/editar/salir" className={styles.exit}>
        <input type="hidden" name="a" value="/" />
        <button type="submit" className={controls.button}>
          Salir
        </button>
      </form>
    </div>
  )
}
