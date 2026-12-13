/**
 * Carteles de los cruces (docs/specs/museum-graph.md → `signsAt`). En un cruce con 3 o más tramos,
 * por cada lado por el que se llega, una línea por cada otra salida: flecha relativa, hasta 2
 * destinos (y "y más") y los pisos a los que se sube o baja por ese camino.
 * Los destinos son las puertas **visibles** (MG-11) que se alcanzan sin volver a pasar por el cruce,
 * en orden de recorrido a lo ancho (BFS): primero lo más cercano en cantidad de tramos.
 */

import { SIDE_VEC, SIDES } from './constants'
import { visibleFixtures } from './fixtures'
import { indexOf, otherEnd } from './graph-index'
import { doorLabel, floorName } from './names'
import { arrowFor, type Arrow } from './rails'
import type { Door, MuseumContext, MuseumEdge, MuseumGraph, Side } from './types'

export interface SignLine {
  exit: Side
  edge: string
  arrow: Arrow
  /** Hasta 2 destinos. */
  names: string[]
  more: boolean
  floors: { level: number; name: string; dir: 'up' | 'down' }[]
}

export interface Sign {
  /** Lado del cruce por el que se llega (el cartel mira hacia ahí). */
  from: Side
  lines: SignLine[]
}

const ARROWS: Arrow[] = ['←', '↑', '→', '↓']

export function signsAt(g: MuseumGraph, ctx: MuseumContext, nodeId: string): Sign[] {
  const ix = indexOf(g)
  const sides = ix.edgesAt.get(nodeId)!
  if (sides.size < 3) return []
  const doors = visibleFixtures(g, ctx).filter((f): f is Door => f.kind === 'door')
  const level = ix.node.get(nodeId)!.level

  const onEdge = (e: MuseumEdge, fromNode: string) =>
    doors
      .filter((d) => 'edge' in d.at && d.at.edge === e.id)
      .map((d) => ({
        d,
        k:
          e.a.node === fromNode
            ? (d.at as { along: number }).along
            : 1 - (d.at as { along: number }).along,
      }))
      .sort((p, q) => p.k - q.k)
      .map((x) => doorLabel(x.d, ctx))
  const onNode = (id: string) =>
    SIDES.flatMap((s) =>
      doors.filter((d) => 'node' in d.at && d.at.node === id && d.at.side === s),
    ).map((d) => doorLabel(d, ctx))

  function reach(first: MuseumEdge) {
    const names: string[] = []
    const levels: number[] = []
    const seenNodes = new Set([nodeId])
    const seenEdges = new Set<string>()
    const visit = (e: MuseumEdge, fromNode: string) => {
      seenEdges.add(e.id)
      names.push(...onEdge(e, fromNode))
      const other = ix.node.get(otherEnd(e, fromNode).node)!
      if (other.level !== level && !levels.includes(other.level)) levels.push(other.level)
      return other.id
    }
    const queue = [visit(first, nodeId)]
    while (queue.length) {
      const m = queue.shift()!
      if (seenNodes.has(m)) continue
      seenNodes.add(m)
      names.push(...onNode(m))
      for (const s of SIDES) {
        const e = ix.edgesAt.get(m)!.get(s)
        if (e && !seenEdges.has(e.id)) queue.push(visit(e, m))
      }
    }
    return { names, levels }
  }

  const signs: Sign[] = []
  for (const from of SIDES) {
    if (!sides.has(from)) continue
    const facing = SIDE_VEC[from].map((x) => -x + 0) as [number, number]
    const lines: SignLine[] = []
    for (const [exit, e] of sides) {
      if (exit === from) continue
      const { names, levels } = reach(e)
      lines.push({
        exit,
        edge: e.id,
        arrow: arrowFor(facing, SIDE_VEC[exit]),
        names: names.slice(0, 2),
        more: names.length > 2,
        floors: levels.map((l) => ({
          level: l,
          name: floorName(g, l),
          dir: l > level ? 'up' : 'down',
        })),
      })
    }
    lines.sort((p, q) => ARROWS.indexOf(p.arrow) - ARROWS.indexOf(q.arrow))
    signs.push({ from, lines })
  }
  return signs
}
