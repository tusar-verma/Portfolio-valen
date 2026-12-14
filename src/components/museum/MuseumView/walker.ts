/**
 * El caminante del visor 3D (museum-view.md → "Cómo se mueve"), sin three.js ni React: dónde está
 * sobre los rieles, cuánto le falta caminar, la ruta de "Llevame a…" y si está parado en un cruce
 * esperando que se elija camino. El visor llama a `tick` en cada cuadro mientras `moving` sea true.
 */

import { exitsAt, heading, step, type Exit, type RailPos } from '@/domain/museum/rails'
import type { RouteLeg } from '@/domain/museum/route'
import type { MuseumGraph, Vec2 } from '@/domain/museum/types'

/** u/s */
export const SPEED = 1100
/** "▲ Avanzar": unos pasos. */
export const STEP = 450

export interface Walker {
  pos: RailPos
  /** Lo que falta caminar (avance libre). */
  remaining: number
  /** Ruta de "Llevame a…" en curso. */
  legs: RouteLeg[]
  /** Hacia dónde mirar al terminar la ruta (o ya parado frente a una puerta). */
  face: Vec2 | null
  /** Parado en este cruce: hay que elegir camino. */
  choice: string | null
  /** Llegó a un final sin salida. */
  deadEnd: boolean
}

export const walkerAt = (pos: RailPos, face: Vec2 | null = null): Walker => ({
  pos,
  remaining: 0,
  legs: [],
  face,
  choice: null,
  deadEnd: false,
})

export const isMoving = (w: Walker) => w.remaining > 0 || w.legs.length > 0

/** Salidas de un cruce menos el tramo por el que se llegó. */
export function onwardExits(g: MuseumGraph, node: string, pos: RailPos): Exit[] {
  return exitsAt(g, node, heading(g, pos)).filter((x) => x.edge !== pos.edge)
}

/** Avanzar `dist` (corta una ruta en curso). Parado en un cruce, sigue de frente si se puede. */
export function forward(g: MuseumGraph, w: Walker, dist = STEP): Walker {
  if (w.choice) {
    const ahead = onwardExits(g, w.choice, w.pos).find((x) => x.arrow === '↑')
    if (!ahead) return w
    return choose(w, ahead, dist)
  }
  return { ...w, remaining: dist, legs: [], face: null, deadEnd: false }
}

export function turnAround(w: Walker): Walker {
  return {
    ...w,
    pos: { ...w.pos, dir: w.pos.dir === 1 ? -1 : 1 },
    remaining: 0,
    legs: [],
    face: null,
    deadEnd: false,
  }
}

/** Elegir una salida en un cruce: entra a ese tramo y camina unos pasos. */
export function choose(w: Walker, exit: Exit, dist = STEP): Walker {
  return { ...walkerAt(exit.start), remaining: dist }
}

/** Empieza a caminar una ruta ("Llevame a…"). */
export function follow(w: Walker, legs: RouteLeg[], face: Vec2): Walker {
  if (legs.length === 0) return { ...w, remaining: 0, legs: [], face, choice: null }
  return { ...w, remaining: 0, legs, face, choice: null, deadEnd: false }
}

/** Qué pasa al llegar a un cruce caminando libre: sigue si hay una sola salida; si no, se detiene. */
function arrive(g: MuseumGraph, w: Walker, node: string): Walker {
  const exits = onwardExits(g, node, w.pos)
  if (exits.length === 1) return { ...w, pos: exits[0].start }
  return { ...w, remaining: 0, choice: exits.length ? node : null, deadEnd: exits.length === 0 }
}

/** Avanza el caminante `dt` segundos. */
export function tick(g: MuseumGraph, w: Walker, dt: number): Walker {
  let budget = SPEED * dt
  let cur = w
  // un cuadro puede cruzar varios tramos cortos; el tope evita un bucle si algo no avanza
  for (let guard = 0; guard < 16 && budget > 1e-9; guard++) {
    if (cur.legs.length) {
      const [leg, ...rest] = cur.legs
      const s0 = cur.pos.edge === leg.edge ? cur.pos.s : leg.from
      const dir = leg.to >= leg.from ? 1 : -1
      const left = Math.abs(leg.to - s0)
      const move = Math.min(left, budget)
      budget -= move
      const done = move >= left
      cur = {
        ...cur,
        pos: { edge: leg.edge, s: done ? leg.to : s0 + dir * move, dir },
        legs: done ? rest : cur.legs,
      }
      if (!cur.legs.length) return cur
      continue
    }
    if (cur.remaining <= 0) return cur
    const move = Math.min(cur.remaining, budget)
    const { pos, node } = step(g, cur.pos, move)
    const moved = Math.abs(pos.s - cur.pos.s)
    budget -= Math.max(moved, node ? 0 : move)
    cur = { ...cur, pos, remaining: cur.remaining - moved }
    if (node) {
      const next = arrive(g, { ...cur, remaining: cur.remaining }, node)
      if (next.pos === cur.pos || next.choice || next.deadEnd) return next
      cur = next
    }
  }
  return cur
}

/**
 * Arrastrar (o la rueda): mueve al instante `ds` (negativo = retrocede) y corta una ruta. Hacia
 * adelante, al llegar a un cruce se comporta como caminar.
 */
export function nudge(g: MuseumGraph, w: Walker, ds: number): Walker {
  const base: Walker = { ...w, legs: [], face: null, remaining: 0, deadEnd: false }
  if (ds >= 0) return tick(g, { ...forward(g, base, ds), remaining: ds }, ds / SPEED + 1e-6)
  const { pos } = step(g, base.pos, ds)
  return { ...base, pos, choice: null }
}
