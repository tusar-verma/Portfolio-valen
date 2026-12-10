/** Ayudas de los tests de componentes del editor: `matchMedia` controlable y la sala montada. */

import { render } from '@testing-library/react'
import type { ReactNode } from 'react'
import { vi } from 'vitest'

import type { AreaEditState } from '@/server/queries/area-edit'

import { AreaEditor } from '../AreaEditor'
import { EditBar } from '../EditBar'
import { EditModeProvider, type SaveLayout } from '../EditModeProvider'
import { editState } from './test-fixtures'

/** `matchMedia` de mentira: `setWide(false)` simula una ventana de menos de 1024 px (D-15). */
export function mockMatchMedia(initial = true) {
  let matches = initial
  const listeners = new Set<() => void>()
  window.matchMedia = vi.fn().mockImplementation((query: string) => ({
    get matches() {
      return matches
    },
    media: query,
    addEventListener: (_: string, cb: () => void) => listeners.add(cb),
    removeEventListener: (_: string, cb: () => void) => listeners.delete(cb),
  }))
  return {
    setWide(value: boolean) {
      matches = value
      listeners.forEach((cb) => cb())
    },
  }
}

/**
 * `localStorage` en memoria. Node 26 define su propio `localStorage` global (vacío sin
 * `--localstorage-file`) y tapa el de jsdom: los tests del editor instalan este.
 */
export function installMemoryStorage(): Storage {
  const data = new Map<string, string>()
  const storage: Storage = {
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => void data.set(k, String(v)),
    removeItem: (k) => void data.delete(k),
    clear: () => data.clear(),
    key: (i) => [...data.keys()][i] ?? null,
    get length() {
      return data.size
    },
  }
  Object.defineProperty(window, 'localStorage', { value: storage, configurable: true })
  Object.defineProperty(globalThis, 'localStorage', { value: storage, configurable: true })
  return storage
}

/** La sala en modo edición completa: barra + sala, con un link interno afuera de la grilla. */
export function renderEditor(
  initial: AreaEditState = editState(),
  opts: { onSave?: SaveLayout; extra?: ReactNode } = {},
) {
  return render(
    <EditModeProvider initial={initial} onSave={opts.onSave}>
      <EditBar />
      <nav>
        <a href="/museo">Museo</a>
      </nav>
      <main>
        <AreaEditor />
      </main>
      {opts.extra}
    </EditModeProvider>,
  )
}
