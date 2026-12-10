import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'

import { StorageEditActions } from './StorageEditActions'

afterEach(cleanup)

describe('StorageEditActions (AC-flow-35)', () => {
  it('AC-flow-35: each stored work offers Restaurar → /editar/ubicar?obra=ID&restaurar=1', () => {
    render(
      <StorageEditActions
        works={[
          { id: 3, title: 'Uno' },
          { id: 8, title: 'Dos' },
        ]}
      />,
    )
    expect(screen.getByRole('link', { name: 'Restaurar «Uno»' }).getAttribute('href')).toBe(
      '/editar/ubicar?obra=3&restaurar=1',
    )
    expect(screen.getByRole('link', { name: 'Restaurar «Dos»' }).getAttribute('href')).toBe(
      '/editar/ubicar?obra=8&restaurar=1',
    )
  })

  it('AC-flow-35: an empty depósito draws nothing', () => {
    const { container } = render(<StorageEditActions works={[]} />)
    expect(container.innerHTML).toBe('')
  })
})
