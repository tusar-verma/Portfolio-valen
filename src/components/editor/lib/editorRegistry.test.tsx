import { cleanup, fireEvent, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn() }),
  usePathname: () => '/area/pintura',
}))

import { registeredKinds } from '@/components/museum/lib/blockRegistry'

import { getEditorEntry, registeredEditorKinds } from './editorRegistry'
import { installMemoryStorage, mockMatchMedia, renderEditor } from './test-render'

beforeEach(() => {
  installMemoryStorage()
  mockMatchMedia(true)
})
afterEach(cleanup)

describe('editorRegistry (A-45)', () => {
  it('AC-edit-44: every kind of blockRegistry has an entry in editorRegistry', () => {
    for (const kind of registeredKinds()) expect(getEditorEntry(kind), kind).toBeDefined()
    expect(registeredEditorKinds().sort()).toEqual(registeredKinds().sort())
  })

  it('AC-edit-44: work has no controls of its own; series brings maxVisible + order', () => {
    expect(getEditorEntry('work')!.EditorControls).toBeNull()
    expect(getEditorEntry('series')!.EditorControls).not.toBeNull()
    expect(
      getEditorEntry('series')!.schema.safeParse({ maxVisible: 2, order: [1, 2] }).success,
    ).toBe(true)
    expect(getEditorEntry('series')!.schema.safeParse({ maxVisible: 0, order: [] }).success).toBe(
      false,
    )
  })

  it('AC-edit-44: a kind without own controls shows only the common sections of the panel', () => {
    const { container } = renderEditor()
    fireEvent.click(container.querySelector('[data-edit-shelf="1"]')!)
    const panel = document.querySelector<HTMLElement>('[data-shelf-panel]')!
    expect(panel.getAttribute('aria-label')).toBe('Estante «Paisaje»')
    expect(within(panel).getByText('Estante de obra')).toBeTruthy()
    expect(panel.querySelector('[data-series-controls]')).toBeNull()
    expect(within(panel).getByRole('button', { name: 'Quitar estante' })).toBeTruthy()
  })
})
