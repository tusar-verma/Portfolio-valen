import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const m = vi.hoisted(() => ({ save: vi.fn(), refresh: vi.fn() }))

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), refresh: m.refresh }),
  usePathname: () => '/museo',
}))
vi.mock('@/server/actions/museum', () => ({ saveMuseumGraph: m.save }))
// la vista 3D no se prueba acá (jsdom no tiene WebGL)
vi.mock('next/dynamic', () => ({ default: () => () => null }))

import { seedMuseum } from '@/domain/museum/seed'
import type { MuseumContext } from '@/domain/museum/types'
import type { MuseumEditState } from '@/server/museum/edit-state'

import { installMemoryStorage, mockMatchMedia } from '../lib/test-render'
import { museumDraftKey } from './draft'
import { MuseumEditor } from './MuseumEditor'

const ctx: MuseumContext = {
  areas: [
    { id: 1, name: 'Pintura', status: 'active' },
    { id: 2, name: 'Dibujo', status: 'active' },
  ],
  storage: { enabled: false },
  visuals: [],
}

function editState(over: Partial<MuseumEditState> = {}): MuseumEditState {
  return {
    graph: seedMuseum(ctx),
    layoutVersion: 3,
    generated: false,
    ctx,
    areas: [
      { id: 1, name: 'Pintura', slug: 'pintura', status: 'active' },
      { id: 2, name: 'Dibujo', slug: 'dibujo', status: 'active' },
    ],
    storageEnabled: false,
    visuals: [],
    doors: [],
    issues: [],
    ...over,
  }
}

const editor = () => screen.getByRole('region', { name: 'Editor del museo' })
const saveButton = () => editor().querySelector<HTMLButtonElement>('[data-save]')!
const live = () => editor().querySelector('[data-editor-live]')!.textContent
const treeNode = (id: string) => editor().querySelector<HTMLElement>(`[data-tree-node="${id}"]`)!

let storage: Storage
beforeEach(() => {
  storage = installMemoryStorage()
  mockMatchMedia(true)
  m.save.mockReset()
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

describe('MuseumEditor', () => {
  it('AC-pe-05: with a validateMuseum error Save is disabled and Problems lists it; fixing it enables Save', () => {
    render(<MuseumEditor initial={editState()} onClose={() => {}} />)
    expect(saveButton().disabled).toBe(true) // sin cambios
    // borrar el pasillo de la entrada deja el resto del museo sin llegar (MG-07) → error
    const hall = editor().querySelector<HTMLElement>('[data-tree-edge="entrada"]')!
    fireEvent.click(hall)
    fireEvent.keyDown(hall, { key: 'Delete' })
    const problems = editor().querySelector('[data-problems]')!
    expect(within(problems as HTMLElement).getAllByText(/Error/).length).toBeGreaterThan(0)
    expect(saveButton().disabled).toBe(true)
    expect(saveButton().textContent).toMatch(/Hay \d+ problemas? para resolver/)
    // deshacer: vuelve a un museo sin errores (pero sin cambios: Guardar sigue apagado)
    fireEvent.keyDown(editor(), { key: 'z', ctrlKey: true })
    expect(saveButton().textContent).toBe('Guardar')
  })

  it('AC-pe-05: with only warnings Save is enabled', () => {
    render(<MuseumEditor initial={editState()} onClose={() => {}} />)
    // quitar la puerta de Pintura deja un área activa sin puerta (aviso MG-10)
    const door = editor().querySelector<HTMLElement>('[data-tree-fixture]')!
    fireEvent.click(door)
    fireEvent.keyDown(door, { key: 'Delete' })
    expect(
      within(editor().querySelector('[data-problems]') as HTMLElement).getAllByText(/Aviso/).length,
    ).toBeGreaterThan(0)
    expect(saveButton().disabled).toBe(false)
  })

  it('AC-pe-13: keyboard only — select from the List, move with arrows, cut, undo — and the live region announces', () => {
    render(<MuseumEditor initial={editState()} onClose={() => {}} />)
    const node = treeNode('oeste')
    fireEvent.click(node)
    expect(node.getAttribute('aria-pressed')).toBe('true')
    expect(editor().querySelector('[data-inspector="node"]')).not.toBeNull()
    fireEvent.keyDown(node, { key: 'ArrowUp' })
    expect(live()).toMatch(/Cruce movido a x -2800, z -2700|pasó a curva/)
    // un tramo: C lo corta
    const edge = editor().querySelector<HTMLElement>('[data-tree-edge="entrada"]')!
    fireEvent.click(edge)
    fireEvent.keyDown(edge, { key: 'c' })
    expect(live()).toMatch(/Tramo cortado/)
    expect(editor().querySelector('[data-tree-edge="entrada"]')).toBeNull()
    fireEvent.keyDown(editor(), { key: 'z', ctrlKey: true })
    expect(live()).toBe('Deshecho')
    expect(editor().querySelector('[data-tree-edge="entrada"]')).not.toBeNull()
  })

  it('AC-pe-13: U opens "Unir" and joining from the dialog adds a hall', () => {
    render(<MuseumEditor initial={editState()} onClose={() => {}} />)
    fireEvent.click(editor().querySelector('[data-library="node"]')!)
    const added = [...editor().querySelectorAll<HTMLElement>('[data-tree-node]')].at(-1)!
    fireEvent.keyDown(added, { key: 'u' })
    const dialog = document.querySelector('[data-connect-dialog]') as HTMLElement
    expect(dialog).not.toBeNull()
    const before = editor().querySelectorAll('[data-tree-edge]').length
    fireEvent.click(within(dialog).getByRole('button', { name: 'Unir' }))
    expect(editor().querySelectorAll('[data-tree-edge]').length).toBe(before + 1)
  })

  it('AC-pe-10: saving calls the action with the version and the graph, then marks it saved', async () => {
    const initial = editState()
    m.save.mockImplementation(async (input: { graph: unknown }) => ({
      ok: true,
      layoutVersion: 4,
      alreadySaved: false,
      state: { ...initial, graph: input.graph, layoutVersion: 4 },
      warnings: [],
    }))
    render(<MuseumEditor initial={initial} onClose={() => {}} />)
    fireEvent.click(treeNode('oeste'))
    fireEvent.keyDown(treeNode('oeste'), { key: 'ArrowUp' })
    await act(async () => {
      fireEvent.click(saveButton())
    })
    expect(m.save).toHaveBeenCalledWith({
      expectedVersion: 3,
      graph: expect.objectContaining({ schema: 1 }),
    })
    expect(live()).toMatch(/Guardado/)
    expect(saveButton().disabled).toBe(true)
    expect(m.refresh).toHaveBeenCalled()
  })

  it('AC-pe-12: a CONFLICT opens the reload dialog', async () => {
    m.save.mockResolvedValue({ ok: false, code: 'CONFLICT', message: 'x' })
    const reload = vi.fn()
    render(<MuseumEditor initial={editState()} onClose={() => {}} onReload={reload} />)
    fireEvent.click(treeNode('oeste'))
    fireEvent.keyDown(treeNode('oeste'), { key: 'ArrowUp' })
    await act(async () => {
      fireEvent.keyDown(editor(), { key: 's', ctrlKey: true })
    })
    const dialog = document.querySelector('[data-museum-conflict]') as HTMLElement
    expect(dialog).not.toBeNull()
    fireEvent.click(within(dialog).getByRole('button', { name: 'Recargar el museo' }))
    expect(reload).toHaveBeenCalled()
  })

  it('AC-pe-14: a draft of the same version offers "Recuperar"; one of another version is purged with a notice', () => {
    const changed = seedMuseum(ctx)
    changed.nodes[1]!.name = 'Recuperado'
    storage.setItem(museumDraftKey(3), JSON.stringify({ savedAt: Date.now(), graph: changed }))
    storage.setItem(museumDraftKey(1), JSON.stringify({ savedAt: 1, graph: changed }))
    render(<MuseumEditor initial={editState()} onClose={() => {}} />)
    expect(storage.getItem(museumDraftKey(1))).toBeNull()
    expect(live()).toMatch(/otra versión/)
    const offer = editor().querySelector('[data-draft-offer]') as HTMLElement
    fireEvent.click(within(offer).getByRole('button', { name: 'Recuperar' }))
    expect(editor().textContent).toContain('Recuperado')
  })

  it('AC-pe-14: changes are written to the local draft after ~500 ms', () => {
    vi.useFakeTimers()
    render(<MuseumEditor initial={editState()} onClose={() => {}} />)
    fireEvent.click(treeNode('oeste'))
    fireEvent.keyDown(treeNode('oeste'), { key: 'ArrowUp' })
    expect(storage.getItem(museumDraftKey(3))).toBeNull()
    act(() => {
      vi.advanceTimersByTime(600)
    })
    expect(storage.getItem(museumDraftKey(3))).not.toBeNull()
  })

  it('AC-mas-12 F-14: "+ Escondite" places a spot from the dialog; the inspector changes its side; Supr deletes it', () => {
    render(<MuseumEditor initial={editState()} onClose={() => {}} />)
    const spots = () => editor().querySelectorAll<HTMLElement>('[data-tree-spot]')
    const before = spots().length
    fireEvent.click(editor().querySelector('[data-library="spot"]')!)
    const dialog = document.querySelector('[data-place-dialog]') as HTMLElement
    fireEvent.click(within(dialog).getByRole('button', { name: 'Ubicar' }))
    expect(spots().length).toBe(before + 1)
    const spot = [...spots()].at(-1)!
    expect(spot.getAttribute('aria-pressed')).toBe('true')
    expect(screen.getByRole('button', { name: 'Bichito' }).getAttribute('aria-pressed')).toBe(
      'true',
    )
    const inspector = editor().querySelector('[data-inspector="spot"]') as HTMLElement
    fireEvent.change(within(inspector).getByLabelText('Se asoma desde'), {
      target: { value: 'bottom' },
    })
    expect((within(inspector).getByLabelText('Se asoma desde') as HTMLSelectElement).value).toBe(
      'bottom',
    )
    fireEvent.click(within(inspector).getByRole('button', { name: 'Probar' }))
    fireEvent.keyDown(spot, { key: 'Delete' })
    expect(spots().length).toBe(before)
  })
})
