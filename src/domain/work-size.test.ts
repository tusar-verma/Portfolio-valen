import { readFileSync } from 'node:fs'
import path from 'node:path'

import { describe, expect, it } from 'vitest'

import {
  CODE_SUPPORT_LINE_Y,
  DEFAULT_SHELF_ROWS,
  FRAME_ROWS,
  SHELF_TRACK_SHARE,
  DEFAULT_SERIES_SHELF_COLUMNS,
  DEFAULT_WORK_SHELF_COLUMNS,
  assertShelfFits,
  defaultShelfSize,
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
  availableRows,
  overhangRows,
  sinkRows,
  stepScale,
  workImageSizes,
  workRows,
} from './work-size'

describe('work-size (D-18)', () => {
  it('AC-dom-66 D-18: a work is scale × 2.8 rows tall (frame included), whatever its shelf', () => {
    // decisión del dueño 2026-12-09: a escala 1 entra justo en el área de un estante de 4 filas con
    // la tabla por código (línea de apoyo en el canto: 4 × (1 − 0,3) = 2,8 filas)
    expect(WORK_BASE_ROWS).toBe(2.8)
    expect(WORK_BASE_ROWS).toBeCloseTo(
      DEFAULT_SHELF_ROWS * (1 - (SHELF_TRACK_SHARE * (100 - CODE_SUPPORT_LINE_Y)) / 100),
      10,
    )
    expect(workRows(1)).toBe(2.8)
    expect(workRows(2)).toBe(5.6)
    expect(workRows(0.2)).toBe(0.56)
    // fuera de rango se recorta (los datos viejos o a mano no rompen la sala)
    expect(workRows(10)).toBeCloseTo(SCALE_MAX * WORK_BASE_ROWS, 10)
    expect(workRows(0)).toBeCloseTo(SCALE_MIN * WORK_BASE_ROWS, 10)
    expect(workRows(Number.NaN)).toBe(WORK_BASE_ROWS)
  })

  it('AC-dom-66 D-18: the row divisor matches the theme token (--row-unit-divisor)', () => {
    const tokens = readFileSync(path.join(__dirname, '..', 'styles', 'tokens.css'), 'utf8')
    expect(tokens).toMatch(new RegExp(`--row-unit-divisor:\\s*${ROW_UNIT_DIVISOR};`))
  })

  it('AC-dom-66 D-18: the shelf track share and the work frame match the CSS', () => {
    const museum = path.join(__dirname, '..', 'components', 'museum')
    const frame = readFileSync(path.join(museum, 'ShelfFrame', 'ShelfFrame.module.css'), 'utf8')
    expect(frame).toMatch(new RegExp(`--track-h:\\s*${SHELF_TRACK_SHARE * 100}%;`))
    const shelf = readFileSync(path.join(museum, 'WorkShelf', 'WorkShelf.module.css'), 'utf8')
    // el marco por código de la obra en el estante: proporcional a la fila, adentro de su caja
    expect(shelf).toMatch(/box-sizing:\s*border-box;/)
    expect(shelf).toContain(`--art-frame: calc(var(--work-unit, var(--row-unit)) * ${FRAME_ROWS});`)
    // la caja de la obra con proporción conocida: imagen + marco (2 × FRAME_ROWS), en filas
    expect(frame).toContain(
      `width: calc(var(--work-unit) * ((var(--work-rows) - ${2 * FRAME_ROWS}) * var(--work-aspect) + ${2 * FRAME_ROWS}));`,
    )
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

  it('AC-dom-66 A-11: clampOffset rounds to 0.01 within the safety limit (the real bound is the area)', () => {
    expect(clampOffset(12.3456)).toBe(12.35)
    // más de ±100 vale: una obra chica en un estante ancho se corre varias veces su ancho
    expect(clampOffset(-250)).toBe(-250)
    expect(clampOffset(-1e9)).toBe(-OFFSET_LIMIT)
    expect(clampOffset(1e9)).toBe(OFFSET_LIMIT)
    expect(clampOffset(Number.NaN)).toBe(0)
    expect(Object.is(clampOffset(-0.001), 0)).toBe(true)
  })

  it('AC-dom-66 D-18: overhangRows is what a work sticks out above its shelf, in rows', () => {
    // 2,8 filas en un espacio de 2,8 (el área de un estante de 4 filas con tabla): no sobresale
    expect(overhangRows({ scale: 1, offsetY: 0 }, 2.8)).toBe(0)
    // escala 2 = 5,6 filas en 2,8 → 2,8 filas arriba
    expect(overhangRows({ scale: 2, offsetY: 0 }, 2.8)).toBeCloseTo(2.8)
    // subirla un 10 % de su caja suma 0,28 filas; bajarla resta
    expect(overhangRows({ scale: 1, offsetY: -10 }, 2.8)).toBeCloseTo(0.28)
    expect(overhangRows({ scale: 2, offsetY: 50 }, 2.8)).toBe(0)
  })

  it('AC-car-03 D-18: availableRows is the room above the support line; sinkRows what dips below it', () => {
    // estante de 4 filas con la tabla por código (apoyo en el canto): 4 × (1 − 0,3) = 2,8
    expect(availableRows(4, 0)).toBe(2.8)
    // apoyo a mitad de la pieza: baja la línea, hay más lugar arriba (4 × (1 − 0,15) = 3,4)
    expect(availableRows(4, 50)).toBe(3.4)
    expect(sinkRows({ scale: 1, offsetY: 0 })).toBe(0)
    expect(sinkRows({ scale: 1, offsetY: -30 })).toBe(0)
    expect(sinkRows({ scale: 2, offsetY: 25 })).toBeCloseTo(1.4)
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
  it('AC-dom-68 D-18: a work is (image + frame) columns wide: ((rows − 2 frames) × aspect + 2 frames) × 24/32', () => {
    // escala 1, cuadrada: 2,8 filas de alto (marco adentro) → 2,8 × 0,75 = 2,1 columnas
    expect(workColumns(1, 1)).toBeCloseTo(2.1, 4)
    // apaisada 2:1 a escala 2: imagen 5,2 filas × 2 + marco 0,4 = 10,8 filas → 8,1 columnas
    expect(workColumns(2, 2)).toBeCloseTo(8.1, 4)
    // proporción inválida (sin medidas): cuadrada
    expect(workColumns(1, Number.NaN)).toBeCloseTo(2.1, 4)
    expect(workColumns(1, 0)).toBeCloseTo(2.1, 4)
  })

  it('AC-dom-68 D-18: the minimum shelf width is the widest single work (frame included), rounded up', () => {
    expect(minShelfColumns([{ scale: 1, aspect: 1 }])).toBe(3)
    // serie: la más ancha manda (8,1 → 9), no la suma
    expect(
      minShelfColumns([
        { scale: 1, aspect: 1 },
        { scale: 2, aspect: 2 },
      ]),
    ).toBe(9)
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

  it('AC-flow-20 D-18: a new work shelf is 6 × 4 when the work fits', () => {
    expect(DEFAULT_WORK_SHELF_COLUMNS).toBe(6)
    expect(defaultShelfSize({ kind: 'work', aspect: 1 })).toEqual({ w: 6, h: DEFAULT_SHELF_ROWS })
    // sin imagen todavía (proporción desconocida) cuenta como cuadrada
    expect(defaultShelfSize({ kind: 'work', aspect: null })).toEqual({ w: 6, h: 4 })
  })

  it('AC-flow-20 D-18: a wider work gets the D-18 minimum width (never narrower than the work)', () => {
    const aspect = 4
    const min = minShelfColumns([{ scale: 1, aspect }])
    expect(min).toBeGreaterThan(6)
    expect(defaultShelfSize({ kind: 'work', aspect })).toEqual({ w: min, h: 4 })
  })

  it('AC-flow-20: a new series shelf is 12 × 4; nothing is ever wider than 24 columns', () => {
    expect(DEFAULT_SERIES_SHELF_COLUMNS).toBe(12)
    expect(defaultShelfSize({ kind: 'series' })).toEqual({ w: 12, h: 4 })
    expect(defaultShelfSize({ kind: 'work', aspect: 100 })).toEqual({ w: 24, h: 4 })
  })
})
