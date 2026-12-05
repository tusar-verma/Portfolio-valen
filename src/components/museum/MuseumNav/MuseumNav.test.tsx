/* eslint-disable @next/next/no-html-link-for-pages -- los tests usan <a> planos */
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'

import { MAIN_ID, MuseumNav, SkipLink } from './MuseumNav'

afterEach(cleanup)

describe('MuseumNav', () => {
  it('A-15: is <nav aria-label="Recorrido"> with "Museo" always linking to /museo', () => {
    render(<MuseumNav />)
    const nav = screen.getByRole('navigation', { name: 'Recorrido' })
    expect(nav.querySelector('a[href="/museo"]')!.textContent).toBe('Museo')
    expect(nav.querySelectorAll('a')).toHaveLength(1)
  })

  it('A-15: the contextual "← volver" link appears when given', () => {
    render(<MuseumNav back={{ href: '/area/pintura', label: '← Pintura' }} />)
    expect(screen.getByRole('link', { name: '← Pintura' }).getAttribute('href')).toBe(
      '/area/pintura',
    )
  })

  it('A-15: the skip link comes first and points at the main landmark id', () => {
    const { container } = render(<MuseumNav />)
    const first = container.querySelector('a')!
    expect(first.textContent).toBe('Saltar al contenido')
    expect(first.getAttribute('href')).toBe(`#${MAIN_ID}`)
  })

  it('SkipLink alone is what the entrance uses (no nav there)', () => {
    const { container } = render(<SkipLink />)
    expect(container.querySelector('nav')).toBeNull()
    expect(container.querySelector('a')!.getAttribute('href')).toBe('#contenido')
  })
})

describe('MuseumNav slot', () => {
  it('AC-series-10: the slot renders inside the list and marks the default back as replaceable', () => {
    const { container } = render(
      <MuseumNav
        back={{ href: '/museo', label: '← Museo' }}
        slot={
          <li data-override-back>
            <a href="/area/pintura">← Pintura</a>
          </li>
        }
      />,
    )
    expect(container.querySelector('li[data-default-back]')).not.toBeNull()
    expect(container.querySelector('ul li[data-override-back] a')!.getAttribute('href')).toBe(
      '/area/pintura',
    )
  })
})
