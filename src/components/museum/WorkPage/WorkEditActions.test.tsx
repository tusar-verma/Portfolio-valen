import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'

import { WorkEditActions } from './WorkEditActions'

afterEach(cleanup)

const link = (name: string) => screen.queryByRole('link', { name })

describe('WorkEditActions (AC-flow-35)', () => {
  it('AC-flow-35: without its own shelf it offers "Ubicar en su sala"', () => {
    render(
      <WorkEditActions work={{ id: 4, status: 'published', hasShelf: false, areaSlug: 'sala' }} />,
    )
    expect(link('Ubicar en su sala')?.getAttribute('href')).toBe('/editar/ubicar?obra=4')
    expect(link('Ver en su sala')).toBeNull()
  })

  it('AC-flow-35: with its own shelf it offers "Ver en su sala"', () => {
    render(
      <WorkEditActions work={{ id: 4, status: 'published', hasShelf: true, areaSlug: 'sala' }} />,
    )
    expect(link('Ver en su sala')?.getAttribute('href')).toBe('/editar/ubicar?obra=4')
    expect(link('Ubicar en su sala')).toBeNull()
  })

  it('AC-flow-35: an archived work offers "Restaurar y ubicar"', () => {
    render(
      <WorkEditActions work={{ id: 4, status: 'archived', hasShelf: false, areaSlug: 'sala' }} />,
    )
    expect(link('Restaurar y ubicar')?.getAttribute('href')).toBe(
      '/editar/ubicar?obra=4&restaurar=1',
    )
  })

  it('AC-flow-35: it is a labelled toolbar of plain anchors', () => {
    render(<WorkEditActions work={{ id: 4, status: 'draft', hasShelf: false, areaSlug: 'sala' }} />)
    expect(screen.getByRole('toolbar', { name: 'Acciones de la obra' })).toBeTruthy()
  })

  it('AC-flow-35 F-07: with its own shelf it offers "Archivar…" into its room', () => {
    render(
      <WorkEditActions work={{ id: 4, status: 'published', hasShelf: true, areaSlug: 'sala' }} />,
    )
    expect(link('Archivar…')?.getAttribute('href')).toBe('/area/sala?archivar=obra:4')
  })

  it('AC-flow-35 F-07: no "Archivar…" without own shelf, archived, or without area', () => {
    const { unmount } = render(
      <WorkEditActions work={{ id: 4, status: 'published', hasShelf: false, areaSlug: 'sala' }} />,
    )
    expect(link('Archivar…')).toBeNull()
    unmount()
    const second = render(
      <WorkEditActions work={{ id: 4, status: 'archived', hasShelf: true, areaSlug: 'sala' }} />,
    )
    expect(link('Archivar…')).toBeNull()
    second.unmount()
    render(<WorkEditActions work={{ id: 4, status: 'draft', hasShelf: true, areaSlug: '' }} />)
    expect(link('Archivar…')).toBeNull()
  })
})
