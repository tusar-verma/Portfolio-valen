import { act, cleanup, fireEvent, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn() }),
  usePathname: () => '/area/pintura',
}))

import { editState } from '../lib/test-fixtures'
import { installMemoryStorage, mockMatchMedia, renderEditor } from '../lib/test-render'

beforeEach(() => {
  installMemoryStorage()
  mockMatchMedia(true)
})
afterEach(cleanup)

const tool = () => screen.getByRole('button', { name: /^Escondites/ })
const layer = (c: HTMLElement) => c.querySelector<HTMLElement>('[data-spots-layer]')
const markers = (c: HTMLElement) => c.querySelectorAll<HTMLElement>('[data-area-spot]')

describe('SpotsLayer (F-14, P5.T7)', () => {
  it('AC-mas-11: the tool shows the layer; a click adds a spot; arrows move it; Supr deletes it', () => {
    const onSave = vi.fn()
    const { container } = renderEditor(editState(), { onSave })
    expect(layer(container)).toBeNull()
    fireEvent.click(tool())
    expect(tool().getAttribute('aria-pressed')).toBe('true')
    fireEvent.pointerDown(layer(container)!, { clientX: 0, clientY: 0 })
    expect(markers(container)).toHaveLength(1)
    expect(container.querySelector('[data-dirty]')).not.toBeNull()
    const spot = markers(container)[0]!
    const before = spot.style.left
    fireEvent.keyDown(spot, { key: 'ArrowRight', shiftKey: true })
    expect(markers(container)[0]!.style.left).not.toBe(before)
    // el lado, desde el panel
    const panel = container.querySelector('[data-spot-panel]') as HTMLElement
    fireEvent.change(within(panel).getByLabelText(/Se asoma desde/), {
      target: { value: 'bottom' },
    })
    expect(markers(container)[0]!.getAttribute('aria-label')).toMatch(/abajo/)
    fireEvent.keyDown(markers(container)[0]!, { key: 'Delete' })
    expect(markers(container)).toHaveLength(0)
    expect(container.querySelector('[data-dirty]')).toBeNull()
  })

  it('AC-mas-11: saving sends the spots with the layout only when they changed', async () => {
    const initial = editState({ mascotSpots: [{ x: 10, y: 20, side: 'left' }] })
    const onSave = vi.fn(async () => ({
      ok: true as const,
      state: { ...initial, mascotSpots: [{ x: 10, y: 20, side: 'right' as const }] },
    }))
    const { container } = renderEditor(initial, { onSave })
    fireEvent.click(tool())
    expect(markers(container)).toHaveLength(1)
    fireEvent.click(markers(container)[0]!)
    const panel = container.querySelector('[data-spot-panel]') as HTMLElement
    fireEvent.change(within(panel).getByLabelText(/Se asoma desde/), { target: { value: 'right' } })
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Guardar' }))
    })
    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({ mascotSpots: [{ x: 10, y: 20, side: 'right' }] }),
    )
    expect(container.querySelector('[data-dirty]')).toBeNull()
  })

  it('"Descartar" also brings the spots back to what was saved', () => {
    const { container } = renderEditor(
      editState({ mascotSpots: [{ x: 10, y: 20, side: 'left' }] }),
      {
        onSave: vi.fn(),
      },
    )
    fireEvent.click(tool())
    fireEvent.pointerDown(layer(container)!, { clientX: 0, clientY: 0 })
    expect(markers(container)).toHaveLength(2)
    fireEvent.click(screen.getByRole('button', { name: 'Descartar' }))
    expect(markers(container)).toHaveLength(1)
  })
})
