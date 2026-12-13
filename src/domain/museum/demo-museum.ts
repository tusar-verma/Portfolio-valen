/**
 * El museo de la demo F (3 pisos, una curva, dos escaleras), en el formato de `hall.museum`.
 * Lo usan los tests del dominio (AC-mg-01, AC-mg-12, AC-mg-13) y sirve de ejemplo de un museo válido.
 * Áreas 1–8 (ver DEMO_CONTEXT); la puerta del depósito está en el subsuelo.
 */

import type { MuseumContext, MuseumGraph } from './types'

export const DEMO_MUSEUM: MuseumGraph = {
  schema: 1,
  floors: [
    { level: -1, name: 'Subsuelo' },
    { level: 0, name: 'Planta baja' },
    { level: 1, name: 'Primer piso' },
  ],
  nodes: [
    { id: 'A', x: 0, z: 0, level: 0, name: 'Entrada' },
    { id: 'B', x: 0, z: -2600, level: 0 },
    { id: 'C', x: -2800, z: -2600, level: 0, name: 'Fondo oeste' },
    { id: 'D', x: 1800, z: -4400, level: 0, name: 'Rellano de las escaleras' },
    { id: 'E', x: 4000, z: -4400, level: 1 },
    { id: 'F', x: 4000, z: -7200, level: 1 },
    { id: 'H', x: 1800, z: -2200, level: -1 },
    { id: 'I', x: 4400, z: -2200, level: -1 },
  ],
  edges: [
    {
      id: 'e0',
      kind: 'hall',
      a: { node: 'A', side: 'N' },
      b: { node: 'B', side: 'S' },
      name: 'Pasillo de entrada',
    },
    { id: 'e1', kind: 'hall', a: { node: 'B', side: 'W' }, b: { node: 'C', side: 'E' } },
    { id: 'e2', kind: 'curve', a: { node: 'B', side: 'N' }, b: { node: 'D', side: 'W' } },
    { id: 'e3', kind: 'stairs', a: { node: 'D', side: 'E' }, b: { node: 'E', side: 'W' } },
    { id: 'e4', kind: 'stairs', a: { node: 'D', side: 'S' }, b: { node: 'H', side: 'N' } },
    { id: 'e5', kind: 'hall', a: { node: 'E', side: 'N' }, b: { node: 'F', side: 'S' } },
    { id: 'e6', kind: 'hall', a: { node: 'H', side: 'E' }, b: { node: 'I', side: 'W' } },
  ],
  finishes: {},
  fixtures: [
    { id: 'd1', kind: 'door', target: { area: 1 }, at: { edge: 'e0', along: 0.32, side: 'L' } },
    { id: 'd2', kind: 'door', target: { area: 2 }, at: { edge: 'e0', along: 0.6, side: 'R' } },
    { id: 'd3', kind: 'door', target: { area: 3 }, at: { edge: 'e1', along: 0.5, side: 'R' } },
    { id: 'd4', kind: 'door', target: { area: 4 }, at: { node: 'C', side: 'W' } },
    { id: 'd5', kind: 'door', target: { area: 5 }, at: { edge: 'e5', along: 0.35, side: 'L' } },
    { id: 'd6', kind: 'door', target: { area: 6 }, at: { edge: 'e5', along: 0.62, side: 'R' } },
    { id: 'd7', kind: 'door', target: { area: 7 }, at: { node: 'F', side: 'N' } },
    { id: 'd8', kind: 'door', target: { area: 8 }, at: { edge: 'e6', along: 0.45, side: 'L' } },
    { id: 'd9', kind: 'door', target: { storage: true }, at: { node: 'I', side: 'E' } },
    {
      id: 'f1',
      kind: 'decor',
      visual: 101,
      mount: 'wall',
      at: { edge: 'e0', along: 0.15, side: 'R' },
      width: 120,
      base: 200,
    },
    {
      id: 'f2',
      kind: 'decor',
      visual: 101,
      mount: 'wall',
      at: { edge: 'e2', along: 0.5, side: 'L' },
      width: 130,
      base: 200,
    },
    {
      id: 'p1',
      kind: 'decor',
      visual: 102,
      mount: 'floor',
      at: { edge: 'e2', along: 0.25, offset: 260 },
      width: 62,
    },
    {
      id: 'p2',
      kind: 'decor',
      visual: 102,
      mount: 'floor',
      at: { edge: 'e1', along: 0.2, offset: -270 },
      width: 62,
    },
    {
      id: 'l1',
      kind: 'decor',
      visual: 103,
      mount: 'ceilingFlat',
      at: { node: 'B', dx: 0, dz: 0 },
      width: 120,
    },
  ],
  mascotSpots: [{ id: 'm1', at: { edge: 'e0', along: 0.45, side: 'L' }, height: 0, side: 'left' }],
  entry: { node: 'A', facing: 'N' },
}

export const DEMO_CONTEXT: MuseumContext = {
  areas: [
    { id: 1, name: 'Dibujo', status: 'active' },
    { id: 2, name: 'Pintura', status: 'active' },
    { id: 3, name: 'Escultura', status: 'active' },
    { id: 4, name: 'Bocetos', status: 'active' },
    { id: 5, name: 'Grabado', status: 'active' },
    { id: 6, name: 'Animación', status: 'active' },
    { id: 7, name: 'Fotografía', status: 'active' },
    { id: 8, name: 'Archivo', status: 'active' },
  ],
  storage: { enabled: true, name: 'Depósito' },
  visuals: [
    { id: 101, category: 'frame', aspect: 1.25 },
    { id: 102, category: 'decoration', aspect: 2 },
    { id: 103, category: 'decoration', aspect: 1 },
    { id: 201, category: 'surface', surface: { kind: 'wall', repeat: 240 } },
    { id: 202, category: 'surface', surface: { kind: 'floor', repeat: 120 } },
  ],
}

/** Copia profunda para que cada test la modifique sin afectar a los demás. */
export const demoMuseum = (): MuseumGraph => structuredClone(DEMO_MUSEUM)
export const demoContext = (): MuseumContext => structuredClone(DEMO_CONTEXT)
