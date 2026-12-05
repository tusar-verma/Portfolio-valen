import { describe, expect, it } from 'vitest'

import { HALL_DOOR_HEIGHT, HALL_DOOR_WIDTH, HALL_STRIP_Y, placeDoors } from './hall'

describe('placeDoors', () => {
  it('AC-hall-03 A-30: respects loaded positions', () => {
    const [d] = placeDoors([{ key: 'a', name: 'A', x: 10, y: 20, width: 15, z: 3, layer: 0 }])
    expect(d).toMatchObject({ x: 10, y: 20, width: 15, z: 3, layer: 0, auto: false })
  })

  it('AC-hall-03 A-30: places the rest left to right by name without overlapping', () => {
    const placed = placeDoors([
      { key: 'z', name: 'Zeta' },
      { key: 'a', name: 'Álamo' },
      { key: 'm', name: 'Mar' },
    ])
    // misma orden que la entrada
    expect(placed.map((p) => p.key)).toEqual(['z', 'a', 'm'])
    const byX = [...placed].sort((p, q) => p.x - q.x)
    expect(byX.map((p) => p.key)).toEqual(['a', 'm', 'z'])
    for (const p of placed) {
      expect(p).toMatchObject({ y: HALL_STRIP_Y, width: HALL_DOOR_WIDTH, auto: true, layer: 0 })
    }
    for (let i = 1; i < byX.length; i++) {
      const prev = byX[i - 1]!
      expect(byX[i]!.x).toBeGreaterThanOrEqual(prev.x + prev.width)
    }
  })

  it('AC-hall-03: avoids doors that already have a position', () => {
    const placed = placeDoors([
      { key: 'fixed', name: 'Fija', x: 2, y: HALL_STRIP_Y, width: 20 },
      { key: 'auto', name: 'Auto' },
    ])
    const auto = placed.find((p) => p.key === 'auto')!
    expect(auto.x).toBeGreaterThanOrEqual(22)
    expect(auto.y).toBe(HALL_STRIP_Y)
  })

  it('AC-hall-09 A-30: a partial position (only x) is treated as unplaced', () => {
    const [d] = placeDoors([{ key: 'a', name: 'A', x: 50, y: null, width: 10 }])
    expect(d).toMatchObject({ auto: true, y: HALL_STRIP_Y, width: 10 })
  })

  it('AC-hall-09: a fixed position without width gets the default width', () => {
    const [d] = placeDoors([{ key: 'a', name: 'A', x: 1, y: 1 }])
    expect(d?.width).toBe(HALL_DOOR_WIDTH)
  })

  it('AC-hall-09: moves up a row when the strip is full', () => {
    const doors = Array.from({ length: 9 }, (_, i) => ({ key: `d${i}`, name: `Puerta ${i}` }))
    const placed = placeDoors(doors)
    expect(new Set(placed.map((p) => p.y)).size).toBeGreaterThan(1)
    expect(placed.every((p) => p.x + p.width <= 100)).toBe(true)
  })

  it('AC-hall-11 A-30: y is the BASE; the first row of auto doors shares the floor line (90 %)', () => {
    // ajuste aprobado por el dueño 2026-12-05 (ADR 0004)
    expect(HALL_STRIP_Y).toBe(90)
    const placed = placeDoors(
      Array.from({ length: 5 }, (_, i) => ({ key: `d${i}`, name: `P${i}` })),
    )
    expect(new Set(placed.map((p) => p.y))).toEqual(new Set([HALL_STRIP_Y]))
  })

  it('AC-hall-11: the upper rows rise one door height each, keeping the base semantics', () => {
    // 9 puertas de 12 % no entran en una fila: la 9.ª sube a la base de arriba
    const placed = placeDoors(
      Array.from({ length: 9 }, (_, i) => ({ key: `d${i}`, name: `Puerta ${i}` })),
    )
    const ys = new Set(placed.map((p) => p.y))
    expect(ys).toEqual(new Set([HALL_STRIP_Y, HALL_STRIP_Y - HALL_DOOR_HEIGHT]))
  })

  it('AC-hall-09: with no room anywhere it still places the door', () => {
    const doors = Array.from({ length: 40 }, (_, i) => ({ key: `d${i}`, name: `P${i}` }))
    const placed = placeDoors(doors)
    expect(placed).toHaveLength(40)
    expect(placed.every((p) => p.auto)).toBe(true)
  })

  it('AC-hall-03 V-08: layer missing or out of range falls to the depth 0 layer', () => {
    const placed = placeDoors(
      [
        { key: 'a', name: 'A', layer: 5 },
        { key: 'b', name: 'B', layer: 2 },
        { key: 'c', name: 'C', layer: null },
        { key: 'd', name: 'D', x: 1, y: 1, layer: 9 },
      ],
      [0, 2],
    )
    expect(placed.map((p) => p.layer)).toEqual([0, 2, 0, 0])
  })

  it('AC-hall-03: default layers are [0]; no doors gives nothing', () => {
    expect(placeDoors([{ key: 'a', name: 'A', layer: 0 }])[0]?.layer).toBe(0)
    expect(placeDoors([])).toEqual([])
  })
})
