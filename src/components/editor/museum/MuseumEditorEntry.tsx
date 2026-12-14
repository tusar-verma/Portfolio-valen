'use client'

/**
 * Barra de `/museo` en modo edición (spec `plan-editor.md`, "Entrar y salir"): `Modo edición ·
 * Museo` con **Editar el museo** (abre el editor de plano encima) y **Salir**. Debajo de 1024 px
 * (D-15) dice "Editá desde una computadora" y no abre el editor.
 *
 * El editor abierto queda en la URL (`?editor=plano`): al recargar vuelve a abrirse (y ofrece el
 * borrador local, AC-pe-14). Se carga con `next/dynamic` sin SSR desde `EditorEntry`.
 */

import { useState, useSyncExternalStore } from 'react'

import type { MuseumEditState } from '@/server/museum/edit-state'

import controls from '../lib/controls.module.css'
import { MuseumEditor } from './MuseumEditor'
import styles from './MuseumEditor.module.css'

const WIDE = '(min-width: 1024px)'
const PARAM = 'editor'

function subscribeWide(cb: () => void) {
  const m = window.matchMedia?.(WIDE)
  m?.addEventListener?.('change', cb)
  return () => m?.removeEventListener?.('change', cb)
}
const readWide = () => window.matchMedia?.(WIDE).matches ?? true

function setParam(open: boolean) {
  const url = new URL(window.location.href)
  if (open) url.searchParams.set(PARAM, 'plano')
  else url.searchParams.delete(PARAM)
  window.history.replaceState(window.history.state, '', url)
}

export interface MuseumEditorEntryProps {
  state: MuseumEditState
}

export function MuseumEditorEntry({ state }: MuseumEditorEntryProps) {
  const wide = useSyncExternalStore(subscribeWide, readWide, () => true)
  const [open, setOpen] = useState(
    () => new URLSearchParams(window.location.search).get(PARAM) === 'plano',
  )

  if (open && wide) {
    return (
      <MuseumEditor
        initial={state}
        onClose={() => {
          setParam(false)
          setOpen(false)
        }}
      />
    )
  }

  return (
    <div className={`ctx-plaque ${styles.entryBar}`} data-edit-bar data-museum-bar>
      <p className={styles.title}>
        <strong>Modo edición</strong> · Museo
      </p>
      {wide ? (
        <button
          type="button"
          className={`${controls.button} ${controls.primary}`}
          onClick={() => {
            setParam(true)
            setOpen(true)
          }}
        >
          Editar el museo
        </button>
      ) : (
        <p className={styles.muted} data-edit-narrow>
          Editá desde una computadora.
        </p>
      )}
      <form method="post" action="/editar/salir" className={styles.exit}>
        <input type="hidden" name="a" value="/museo" />
        <button type="submit" className={controls.button}>
          Salir
        </button>
      </form>
    </div>
  )
}
