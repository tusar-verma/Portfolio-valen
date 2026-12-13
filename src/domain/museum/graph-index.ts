/**
 * Índices de búsqueda de un museo (por id, tramos de cada cruce). Se calculan una vez por objeto
 * y se guardan en un WeakMap: el grafo se trata como inmutable (el editor arma uno nuevo por cambio).
 */

import type { Fixture, MuseumEdge, MuseumGraph, MuseumNode, Side } from './types'

export interface MuseumIndex {
  node: Map<string, MuseumNode>
  edge: Map<string, MuseumEdge>
  fixture: Map<string, Fixture>
  /** Tramos de cada cruce por lado (si hay dos en un lado, queda el primero: MG-02 lo marca). */
  edgesAt: Map<string, Map<Side, MuseumEdge>>
}

const cache = new WeakMap<MuseumGraph, MuseumIndex>()

export function indexOf(g: MuseumGraph): MuseumIndex {
  const hit = cache.get(g)
  if (hit) return hit
  const node = new Map(g.nodes.map((n) => [n.id, n]))
  const edge = new Map(g.edges.map((e) => [e.id, e]))
  const fixture = new Map(g.fixtures.map((f) => [f.id, f]))
  const edgesAt = new Map<string, Map<Side, MuseumEdge>>(g.nodes.map((n) => [n.id, new Map()]))
  for (const e of g.edges) {
    for (const end of [e.a, e.b]) {
      const sides = edgesAt.get(end.node)
      if (sides && !sides.has(end.side)) sides.set(end.side, e)
    }
  }
  const ix = { node, edge, fixture, edgesAt }
  cache.set(g, ix)
  return ix
}

/** El otro extremo de un tramo visto desde `nodeId`. */
export const otherEnd = (e: MuseumEdge, nodeId: string) => (e.a.node === nodeId ? e.b : e.a)
