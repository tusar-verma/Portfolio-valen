/**
 * Geometría del plano del editor (spec `plan-editor.md`, "Pantalla"), sin React: dónde está cada
 * cosa en planta y, al revés, qué pared, piso o cruce queda más cerca de un punto (para soltar lo que
 * se arrastra). Coordenadas de planta: x y z del museo.
 */

import { HALF_WIDTH, SIDE_VEC, SIDES } from '@/domain/museum/constants'
import { resolveFloor, wallAnchor } from '@/domain/museum/fixtures'
import { indexOf } from '@/domain/museum/graph-index'
import { edgePath, pointAt, wallLine } from '@/domain/museum/path'
import type {
  Fixture,
  FloorSpot,
  MuseumGraph,
  Side,
  Vec2,
  Vec3,
  WallSpot,
} from '@/domain/museum/types'

export type PlanPoint = { x: number; z: number }

const dist2 = (a: Vec2, b: Vec2) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2

/** Proyección de un punto sobre una polilínea (en planta): distancia², largo hasta ahí, punto y dirección. */
function project(
  line: { points: Vec3[]; s: number[] },
  q: Vec2,
): { d2: number; s: number; at: Vec2; dir: Vec2 } {
  let best = { d2: Infinity, s: 0, at: [0, 0] as Vec2, dir: [1, 0] as Vec2 }
  for (let i = 1; i < line.points.length; i++) {
    const a = line.points[i - 1]!
    const b = line.points[i]!
    const vx = b[0] - a[0]
    const vz = b[2] - a[2]
    const len2 = vx * vx + vz * vz
    const t = len2 ? Math.max(0, Math.min(1, ((q[0] - a[0]) * vx + (q[1] - a[2]) * vz) / len2)) : 0
    const at: Vec2 = [a[0] + vx * t, a[2] + vz * t]
    const d2 = dist2(at, q)
    if (d2 < best.d2) {
      const len = Math.sqrt(len2) || 1
      best = {
        d2,
        s: line.s[i - 1]! + (line.s[i]! - line.s[i - 1]!) * t,
        at,
        dir: [vx / len, vz / len],
      }
    }
  }
  return best
}

/** Nivel de un lugar de pared o de piso. */
export function spotLevel(g: MuseumGraph, at: WallSpot | FloorSpot): number | null {
  const ix = indexOf(g)
  if ('edge' in at) {
    const e = ix.edge.get(at.edge)
    return e ? (ix.node.get(e.a.node)?.level ?? null) : null
  }
  return ix.node.get(at.node)?.level ?? null
}

/** Dónde dibujar algo colgado o apoyado, en planta (null si su pieza no existe). */
export function fixturePoint(g: MuseumGraph, f: Pick<Fixture, 'at'>): Vec2 | null {
  try {
    if ('side' in f.at) {
      const { point } = wallAnchor(g, f.at)
      return [point[0], point[2]]
    }
    return resolveFloor(g, f.at).world
  } catch {
    return null
  }
}

/** Lados de un cruce sin tramo (donde va la lengüeta para unir). */
export function freeSides(g: MuseumGraph, node: string): Side[] {
  const used = indexOf(g).edgesAt.get(node)
  return SIDES.filter((s) => !used?.has(s))
}

/** El cruce del piso cuyo cuadrado contiene el punto. */
export function nodeAt(g: MuseumGraph, level: number, p: PlanPoint): string | null {
  for (const n of g.nodes) {
    if (n.level !== level) continue
    if (Math.abs(p.x - n.x) <= HALF_WIDTH && Math.abs(p.z - n.z) <= HALF_WIDTH) return n.id
  }
  return null
}

/** La lengüeta (lado libre de un cruce) más cercana, dentro de `reach`. */
export function nearestFreeSide(
  g: MuseumGraph,
  level: number,
  p: PlanPoint,
  reach = 300,
): { node: string; side: Side } | null {
  let best: { node: string; side: Side } | null = null
  let bestD = reach * reach
  for (const n of g.nodes) {
    if (n.level !== level) continue
    for (const side of freeSides(g, n.id)) {
      const v = SIDE_VEC[side]
      const d = dist2([n.x + v[0] * HALF_WIDTH, n.z + v[1] * HALF_WIDTH], [p.x, p.z])
      if (d < bestD) {
        bestD = d
        best = { node: n.id, side }
      }
    }
  }
  return best
}

/**
 * La pared más cercana: la de un tramo (no escalera) o la de un lado libre de un cruce. `along` se
 * redondea a centésimos. null si no hay ninguna a menos de `reach`.
 */
export function nearestWall(
  g: MuseumGraph,
  level: number,
  p: PlanPoint,
  reach = 400,
): WallSpot | null {
  const ix = indexOf(g)
  const q: Vec2 = [p.x, p.z]
  let best: WallSpot | null = null
  let bestD = reach * reach
  for (const e of g.edges) {
    if (e.kind === 'stairs' || e.a.node === e.b.node) continue
    if (ix.node.get(e.a.node)?.level !== level) continue
    for (const side of ['L', 'R'] as const) {
      const line = wallLine(g, e, side)
      const hit = project(line, q)
      if (hit.d2 < bestD) {
        bestD = hit.d2
        const along = line.length ? hit.s / line.length : 0.5
        best = {
          edge: e.id,
          along: Math.round(Math.min(0.95, Math.max(0.05, along)) * 100) / 100,
          side,
        }
      }
    }
  }
  for (const n of g.nodes) {
    if (n.level !== level) continue
    for (const side of freeSides(g, n.id)) {
      const v = SIDE_VEC[side]
      const d = dist2([n.x + v[0] * HALF_WIDTH, n.z + v[1] * HALF_WIDTH], q)
      if (d < bestD) {
        bestD = d
        best = { node: n.id, side }
      }
    }
  }
  return best
}

/** El lugar de piso (o techo) bajo el punto: en un cruce (dx, dz) o a lo largo de un tramo. */
export function nearestFloor(
  g: MuseumGraph,
  level: number,
  p: PlanPoint,
  reach = 400,
): FloorSpot | null {
  const ix = indexOf(g)
  const inNode = nodeAt(g, level, p)
  if (inNode) {
    const n = ix.node.get(inNode)!
    return { node: n.id, dx: Math.round(p.x - n.x), dz: Math.round(p.z - n.z) }
  }
  const q: Vec2 = [p.x, p.z]
  let best: FloorSpot | null = null
  let bestD = reach * reach
  for (const e of g.edges) {
    if (e.a.node === e.b.node || ix.node.get(e.a.node)?.level !== level) continue
    const path = edgePath(g, e)
    const hit = project(path, q)
    {
      if (hit.d2 < bestD) {
        bestD = hit.d2
        const dir = hit.dir
        // derecha mirando de a hacia b (como `resolveFloor`)
        const offset = (q[0] - hit.at[0]) * -dir[1] + (q[1] - hit.at[1]) * dir[0]
        const along = path.length ? hit.s / path.length : 0.5
        best = {
          edge: e.id,
          along: Math.round(along * 100) / 100,
          offset: Math.round(Math.max(-HALF_WIDTH + 40, Math.min(HALF_WIDTH - 40, offset))),
        }
      }
    }
  }
  return best
}

/** Centro de un tramo en planta (para el botón "Cortar" y las etiquetas). */
export function edgeMid(g: MuseumGraph, id: string): Vec2 | null {
  const e = indexOf(g).edge.get(id)
  if (!e) return null
  try {
    const path = edgePath(g, e)
    const { p } = pointAt(path, path.length / 2)
    return [p[0], p[2]]
  } catch {
    return null
  }
}

/** Mueve un lugar de pared o piso `step` u en planta, en la dirección de una flecha. */
export function nudgeSpot(
  g: MuseumGraph,
  at: WallSpot | FloorSpot,
  dir: Side,
  step: number,
): WallSpot | FloorSpot {
  if ('side' in at) {
    if ('edge' in at) {
      const e = indexOf(g).edge.get(at.edge)
      const len = e ? wallLine(g, e, at.side).length : 0
      if (!len) return at
      const sign = dir === 'E' || dir === 'S' ? 1 : -1
      const along = Math.min(0.98, Math.max(0.02, at.along + (sign * step) / len))
      return { ...at, along: Math.round(along * 1000) / 1000 }
    }
    const sign = dir === 'E' || dir === 'S' ? 1 : -1
    const shift = Math.max(
      -HALF_WIDTH + 60,
      Math.min(HALF_WIDTH - 60, (at.shift ?? 0) + sign * step),
    )
    return { ...at, shift }
  }
  const v = SIDE_VEC[dir]
  if ('node' in at) return { ...at, dx: at.dx + v[0] * step, dz: at.dz + v[1] * step }
  const e = indexOf(g).edge.get(at.edge)
  const len = e ? edgePath(g, e).length : 0
  if (!len) return at
  if (dir === 'N' || dir === 'S') {
    const along = Math.min(1, Math.max(0, at.along + (v[1] * step) / len))
    return { ...at, along: Math.round(along * 1000) / 1000 }
  }
  return {
    ...at,
    offset: Math.max(-HALF_WIDTH + 40, Math.min(HALF_WIDTH - 40, at.offset + v[0] * step)),
  }
}
