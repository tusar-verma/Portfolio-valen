import { readFileSync } from 'node:fs'
import path from 'node:path'

import { describe, expect, it } from 'vitest'

import {
  FRAME_ALLOWANCE_COLUMNS,
  assertShelfFits,
  minShelfColumns,
  workColumns,
  OFFSET_LIMIT,
  ROW_UNIT_DIVISOR,
  SCALE_MAX,
  SCALE_MIN,
  WORK_BASE_ROWS,
  clampOffset,
  clampScale,
  findOverlaps,
  offsetFromDrag,
  overhangRows,
  stepScale,
  workImageSizes,
  workRows,
} from './work-size'

describe('work-size (D-18)', () => {
  it('AC-dom-66 D-18: a work is scale × 3.25 rows tall, whatever its shelf', () => {
    expect(WORK_BASE_ROWS).toBe(3.25)
    expect(workRows(1)).toBe(3.25)
    expect(workRows(2)).toBe(6.5)
    expect(workRows(0.2)).toBe(0.65)
    // fuera de rango se recorta (los datos viejos o a mano no rompen la sala)
    expect(workRows(10)).toBe(SCALE_MAX * WORK_BASE_ROWS)
    expect(workRows(0)).toBe(SCALE_MIN * WORK_BASE_ROWS)
    expect(workRows(Number.NaN)).toBe(WORK_BASE_ROWS)
  })

  it('AC-dom-66 D-18: the row divisor matches the theme token (--row-unit-divisor)', () => {
    const tokens = readFileSync(path.join(__dirname, '..', 'styles', 'tokens.css'), 'utf8')
    expect(tokens).toMatch(new RegExp(`--row-unit-divisor:\\s*${ROW_UNIT_DIVISOR};`))
  })

  it('AC-dom-66 A-11: clampScale keeps [0.2, 3] in 0.05 steps without float noise', () => {
    expect(clampScale(1.234)).toBe(1.25)
    expect(clampScale(0.1)).toBe(0.2)
    expect(clampScale(7)).toBe(3)
    expect(clampScale(0.15 + 0.3)).toBe(0.45)
    expect(clampScale(Number.NaN)).toBe(1)
  })

  it('AC-dom-66 A-11: stepScale moves one 0.05 step and stays in range', () => {
    expect(stepScale(1, 1)).toBe(1.05)
    expect(stepScale(1, -1)).toBe(0.95)
    expect(stepScale(3, 1)).toBe(3)
    expect(stepScale(0.2, -1)).toBe(0.2)
  })

  it('AC-dom-66 A-11: clampOffset keeps [-100, 100] in 0.5 steps', () => {
    expect(clampOffset(12.3)).toBe(12.5)
    expect(clampOffset(-250)).toBe(-OFFSET_LIMIT)
    expect(clampOffset(101)).toBe(OFFSET_LIMIT)
    expect(clampOffset(Number.NaN)).toBe(0)
  })

  it('AC-dom-66 A-11: offsetFromDrag converts pixels to % of the work box', () => {
    // caja de 200 px: correr 50 px = 25 %
    expect(offsetFromDrag(0, 50, 200)).toBe(25)
    expect(offsetFromDrag(10, -20, 200)).toBe(0)
    expect(offsetFromDrag(90, 100, 200)).toBe(100)
    // sin caja medida no se mueve
    expect(offsetFromDrag(7, 30, 0)).toBe(7)
  })

  it('AC-dom-66 D-18: overhangRows is what a work sticks out above its shelf, in rows', () => {
    // 3,25 filas en un espacio de 3,28: no sobresale
    expect(overhangRows({ scale: 1, offsetY: 0 }, 3.28)).toBe(0)
    // escala 2 = 6,5 filas en 3,28 → 3,22 filas arriba
    expect(overhangRows({ scale: 2, offsetY: 0 }, 3.28)).toBeCloseTo(3.22)
    // subirla un 10 % de su caja suma 0,325 filas; bajarla resta
    expect(overhangRows({ scale: 1, offsetY: -10 }, 3.25)).toBeCloseTo(0.325)
    expect(overhangRows({ scale: 2, offsetY: 50 }, 3.25)).toBe(0)
  })

  it('AC-dom-66 D-18: workImageSizes follows the work width, not the shelf', () => {
    // 3,25 filas × 4/3 = 4,33 filas de ancho = 13,54 % de la sala (32 filas por ancho)
    expect(workImageSizes(3.25, 4 / 3, { w: 12, h: 4 })).toBe('(max-width: 767px) 44vw, 14vw')
    // en celular: estante ampliado (aspecto 24×4 → tope 2,5), unidad = alto de celda / filas
    expect(workImageSizes(3.25, 1, { w: 24, h: 4 })).toBe('(max-width: 767px) 33vw, 11vw')
    // nunca más que la pantalla; sin proporción conocida, cuadrada
    expect(workImageSizes(9.75, 8, { w: 2, h: 1 })).toBe('(max-width: 767px) 100vw, 100vw')
    expect(workImageSizes(3.25, Number.NaN, { w: 12, h: 4 })).toBe('(max-width: 767px) 33vw, 11vw')
  })

  it('AC-dom-67 D-18: findOverlaps lists the drawn boxes a work steps on; touching edges does not count', () => {
    const work = { left: 100, top: 0, right: 200, bottom: 100 }
    const others = [
      { id: 'a', left: 150, top: 90, right: 300, bottom: 200 }, // pisa
      { id: 'b', left: 200, top: 0, right: 300, bottom: 100 }, // toca el borde
      { id: 'c', left: 0, top: 99.5, right: 120, bottom: 150 }, // medio píxel: redondeo, no cuenta
      { id: 'd', left: 0, top: 300, right: 50, bottom: 400 }, // lejos
    ]
    expect(findOverlaps(work, others).map((o) => o.id)).toEqual(['a'])
    expect(findOverlaps(work, others, 0).map((o) => o.id)).toEqual(['a', 'c'])
  })
})

describe('work-size · ancho mínimo del estante (D-18, AC-dom-68)', () => {
  it('AC-dom-68 D-18: a work is rows × aspect × 24/32 columns wide (a column is 4/3 of a row)', () => {
    // escala 1, cuadrada: 3,25 filas de alto → 3,25 × 0,75 = 2,4375 columnas
    expect(workColumns(1, 1)).toBeCloseTo(2.4375, 4)
    // apaisada 2:1 a escala 2: 6,5 filas × 2 × 0,75 = 9,75 columnas
    expect(workColumns(2, 2)).toBeCloseTo(9.75, 4)
    // proporción inválida (sin medidas): cuadrada
    expect(workColumns(1, Number.NaN)).toBeCloseTo(2.4375, 4)
    expect(workColumns(1, 0)).toBeCloseTo(2.4375, 4)
  })

  it('AC-dom-68 D-18: the minimum shelf width is the widest single work (+ its frame), rounded up', () => {
    expect(FRAME_ALLOWANCE_COLUMNS).toBeGreaterThan(0)
    // 2,4375 + margen del marco → 3 columnas
    expect(minShelfColumns([{ scale: 1, aspect: 1 }])).toBe(3)
    // serie: la más ancha manda (9,75 + 0,375 → 11), no la suma
    expect(
      minShelfColumns([
        { scale: 1, aspect: 1 },
        { scale: 2, aspect: 2 },
      ]),
    ).toBe(11)
    // nunca menos de 1 ni más de 24
    expect(minShelfColumns([])).toBe(1)
    expect(minShelfColumns([{ scale: 3, aspect: 10 }])).toBe(24)
  })

  it('AC-dom-68 D-18: assertShelfFits rejects a shelf narrower than its widest work, with a code', () => {
    expect(() => assertShelfFits(3, [{ scale: 1, aspect: 1 }], '«Paisaje»')).not.toThrow()
    try {
      assertShelfFits(2, [{ scale: 1, aspect: 1 }], '«Paisaje»')
      throw new Error('expected a DomainError')
    } catch (error) {
      expect(error).toMatchObject({
        code: 'SHELF_TOO_NARROW',
        message: '«Paisaje» no entra en un estante de 2 columnas: necesita al menos 3.',
        details: { width: 2, min: 3 },
      })
    }
  })
})
