import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const m = vi.hoisted(() => ({ save: vi.fn() }))

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  usePathname: () => '/',
}))
vi.mock('@/server/actions/entrance', () => ({ saveEntranceScene: m.save }))

import { visual } from '@/components/museum/lib/test-fixtures'
import type { EntranceEditState } from '@/server/entrance/edit-state'

import { installMemoryStorage, mockMatchMedia } from '../lib/test-render'
import { entranceDraftKey } from './draft'
import { EntranceEditor } from './EntranceEditor'

function editState(over: Partial<EntranceEditState> = {}): EntranceEditState {
  return {
    doc: {
      scene: {
        aspect: '16/9',
        bleed: 0,
        layers: [
          {
            depth: 0,
            objects: [{ visual: 1, x: 45, y: 90, width: 10, z: 0, link: '/museo' }],
          },
        ],
      },
      mascotSpots: [],
      mascotEnabled: true,
    },
    layoutVersion: 2,
    areas: [{ id: 1, name: 'Pintura', slug: 'pintura', status: 'active' }],
    storageEnabled: false,
    visuals: { 1: visual(1, undefined, { name: 'Puerta del museo' }), 2: visual(2) },
    library: [1, 2],
    // cuadrados: alto% = ancho × 16/9
    ratios: { 1: 1, 2: 1 },
    issues: [],
    ...over,
  }
}

let storage: ReturnType<typeof installMemoryStorage>
beforeEach(() => {
  storage = installMemoryStorage()
  mockMatchMedia(true)
  m.save.mockReset()
})
afterEach(cleanup)

const live = () => document.querySelector('[data-editor-live]')!.textContent
const root = () => document.querySelector('[data-entrance-editor]') as HTMLElement
const item = (key: string) =>
  document.querySelector(`[data-entrance-item="${key}"]`) as HTMLButtonElement
const saveButton = () => screen.getByRole('button', { name: 'Guardar' })
const key = (k: string, init: KeyboardEventInit = {}) =>
  act(() => {
    fireEvent.keyDown(window, { key: k, ...init })
  })

describe('EntranceEditor', () => {
  it('AC-ee-12: everything by keyboard (layers panel, arrows, inspector) and the live region announces it', () => {
    render(<EntranceEditor initial={editState()} />)
    fireEvent.click(item('0:0'))
    expect(item('0:0').getAttribute('aria-pressed')).toBe('true')
    key('ArrowRight')
    expect(live()).toMatch(/Puerta del museo: x 45,5 %|Puerta del museo: x 45.5 %/)
    key('ArrowUp', { shiftKey: true })
    expect(live()).toMatch(/base 88 %/)
    key('ArrowRight', { altKey: true })
    expect(live()).toMatch(/ancho 10.5 %/)
    expect(root().hasAttribute('data-dirty')).toBe(true)
    // inspector: el campo X se confirma con Enter
    const x = within(
      document.querySelector('[data-inspector="object"]') as HTMLElement,
    ).getByLabelText('X (%)')
    fireEvent.change(x, { target: { value: '20' } })
    fireEvent.keyDown(x, { key: 'Enter' })
    expect(live()).toMatch(/x 20 %/)
    // duplicar y quitar con teclado
    key('d', { ctrlKey: true })
    expect(item('0:1')).toBeTruthy()
    key('Delete')
    expect(item('0:1')).toBeNull()
    // deshacer / rehacer
    key('z', { ctrlKey: true })
    expect(item('0:1')).toBeTruthy()
    key('y', { ctrlKey: true })
    expect(item('0:1')).toBeNull()
    key('Escape')
    expect(document.querySelector('[data-inspector="scene"]')).toBeTruthy()
  })

  it('AC-ee-12: in the layers panel ↑/↓ change the depth inside the layer', () => {
    const state = editState()
    state.doc.scene.layers[0]!.objects.push({
      visual: 2,
      x: 10,
      y: 90,
      width: 10,
      z: 1,
      link: null,
    })
    render(<EntranceEditor initial={state} />)
    // de adelante hacia atrás: primero el de z 1
    const names = () =>
      [...document.querySelectorAll('[data-entrance-item]')].map((b) =>
        b.getAttribute('data-entrance-item'),
      )
    expect(names()).toEqual(['0:1', '0:0'])
    fireEvent.keyDown(item('0:0'), { key: 'ArrowUp' })
    expect(names()).toEqual(['0:0', '0:1'])
  })

  it('AC-ee-10: with an error Save is disabled and the panel lists it; fixing it enables Save', () => {
    render(<EntranceEditor initial={editState()} />)
    fireEvent.click(item('0:0'))
    // un link externo: ES-03
    fireEvent.change(document.querySelector('[data-link-select]')!, {
      target: { value: '__other__' },
    })
    const text = document.querySelector('[data-link-text]') as HTMLInputElement
    fireEvent.change(text, { target: { value: 'https://otro.sitio' } })
    fireEvent.keyDown(text, { key: 'Enter' })
    expect(document.querySelector('[data-issue="ES-03"]')).toBeTruthy()
    expect(saveButton()).toHaveProperty('disabled', true)
    fireEvent.change(document.querySelector('[data-link-select]')!, { target: { value: '/museo' } })
    expect(document.querySelector('[data-issue="ES-03"]')).toBeNull()
    fireEvent.change(document.querySelector('[data-link-select]')!, {
      target: { value: '/area/pintura' },
    })
    expect(saveButton()).toHaveProperty('disabled', false)
    // sin link al museo: solo un aviso (ES-05)
    expect(document.querySelector('[data-issue="ES-05"]')?.getAttribute('data-level')).toBe(
      'warning',
    )
  })

  it('saving calls saveEntranceScene with the version and marks it saved; CONFLICT opens the dialog', async () => {
    const state = editState()
    m.save.mockResolvedValueOnce({
      ok: true,
      layoutVersion: 3,
      alreadySaved: false,
      warnings: [],
      state: { ...state, layoutVersion: 3, doc: { ...state.doc, mascotEnabled: false } },
    })
    render(<EntranceEditor initial={state} />)
    fireEvent.click(screen.getByLabelText('Bichito en la entrada'))
    await act(async () => {
      fireEvent.click(saveButton())
    })
    expect(m.save).toHaveBeenCalledWith(
      expect.objectContaining({ expectedVersion: 2, mascotEnabled: false }),
    )
    expect(root().hasAttribute('data-dirty')).toBe(false)
    expect(live()).toBe('Guardado.')

    m.save.mockResolvedValueOnce({ ok: false, code: 'CONFLICT', message: 'x' })
    fireEvent.click(screen.getByLabelText('Bichito en la entrada'))
    await act(async () => {
      fireEvent.click(saveButton())
    })
    expect(
      document.querySelector(
        '[data-modal="entrance-conflict"], [data-dialog="entrance-conflict"]',
      ) ?? screen.getByText(/La entrada cambió/),
    ).toBeTruthy()
  })

  it('AC-ee-14: the Escondites tool adds spots; arrows move them; Supr deletes', () => {
    render(<EntranceEditor initial={editState()} />)
    fireEvent.click(screen.getByRole('button', { name: /^Escondites/ }))
    const canvas = document.querySelector('[data-entrance-canvas=""]') as HTMLElement
    fireEvent.pointerDown(canvas, { button: 0, clientX: 0, clientY: 0 })
    expect(document.querySelectorAll('[data-entrance-spot]')).toHaveLength(1)
    expect(screen.getByRole('button', { name: /^Escondites \(1\)/ })).toBeTruthy()
    key('ArrowRight', { shiftKey: true })
    expect(
      within(document.querySelector('[data-inspector="spot"]') as HTMLElement).getByText(/En 55 %/),
    ).toBeTruthy()
    key('Delete')
    expect(document.querySelectorAll('[data-entrance-spot]')).toHaveLength(0)
  })

  it('AC-ee-13: a local draft of this version is offered; Recover restores it', () => {
    const state = editState()
    const draftDoc = structuredClone(state.doc)
    draftDoc.mascotEnabled = false
    storage.setItem(entranceDraftKey(2), JSON.stringify({ savedAt: Date.now(), doc: draftDoc }))
    render(<EntranceEditor initial={state} />)
    const offer = document.querySelector('[data-draft-offer]') as HTMLElement
    fireEvent.click(within(offer).getByRole('button', { name: 'Recuperar' }))
    expect((screen.getByLabelText('Bichito en la entrada') as HTMLInputElement).checked).toBe(false)
    expect(root().hasAttribute('data-dirty')).toBe(true)
  })

  it('AC-ee-11: "Ver como visitante" shows the scene without panels nor handles', () => {
    render(<EntranceEditor initial={editState()} />)
    fireEvent.click(item('0:0'))
    expect(document.querySelector('[data-resize-handle]')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Ver como visitante' }))
    expect(document.querySelector('[data-resize-handle]')).toBeNull()
    expect(document.querySelector('[data-layers-panel]')).toBeNull()
    expect(document.querySelector('[data-entrance-canvas="preview"]')).toBeTruthy()
    // en el editor los objetos no son links
    expect(document.querySelector('[data-entrance-canvas] a')).toBeNull()
  })
})
