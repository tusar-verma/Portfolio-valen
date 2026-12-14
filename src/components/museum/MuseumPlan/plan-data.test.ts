import { describe, expect, it } from 'vitest'

import { demoContext, demoMuseum } from '@/domain/museum/demo-museum'
import { planFloors, viewBox } from './plan-data'

describe('planFloors', () => {
  const g = demoMuseum()
  const ctx = demoContext()
  const doors = g.fixtures.flatMap((f) =>
    f.kind === 'door' ? [{ fixture: f.id, name: f.id, href: `/x/${f.id}`, visible: true }] : [],
  )

  it('AC-mv-01: floors from top to bottom; each floor lists its doors in walking order from the entry', () => {
    const floors = planFloors(g, ctx, doors)
    expect(floors.map((f) => f.plan.level)).toEqual([1, 0, -1])
    const ground = floors[1].rooms
    expect(ground.length).toBeGreaterThan(1)
    const d = ground.map((r) => r.distance)
    expect([...d].sort((a, b) => a - b)).toEqual(d)
    expect(ground[0]).toMatchObject({ href: `/x/${ground[0].fixture}` })
  })

  it('doors without a link (invisible to the visitor) are left out of the list', () => {
    const floors = planFloors(g, ctx, doors.slice(0, 1))
    expect(floors.flatMap((f) => f.rooms)).toHaveLength(1)
  })

  it('a door with no way to reach it goes last', () => {
    const cut = { ...g, edges: g.edges.filter((e) => e.id !== 'e4') }
    const floors = planFloors(cut, ctx, doors)
    const basement = floors.find((f) => f.plan.level === -1)!
    expect(basement.rooms.every((r) => r.distance === Number.POSITIVE_INFINITY)).toBe(true)
  })

  it('viewBox pads the floor bounds', () => {
    const plan = planFloors(g, ctx, doors)[1].plan
    const { x0, z0 } = plan.bounds
    expect(viewBox(plan, 100).split(' ').slice(0, 2).map(Number)).toEqual([x0 - 100, z0 - 100])
  })
})
