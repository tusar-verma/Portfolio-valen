import { describe, expect, it } from 'vitest'

import {
  OFFSET_KEY_STEP_ROWS,
  clampToRange,
  dragBounds,
  dropOffset,
  isWithinRange,
  nudgeOffset,
  offsetRange,
  placementArea,
  restBox,
} from './work-placement'

// Estante de 24 columnas a 1280 px (fila = 40 px), 4 filas: caja 0..1280 × 0..160; línea de
// apoyo a 136 px. Obra chica (52 × 52 px) centrada y apoyada: 614..666 × 84..136.
const shelf = { left: 0, top: 0, right: 1280, bottom: 160 }
const area = placementArea(shelf, 136)
const small = { left: 614, top: 84, right: 666, bottom: 136 }
const size = { width: 52, height: 52 }

describe('work placement (A-11, D-18)', () => {
  it('AC-dom-69 D-18: the placement area is the shelf box down to the support line', () => {
    expect(area).toEqual({ left: 0, top: 0, right: 1280, bottom: 136 })
    // una línea fuera de la caja se recorta a la caja
    expect(placementArea(shelf, 400).bottom).toBe(160)
    expect(placementArea(shelf, -5).bottom).toBe(0)
  })

  it('AC-dom-69 A-11: restBox removes the offset (% of the own box) from the drawn box', () => {
    expect(
      restBox({ left: 640, top: 58, right: 692, bottom: 110 }, { offsetX: 50, offsetY: -50 }),
    ).toEqual({ left: 614, top: 84, right: 666, bottom: 136 })
  })

  it('AC-dom-69 A-11: offsetRange lets a small work reach every edge of the area (not ±100 %)', () => {
    const r = offsetRange(small, area)
    // a la izquierda: 614 px = 1180,77 % de 52 px (redondeado hacia adentro)
    expect(r.minX).toBe(-1180.76)
    expect(r.maxX).toBe(1180.76)
    // D-18: nunca por debajo de la línea de apoyo; arriba hasta el borde de la caja
    expect(r.maxY).toBe(0)
    expect(r.minY).toBe(-161.53)
  })

  it('AC-dom-69 D-18: a work taller than the area sits on the support line (no vertical room)', () => {
    const tall = { left: 600, top: -100, right: 700, bottom: 136 }
    const r = offsetRange(tall, area)
    expect(r.minY).toBe(0)
    expect(r.maxY).toBe(0)
    expect(r.minX).toBe(-600)
  })

  it('AC-dom-69 AC-dom-68: a work wider than the area stays centered', () => {
    const wide = { left: -100, top: 36, right: 1380, bottom: 136 }
    const r = offsetRange(wide, area)
    expect(r.minX).toBe(0)
    expect(r.maxX).toBe(0)
  })

  it('AC-dom-69: the visible box (with a frame overflowing its box) is bounded, while % refer to the box itself', () => {
    // caja de 52 × 52 (la referencia del translate %) con un marco que sobresale 16 px arriba
    const visible = { left: 614, top: 68, right: 666, bottom: 136 }
    const r = offsetRange(visible, area, size)
    // arriba quedan 68 px = 130,77 % de 52 px (no de los 68 visibles)
    expect(r.minY).toBe(-130.76)
    expect(r.minX).toBe(-1180.76)
    expect(
      restBox({ left: 640, top: 34, right: 692, bottom: 102 }, { offsetX: 50, offsetY: -50 }, size),
    ).toEqual({ left: 614, top: 60, right: 666, bottom: 128 })
  })

  it('AC-dom-69: an unmeasured work (0 px) only allows offset 0', () => {
    expect(offsetRange({ left: 5, top: 5, right: 5, bottom: 5 }, area)).toEqual({
      minX: 0,
      maxX: 0,
      minY: 0,
      maxY: 0,
    })
  })

  it('AC-dom-69 A-11: dropOffset puts the work where it was released, inside the range', () => {
    const r = offsetRange(small, area)
    // 400 px a la izquierda y 30 arriba
    const drop = dropOffset({ offsetX: 0, offsetY: 0 }, { x: -400, y: -30 }, size, r)
    expect(drop.offsetX).toBeCloseTo((-400 / 52) * 100, 1)
    expect(drop.offsetY).toBeCloseTo((-30 / 52) * 100, 1)
    // más allá del borde: queda en el borde
    expect(dropOffset(drop, { x: -5000, y: 900 }, size, r)).toEqual({
      offsetX: -1180.76,
      offsetY: 0,
    })
    // sin caja medida no cambia
    expect(dropOffset(drop, { x: 10, y: 10 }, { width: 0, height: 0 }, r)).toBe(drop)
  })

  it('AC-dom-69: the dropped box is within 2 px of the release point and never outside the area', () => {
    const big = { left: 340, top: -254, right: 940, bottom: 136 } // 600 × 390 px
    const r = offsetRange(big, area)
    const d = dropOffset(
      { offsetX: 0, offsetY: 0 },
      { x: 333.3, y: 0 },
      { width: 600, height: 390 },
      r,
    )
    const px = (d.offsetX / 100) * 600
    expect(Math.abs(px - 333.3)).toBeLessThan(0.1)
    const edge = dropOffset(
      { offsetX: 0, offsetY: 0 },
      { x: 9999, y: 0 },
      { width: 600, height: 390 },
      r,
    )
    expect(big.right + (edge.offsetX / 100) * 600).toBeLessThanOrEqual(area.right)
    expect(big.right + (edge.offsetX / 100) * 600).toBeGreaterThan(area.right - 0.1)
  })

  it('AC-dom-69: dragBounds are the Motion constraints (px from where the drag starts)', () => {
    const r = offsetRange(small, area)
    const from = { offsetX: 100, offsetY: -50 } // corrida 52 px a la derecha y 26 arriba
    expect(dragBounds(from, r, size)).toEqual({ left: -666, right: 562, top: -58, bottom: 26 })
    // fuera del rango (dato guardado viejo): nunca bloquea volver adentro
    const out = dragBounds({ offsetX: 0, offsetY: 30 }, r, size)
    expect(out.bottom).toBe(0)
    expect(out.top).toBeLessThan(0)
  })

  it('AC-dom-69 A-11: clampToRange rounds to 0.01 and keeps the range', () => {
    const r = { minX: -10, maxX: 10, minY: -5, maxY: 0 }
    expect(clampToRange({ offsetX: 3.14159, offsetY: 2 }, r)).toEqual({ offsetX: 3.14, offsetY: 0 })
    expect(clampToRange({ offsetX: -99, offsetY: -99 }, r)).toEqual({ offsetX: -10, offsetY: -5 })
    expect(isWithinRange({ offsetX: 10, offsetY: 0 }, r)).toBe(true)
    expect(isWithinRange({ offsetX: 10.5, offsetY: 0 }, r)).toBe(false)
    expect(isWithinRange({ offsetX: 0, offsetY: 1 }, r)).toBe(false)
  })

  it('AC-dom-69 A-11: an arrow moves the same px for a small and a big work, inside the range', () => {
    const r = offsetRange(small, area)
    const step = nudgeOffset({ offsetX: 0, offsetY: 0 }, 'x', 1, OFFSET_KEY_STEP_ROWS, 40, size, r)
    expect((step.offsetX / 100) * 52).toBeCloseTo(10, 1)
    const down = nudgeOffset({ offsetX: 0, offsetY: 0 }, 'y', 1, 1, 40, size, r)
    expect(down.offsetY).toBe(0)
    const up = nudgeOffset({ offsetX: 0, offsetY: 0 }, 'y', -1, 1, 40, size, r)
    expect((up.offsetY / 100) * 52).toBeCloseTo(-40, 1)
  })
})
