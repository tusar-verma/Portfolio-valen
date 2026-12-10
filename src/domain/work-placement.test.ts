import { describe, expect, it } from 'vitest'

import {
  AUTO_SCROLL_DELAY,
  AUTO_SCROLL_EDGE,
  AUTO_SCROLL_IDLE,
  AUTO_SCROLL_MAX_FRAME,
  AUTO_SCROLL_MAX_SPEED,
  AUTO_SCROLL_MIN_SPEED,
  OFFSET_KEY_STEP_ROWS,
  autoScrollSpeed,
  autoScrollTick,
  carouselAreas,
  type AutoScrollState,
  revealScroll,
  trackOverflows,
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

// D-17/D-18 (2026-12-09, "largo automático"): estante de serie en carrusel. Fila visible 0..640,
// desplazada 700 px: la pista arranca en −700. Obras de 100 px una al lado de la otra.
describe('carousel track (D-17/D-18 largo automático)', () => {
  const visible = { left: 0, top: 0, right: 640, bottom: 160 }
  const row = placementArea(visible, 136)
  const trackLeft = -700
  // una obra fuera de la vista, a la derecha (en la pista, 1400..1500 desde su principio)
  const offscreen = { left: 700, top: 36, right: 800, bottom: 136 }
  // una obra que hoy se ve (en la pista, 800..900)
  const shown = { left: 100, top: 36, right: 200, bottom: 136 }

  it('AC-car-16: the carousel exists when the track (natural layout + where the works were put) is longer than the visible row', () => {
    // la pista mide lo que desplaza la fila (`scrollWidth`), que ya suma las obras corridas
    expect(trackOverflows(1500, 640)).toBe(true)
    expect(trackOverflows(640, 640)).toBe(false)
    // un píxel de redondeo no cuenta
    expect(trackOverflows(640.5, 640)).toBe(false)
    expect(trackOverflows(642, 640)).toBe(true)
    // sin medida, no hay carrusel
    expect(trackOverflows(0, 0)).toBe(false)
  })

  it('AC-car-10: a work outside the visible page is inside the track: offset 0 is in range (no refit)', () => {
    const { range } = carouselAreas(row, trackLeft)
    expect(isWithinRange({ offsetX: 0, offsetY: 0 }, offsetRange(offscreen, range))).toBe(true)
    // con el área vieja (la caja visible) la misma obra "estaba afuera" y el reacomodo la traía
    expect(isWithinRange({ offsetX: 0, offsetY: 0 }, offsetRange(offscreen, row))).toBe(false)
  })

  it('AC-car-11: the track starts at its left edge (clamped) and has no end (dragging past it extends it)', () => {
    const { range } = carouselAreas(row, trackLeft)
    const r = offsetRange(shown, range)
    // hasta el principio de la pista: 800 px a la izquierda = −800 % de 100 px
    expect(r.minX).toBe(-800)
    expect(r.maxX).toBe(Infinity)
    expect(clampToRange({ offsetX: -5000, offsetY: 0 }, r).offsetX).toBe(-800)
    expect(clampToRange({ offsetX: 1234.5, offsetY: 0 }, r).offsetX).toBe(1234.5)
    // el alto sigue siendo el del estante hasta la línea de apoyo
    expect(range.top).toBe(0)
    expect(range.bottom).toBe(136)
  })

  it('AC-car-11: while dragging, the work stays inside the visible row (the carousel scrolls to go further)', () => {
    const { drag } = carouselAreas(row, trackLeft)
    expect(drag).toEqual(row)
    const r = offsetRange(shown, drag)
    expect(r.minX).toBe(-100)
    expect(r.maxX).toBe(440)
    // dragBounds con un rango infinito no se rompe
    const b = dragBounds(
      { offsetX: 0, offsetY: 0 },
      offsetRange(shown, carouselAreas(row, 0).range),
      size,
    )
    expect(b.right).toBe(Infinity)
  })

  it('AC-car-14: auto-scroll speed (px/s) ramps with how deep the pointer is in the edge zone, with a low cap', () => {
    const v = { left: 100, right: 740 }
    // lejos de los bordes, nada
    expect(autoScrollSpeed(400, v)).toBe(0)
    expect(autoScrollSpeed(740 - AUTO_SCROLL_EDGE, v)).toBe(0)
    expect(autoScrollSpeed(100 + AUTO_SCROLL_EDGE, v)).toBe(0)
    // apenas adentro: cerca del mínimo (control fino)
    const shallow = autoScrollSpeed(740 - AUTO_SCROLL_EDGE + 1, v)
    expect(shallow).toBeGreaterThanOrEqual(AUTO_SCROLL_MIN_SPEED)
    expect(shallow).toBeLessThan(AUTO_SCROLL_MIN_SPEED + 1)
    // a mitad de la franja, un cuarto del recorrido (rampa cuadrática)
    expect(autoScrollSpeed(740 - AUTO_SCROLL_EDGE / 2, v)).toBe(
      AUTO_SCROLL_MIN_SPEED + (AUTO_SCROLL_MAX_SPEED - AUTO_SCROLL_MIN_SPEED) / 4,
    )
    // en el borde o más afuera: el tope, nunca más
    expect(autoScrollSpeed(740, v)).toBe(AUTO_SCROLL_MAX_SPEED)
    expect(autoScrollSpeed(740 + 500, v)).toBe(AUTO_SCROLL_MAX_SPEED)
    // crece con la profundidad
    expect(autoScrollSpeed(740 - 10, v)).toBeGreaterThan(autoScrollSpeed(740 - 30, v))
    // a la izquierda, lo mismo hacia el principio
    expect(autoScrollSpeed(100 + 5, v)).toBe(-autoScrollSpeed(740 - 5, v))
    expect(autoScrollSpeed(0, v)).toBe(-AUTO_SCROLL_MAX_SPEED)
    // el tope es bajo: menos de media página de 640 px por segundo
    expect(AUTO_SCROLL_MAX_SPEED).toBeLessThanOrEqual(320)
  })

  /** Simula `ms` de cuadros cada `frame` ms con el puntero quieto en `x`; devuelve lo desplazado. */
  function run(x: number, ms: number, frame: number, from: AutoScrollState = AUTO_SCROLL_IDLE) {
    const v = { left: 0, right: 640 }
    let state = from
    let total = 0
    for (let t = 0; t <= ms; t += frame) {
      const tick = autoScrollTick(state, x, v, 1000 + t)
      expect(Number.isInteger(tick.delta)).toBe(true)
      state = tick.state
      total += tick.delta
    }
    return { total, state }
  }

  it('AC-car-14: auto-scroll waits a short delay in the edge zone before it starts', () => {
    // dentro del retardo no se mueve
    expect(run(700, AUTO_SCROLL_DELAY - 20, 16).total).toBe(0)
    // pasado el retardo, sí
    expect(run(700, AUTO_SCROLL_DELAY + 200, 16).total).toBeGreaterThan(0)
    // salir de la franja lo frena en el acto y vuelve a esperar el retardo
    const { state } = run(700, AUTO_SCROLL_DELAY + 200, 16)
    const out = autoScrollTick(state, 300, { left: 0, right: 640 }, 5000)
    expect(out.delta).toBe(0)
    expect(out.state.since).toBeNull()
    expect(autoScrollTick(out.state, 700, { left: 0, right: 640 }, 5016).delta).toBe(0)
  })

  it('AC-car-14: auto-scroll is time-based: the same px per second at 60 Hz and 120 Hz', () => {
    const ms = AUTO_SCROLL_DELAY + 1000
    const at60 = run(700, ms, 1000 / 60).total
    const at120 = run(700, ms, 1000 / 120).total
    // ~1 s a toda velocidad (el puntero afuera del borde): el tope por segundo, ±1 px de redondeo
    const full60 = run(900, ms, 1000 / 60).total
    expect(Math.abs(full60 - AUTO_SCROLL_MAX_SPEED)).toBeLessThanOrEqual(
      AUTO_SCROLL_MAX_SPEED * 0.03,
    )
    expect(Math.abs(at60 - at120)).toBeLessThanOrEqual(2)
    // hacia el principio, lo mismo con signo negativo
    expect(run(-200, ms, 1000 / 60).total).toBe(-full60)
  })

  it('AC-car-14: slow speeds still move in whole px (the fraction carries over) and long frames are capped', () => {
    // apenas adentro de la franja (~40 px/s): menos de 1 px por cuadro, pero avanza
    const slow = run(640 - AUTO_SCROLL_EDGE + 1, AUTO_SCROLL_DELAY + 1000, 1000 / 60).total
    expect(slow).toBeGreaterThanOrEqual(AUTO_SCROLL_MIN_SPEED - 2)
    expect(slow).toBeLessThanOrEqual(AUTO_SCROLL_MIN_SPEED + 2)
    // un cuadro largo (pestaña en segundo plano) no da un salto: cuenta como AUTO_SCROLL_MAX_FRAME
    const { state } = run(900, AUTO_SCROLL_DELAY + 100, 16)
    const jump = autoScrollTick(state, 900, { left: 0, right: 640 }, state.last! + 5000)
    expect(jump.delta).toBeLessThanOrEqual(
      Math.ceil((AUTO_SCROLL_MAX_SPEED * AUTO_SCROLL_MAX_FRAME) / 1000),
    )
    // cambiar de borde vuelve a esperar el retardo (y no arrastra la fracción)
    const flip = autoScrollTick(state, -100, { left: 0, right: 640 }, state.last! + 16)
    expect(flip.delta).toBe(0)
    expect(flip.state.carry).toBe(0)
    // sin cuadro anterior no hay tiempo transcurrido: nada que desplazar
    const fresh = { since: 0, last: null, carry: 0, dir: 1 } as const
    expect(autoScrollTick(fresh, 900, { left: 0, right: 640 }, 1000).delta).toBe(0)
  })

  it('AC-car-11: revealScroll brings a nudged work back into view (0 when it is already seen)', () => {
    const v = { left: 0, right: 640 }
    expect(revealScroll({ left: 100, right: 200 }, v)).toBe(0)
    expect(revealScroll({ left: 600, right: 700 }, v)).toBe(60)
    expect(revealScroll({ left: -30, right: 70 }, v)).toBe(-30)
    // más ancha que la vista: se alinea por su principio
    expect(revealScroll({ left: 50, right: 800 }, v)).toBe(50)
  })
})
