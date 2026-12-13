/**
 * Plano de un piso (docs/specs/museum-graph.md → `planOf`): huellas, puertas con su nombre y
 * escaleras con "↑/↓ piso", en coordenadas de planta (x, z). Lo usan el plano del visor,
 * la alternativa 2D y el editor.
 */

import { doorSize, visibleFixtures, wallAnchor } from './fixtures'
import { indexOf } from './graph-index'
import { doorLabel, edgeName, floorName, nodeName } from './names'
import { edgePath, pointAt, wallLine } from './path'
import type { PieceKind } from './geometry'
import type { Door, MuseumContext, MuseumGraph, Vec2 } from './types'

export interface PlanPiece {
  ref: { node: string } | { edge: string }
  kind: PieceKind
  name: string
  outline: Vec2[]
}

export interface PlanDoor {
  id: string
  label: string
  /** false = el visitante no la ve (MG-11); el editor la muestra marcada. */
  visible: boolean
  at: Vec2
  /** Hacia adentro del pasillo. */
  normal: Vec2
  width: number
}

export interface PlanStairs {
  edge: string
  at: Vec2
  dir: 'up' | 'down'
  toLevel: number
  label: string
}

export interface FloorPlan {
  level: number
  name: string
  pieces: PlanPiece[]
  doors: PlanDoor[]
  stairs: PlanStairs[]
  bounds: { x0: number; x1: number; z0: number; z1: number }
}

export function planOf(g: MuseumGraph, ctx: MuseumContext, level: number): FloorPlan {
  const ix = indexOf(g)
  const pieces: PlanPiece[] = []
  const stairs: PlanStairs[] = []
  for (const n of g.nodes) {
    if (n.level !== level) continue
    const [x0, x1, z0, z1] = [n.x - 360, n.x + 360, n.z - 360, n.z + 360]
    pieces.push({
      ref: { node: n.id },
      kind: 'node',
      name: nodeName(g, n),
      outline: [
        [x0, z0],
        [x1, z0],
        [x1, z1],
        [x0, z1],
      ],
    })
  }
  for (const e of g.edges) {
    if (e.a.node === e.b.node) continue
    const la = ix.node.get(e.a.node)!.level
    const lb = ix.node.get(e.b.node)!.level
    if (la !== level && lb !== level) continue
    const left = wallLine(g, e, 'L').points.map((p): Vec2 => [p[0], p[2]])
    const right = wallLine(g, e, 'R').points.map((p): Vec2 => [p[0], p[2]])
    pieces.push({
      ref: { edge: e.id },
      kind: e.kind,
      name: edgeName(g, e),
      outline: [...left, ...right.reverse()],
    })
    if (e.kind === 'stairs') {
      const path = edgePath(g, e)
      const mid = pointAt(path, path.length / 2).p
      const toLevel = la === level ? lb : la
      const dir = toLevel > level ? 'up' : 'down'
      stairs.push({
        edge: e.id,
        at: [mid[0], mid[2]],
        dir,
        toLevel,
        label: `${dir === 'up' ? '↑' : '↓'} ${floorName(g, toLevel)}`,
      })
    }
  }
  const visible = new Set(visibleFixtures(g, ctx).map((f) => f.id))
  const doors: PlanDoor[] = g.fixtures
    .filter((f): f is Door => f.kind === 'door')
    .filter(
      (d) =>
        ix.node.get('edge' in d.at ? ix.edge.get(d.at.edge)!.a.node : d.at.node)!.level === level,
    )
    .map((d) => {
      const { point, normal } = wallAnchor(g, d.at)
      return {
        id: d.id,
        label: doorLabel(d, ctx),
        visible: visible.has(d.id),
        at: [point[0], point[2]],
        normal,
        width: doorSize(d, ctx).width,
      }
    })
  const all = pieces.flatMap((p) => p.outline)
  const bounds = all.length
    ? {
        x0: Math.min(...all.map((p) => p[0])),
        x1: Math.max(...all.map((p) => p[0])),
        z0: Math.min(...all.map((p) => p[1])),
        z1: Math.max(...all.map((p) => p[1])),
      }
    : { x0: 0, x1: 0, z0: 0, z1: 0 }
  return { level, name: floorName(g, level), pieces, doors, stairs, bounds }
}
