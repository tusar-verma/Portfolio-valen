/**
 * Avance sobre rieles (docs/specs/museum-graph.md → "Avance sobre rieles").
 * El riel de un tramo va de centro a centro de sus cruces: el centro de `a`, el recorrido del
 * tramo (edgePath) y el centro de `b`. Una posición es `{ edge, s, dir }`: `s` es la distancia
 * (3D) desde el centro de `a` y `dir` el sentido en que se mira (+1 hacia b, −1 hacia a).
 */

import { HALF_WIDTH, levelY, SIDE_VEC } from './constants'
import { indexOf } from './graph-index'
import { edgePath, leftOf, pointAt, rightOf } from './path'
import type { MuseumEdge, MuseumGraph, Side, Vec2, Vec3 } from './types'

export interface RailPos {
  edge: string
  s: number
  dir: 1 | -1
}

export interface Rail {
  points: Vec3[]
  s: number[]
  tangents: Vec2[]
  length: number
  /** Dónde empieza y termina el tramo propiamente dicho (fuera de los cruces). */
  start: number
  end: number
}

const cache = new WeakMap<MuseumGraph, WeakMap<MuseumEdge, Rail>>()

export function railOf(g: MuseumGraph, e: MuseumEdge): Rail {
  let byEdge = cache.get(g)
  if (!byEdge) {
    byEdge = new WeakMap()
    cache.set(g, byEdge)
  }
  const hit = byEdge.get(e)
  if (hit) return hit
  const ix = indexOf(g)
  const a = ix.node.get(e.a.node)!
  const b = ix.node.get(e.b.node)!
  const path = edgePath(g, e)
  const points: Vec3[] = [[a.x, levelY(a.level), a.z], ...path.points, [b.x, levelY(b.level), b.z]]
  const da = SIDE_VEC[e.a.side]
  const db = SIDE_VEC[e.b.side]
  const tangents: Vec2[] = [da, ...path.tangents, [-db[0], -db[1]]]
  const s = [0, ...path.s.map((x) => x + HALF_WIDTH), path.length + 2 * HALF_WIDTH]
  const rail = {
    points,
    s,
    tangents,
    length: path.length + 2 * HALF_WIDTH,
    start: HALF_WIDTH,
    end: HALF_WIDTH + path.length,
  }
  byEdge.set(e, rail)
  return rail
}

const edgeOf = (g: MuseumGraph, id: string) => indexOf(g).edge.get(id)!

export const railPoint = (g: MuseumGraph, pos: RailPos): Vec3 =>
  pointAt(railOf(g, edgeOf(g, pos.edge)), pos.s).p

/** Hacia dónde mira el visitante, en planta. */
export function heading(g: MuseumGraph, pos: RailPos): Vec2 {
  const d = pointAt(railOf(g, edgeOf(g, pos.edge)), pos.s).dir
  return [d[0] * pos.dir + 0, d[1] * pos.dir + 0]
}

/** Si sube o baja (solo en el tramo de una escalera). */
export function slope(g: MuseumGraph, pos: RailPos): 'up' | 'down' | 'flat' {
  const e = edgeOf(g, pos.edge)
  const rail = railOf(g, e)
  if (e.kind !== 'stairs' || pos.s <= rail.start || pos.s >= rail.end) return 'flat'
  const ix = indexOf(g)
  const rise = ix.node.get(e.b.node)!.level - ix.node.get(e.a.node)!.level
  return rise * pos.dir > 0 ? 'up' : 'down'
}

/** Avanza `ds` (negativo = retrocede) sin salirse del riel. `node`: el cruce al que se llegó, si se llegó a un extremo. */
export function step(
  g: MuseumGraph,
  pos: RailPos,
  ds: number,
): { pos: RailPos; node: string | null } {
  const e = edgeOf(g, pos.edge)
  const len = railOf(g, e).length
  const s = Math.min(Math.max(pos.s + pos.dir * ds, 0), len)
  return { pos: { ...pos, s }, node: s === 0 ? e.a.node : s === len ? e.b.node : null }
}

export type Arrow = '←' | '↑' | '→' | '↓'

export interface Exit {
  edge: string
  side: Side
  arrow: Arrow
  /** Posición para salir por ese tramo, desde el centro del cruce. */
  start: RailPos
}

const ARROW_ORDER: Arrow[] = ['←', '↑', '→', '↓']

/** Flecha de una dirección relativa a hacia dónde se mira. */
export function arrowFor(facing: Vec2, v: Vec2): Arrow {
  const dot = (a: Vec2) => a[0] * v[0] + a[1] * v[1]
  const scores: [Arrow, number][] = [
    ['↑', dot(facing)],
    ['←', dot(leftOf(facing))],
    ['→', dot(rightOf(facing))],
    ['↓', -dot(facing)],
  ]
  return scores.reduce((best, x) => (x[1] > best[1] ? x : best))[0]
}

/** Salidas de un cruce, ordenadas ← ↑ → ↓ según hacia dónde se mira. */
export function exitsAt(g: MuseumGraph, nodeId: string, facing: Vec2): Exit[] {
  const ix = indexOf(g)
  const exits: Exit[] = []
  for (const [side, e] of ix.edgesAt.get(nodeId)!) {
    const fromA = e.a.node === nodeId && e.a.side === side
    exits.push({
      edge: e.id,
      side,
      arrow: arrowFor(facing, SIDE_VEC[side]),
      start: fromA ? { edge: e.id, s: 0, dir: 1 } : { edge: e.id, s: railOf(g, e).length, dir: -1 },
    })
  }
  return exits.sort((p, q) => ARROW_ORDER.indexOf(p.arrow) - ARROW_ORDER.indexOf(q.arrow))
}

/** Dónde aparece el visitante al entrar desde `/` (centro de la entrada, mirando a `entry.facing`). */
export function entryPosition(g: MuseumGraph): RailPos {
  const { node, facing } = g.entry
  return exitsAt(g, node, SIDE_VEC[facing]).find((x) => x.side === facing)!.start
}
