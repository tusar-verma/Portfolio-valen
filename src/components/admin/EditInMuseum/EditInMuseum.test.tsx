import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

let docInfo: { id?: number | string; data?: Record<string, unknown> } = {}

vi.mock('@payloadcms/ui', () => ({
  useDocumentInfo: () => docInfo,
}))

import { EditAreaInMuseum, EditEntranceInMuseum, EditMuseumNavLink } from './EditInMuseum'

afterEach(() => {
  cleanup()
  docInfo = {}
})

const link = () => screen.getByRole('link', { name: 'Editar en el museo' })

describe('EditInMuseum (AC-edit-04)', () => {
  it('AC-edit-04: a saved area shows the button with its SAVED slug', () => {
    docInfo = { id: 7, data: { slug: 'pintura', name: 'Pintura' } }
    render(<EditAreaInMuseum />)
    expect(link().getAttribute('href')).toBe('/editar/entrar?a=%2Farea%2Fpintura')
  })

  it('AC-edit-04: a new area (not saved yet) shows nothing', () => {
    docInfo = { id: undefined, data: {} }
    const { container } = render(<EditAreaInMuseum />)
    expect(container.innerHTML).toBe('')
  })

  it('AC-edit-04: a saved area without a slug shows nothing', () => {
    docInfo = { id: 7, data: { slug: '' } }
    const { container } = render(<EditAreaInMuseum />)
    expect(container.innerHTML).toBe('')
  })

  it('AC-edit-04: the slug is encoded in the link', () => {
    docInfo = { id: 7, data: { slug: 'sala uno' } }
    render(<EditAreaInMuseum />)
    expect(link().getAttribute('href')).toBe('/editar/entrar?a=%2Farea%2Fsala%2520uno')
  })

  it('AC-edit-04: the nav link goes to the museum hall', () => {
    render(<EditMuseumNavLink />)
    expect(link().getAttribute('href')).toBe('/editar/entrar?a=%2Fmuseo')
  })

  it('AC-edit-04: both are plain <a> in the same tab (no Next <Link>, no prefetch)', () => {
    docInfo = { id: 7, data: { slug: 'pintura' } }
    render(
      <>
        <EditAreaInMuseum />
        <EditMuseumNavLink />
      </>,
    )
    for (const a of screen.getAllByRole('link', { name: 'Editar en el museo' })) {
      expect(a.tagName).toBe('A')
      expect(a.getAttribute('target')).toBeNull()
      expect(a.hasAttribute('data-prefetch')).toBe(false)
    }
  })

  it('entrance-editor: the Entrada global shows the button to edit the scene at /', () => {
    render(<EditEntranceInMuseum />)
    expect(link().getAttribute('href')).toBe('/editar/entrar?a=%2F')
  })
})
