import { cleanup, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'

import { demoContext, demoMuseum } from '@/domain/museum/demo-museum'
import { MuseumPlan } from './MuseumPlan'

afterEach(cleanup)

const g = demoMuseum()
const ctx = demoContext()
const doors = g.fixtures.flatMap((f) =>
  f.kind === 'door'
    ? [{ fixture: f.id, name: `Sala ${f.id}`, href: `/area/${f.id}`, visible: f.id !== 'd9' }]
    : [],
)

describe('MuseumPlan', () => {
  it('AC-mv-01: every door is a real <a href> with its name, on the map and in the list', () => {
    render(<MuseumPlan graph={g} ctx={ctx} doors={doors} />)
    const links = screen.getAllByRole('link', { name: 'Sala d1' })
    expect(links.map((a) => a.getAttribute('href'))).toEqual(['/area/d1', '/area/d1'])
  })

  it('AC-mv-01: one section per floor, from the top floor down, with tabs to each', () => {
    const { container } = render(<MuseumPlan graph={g} ctx={ctx} doors={doors} />)
    const ids = [...container.querySelectorAll('section[id^="piso-"]')].map((s) => s.id)
    expect(ids).toEqual(['piso-1', 'piso-0', 'piso--1'])
    const tabs = within(screen.getByRole('navigation', { name: 'Pisos' })).getAllByRole('link')
    expect(tabs.map((a) => a.getAttribute('href'))).toEqual(['#piso-1', '#piso-0', '#piso--1'])
  })

  it('the stairs link to the floor they lead to', () => {
    render(<MuseumPlan graph={g} ctx={ctx} doors={doors} />)
    expect(screen.getByText('↑ Primer piso').closest('a')!.getAttribute('href')).toBe('#piso-1')
  })

  it('AC-mv-15: in edit mode, hidden doors are marked and the issues are listed', () => {
    render(
      <MuseumPlan
        graph={g}
        ctx={ctx}
        doors={doors}
        issues={[{ code: 'MG-10', level: 'warning', ref: { area: 9 }, message: 'Sin puerta.' }]}
      />,
    )
    expect(screen.getByText('no publicado')).toBeTruthy()
    expect(screen.getByRole('status').textContent).toContain('Sin puerta.')
  })

  it('a doors without a link is not drawn', () => {
    const { container } = render(<MuseumPlan graph={g} ctx={ctx} doors={doors.slice(0, 2)} />)
    expect(container.querySelectorAll('[data-plan-door]')).toHaveLength(2)
  })
})
