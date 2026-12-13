/**
 * Recorrido de cada tramo (docs/specs/museum-graph.md → "Lo que se calcula", `edgePath`).
 * Recto y escalera: un segmento de lado a lado. Curva: bezier cúbica que sale y llega
 * perpendicular a los lados, con manijas `bend × max(|dx|, |dz|)` (con 0,552 y una L simétrica
 * da un cuarto de círculo), muestreada en CURVE_SAMPLES.
 */

import { CURVE_SAMPLES, DEFAULT_BEND, HALF_WIDTH, levelY, SIDE_VEC } from './constants'
import { indexOf } from './graph-index'
import type { MuseumEdge, MuseumGraph, MuseumNode, Side, Vec2, Vec3 } from './types'

export interface EdgePath {
  /** Puntos por el centro, a la altura del piso (en la escalera, subiendo o bajando). */
  points: Vec3[]
  /** Largo acumulado (3D) en cada punto. */
  s: number[]
  length: number
  /** Largo en planta (el "recorrido" de una escalera). */
  run: number
  /** Dirección en planta (unitaria) en cada punto, de a hacia b. */
  tangents: Vec2[]
}

export const sidePoint = (node: MuseumNode, side: Side): Vec2 => {
  const v = SIDE_VEC[side]
  return [node.x + v[0] * HALF_WIDTH, node.z + v[1] * HALF_WIDTH]
}

/** Izquierda y derecha de una dirección en planta (x a la derecha, z hacia abajo en el plano). */
export const leftOf = (f: Vec2): Vec2 => [f[1], -f[0]]
export const rightOf = (f: Vec2): Vec2 => [-f[1], f[0]]

const unit2 = (v: Vec2): Vec2 => {
  const l = Math.hypot(v[0], v[1])
  return [v[0] / l, v[1] / l]
}

interface Bezier {
  p0: Vec2
  p1: Vec2
  p2: Vec2
  p3: Vec2
}

const bezierOf = (g: MuseumGraph, e: MuseumEdge): Bezier => {
  const ix = indexOf(g)
  const a = ix.node.get(e.a.node)!
  const b = ix.node.get(e.b.node)!
  const p0 = sidePoint(a, e.a.side)
  const p3 = sidePoint(b, e.b.side)
  const k = (e.bend ?? DEFAULT_BEND) * Math.max(Math.abs(p3[0] - p0[0]), Math.abs(p3[1] - p0[1]))
  const da = SIDE_VEC[e.a.side]
  const db = SIDE_VEC[e.b.side]
  return {
    p0,
    p1: [p0[0] + da[0] * k, p0[1] + da[1] * k],
    p2: [p3[0] + db[0] * k, p3[1] + db[1] * k],
    p3,
  }
}

const bez = (c: Bezier, t: number): Vec2 => {
  const m = 1 - t
  const w = [m * m * m, 3 * m * m * t, 3 * m * t * t, t * t * t] as const
  return [
    w[0] * c.p0[0] + w[1] * c.p1[0] + w[2] * c.p2[0] + w[3] * c.p3[0],
    w[0] * c.p0[1] + w[1] * c.p1[1] + w[2] * c.p2[1] + w[3] * c.p3[1],
  ]
}

const bezD1 = (c: Bezier, t: number): Vec2 => {
  const m = 1 - t
  const f = (i: 0 | 1) =>
    3 * m * m * (c.p1[i] - c.p0[i]) +
    6 * m * t * (c.p2[i] - c.p1[i]) +
    3 * t * t * (c.p3[i] - c.p2[i])
  return [f(0), f(1)]
}

const bezD2 = (c: Bezier, t: number): Vec2 => {
  const m = 1 - t
  const f = (i: 0 | 1) =>
    6 * m * (c.p2[i] - 2 * c.p1[i] + c.p0[i]) + 6 * t * (c.p3[i] - 2 * c.p2[i] + c.p1[i])
  return [f(0), f(1)]
}

const cache = new WeakMap<MuseumGraph, WeakMap<MuseumEdge, EdgePath>>()

export function edgePath(g: MuseumGraph, e: MuseumEdge): EdgePath {
  let byEdge = cache.get(g)
  if (!byEdge) {
    byEdge = new WeakMap()
    cache.set(g, byEdge)
  }
  const hit = byEdge.get(e)
  if (hit) return hit
  const path = computePath(g, e)
  byEdge.set(e, path)
  return path
}

function computePath(g: MuseumGraph, e: MuseumEdge): EdgePath {
  const ix = indexOf(g)
  const a = ix.node.get(e.a.node)!
  const b = ix.node.get(e.b.node)!
  const ya = levelY(a.level)
  const yb = levelY(b.level)
  const plan: Vec2[] = []
  const tangents: Vec2[] = []
  if (e.kind === 'curve') {
    const c = bezierOf(g, e)
    for (let i = 0; i <= CURVE_SAMPLES; i++) {
      const t = i / CURVE_SAMPLES
      plan.push(bez(c, t))
      tangents.push(unit2(bezD1(c, t)))
    }
  } else {
    const p0 = sidePoint(a, e.a.side)
    const p1 = sidePoint(b, e.b.side)
    plan.push(p0, p1)
    const f = unit2([p1[0] - p0[0], p1[1] - p0[1]])
    tangents.push(f, f)
  }
  const planS = [0]
  for (let i = 1; i < plan.length; i++) {
    planS.push(
      planS[i - 1]! + Math.hypot(plan[i]![0] - plan[i - 1]![0], plan[i]![1] - plan[i - 1]![1]),
    )
  }
  const run = planS.at(-1)!
  const points: Vec3[] = plan.map((p, i) => [p[0], ya + (yb - ya) * (planS[i]! / run), p[1]])
  const s = [0]
  for (let i = 1; i < points.length; i++) {
    const [p, q] = [points[i - 1]!, points[i]!]
    s.push(s[i - 1]! + Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]))
  }
  return { points, s, length: s.at(-1)!, run, tangents }
}

/** Radio de curvatura en cada muestra (MG-04). Un tramo recto: [Infinity]. */
export function curvatureRadii(g: MuseumGraph, e: MuseumEdge): number[] {
  if (e.kind !== 'curve') return [Infinity]
  const c = bezierOf(g, e)
  const radii: number[] = []
  for (let i = 0; i <= CURVE_SAMPLES; i++) {
    const t = i / CURVE_SAMPLES
    const d1 = bezD1(c, t)
    const d2 = bezD2(c, t)
    const cross = Math.abs(d1[0] * d2[1] - d1[1] * d2[0])
    radii.push(cross === 0 ? Infinity : Math.hypot(d1[0], d1[1]) ** 3 / cross)
  }
  return radii
}

/** Lugar a una distancia `s` (3D) por el centro, con la dirección en planta. Se recorta a los extremos. */
export function pointAt(
  path: { points: Vec3[]; s: number[]; tangents: Vec2[] },
  s: number,
): { p: Vec3; dir: Vec2 } {
  const { points, tangents } = path
  const last = path.s.length - 1
  const target = Math.min(Math.max(s, 0), path.s[last]!)
  let i = 0
  while (i < last - 1 && path.s[i + 1]! < target) i++
  const span = path.s[i + 1]! - path.s[i]!
  const t = span === 0 ? 0 : (target - path.s[i]!) / span
  const p = points[i]!
  const q = points[i + 1]!
  const ta = tangents[i]!
  const tb = tangents[i + 1]!
  return {
    p: [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, p[2] + (q[2] - p[2]) * t],
    dir: unit2([ta[0] + (tb[0] - ta[0]) * t, ta[1] + (tb[1] - ta[1]) * t]),
  }
}

export interface WallLine {
  points: Vec3[]
  s: number[]
  length: number
  tangents: Vec2[]
  /** Normal hacia adentro del pasillo, a una distancia `s` de la pared. */
  normal: (s: number) => Vec2
}

/** Pared izquierda o derecha (mirando de a hacia b) de un tramo: el centro corrido medio ancho. */
export function wallLine(g: MuseumGraph, e: MuseumEdge, side: 'L' | 'R'): WallLine {
  const path = edgePath(g, e)
  const sideOf = side === 'L' ? leftOf : rightOf
  const points: Vec3[] = path.points.map((p, i) => {
    const o = sideOf(path.tangents[i]!)
    return [p[0] + o[0] * HALF_WIDTH, p[1], p[2] + o[1] * HALF_WIDTH]
  })
  const s = [0]
  for (let i = 1; i < points.length; i++) {
    const [p, q] = [points[i - 1]!, points[i]!]
    s.push(s[i - 1]! + Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]))
  }
  const line = { points, s, tangents: path.tangents }
  return {
    ...line,
    length: s.at(-1)!,
    normal: (at) => {
      const o = sideOf(pointAt(line, at).dir)
      return [-o[0] + 0, -o[1] + 0]
    },
  }
}
