/** Medidas fijas del museo en v1 (docs/specs/museum-graph.md → "Medidas"). Todo en u. */

import type { Side, Vec2 } from './types'

/** Ancho de pasillo y lado de cruce. */
export const HALL_WIDTH = 720
export const HALF_WIDTH = HALL_WIDTH / 2
export const WALL_HEIGHT = 500
export const FLOOR_HEIGHT = 750
export const EYE_HEIGHT = 250
export const GRID = 100
export const MIN_EDGE_LENGTH = 200
export const MIN_STAIRS_RUN = 1100
export const MIN_CURVE_RADIUS = 360
export const MIN_LEVEL = -2
export const MAX_LEVEL = 3
export const MIN_BEND = 0.3
export const MAX_BEND = 1
/** ≈ cuarto de círculo cuando los cruces forman una L simétrica. */
export const DEFAULT_BEND = 0.552
/** Muestras por curva (edgePath). */
export const CURVE_SAMPLES = 24

export const LIMITS = { nodes: 60, edges: 80, fixtures: 250, mascotSpots: 40, floors: 6 } as const

// Decoraciones
/** Franja de paso: ±150 desde el centro del pasillo. */
export const PASS_HALF = 150
/** Altura libre mínima bajo lo colgado del techo. */
export const CEILING_CLEARANCE = 320
/** Separación mínima entre cosas que chocan. */
export const FIXTURE_GAP = 20
/** Nada encima de una puerta hasta esto sobre su dintel. */
export const LINTEL_CLEARANCE = 40
export const DEFAULT_DOOR_WIDTH = 150
/** Alto / ancho cuando no se conoce el dibujo. */
export const DEFAULT_DOOR_ASPECT = 2
export const DEFAULT_DECOR_ASPECT = 1
export const DEFAULT_RUNNER_WIDTH = 240

/** Dónde termina "Llevame a…": a esta distancia de la puerta. */
export const ROUTE_STOP = 420

/** Escalones: alto máximo de cada uno. */
export const MAX_STEP_RISE = 18

/** N = −z, E = +x, S = +z, W = −x (vista desde arriba). */
export const SIDE_VEC: Record<Side, Vec2> = { N: [0, -1], E: [1, 0], S: [0, 1], W: [-1, 0] }
export const OPPOSITE: Record<Side, Side> = { N: 'S', S: 'N', E: 'W', W: 'E' }
export const SIDES: readonly Side[] = ['N', 'E', 'S', 'W']

/** Altura del piso de un nivel. */
export const levelY = (level: number): number => level * FLOOR_HEIGHT
