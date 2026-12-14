import { describe, expect, it } from 'vitest'

import { MASCOT_MAX_DIST, mascotPixelSize, spotVisible } from './mascot-visibility'

// pared en x = 0 que mira hacia +x; el visitante en +x mirando hacia ella
const wall = { point: [0, 0, 0] as [number, number, number], normal: [1, 0] as [number, number] }
const inView = { x: 0, y: 0, z: 0.5 }

describe('mascot visibility in 3D (AC-mas-08)', () => {
  it('AC-mas-08: a spot in front at 1000 u, facing the visitor, with nothing in between is visible', () => {
    expect(spotVisible({ camera: [1000, 250, 0], ...wall, ndc: inView, occluded: false })).toBe(
      true,
    )
  })

  it('AC-mas-08: behind a wall (the ray hits) it is not', () => {
    expect(spotVisible({ camera: [1000, 250, 0], ...wall, ndc: inView, occluded: true })).toBe(
      false,
    )
  })

  it('AC-mas-08: a wall facing away (or at ≥ 75°) is not', () => {
    expect(spotVisible({ camera: [-1000, 250, 0], ...wall, ndc: inView, occluded: false })).toBe(
      false,
    )
    // casi de costado: 80°
    const a = (80 * Math.PI) / 180
    const cam: [number, number, number] = [Math.cos(a) * 1000, 250, Math.sin(a) * 1000]
    expect(spotVisible({ camera: cam, ...wall, ndc: inView, occluded: false })).toBe(false)
  })

  it(`AC-mas-08: farther than ${MASCOT_MAX_DIST} u it is not`, () => {
    expect(spotVisible({ camera: [1900, 0, 0], ...wall, ndc: inView, occluded: false })).toBe(false)
  })

  it('AC-mas-08: out of the camera frame (or behind the camera) it is not', () => {
    const base = { camera: [1000, 250, 0] as [number, number, number], ...wall, occluded: false }
    expect(spotVisible({ ...base, ndc: { x: 1.2, y: 0, z: 0.5 } })).toBe(false)
    expect(spotVisible({ ...base, ndc: { x: 0, y: -1.1, z: 0.5 } })).toBe(false)
    expect(spotVisible({ ...base, ndc: { x: 0, y: 0, z: 1.2 } })).toBe(false)
  })

  it('mascot.md: its size is a 160 u object at that distance, 48 px to 30 % of the screen', () => {
    // a 1000 u con una vista de 1000 px de alto y 80° vertical
    const px = mascotPixelSize(1000, 1000, (80 * Math.PI) / 180, 1600)
    expect(px).toBeCloseTo((160 / (2 * 1000 * Math.tan((40 * Math.PI) / 180))) * 1000, 3)
    expect(mascotPixelSize(10_000, 1000, (80 * Math.PI) / 180, 1600)).toBe(48)
    expect(mascotPixelSize(50, 1000, (80 * Math.PI) / 180, 1600)).toBe(480)
  })
})
