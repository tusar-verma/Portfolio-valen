import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

let docInfo: { id?: number | string; data?: Record<string, unknown> } = {}

vi.mock('@payloadcms/ui', () => ({
  useDocumentInfo: () => docInfo,
}))

import { PlaceInMuseum } from './PlaceInMuseum'

afterEach(() => {
  cleanup()
  docInfo = {}
})

describe('PlaceInMuseum (AC-flow-33)', () => {
  it('AC-flow-33: a saved published work offers "Ubicar en su sala" and "Ver en el museo"', () => {
    docInfo = { id: 12, data: { status: 'published', slug: 'mi-obra' } }
    render(<PlaceInMuseum />)
    expect(screen.getByRole('link', { name: 'Ubicar en su sala' }).getAttribute('href')).toBe(
      '/editar/ubicar?obra=12',
    )
    expect(screen.getByRole('link', { name: 'Ver en el museo' }).getAttribute('href')).toBe(
      '/obra/mi-obra',
    )
    expect(screen.queryByRole('link', { name: 'Restaurar y ubicar' })).toBeNull()
  })

  it('AC-flow-33 R-16: a draft offers "Ubicar en su sala" but not "Ver en el museo" (its page is 404)', () => {
    docInfo = { id: 12, data: { status: 'draft', slug: 'mi-obra' } }
    render(<PlaceInMuseum />)
    expect(screen.getByRole('link', { name: 'Ubicar en su sala' })).toBeTruthy()
    expect(screen.queryByRole('link', { name: 'Ver en el museo' })).toBeNull()
  })

  it('AC-flow-33: an archived work offers "Restaurar y ubicar" with restaurar=1', () => {
    docInfo = { id: 12, data: { status: 'archived', slug: 'mi-obra' } }
    render(<PlaceInMuseum />)
    expect(screen.getByRole('link', { name: 'Restaurar y ubicar' }).getAttribute('href')).toBe(
      '/editar/ubicar?obra=12&restaurar=1',
    )
    expect(screen.queryByRole('link', { name: 'Ubicar en su sala' })).toBeNull()
    expect(screen.queryByRole('link', { name: 'Ver en el museo' })).toBeNull()
  })

  it('AC-flow-33: an unsaved work shows nothing', () => {
    docInfo = { id: undefined, data: {} }
    const { container } = render(<PlaceInMuseum />)
    expect(container.innerHTML).toBe('')
  })

  it('AC-flow-33: the saved slug is encoded; without slug there is no "Ver en el museo"', () => {
    docInfo = { id: 3, data: { status: 'published', slug: 'sala uno' } }
    const { unmount } = render(<PlaceInMuseum />)
    expect(screen.getByRole('link', { name: 'Ver en el museo' }).getAttribute('href')).toBe(
      '/obra/sala%20uno',
    )
    unmount()
    docInfo = { id: 3, data: { status: 'published', slug: '' } }
    render(<PlaceInMuseum />)
    expect(screen.queryByRole('link', { name: 'Ver en el museo' })).toBeNull()
  })

  it('AC-flow-33: links are plain anchors (no prefetch)', () => {
    docInfo = { id: 3, data: { status: 'published', slug: 'x' } }
    render(<PlaceInMuseum />)
    for (const a of screen.getAllByRole('link')) expect(a.tagName).toBe('A')
  })
})
