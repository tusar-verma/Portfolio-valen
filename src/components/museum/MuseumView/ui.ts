/**
 * Lógica de la barra del visor 3D (AC-mv-12), sin 3D: el texto de "Estás en", los botones de
 * salida de un cruce con su texto de cartel y "Entrar a …" de las 2 puertas más cercanas.
 */

import { levelY } from '@/domain/museum/constants'
import type { FixturePlacement } from '@/domain/museum/geometry'
import { indexOf } from '@/domain/museum/graph-index'
import { edgeName, floorName, nodeName } from '@/domain/museum/names'
import { heading, railOf, railPoint, type Exit, type RailPos } from '@/domain/museum/rails'
import { signsAt } from '@/domain/museum/signs'
import type { MuseumContext, MuseumGraph, Side, Vec2 } from '@/domain/museum/types'

import { onwardExits } from './walker'

export interface Place {
  /** "Planta baja", "Primer piso" o "En la escalera". */
  floor: string
  /** "Pasillo de entrada", "Cruce"… */
  place: string
  level: number
}

/** "Estás en": el cruce si se está dentro de su cuadrado; si no, el tramo. */
export function placeOf(g: MuseumGraph, pos: RailPos): Place {
  const ix = indexOf(g)
  const e = ix.edge.get(pos.edge)!
  const rail = railOf(g, e)
  const end = pos.s <= rail.start ? e.a : pos.s >= rail.end ? e.b : null
  if (end) {
    const n = ix.node.get(end.node)!
    return { floor: floorName(g, n.level), place: nodeName(g, n), level: n.level }
  }
  const a = ix.node.get(e.a.node)!
  if (e.kind === 'stairs') {
    const b = ix.node.get(e.b.node)!
    const y = railPoint(g, pos)[1]
    const level = Math.abs(y - levelY(a.level)) < Math.abs(y - levelY(b.level)) ? a.level : b.level
    return { floor: 'En la escalera', place: edgeName(g, e), level }
  }
  return { floor: floorName(g, a.level), place: edgeName(g, e), level: a.level }
}

export interface ExitChoice {
  exit: Exit
  /** "← Escultura · Bocetos · y más", o el nombre del tramo si no lleva a ninguna puerta. */
  label: string
  floors: string[]
}

/** Lado del cruce por el que se llegó (para elegir el cartel). */
function arrivedFrom(g: MuseumGraph, node: string, pos: RailPos): Side | null {
  for (const [side, e] of indexOf(g).edgesAt.get(node)!) if (e.id === pos.edge) return side
  return null
}

/** AC-mv-05: un botón por salida, con el texto de su cartel, ordenados ← ↑ → ↓. */
export function exitChoices(
  g: MuseumGraph,
  ctx: MuseumContext,
  node: string,
  pos: RailPos,
): ExitChoice[] {
  const from = arrivedFrom(g, node, pos)
  const sign = signsAt(g, ctx, node).find((s) => s.from === from)
  const ix = indexOf(g)
  return onwardExits(g, node, pos).map((exit) => {
    const line = sign?.lines.find((l) => l.edge === exit.edge)
    const names = line?.names ?? []
    const text = names.length
      ? `${names.join(' · ')}${line?.more ? ' · y más' : ''}`
      : edgeName(g, ix.edge.get(exit.edge)!)
    return {
      exit,
      label: `${exit.arrow} ${text}`,
      floors: (line?.floors ?? []).map((f) => `${f.dir === 'up' ? '↑' : '↓'} ${f.name}`),
    }
  })
}

export interface DoorLinkView {
  fixture: string
  name: string
  href: string
  visible: boolean
}

export const NEAR_DOOR = 900

/** AC-mv-12: las 2 puertas visibles más cercanas, a menos de 900 u y en el mismo piso. */
export function nearbyDoors(
  g: MuseumGraph,
  pos: RailPos,
  placements: FixturePlacement[],
  links: DoorLinkView[],
  max = 2,
): Array<DoorLinkView & { distance: number }> {
  const p = railPoint(g, pos)
  const byId = new Map(links.map((l) => [l.fixture, l]))
  return placements
    .filter((f) => f.kind === 'door' && byId.get(f.id)?.visible)
    .map((f) => {
      const d = Math.hypot(f.anchor[0] - p[0], f.anchor[2] - p[2])
      const sameFloor = Math.abs(f.anchor[1] - p[1]) < 300
      return { link: byId.get(f.id)!, distance: sameFloor ? d : Infinity }
    })
    .filter((x) => x.distance < NEAR_DOOR)
    .sort((a, b) => a.distance - b.distance)
    .slice(0, max)
    .map((x) => ({ ...x.link, distance: x.distance }))
}

/** Ángulo (radianes, como `rotation.y` de three.js) de una dirección en planta. */
export const yawOf = (d: Vec2) => Math.atan2(-d[0], -d[1])

/** Dónde parar frente a una puerta y hacia dónde mirar (AC-mv-07/08: volver de una sala). */
export function facingFor(g: MuseumGraph, pos: RailPos, face: Vec2 | null): Vec2 {
  return face ?? heading(g, pos)
}
