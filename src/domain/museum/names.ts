/**
 * Nombres por defecto (docs/specs/museum-graph.md): se usan cuando un cruce o tramo no tiene `name`,
 * y nombres de lo que hay detrás de cada puerta.
 */

import { indexOf } from './graph-index'
import type { Door, MuseumContext, MuseumEdge, MuseumGraph, MuseumNode } from './types'

export function nodeName(g: MuseumGraph, n: MuseumNode): string {
  if (n.name) return n.name
  const count = indexOf(g).edgesAt.get(n.id)!.size
  return count >= 3 ? 'Cruce' : count === 2 ? 'Esquina' : 'Fondo'
}

const lowerFirst = (s: string) => s.charAt(0).toLocaleLowerCase('es') + s.slice(1)

/** Nombre de un piso declarado, o uno genérico. */
export function floorName(g: MuseumGraph, level: number): string {
  return g.floors.find((f) => f.level === level)?.name ?? `Piso ${level}`
}

export function edgeName(g: MuseumGraph, e: MuseumEdge): string {
  if (e.name) return e.name
  if (e.kind === 'hall') return 'Pasillo'
  if (e.kind === 'curve') return 'Pasillo curvo'
  const ix = indexOf(g)
  const levels = [ix.node.get(e.a.node)!.level, ix.node.get(e.b.node)!.level]
  // la que se aleja de la planta baja: "Escalera al primer piso", "Escalera al subsuelo"
  const far = Math.abs(levels[0]!) > Math.abs(levels[1]!) ? levels[0]! : levels[1]!
  return `Escalera al ${lowerFirst(floorName(g, far))}`
}

/** Lo que dice una puerta: el nombre de su área o el del depósito. */
export function doorLabel(d: Door, ctx: MuseumContext): string {
  if ('storage' in d.target) return ctx.storage.name ?? 'Depósito'
  const id = d.target.area
  return ctx.areas.find((a) => a.id === id)?.name ?? 'Sala'
}
