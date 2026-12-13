/**
 * MG-06 (R-24): sin superposición en un mismo piso (docs/specs/museum-graph.md).
 * Cada pieza tiene una huella en planta hecha de polígonos convexos: el cuadrado de un cruce,
 * el rectángulo de un pasillo o escalera, o una tira de cuadriláteros para una curva.
 * Dos piezas chocan si sus huellas se meten más de OVERLAP_EPS una en la otra (tocarse vale).
 * Un tramo no choca con sus propios cruces. Una escalera ocupa su huella en los dos pisos.
 */

import { HALF_WIDTH } from './constants'
import { indexOf } from './graph-index'
import { wallLine } from './path'
import type { MuseumGraph, MuseumIssue, Vec2 } from './types'

/** Tolerancia en u: menos que esto es "tocarse". */
export const OVERLAP_EPS = 1

export interface Footprint {
  ref: { node: string } | { edge: string }
  level: number
  poly: Vec2[]
}

export function footprints(g: MuseumGraph): Footprint[] {
  const ix = indexOf(g)
  const out: Footprint[] = []
  for (const n of g.nodes) {
    const [x0, x1, z0, z1] = [
      n.x - HALF_WIDTH,
      n.x + HALF_WIDTH,
      n.z - HALF_WIDTH,
      n.z + HALF_WIDTH,
    ]
    out.push({
      ref: { node: n.id },
      level: n.level,
      poly: [
        [x0, z0],
        [x1, z0],
        [x1, z1],
        [x0, z1],
      ],
    })
  }
  for (const e of g.edges) {
    if (e.a.node === e.b.node) continue // MG-02
    const a = ix.node.get(e.a.node)!
    const b = ix.node.get(e.b.node)!
    const levels = e.kind === 'stairs' ? [...new Set([a.level, b.level])] : [a.level]
    const left = wallLine(g, e, 'L').points
    const right = wallLine(g, e, 'R').points
    for (let i = 0; i < left.length - 1; i++) {
      const poly: Vec2[] = [
        [left[i]![0], left[i]![2]],
        [left[i + 1]![0], left[i + 1]![2]],
        [right[i + 1]![0], right[i + 1]![2]],
        [right[i]![0], right[i]![2]],
      ]
      for (const level of levels) out.push({ ref: { edge: e.id }, level, poly })
    }
  }
  return out
}

/** Cuánto se mete un polígono convexo en otro (≤ 0: separados o tocándose). */
export function penetration(p: Vec2[], q: Vec2[]): number {
  let min = Infinity
  for (const poly of [p, q]) {
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i]!
      const b = poly[(i + 1) % poly.length]!
      const len = Math.hypot(b[0] - a[0], b[1] - a[1])
      if (len < 1e-9) continue // lado degenerado
      const axis: Vec2 = [-(b[1] - a[1]) / len, (b[0] - a[0]) / len]
      const [p0, p1] = project(p, axis)
      const [q0, q1] = project(q, axis)
      min = Math.min(min, Math.min(p1, q1) - Math.max(p0, q0))
    }
  }
  return min
}

const project = (poly: Vec2[], axis: Vec2): [number, number] => {
  let lo = Infinity
  let hi = -Infinity
  for (const v of poly) {
    const d = v[0] * axis[0] + v[1] * axis[1]
    lo = Math.min(lo, d)
    hi = Math.max(hi, d)
  }
  return [lo, hi]
}

const keyOf = (ref: Footprint['ref']) => ('node' in ref ? `n:${ref.node}` : `e:${ref.edge}`)

interface Box {
  x0: number
  x1: number
  z0: number
  z1: number
}
const boxOf = (poly: Vec2[]): Box => ({
  x0: Math.min(...poly.map((v) => v[0])),
  x1: Math.max(...poly.map((v) => v[0])),
  z0: Math.min(...poly.map((v) => v[1])),
  z1: Math.max(...poly.map((v) => v[1])),
})
const boxesMeet = (a: Box, b: Box) =>
  a.x0 < b.x1 - OVERLAP_EPS &&
  b.x0 < a.x1 - OVERLAP_EPS &&
  a.z0 < b.z1 - OVERLAP_EPS &&
  b.z0 < a.z1 - OVERLAP_EPS

export function overlapIssues(g: MuseumGraph): MuseumIssue[] {
  const ix = indexOf(g)
  const fps = footprints(g).map((f) => ({ ...f, key: keyOf(f.ref), box: boxOf(f.poly) }))
  const clashing = new Set<string>()
  for (let i = 0; i < fps.length; i++) {
    for (let j = i + 1; j < fps.length; j++) {
      const p = fps[i]!
      const q = fps[j]!
      if (p.level !== q.level || p.key === q.key) continue
      if (clashing.has(p.key) && clashing.has(q.key)) continue
      if (ownsNode(p.ref, q.ref) || ownsNode(q.ref, p.ref)) continue
      if (!boxesMeet(p.box, q.box)) continue
      if (penetration(p.poly, q.poly) > OVERLAP_EPS) {
        clashing.add(p.key)
        clashing.add(q.key)
      }
    }
  }
  function ownsNode(e: Footprint['ref'], n: Footprint['ref']) {
    if (!('edge' in e) || !('node' in n)) return false
    const edge = ix.edge.get(e.edge)!
    return edge.a.node === n.node || edge.b.node === n.node
  }
  const issues: MuseumIssue[] = []
  for (const f of fps) {
    if (!clashing.has(f.key)) continue
    clashing.delete(f.key)
    issues.push({
      code: 'MG-06',
      level: 'error',
      ref: f.ref,
      message:
        'node' in f.ref
          ? 'Este cruce se superpone con otra pieza del mismo piso.'
          : 'Este tramo se superpone con otra pieza del mismo piso.',
    })
  }
  return issues
}
