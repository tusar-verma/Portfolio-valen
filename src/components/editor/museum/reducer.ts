/**
 * Reducer puro del editor de plano (spec `plan-editor.md`, AC-pe-01…04). Cada gesto es una entrada
 * del historial (`domain/history.ts`); seleccionar no lo es. Se permiten estados inválidos mientras
 * se edita (los marca `validateMuseum`); lo que rompería la forma de los datos se impide acá:
 * fuera de la grilla, o dos tramos en el mismo lado de un cruce (MG-01, MG-02).
 */

import { canRedo, canUndo, createHistory, push, redo, undo, type History } from '@/domain/history'
import {
  DEFAULT_BEND,
  DEFAULT_DOOR_WIDTH,
  GRID,
  HALL_WIDTH,
  MAX_LEVEL,
  MIN_LEVEL,
  OPPOSITE,
  SIDE_VEC,
  SIDES,
} from '@/domain/museum/constants'
import type {
  Decor,
  DecorMount,
  DoorTarget,
  EdgeEnd,
  Finishes,
  FloorSpot,
  Fixture,
  MuseumEdge,
  MuseumGraph,
  MuseumMascotSpot,
  MuseumNode,
  Side,
  SurfaceKind,
  WallSpot,
} from '@/domain/museum/types'
import { straightRun } from '@/domain/museum/validate'

/** Lo que se deshace: el grafo y lo que quedó suelto. */
export interface PlanDoc {
  graph: MuseumGraph
  /** "Sin ubicar": lo que colgaba de piezas borradas. */
  unplaced: Fixture[]
}

export type PlanSelection =
  | { node: string }
  | { edge: string }
  | { fixture: string }
  | { spot: string }
  | { floor: number }
  | null

export interface PlanEditor {
  history: History<PlanDoc>
  /** Lo último guardado ("Descartar" vuelve acá). */
  saved: MuseumGraph
  selection: PlanSelection
  /** Último aviso para la región viva ("El pasillo pasó a curva"). */
  notice: string | null
}

type FixturePatch = Partial<Pick<Decor, 'width' | 'base' | 'drop' | 'rotation' | 'mount'>> & {
  visual?: number
}

export type PlanAction =
  | { type: 'addNode'; level: number; x: number; z: number }
  | { type: 'moveNode'; id: string; x: number; z: number }
  | { type: 'updateNode'; id: string; patch: { name?: string } }
  | { type: 'deleteNode'; id: string }
  | { type: 'connect'; a: EdgeEnd; b: EdgeEnd }
  | { type: 'connectToEmpty'; from: EdgeEnd; x: number; z: number }
  | { type: 'split'; edge: string }
  | { type: 'deleteEdge'; id: string }
  | {
      type: 'updateEdge'
      id: string
      patch: { name?: string; bend?: number; kind?: 'hall' | 'curve' }
    }
  | { type: 'addStairs'; node: string; side: Side; dir: 1 | -1 }
  | { type: 'addFloor'; level: number }
  | { type: 'renameFloor'; level: number; name: string }
  | { type: 'setEntry'; node: string; facing: Side }
  | { type: 'addDoor'; target: DoorTarget; at: WallSpot }
  | { type: 'hangDoor'; id: string; at: WallSpot }
  | {
      type: 'addDecor'
      visual: number
      mount: DecorMount
      at: WallSpot | FloorSpot
      width: number
    }
  | { type: 'moveFixture'; id: string; at: WallSpot | FloorSpot }
  | { type: 'updateFixture'; id: string; patch: FixturePatch }
  | { type: 'removeFixture'; id: string }
  | {
      type: 'setFinish'
      scope: { museum: true } | { node: string } | { edge: string }
      kind: SurfaceKind
      visual: number | null
    }
  | { type: 'addSpot'; at: WallSpot }
  | { type: 'moveSpot'; id: string; at: WallSpot }
  | {
      type: 'updateSpot'
      id: string
      patch: Partial<Pick<MuseumMascotSpot, 'height' | 'side'>>
    }
  | { type: 'removeSpot'; id: string }
  | { type: 'replace'; graph: MuseumGraph }
  | { type: 'discard' }
  | { type: 'markSaved'; graph: MuseumGraph }
  | { type: 'undo' }
  | { type: 'redo' }
  | { type: 'select'; selection: PlanSelection }

// ───────────────────────── ayudas

const snap = (v: number) => Math.round(v / GRID) * GRID
/** Distancia entre centros de una escalera nueva: 1500 u de recorrido (lado a lado), en la grilla. */
const STAIRS_CENTERS = snap(1500 + HALL_WIDTH)

const FLOOR_NAMES: Record<number, string> = {
  [-2]: 'Segundo subsuelo',
  [-1]: 'Subsuelo',
  0: 'Planta baja',
  1: 'Primer piso',
  2: 'Segundo piso',
  3: 'Tercer piso',
}

/** Un id que no está en uso: `prefijo-N`. */
function newId(prefix: string, used: Iterable<string>): string {
  const taken = new Set(used)
  let n = 1
  while (taken.has(`${prefix}-${n}`)) n++
  return `${prefix}-${n}`
}

const allIds = (g: MuseumGraph) => [
  ...g.nodes.map((n) => n.id),
  ...g.edges.map((e) => e.id),
  ...g.fixtures.map((f) => f.id),
]

const sideUsed = (g: MuseumGraph, end: EdgeEnd) =>
  g.edges.some(
    (e) =>
      (e.a.node === end.node && e.a.side === end.side) ||
      (e.b.node === end.node && e.b.side === end.side),
  )

/** El lado de `from` que más mira hacia `to`. */
function sideToward(from: { x: number; z: number }, to: { x: number; z: number }): Side {
  const dx = to.x - from.x
  const dz = to.z - from.z
  let best: Side = 'N'
  let score = -Infinity
  for (const s of SIDES) {
    const v = SIDE_VEC[s]
    const d = v[0] * dx + v[1] * dz
    if (d > score) {
      score = d
      best = s
    }
  }
  return best
}

/** ¿Algo cuelga de esta pieza? (paredes y pisos de un tramo, o de un cruce) */
const onEdge = (at: WallSpot | FloorSpot, id: string) => 'edge' in at && at.edge === id
const onNode = (at: WallSpot | FloorSpot, id: string) => 'node' in at && at.node === id

/** Recto si se puede (mismo piso, alineados y mirándose); si no, curva. */
function kindFor(g: MuseumGraph, a: EdgeEnd, b: EdgeEnd): 'hall' | 'curve' {
  return straightRun(g, { a, b }) !== null ? 'hall' : 'curve'
}

function withGraph(s: PlanEditor, graph: MuseumGraph, extra: Partial<PlanEditor> = {}) {
  const doc = s.history.present
  return gesture(s, { ...doc, graph }, extra)
}

function gesture(s: PlanEditor, doc: PlanDoc, extra: Partial<PlanEditor> = {}): PlanEditor {
  return { ...s, notice: null, ...extra, history: push(s.history, doc) }
}

function ensureFloor(g: MuseumGraph, level: number): MuseumGraph {
  if (g.floors.some((f) => f.level === level)) return g
  return {
    ...g,
    floors: [...g.floors, { level, name: FLOOR_NAMES[level] ?? `Piso ${level}` }],
  }
}

function setFinishOn(
  finishes: Partial<Finishes> | undefined,
  kind: SurfaceKind,
  visual: number | null,
): Partial<Finishes> {
  const next = { ...(finishes ?? {}) }
  if (visual === null) delete next[kind]
  else next[kind] = visual
  return next
}

// ───────────────────────── reducer

export function createPlanEditor(graph: MuseumGraph): PlanEditor {
  return {
    history: createHistory<PlanDoc>({ graph, unplaced: [] }),
    saved: graph,
    selection: null,
    notice: null,
  }
}

export const canUndoPlan = (s: PlanEditor) => canUndo(s.history)
export const canRedoPlan = (s: PlanEditor) => canRedo(s.history)

export function planReducer(s: PlanEditor, action: PlanAction): PlanEditor {
  const doc = s.history.present
  const g = doc.graph

  switch (action.type) {
    case 'select':
      return { ...s, selection: action.selection }
    case 'undo':
      return { ...s, history: undo(s.history), notice: 'Deshecho' }
    case 'redo':
      return { ...s, history: redo(s.history), notice: 'Rehecho' }
    case 'discard':
      return gesture(
        s,
        { graph: s.saved, unplaced: [] },
        { selection: null, notice: 'Cambios descartados' },
      )
    case 'replace':
      return gesture(s, { graph: action.graph, unplaced: [] }, { selection: null })
    case 'markSaved':
      // lo guardado ya no tiene sueltos: las puertas volvieron a la biblioteca y las decoraciones
      // se descartaron (si no se siguió editando mientras se guardaba)
      return {
        ...s,
        saved: action.graph,
        history:
          doc.graph === action.graph
            ? { ...s.history, present: { ...doc, unplaced: [] } }
            : s.history,
      }

    case 'addNode': {
      const level = Math.max(MIN_LEVEL, Math.min(MAX_LEVEL, action.level))
      const id = newId('cruce', allIds(g))
      const node: MuseumNode = { id, x: snap(action.x), z: snap(action.z), level }
      return withGraph(s, ensureFloor({ ...g, nodes: [...g.nodes, node] }, level), {
        selection: { node: id },
        notice: `Cruce agregado en x ${node.x}, z ${node.z}`,
      })
    }

    case 'moveNode': {
      const x = snap(action.x)
      const z = snap(action.z)
      const target = g.nodes.find((n) => n.id === action.id)
      if (!target || (target.x === x && target.z === z)) return s
      const moved: MuseumGraph = {
        ...g,
        nodes: g.nodes.map((n) => (n.id === action.id ? { ...n, x, z } : n)),
      }
      // AC-pe-02: un recto que deja de estar alineado pasa a curva
      let curved = 0
      const edges = moved.edges.map((e) => {
        if (e.kind !== 'hall' || (e.a.node !== action.id && e.b.node !== action.id)) return e
        if (straightRun(moved, e) !== null) return e
        curved++
        return { ...e, kind: 'curve' as const, bend: DEFAULT_BEND }
      })
      return withGraph(
        s,
        { ...moved, edges },
        {
          notice: curved ? 'El pasillo pasó a curva' : `Cruce movido a x ${x}, z ${z}`,
        },
      )
    }

    case 'updateNode':
      return withGraph(s, {
        ...g,
        nodes: g.nodes.map((n) => (n.id === action.id ? { ...n, ...action.patch } : n)),
      })

    case 'deleteNode': {
      if (!g.nodes.some((n) => n.id === action.id)) return s
      const gone = new Set(
        g.edges.filter((e) => e.a.node === action.id || e.b.node === action.id).map((e) => e.id),
      )
      const loose = (at: WallSpot | FloorSpot) =>
        onNode(at, action.id) || [...gone].some((id) => onEdge(at, id))
      return gesture(
        s,
        {
          graph: {
            ...g,
            nodes: g.nodes.filter((n) => n.id !== action.id),
            edges: g.edges.filter((e) => !gone.has(e.id)),
            fixtures: g.fixtures.filter((f) => !loose(f.at)),
            mascotSpots: g.mascotSpots.filter((m) => !loose(m.at)),
          },
          unplaced: [...doc.unplaced, ...g.fixtures.filter((f) => loose(f.at))],
        },
        { selection: null, notice: 'Cruce borrado' },
      )
    }

    case 'connect': {
      const { a, b } = action
      if (a.node === b.node || sideUsed(g, a) || sideUsed(g, b)) return s
      const na = g.nodes.find((n) => n.id === a.node)
      const nb = g.nodes.find((n) => n.id === b.node)
      if (!na || !nb || na.level !== nb.level) return s
      const edge: MuseumEdge = { id: newId('tramo', allIds(g)), kind: kindFor(g, a, b), a, b }
      if (edge.kind === 'curve') edge.bend = DEFAULT_BEND
      return withGraph(
        s,
        { ...g, edges: [...g.edges, edge] },
        { selection: { edge: edge.id }, notice: 'Pasillo unido' },
      )
    }

    case 'connectToEmpty': {
      const from = g.nodes.find((n) => n.id === action.from.node)
      if (!from || sideUsed(g, action.from)) return s
      const id = newId('cruce', allIds(g))
      const node: MuseumNode = { id, x: snap(action.x), z: snap(action.z), level: from.level }
      const withNode = { ...g, nodes: [...g.nodes, node] }
      const b: EdgeEnd = { node: id, side: sideToward(node, from) }
      const edge: MuseumEdge = {
        id: newId('tramo', [...allIds(g), id]),
        kind: kindFor(withNode, action.from, b),
        a: action.from,
        b,
      }
      if (edge.kind === 'curve') edge.bend = DEFAULT_BEND
      return withGraph(
        s,
        { ...withNode, edges: [...g.edges, edge] },
        { selection: { node: id }, notice: 'Cruce nuevo unido' },
      )
    }

    case 'split': {
      const e = g.edges.find((x) => x.id === action.edge)
      if (!e || e.kind === 'stairs') return s
      const na = g.nodes.find((n) => n.id === e.a.node)!
      const nb = g.nodes.find((n) => n.id === e.b.node)!
      const id = newId('cruce', allIds(g))
      const mid: MuseumNode = {
        id,
        x: snap((na.x + nb.x) / 2),
        z: snap((na.z + nb.z) / 2),
        level: na.level,
      }
      const withMid = { ...g, nodes: [...g.nodes, mid] }
      const used = [...allIds(g), id]
      const e1: MuseumEdge = {
        ...e,
        id: newId(e.id, used),
        b: { node: id, side: sideToward(mid, na) },
      }
      const e2: MuseumEdge = {
        ...e,
        id: newId(e.id, [...used, e1.id]),
        a: { node: id, side: sideToward(mid, nb) },
      }
      for (const part of [e1, e2]) {
        part.kind = kindFor(withMid, part.a, part.b)
        if (part.kind === 'hall') delete part.bend
        else part.bend = part.bend ?? DEFAULT_BEND
      }
      // lo colgado sigue en su lugar: la mitad de `along` cae en cada tramo nuevo
      const remap = <T extends WallSpot | FloorSpot>(at: T): T => {
        if (!onEdge(at, e.id)) return at
        const along = (at as { along: number }).along
        return along < 0.5
          ? { ...at, edge: e1.id, along: along * 2 }
          : { ...at, edge: e2.id, along: (along - 0.5) * 2 }
      }
      return withGraph(
        s,
        {
          ...withMid,
          edges: [...g.edges.filter((x) => x.id !== e.id), e1, e2],
          fixtures: g.fixtures.map((f) => ({ ...f, at: remap(f.at) }) as Fixture),
          mascotSpots: g.mascotSpots.map((m) => ({ ...m, at: remap(m.at) })),
        },
        { selection: { node: id }, notice: 'Tramo cortado: cruce nuevo en el medio' },
      )
    }

    case 'deleteEdge': {
      if (!g.edges.some((e) => e.id === action.id)) return s
      const loose = (at: WallSpot | FloorSpot) => onEdge(at, action.id)
      return gesture(
        s,
        {
          graph: {
            ...g,
            edges: g.edges.filter((e) => e.id !== action.id),
            fixtures: g.fixtures.filter((f) => !loose(f.at)),
            mascotSpots: g.mascotSpots.filter((m) => !loose(m.at)),
          },
          unplaced: [...doc.unplaced, ...g.fixtures.filter((f) => loose(f.at))],
        },
        { selection: null, notice: 'Tramo borrado' },
      )
    }

    case 'updateEdge': {
      const e = g.edges.find((x) => x.id === action.id)
      if (!e) return s
      const next: MuseumEdge = { ...e, ...action.patch }
      if (next.kind === 'hall') delete next.bend
      else if (next.kind === 'curve') next.bend = next.bend ?? DEFAULT_BEND
      return withGraph(s, { ...g, edges: g.edges.map((x) => (x.id === e.id ? next : x)) })
    }

    case 'addStairs': {
      const from = g.nodes.find((n) => n.id === action.node)
      const end = { node: action.node, side: action.side }
      const level = from ? from.level + action.dir : 0
      if (!from || sideUsed(g, end) || level < MIN_LEVEL || level > MAX_LEVEL) return s
      const v = SIDE_VEC[action.side]
      const id = newId('cruce', allIds(g))
      const top: MuseumNode = {
        id,
        x: from.x + v[0] * STAIRS_CENTERS,
        z: from.z + v[1] * STAIRS_CENTERS,
        level,
      }
      const edge: MuseumEdge = {
        id: newId('escalera', [...allIds(g), id]),
        kind: 'stairs',
        a: end,
        b: { node: id, side: OPPOSITE[action.side] },
      }
      return withGraph(
        s,
        ensureFloor({ ...g, nodes: [...g.nodes, top], edges: [...g.edges, edge] }, level),
        {
          selection: { node: id },
          notice:
            action.dir === 1 ? 'Escalera hacia arriba agregada' : 'Escalera hacia abajo agregada',
        },
      )
    }

    case 'addFloor': {
      if (action.level < MIN_LEVEL || action.level > MAX_LEVEL) return s
      const next = ensureFloor(g, action.level)
      return next === g ? s : withGraph(s, next, { selection: { floor: action.level } })
    }

    case 'renameFloor':
      return withGraph(s, {
        ...g,
        floors: g.floors.map((f) => (f.level === action.level ? { ...f, name: action.name } : f)),
      })

    case 'setEntry':
      return withGraph(s, { ...g, entry: { node: action.node, facing: action.facing } })

    case 'addDoor': {
      const id = newId('puerta', [...allIds(g), ...doc.unplaced.map((f) => f.id)])
      const door: Fixture = {
        id,
        kind: 'door',
        target: action.target,
        at: action.at,
        width: DEFAULT_DOOR_WIDTH,
      }
      return withGraph(
        s,
        { ...g, fixtures: [...g.fixtures, door] },
        { selection: { fixture: id }, notice: 'Puerta colgada' },
      )
    }

    case 'hangDoor': {
      const loose = doc.unplaced.find((f) => f.id === action.id)
      if (!loose) return s
      return gesture(
        s,
        {
          graph: { ...g, fixtures: [...g.fixtures, { ...loose, at: action.at } as Fixture] },
          unplaced: doc.unplaced.filter((f) => f.id !== action.id),
        },
        { selection: { fixture: action.id }, notice: 'Colgado de nuevo' },
      )
    }

    case 'addDecor': {
      const id = newId('deco', [...allIds(g), ...doc.unplaced.map((f) => f.id)])
      const decor: Decor = {
        id,
        kind: 'decor',
        visual: action.visual,
        mount: action.mount,
        at: action.at,
        width: action.width,
      }
      return withGraph(
        s,
        { ...g, fixtures: [...g.fixtures, decor] },
        { selection: { fixture: id }, notice: 'Decoración agregada' },
      )
    }

    case 'moveFixture':
      if (!g.fixtures.some((f) => f.id === action.id)) return s
      return withGraph(s, {
        ...g,
        fixtures: g.fixtures.map((f) =>
          f.id === action.id ? ({ ...f, at: action.at } as Fixture) : f,
        ),
      })

    case 'updateFixture':
      if (!g.fixtures.some((f) => f.id === action.id)) return s
      return withGraph(s, {
        ...g,
        fixtures: g.fixtures.map((f) =>
          f.id === action.id ? ({ ...f, ...action.patch } as Fixture) : f,
        ),
      })

    case 'removeFixture':
      if (!g.fixtures.some((f) => f.id === action.id)) return s
      return withGraph(
        s,
        { ...g, fixtures: g.fixtures.filter((f) => f.id !== action.id) },
        { selection: null, notice: 'Quitado' },
      )

    // ── escondites del bichito (P5.T7, F-14; MG-16 lo marca `validateMuseum`)
    case 'addSpot': {
      const id = newId('escondite', [...allIds(g), ...g.mascotSpots.map((m) => m.id)])
      const spot: MuseumMascotSpot = { id, at: action.at, height: 120, side: 'left' }
      return withGraph(
        s,
        { ...g, mascotSpots: [...g.mascotSpots, spot] },
        { selection: { spot: id }, notice: 'Escondite agregado' },
      )
    }

    case 'moveSpot':
      if (!g.mascotSpots.some((m) => m.id === action.id)) return s
      return withGraph(s, {
        ...g,
        mascotSpots: g.mascotSpots.map((m) => (m.id === action.id ? { ...m, at: action.at } : m)),
      })

    case 'updateSpot': {
      if (!g.mascotSpots.some((m) => m.id === action.id)) return s
      const patch = { ...action.patch }
      if (patch.height !== undefined) patch.height = Math.max(0, Math.min(500, patch.height))
      return withGraph(s, {
        ...g,
        mascotSpots: g.mascotSpots.map((m) => (m.id === action.id ? { ...m, ...patch } : m)),
      })
    }

    case 'removeSpot':
      if (!g.mascotSpots.some((m) => m.id === action.id)) return s
      return withGraph(
        s,
        { ...g, mascotSpots: g.mascotSpots.filter((m) => m.id !== action.id) },
        { selection: null, notice: 'Escondite borrado' },
      )

    case 'setFinish': {
      const { scope, kind, visual } = action
      if ('museum' in scope) {
        return withGraph(s, { ...g, finishes: setFinishOn(g.finishes, kind, visual) })
      }
      if ('node' in scope) {
        return withGraph(s, {
          ...g,
          nodes: g.nodes.map((n) =>
            n.id === scope.node ? { ...n, finishes: setFinishOn(n.finishes, kind, visual) } : n,
          ),
        })
      }
      return withGraph(s, {
        ...g,
        edges: g.edges.map((e) =>
          e.id === scope.edge ? { ...e, finishes: setFinishOn(e.finishes, kind, visual) } : e,
        ),
      })
    }
  }
}

/**
 * Lo que se manda a guardar: el grafo. Las decoraciones sueltas se descartan (con aviso); las puertas
 * sueltas vuelven a la biblioteca solas (son de su área).
 */
export function forSave(s: PlanEditor): { graph: MuseumGraph; droppedDecor: number } {
  const { graph, unplaced } = s.history.present
  return { graph, droppedDecor: unplaced.filter((f) => f.kind === 'decor').length }
}
