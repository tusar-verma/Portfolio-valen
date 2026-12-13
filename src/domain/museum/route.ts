/**
 * "Llevame a…" (docs/specs/museum-graph.md → `routeTo`): la ruta más corta (Dijkstra sobre el
 * largo de los rieles) desde una posición hasta una puerta, cambiando de piso por las escaleras.
 * Termina ROUTE_STOP antes de la puerta, del lado por el que se llega, mirándola en diagonal.
 * Para una puerta en la pared de un cruce, para a ROUTE_STOP de esa pared sobre el tramo por el que llega.
 */

import { HALF_WIDTH, ROUTE_STOP } from './constants'
import { wallAnchor } from './fixtures'
import { indexOf, otherEnd } from './graph-index'
import { edgePath } from './path'
import { railOf, railPoint, type RailPos } from './rails'
import type { MuseumGraph, Vec2 } from './types'

export interface RouteLeg {
  edge: string
  from: number
  to: number
}

export interface Route {
  legs: RouteLeg[]
  stop: RailPos
  /** Hacia dónde mirar al llegar (en planta, unitario). */
  face: Vec2
  length: number
}

interface Target {
  edge: string
  /** Por qué extremo se entra al tramo. */
  enter: 'a' | 'b'
  stop: number
}

export function routeTo(g: MuseumGraph, from: RailPos, fixtureId: string): Route | null {
  const ix = indexOf(g)
  const door = ix.fixture.get(fixtureId)
  if (!door || door.kind !== 'door') return null

  // Dónde se puede parar
  const targets: Target[] = []
  const at = door.at
  if ('edge' in at) {
    const e = ix.edge.get(at.edge)!
    const len = railOf(g, e).length
    const sd = HALF_WIDTH + at.along * edgePath(g, e).length
    targets.push({ edge: e.id, enter: 'a', stop: Math.max(sd - ROUTE_STOP, 0) })
    targets.push({ edge: e.id, enter: 'b', stop: Math.min(sd + ROUTE_STOP, len) })
  } else {
    const back = ROUTE_STOP - HALF_WIDTH // antes del centro del cruce
    for (const e of ix.edgesAt.get(at.node)!.values()) {
      const len = railOf(g, e).length
      if (e.b.node === at.node) targets.push({ edge: e.id, enter: 'a', stop: len - back })
      else targets.push({ edge: e.id, enter: 'b', stop: back })
    }
  }

  // Dijkstra desde los dos extremos del tramo donde está el visitante
  const start = ix.edge.get(from.edge)!
  const startLen = railOf(g, start).length
  const dist = new Map<string, number>([
    [start.a.node, from.s],
    [start.b.node, startLen - from.s],
  ])
  const prev = new Map<string, string | null>([
    [start.a.node, null],
    [start.b.node, null],
  ])
  const done = new Set<string>()
  for (;;) {
    let cur: string | null = null
    for (const [id, d] of dist) if (!done.has(id) && (cur === null || d < dist.get(cur)!)) cur = id
    if (cur === null) break
    done.add(cur)
    for (const e of ix.edgesAt.get(cur)!.values()) {
      const next = otherEnd(e, cur).node
      const d = dist.get(cur)! + railOf(g, e).length
      if (d < (dist.get(next) ?? Infinity)) {
        dist.set(next, d)
        prev.set(next, e.id)
      }
    }
  }

  // El mejor lugar donde parar
  let best: { cost: number; target: Target; direct: boolean } | null = null
  for (const t of targets) {
    const e = ix.edge.get(t.edge)!
    const len = railOf(g, e).length
    const node = t.enter === 'a' ? e.a.node : e.b.node
    const via = (dist.get(node) ?? Infinity) + (t.enter === 'a' ? t.stop : len - t.stop)
    const direct =
      t.edge === from.edge && (t.enter === 'a' ? from.s <= t.stop : from.s >= t.stop)
        ? Math.abs(t.stop - from.s)
        : Infinity
    const cost = Math.min(via, direct)
    if (cost < Infinity && (!best || cost < best.cost))
      best = { cost, target: t, direct: direct <= via }
  }
  if (!best) return null

  const { target } = best
  const e = ix.edge.get(target.edge)!
  const legs: RouteLeg[] = []
  if (best.direct) {
    legs.push({ edge: e.id, from: from.s, to: target.stop })
  } else {
    // de atrás para adelante: el último tramo, los del medio y el primero
    const len = railOf(g, e).length
    legs.push({ edge: e.id, from: target.enter === 'a' ? 0 : len, to: target.stop })
    let node = target.enter === 'a' ? e.a.node : e.b.node
    for (let via = prev.get(node); via; via = prev.get(node)) {
      const m = ix.edge.get(via)!
      const ml = railOf(g, m).length
      legs.unshift(
        m.b.node === node ? { edge: m.id, from: 0, to: ml } : { edge: m.id, from: ml, to: 0 },
      )
      node = otherEnd(m, node).node
    }
    legs.unshift({ edge: start.id, from: from.s, to: node === start.a.node ? 0 : startLen })
  }
  const last = legs.at(-1)!
  const stop: RailPos = { edge: last.edge, s: last.to, dir: last.to >= last.from ? 1 : -1 }
  const p = railPoint(g, stop)
  const d = wallAnchor(g, at).point
  const v: Vec2 = [d[0] - p[0], d[2] - p[2]]
  const l = Math.hypot(v[0], v[1])
  return {
    legs: legs.filter((x) => x.from !== x.to),
    stop,
    face: [v[0] / l, v[1] / l],
    length: best.cost,
  }
}
