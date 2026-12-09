import { describe, expect, it } from 'vitest'

import { editState } from '../lib/test-fixtures'
import {
  clearDraft,
  draftKey,
  getDraftStorage,
  inspectDrafts,
  purgeStaleDrafts,
  readDraft,
  writeDraft,
  type DraftStorage,
} from './localDraft'

/** `localStorage` de mentira (el proyecto `unit` corre en Node). */
function memoryStorage(): DraftStorage & { data: Map<string, string> } {
  const data = new Map<string, string>()
  return {
    data,
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => void data.set(k, v),
    removeItem: (k) => void data.delete(k),
    key: (i) => [...data.keys()][i] ?? null,
    get length() {
      return data.size
    },
  }
}

/** Una que falla en todo (modo privado, cuota llena). */
const brokenStorage: DraftStorage = {
  getItem: () => {
    throw new Error('denied')
  },
  setItem: () => {
    throw new Error('QuotaExceededError')
  },
  removeItem: () => {
    throw new Error('denied')
  },
  key: () => {
    throw new Error('denied')
  },
  get length(): number {
    throw new Error('denied')
  },
}

const layout = editState().shelves

describe('local draft (decision 5, AC-edit-16)', () => {
  it('AC-edit-16: the key carries the area and the layout version', () => {
    expect(draftKey(7, 3)).toBe('edit:area:7:v3')
  })

  it('AC-edit-16: writes and reads back the layout with its time', () => {
    const storage = memoryStorage()
    expect(writeDraft(storage, 7, 3, layout, 1_700_000_000_000)).toBe(true)
    expect(storage.data.has('edit:area:7:v3')).toBe(true)
    expect(readDraft(storage, 7, 3)).toEqual({ savedAt: 1_700_000_000_000, layout })
    // otra versión no es este borrador
    expect(readDraft(storage, 7, 4)).toBeNull()
  })

  it('AC-edit-16: clearDraft removes it', () => {
    const storage = memoryStorage()
    writeDraft(storage, 7, 3, layout)
    clearDraft(storage, 7, 3)
    expect(readDraft(storage, 7, 3)).toBeNull()
  })

  it('AC-edit-16: drafts of other versions of the same room are removed and counted', () => {
    const storage = memoryStorage()
    writeDraft(storage, 7, 1, layout)
    writeDraft(storage, 7, 2, layout)
    writeDraft(storage, 7, 3, layout)
    writeDraft(storage, 8, 1, layout) // otra sala: no se toca
    storage.setItem('otra-cosa', 'x')
    expect(purgeStaleDrafts(storage, 7, 3)).toBe(2)
    expect([...storage.data.keys()].sort()).toEqual([
      'edit:area:7:v3',
      'edit:area:8:v1',
      'otra-cosa',
    ])
  })

  it('AC-edit-16: a corrupt draft is dropped instead of breaking the editor', () => {
    const storage = memoryStorage()
    storage.setItem(draftKey(7, 3), '{no es json')
    expect(readDraft(storage, 7, 3)).toBeNull()
    expect(storage.data.has(draftKey(7, 3))).toBe(false)
    storage.setItem(draftKey(7, 3), JSON.stringify({ savedAt: 'ayer', layout: 'x' }))
    expect(readDraft(storage, 7, 3)).toBeNull()
  })

  it('AC-edit-16: without a working localStorage nothing throws', () => {
    expect(writeDraft(brokenStorage, 7, 3, layout)).toBe(false)
    expect(readDraft(brokenStorage, 7, 3)).toBeNull()
    expect(() => clearDraft(brokenStorage, 7, 3)).not.toThrow()
    expect(purgeStaleDrafts(brokenStorage, 7, 3)).toBe(0)
    // en Node no hay window: no hay almacenamiento
    expect(getDraftStorage()).toBeNull()
  })
  it('AC-edit-16: inspectDrafts offers a draft of this version only if it differs from the saved layout', () => {
    const storage = memoryStorage()
    const same = (l: unknown) => JSON.stringify(l) === JSON.stringify(layout)
    expect(inspectDrafts(storage, 7, 3, same)).toEqual({ offer: null, redundant: false, stale: 0 })

    const changed = layout.map((s, i) => (i === 0 ? { ...s, grid: { ...s.grid, y: 30 } } : s))
    writeDraft(storage, 7, 3, changed, 5)
    writeDraft(storage, 7, 1, layout)
    const found = inspectDrafts(storage, 7, 3, same)
    expect(found).toEqual({ offer: { savedAt: 5, layout: changed }, redundant: false, stale: 1 })
    // solo mira: no borra nada
    expect(storage.data.size).toBe(2)

    writeDraft(storage, 7, 3, layout)
    expect(inspectDrafts(storage, 7, 3, same)).toMatchObject({ offer: null, redundant: true })
    expect(inspectDrafts(null, 7, 3, same)).toEqual({ offer: null, redundant: false, stale: 0 })
    expect(inspectDrafts(brokenStorage, 7, 3, same)).toEqual({
      offer: null,
      redundant: false,
      stale: 0,
    })
  })
})
