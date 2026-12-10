import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'

import { contentStatusLabel, StatusBadge } from './StatusBadge'

afterEach(cleanup)

describe('StatusBadge (R-16)', () => {
  it('R-16: draft and archived carry a label; published carries none', () => {
    expect(contentStatusLabel('draft')).toBe('Borrador')
    expect(contentStatusLabel('archived')).toBe('Archivada')
    expect(contentStatusLabel('published')).toBeNull()
  })

  it('R-16: renders a small plaque marked for the editor', () => {
    render(<StatusBadge label="Borrador" style={{ left: 4 }} />)
    const badge = screen.getByText('Borrador')
    expect(badge.hasAttribute('data-status-badge')).toBe(true)
    expect(badge.className).toContain('ctx-plaque')
    expect(badge.style.left).toBe('4px')
  })
})
