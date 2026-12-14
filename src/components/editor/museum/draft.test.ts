import { describe, expect, it } from 'vitest'

import { demoMuseum } from '@/domain/museum/demo-museum'

import {
  clearMuseumDraft,
  museumDraftKey,
  purgeOtherMuseumDrafts,
  readMuseumDraft,
  writeMuseumDraft,
} from './draft'

function memory() {
  const m = new Map<string, string>()
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
    key: (i: number) => [...m.keys()][i] ?? null,
    get length() {
      return m.size
    },
    m,
  }
}

describe('museum local draft (AC-pe-14)', () => {
  it('AC-pe-14: writes and reads the draft of the same version', () => {
    const s = memory()
    expect(writeMuseumDraft(s, 3, demoMuseum(), 1000)).toBe(true)
    expect(readMuseumDraft(s, 3)).toEqual({ savedAt: 1000, graph: demoMuseum() })
    expect(readMuseumDraft(s, 4)).toBeNull()
    clearMuseumDraft(s, 3)
    expect(readMuseumDraft(s, 3)).toBeNull()
  })

  it('AC-pe-14: a broken draft is removed; drafts of other versions are purged', () => {
    const s = memory()
    s.setItem(museumDraftKey(2), '{nope')
    expect(readMuseumDraft(s, 2)).toBeNull()
    expect(s.m.has(museumDraftKey(2))).toBe(false)
    s.setItem(museumDraftKey(2), JSON.stringify({ savedAt: 1, graph: { nodes: 1 } }))
    expect(readMuseumDraft(s, 2)).toBeNull()
    writeMuseumDraft(s, 1, demoMuseum())
    writeMuseumDraft(s, 5, demoMuseum())
    s.setItem('otra:cosa', 'x')
    expect(purgeOtherMuseumDrafts(s, 5)).toBe(1)
    expect([...s.m.keys()].sort()).toEqual([museumDraftKey(5), 'otra:cosa'])
  })

  it('never throws when the storage fails', () => {
    const bad = {
      getItem: () => {
        throw new Error('x')
      },
      setItem: () => {
        throw new Error('x')
      },
      removeItem: () => {
        throw new Error('x')
      },
      key: () => {
        throw new Error('x')
      },
      length: 1,
    }
    expect(writeMuseumDraft(bad, 1, demoMuseum())).toBe(false)
    expect(readMuseumDraft(bad, 1)).toBeNull()
    expect(() => clearMuseumDraft(bad, 1)).not.toThrow()
    expect(purgeOtherMuseumDrafts(bad, 1)).toBe(0)
  })
})
