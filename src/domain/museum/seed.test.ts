import { describe, expect, it } from 'vitest'

import { seedMuseum } from './seed'
import type { MuseumContext } from './types'
import { hasErrors, validateMuseum } from './validate'

const ctxWith = (n: number, storage = true, extra: MuseumContext['areas'] = []): MuseumContext => ({
  areas: [
    ...Array.from({ length: n }, (_, i) => ({
      id: i + 1,
      name: `Área ${i + 1}`,
      status: 'active' as const,
    })),
    ...extra,
  ],
  storage: { enabled: storage },
  visuals: [],
})

describe('seedMuseum', () => {
  it.each([0, 3, 6, 7, 10, 30])(
    'AC-mg-15: with %i active areas gives a valid museum with one door per active area and the storage',
    (n) => {
      const ctx = ctxWith(n)
      const g = seedMuseum(ctx)
      const issues = validateMuseum(g, ctx)
      expect(hasErrors(issues)).toBe(false)
      expect(issues.filter((i) => i.code === 'MG-10')).toEqual([])
      const doors = g.fixtures.filter((f) => f.kind === 'door')
      expect(doors).toHaveLength(n + 1)
      expect(doors.filter((d) => 'storage' in d.target)).toHaveLength(1)
    },
  )

  it('only the ground floor up to 6 areas; a first floor with more', () => {
    expect(seedMuseum(ctxWith(6)).floors).toHaveLength(1)
    const g = seedMuseum(ctxWith(10))
    expect(g.floors.map((f) => f.level)).toEqual([0, 1])
    expect(g.edges.filter((e) => e.kind === 'stairs')).toHaveLength(1)
    expect(g.edges.filter((e) => e.kind === 'curve')).toHaveLength(1)
  })

  it('skips disabled and archived areas, and the storage when disabled', () => {
    const ctx = ctxWith(2, false, [
      { id: 50, name: 'Cerrada', status: 'disabled' },
      { id: 51, name: 'Vieja', status: 'archived' },
    ])
    const g = seedMuseum(ctx)
    expect(g.fixtures.map((f) => f.id)).toEqual(['puerta-1', 'puerta-2'])
    expect(hasErrors(validateMuseum(g, ctx))).toBe(false)
  })

  it('is deterministic', () => {
    expect(seedMuseum(ctxWith(12))).toEqual(seedMuseum(ctxWith(12)))
  })
})
