import fs from 'node:fs'
import path from 'node:path'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'

import { DoorLink } from './DoorLink'
import { visual } from '../lib/test-fixtures'

afterEach(cleanup)

describe('DoorLink', () => {
  it('AC-hall-05: the door is a real <a href> named after the area', () => {
    render(<DoorLink name="Sala de pintura" href="/area/pintura" visual={visual(1)} />)
    const link = screen.getByRole('link', { name: 'Sala de pintura' })
    expect(link.tagName).toBe('A')
    expect(link.getAttribute('href')).toBe('/area/pintura')
  })

  it('AC-hall-05: the drawing is decorative, so the link name is the area name only', () => {
    const { container } = render(<DoorLink name="Pintura" href="/area/p" visual={visual(1)} />)
    expect(container.querySelector('img')!.getAttribute('aria-hidden')).toBe('true')
    expect(container.querySelector('img')!.alt).toBe('')
    expect(container.querySelector('a')!.getAttribute('data-door')).toBe('drawn')
  })

  it('AC-hall-05: Tab order is DOM order (the caller sorts by x); every door is focusable', () => {
    render(
      <>
        <DoorLink name="A" href="/area/a" visual={null} />
        <DoorLink name="B" href="/area/b" visual={null} />
      </>,
    )
    expect(screen.getAllByRole('link').map((a) => a.textContent)).toEqual(['A', 'B'])
    for (const a of screen.getAllByRole('link')) expect(a.getAttribute('tabindex')).not.toBe('-1')
  })

  it('AC-hall-09: an area without a drawn door gets the generic code door with its name', () => {
    const { container } = render(<DoorLink name="Escultura" href="/area/e" visual={null} />)
    expect(container.querySelector('[data-generic-door]')).not.toBeNull()
    expect(container.querySelector('img')).toBeNull()
    expect(screen.getByRole('link', { name: 'Escultura' })).toBeDefined()
    expect(container.querySelector('a')!.getAttribute('data-door')).toBe('code')
  })

  it('AC-hall-09: a visual with no states also falls back to the generic door', () => {
    const { container } = render(<DoorLink name="Foto" href="/area/f" visual={visual(2, [])} />)
    expect(container.querySelector('[data-generic-door]')).not.toBeNull()
  })

  it('AC-hall-10: the name plaque is always rendered (not only on hover or focus)', () => {
    const { container } = render(<DoorLink name="Depósito" href="/deposito" visual={visual(3)} />)
    const plaque = container.querySelector('[data-door-name]')!
    expect(plaque.textContent).toBe('Depósito')
    expect(plaque.classList.contains('ctx-plaque')).toBe(true)
    // el nombre no depende de un estado de CSS: ninguna clase de "solo hover"
    expect(plaque.getAttribute('hidden')).toBeNull()
    expect(plaque.getAttribute('aria-hidden')).toBeNull()
  })

  it('AC-hall-14 / AC-hall-15: ADR 0005 the door scales on hover and focus-visible from its base, square corners, with token only', () => {
    const css = fs.readFileSync(path.join(__dirname, 'DoorLink.module.css'), 'utf8')
    expect(css).toContain('.door:hover .art,')
    expect(css).toContain(
      '.door:focus-visible .generic {\n  transform: scale(var(--door-hover-scale));',
    )
    expect(css).toContain('transform-origin: 50% 100%')
    expect(css).not.toContain('border-radius: var(--space-6)')
    expect(css).not.toContain('rotate')
    const tokens = fs.readFileSync(path.join(__dirname, '../../../styles/tokens.css'), 'utf8')
    expect(tokens).toContain('--door-hover-scale: 1.2;')
    // con movimiento reducido no hay escala
    const reduced = tokens.slice(tokens.indexOf('prefers-reduced-motion: reduce'))
    expect(reduced).toContain('--door-hover-scale: 1;')
  })

  it('AC-hall-16: ADR 0005 the door art sits in a stage that carries its floor contact shadow', () => {
    const { container } = render(<DoorLink name="Pintura" href="/area/p" visual={visual(1)} />)
    const stage = container.querySelector('[data-door-stage]')!
    expect(stage.querySelector('img')).not.toBeNull()
    expect(stage.nextElementSibling!.hasAttribute('data-door-name')).toBe(true)
  })
})
