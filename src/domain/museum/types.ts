/**
 * Tipos del museo como grafo de piezas (docs/specs/museum-graph.md → "Modelo").
 * Se guarda como JSON en `hall.museum`. Coordenadas en unidades del museo (u):
 * x a la derecha (E), z hacia el visitante en el plano (S), y hacia arriba.
 */

import type { AreaStatus, Id } from '../types'

export type Side = 'N' | 'E' | 'S' | 'W'
export type EdgeKind = 'hall' | 'curve' | 'stairs'
export type SurfaceKind = 'wall' | 'floor' | 'ceiling' | 'runner'

export interface Finishes {
  wall?: Id
  floor?: Id
  ceiling?: Id
  /** null = sin alfombra. */
  runner?: Id | null
}

export interface MuseumNode {
  id: string
  /** Centro del cuadrado; múltiplo de 100. */
  x: number
  z: number
  level: number
  name?: string
  finishes?: Partial<Finishes>
}

export interface EdgeEnd {
  node: string
  side: Side
}

export interface MuseumEdge {
  id: string
  kind: EdgeKind
  a: EdgeEnd
  b: EdgeEnd
  name?: string
  /** Solo curvas: 0,3–1. Por defecto DEFAULT_BEND. */
  bend?: number
  finishes?: Partial<Finishes>
}

/** Pared de un tramo (along 0–1 de a hacia b; L/R mirando de a hacia b) o de un cruce sin tramo en ese lado. */
export type WallSpot =
  { edge: string; along: number; side: 'L' | 'R' } | { node: string; side: Side; shift?: number }

/** Lugar en el piso (o en el techo, visto desde arriba). */
export type FloorSpot =
  { edge: string; along: number; offset: number } | { node: string; dx: number; dz: number }

export type DoorTarget = { area: Id } | { storage: true }

export interface Door {
  id: string
  kind: 'door'
  target: DoorTarget
  visual?: Id
  at: WallSpot
  width?: number
}

export type DecorMount = 'wall' | 'floor' | 'floorFlat' | 'ceiling' | 'ceilingFlat'

export interface Decor {
  id: string
  kind: 'decor'
  visual: Id
  mount: DecorMount
  at: WallSpot | FloorSpot
  width: number
  base?: number
  drop?: number
  rotation?: number
}

export type Fixture = Door | Decor

/** Escondite del bichito (docs/specs/mascot.md). */
export interface MuseumMascotSpot {
  id: string
  at: WallSpot
  /** u desde el piso hasta el punto de apoyo (0–500). */
  height: number
  side: 'left' | 'right' | 'bottom'
}

export interface MuseumFloor {
  level: number
  name: string
}

export interface MuseumGraph {
  schema: 1
  floors: MuseumFloor[]
  nodes: MuseumNode[]
  edges: MuseumEdge[]
  finishes: Finishes
  fixtures: Fixture[]
  mascotSpots: MuseumMascotSpot[]
  entry: { node: string; facing: Side }
}

/** Lo que el dominio necesita saber de afuera del grafo (lo arma el servidor). */
export interface MuseumContext {
  areas: { id: Id; name: string; status: AreaStatus; door?: Id | null }[]
  storage: { enabled: boolean; name?: string; door?: Id | null }
  /** Objetos visuales referidos por el museo. `aspect` = alto / ancho del dibujo. */
  visuals: {
    id: Id
    category: string
    surface?: { kind: SurfaceKind; repeat: number }
    aspect?: number
    archived?: boolean
  }[]
}

export type IssueRef =
  | { graph: true }
  | { node: string }
  | { edge: string }
  | { fixture: string }
  | { spot: string }
  | { area: Id }
  | { floor: number }

export type MuseumRuleCode =
  | 'MG-01'
  | 'MG-02'
  | 'MG-03'
  | 'MG-04'
  | 'MG-05'
  | 'MG-06'
  | 'MG-07'
  | 'MG-08'
  | 'MG-09'
  | 'MG-10'
  | 'MG-11'
  | 'MG-12'
  | 'MG-13'
  | 'MG-14'
  | 'MG-15'
  | 'MG-16'

export interface MuseumIssue {
  code: MuseumRuleCode
  level: 'error' | 'warning'
  ref: IssueRef
  /** En español, para mostrar en el editor. */
  message: string
}

/** Punto 3D en u. */
export type Vec3 = [number, number, number]
/** Punto o vector en planta (x, z). */
export type Vec2 = [number, number]
