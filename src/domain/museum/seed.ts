/**
 * Museo provisorio (docs/specs/museum-graph.md → `seedMuseum`): un museo válido con una puerta por
 * área activa y la del depósito (si está habilitado). Lo usan `pnpm seed` y "Volver al museo
 * inicial" del editor.
 *
 * Planta baja: una T (entrada → cruce, un pasillo al oeste y uno curvo que dobla al este) con
 * lugar para 6 áreas y el depósito. Con más de 6 áreas, una escalera sube a un primer piso con
 * pasillos en fila hacia el norte, cada uno con 8 puertas, y una al fondo.
 */

import type {
  Door,
  DoorTarget,
  MuseumContext,
  MuseumEdge,
  MuseumGraph,
  MuseumNode,
  WallSpot,
} from './types'

const GROUND_SLOTS: WallSpot[] = [
  { node: 'oeste', side: 'W' },
  { node: 'rellano', side: 'N' },
  { edge: 'entrada', along: 0.35, side: 'L' },
  { edge: 'entrada', along: 0.35, side: 'R' },
  { edge: 'pasillo-oeste', along: 0.5, side: 'L' },
  { edge: 'pasillo-oeste', along: 0.5, side: 'R' },
  { edge: 'entrada', along: 0.7, side: 'L' },
]
const GROUND_AREAS = 6
const PER_HALL = 8
/** Distancia entre cruces del primer piso (pasillos de 2080). */
const UPPER_STEP = 2800

export function seedMuseum(ctx: Pick<MuseumContext, 'areas' | 'storage'>): MuseumGraph {
  const nodes: MuseumNode[] = [
    { id: 'entrada', x: 0, z: 0, level: 0, name: 'Entrada' },
    { id: 'cruce', x: 0, z: -2600, level: 0 },
    { id: 'oeste', x: -2800, z: -2600, level: 0 },
    { id: 'rellano', x: 1800, z: -4400, level: 0 },
  ]
  const edges: MuseumEdge[] = [
    {
      id: 'entrada',
      kind: 'hall',
      a: { node: 'entrada', side: 'N' },
      b: { node: 'cruce', side: 'S' },
      name: 'Pasillo de entrada',
    },
    {
      id: 'pasillo-oeste',
      kind: 'hall',
      a: { node: 'cruce', side: 'W' },
      b: { node: 'oeste', side: 'E' },
    },
    {
      id: 'curva',
      kind: 'curve',
      a: { node: 'cruce', side: 'N' },
      b: { node: 'rellano', side: 'W' },
    },
  ]
  const active = ctx.areas.filter((a) => a.status === 'active')
  const targets: DoorTarget[] = [
    ...active.slice(0, GROUND_AREAS).map((a) => ({ area: a.id })),
    ...(ctx.storage.enabled ? [{ storage: true as const }] : []),
    ...active.slice(GROUND_AREAS).map((a) => ({ area: a.id })),
  ]
  const ground = Math.min(targets.length, GROUND_SLOTS.length)
  const slots: WallSpot[] = GROUND_SLOTS.slice(0, ground)
  const floors = [{ level: 0, name: 'Planta baja' }]

  const upper = targets.length - ground
  if (upper > 0) {
    floors.push({ level: 1, name: 'Primer piso' })
    const halls = Math.max(1, Math.ceil((upper - 1) / PER_HALL))
    nodes.push({ id: 'arriba-0', x: 4000, z: -4400, level: 1, name: 'Llegada al primer piso' })
    edges.push({
      id: 'escalera',
      kind: 'stairs',
      a: { node: 'rellano', side: 'E' },
      b: { node: 'arriba-0', side: 'W' },
    })
    for (let i = 1; i <= halls; i++) {
      nodes.push({ id: `arriba-${i}`, x: 4000, z: -4400 - UPPER_STEP * i, level: 1 })
      edges.push({
        id: `arriba-${i}`,
        kind: 'hall',
        a: { node: `arriba-${i - 1}`, side: 'N' },
        b: { node: `arriba-${i}`, side: 'S' },
      })
    }
    slots.push({ node: `arriba-${halls}`, side: 'N' })
    for (let i = 1; i <= halls; i++) {
      for (const along of [0.2, 0.4, 0.6, 0.8]) {
        slots.push(
          { edge: `arriba-${i}`, along, side: 'L' },
          { edge: `arriba-${i}`, along, side: 'R' },
        )
      }
    }
  }

  const fixtures: Door[] = targets.map((target, i) => ({
    id: 'storage' in target ? 'puerta-deposito' : `puerta-${target.area}`,
    kind: 'door',
    target,
    at: slots[i]!,
  }))
  return {
    schema: 1,
    floors,
    nodes,
    edges,
    finishes: {},
    fixtures,
    // mascot.md: un escondite de ejemplo en el pasillo de entrada, entre puertas
    mascotSpots: [
      {
        id: 'bichito-entrada',
        at: { edge: 'entrada', along: 0.6, side: 'R' },
        height: 120,
        side: 'left',
      },
    ],
    entry: { node: 'entrada', facing: 'N' },
  }
}
