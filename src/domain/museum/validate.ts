/**
 * `validateMuseum` (docs/specs/museum-graph.md → "Reglas"). Devuelve todos los problemas con su
 * referencia, para marcarlos en el plano. Errores impiden guardar; avisos no.
 * Si falla el formato (MG-01, R-19) devuelve solo esos problemas: el resto de las reglas
 * necesita referencias que existan.
 */

import {
  DEFAULT_BEND,
  GRID,
  LIMITS,
  MAX_BEND,
  MAX_LEVEL,
  MIN_BEND,
  MIN_CURVE_RADIUS,
  MIN_EDGE_LENGTH,
  MIN_LEVEL,
  MIN_STAIRS_RUN,
  OPPOSITE,
  SIDE_VEC,
  SIDES,
} from './constants'
import { fixtureIssues, isWallSpot } from './fixtures'
import { indexOf, otherEnd } from './graph-index'
import { overlapIssues } from './overlap'
import { curvatureRadii, edgePath, sidePoint } from './path'
import type {
  Finishes,
  FloorSpot,
  IssueRef,
  MuseumContext,
  MuseumEdge,
  MuseumGraph,
  MuseumIssue,
  MuseumRuleCode,
  SurfaceKind,
  WallSpot,
} from './types'

const err = (code: MuseumRuleCode, ref: IssueRef, message: string): MuseumIssue => ({
  code,
  level: 'error',
  ref,
  message,
})

export const hasErrors = (issues: MuseumIssue[]) => issues.some((i) => i.level === 'error')

export function validateMuseum(g: MuseumGraph, ctx: MuseumContext): MuseumIssue[] {
  const format = formatIssues(g, ctx)
  if (format.length) return format
  return [
    ...connectionIssues(g),
    ...edgeShapeIssues(g),
    ...overlapIssues(g),
    ...reachIssues(g),
    ...fixtureIssues(g, ctx),
    ...deadEndIssues(g),
    ...finishIssues(g, ctx),
  ]
}

// ───────────────────────── MG-01 (R-19) formato ─────────────────────────

const finite = (...ns: unknown[]) => ns.every((n) => typeof n === 'number' && Number.isFinite(n))
const isSide = (s: unknown) => (SIDES as readonly unknown[]).includes(s)
const EDGE_KINDS: readonly unknown[] = ['hall', 'curve', 'stairs']
const MOUNTS: readonly unknown[] = ['wall', 'floor', 'floorFlat', 'ceiling', 'ceilingFlat']
const SPOT_SIDES: readonly unknown[] = ['left', 'right', 'bottom']

function formatIssues(g: MuseumGraph, ctx: MuseumContext): MuseumIssue[] {
  const out: MuseumIssue[] = []
  const bad = (ref: IssueRef, msg: string) => out.push(err('MG-01', ref, msg))
  if (g.schema !== 1) bad({ graph: true }, 'Formato de museo desconocido.')

  const levels = new Set<number>()
  for (const f of g.floors) {
    if (
      !Number.isInteger(f.level) ||
      f.level < MIN_LEVEL ||
      f.level > MAX_LEVEL ||
      levels.has(f.level)
    ) {
      bad({ floor: f.level }, 'Piso repetido o fuera de los permitidos (−2 a 3).')
    }
    levels.add(f.level)
  }
  if (
    g.floors.length > LIMITS.floors ||
    g.nodes.length > LIMITS.nodes ||
    g.edges.length > LIMITS.edges
  ) {
    bad(
      { graph: true },
      `Demasiadas piezas (hasta ${LIMITS.nodes} cruces y ${LIMITS.edges} tramos).`,
    )
  }
  if (g.fixtures.length > LIMITS.fixtures)
    bad({ graph: true }, `Demasiadas puertas y decoraciones (hasta ${LIMITS.fixtures}).`)
  if (g.mascotSpots.length > LIMITS.mascotSpots)
    bad({ graph: true }, `Demasiados escondites (hasta ${LIMITS.mascotSpots}).`)

  const nodeIds = new Set<string>()
  for (const n of g.nodes) {
    const ok =
      !nodeIds.has(n.id) &&
      finite(n.x, n.z) &&
      n.x % GRID === 0 &&
      n.z % GRID === 0 &&
      levels.has(n.level)
    if (!ok)
      bad({ node: n.id }, 'Cruce repetido, fuera de la grilla de 100 o en un piso que no existe.')
    nodeIds.add(n.id)
  }
  const edgeIds = new Set<string>()
  for (const e of g.edges) {
    const ok =
      !edgeIds.has(e.id) &&
      EDGE_KINDS.includes(e.kind) &&
      nodeIds.has(e.a.node) &&
      nodeIds.has(e.b.node) &&
      isSide(e.a.side) &&
      isSide(e.b.side) &&
      (e.bend === undefined || finite(e.bend))
    if (!ok)
      bad({ edge: e.id }, 'Tramo repetido, de un tipo desconocido o hacia un cruce que no existe.')
    edgeIds.add(e.id)
  }
  const wallOk = (at: WallSpot) =>
    'edge' in at
      ? edgeIds.has(at.edge) && finite(at.along) && (at.side === 'L' || at.side === 'R')
      : nodeIds.has(at.node) && isSide(at.side) && (at.shift === undefined || finite(at.shift))
  const floorOk = (at: FloorSpot) =>
    'edge' in at
      ? edgeIds.has(at.edge) && finite(at.along, at.offset)
      : nodeIds.has(at.node) && finite(at.dx, at.dz)
  const visual = (id: number) => ctx.visuals.find((v) => v.id === id)
  const fixtureIds = new Set<string>()
  for (const f of g.fixtures) {
    let ok = !fixtureIds.has(f.id)
    if (f.kind === 'door') {
      ok &&=
        isWallSpot(f.at) &&
        wallOk(f.at) &&
        (f.width === undefined || (finite(f.width) && f.width > 0))
      ok &&= f.visual === undefined || visual(f.visual)?.category === 'door'
    } else {
      const cat = visual(f.visual)?.category
      ok &&=
        MOUNTS.includes(f.mount) &&
        (cat === 'decoration' || cat === 'frame') &&
        finite(f.width) &&
        f.width > 0
      ok &&=
        f.mount === 'wall' ? isWallSpot(f.at) && wallOk(f.at) : !isWallSpot(f.at) && floorOk(f.at)
      ok &&= [f.base, f.drop, f.rotation].every((n) => n === undefined || finite(n))
    }
    if (!ok)
      bad(
        { fixture: f.id },
        'Puerta o decoración repetida, con un dibujo que no corresponde o en un lugar que no existe.',
      )
    fixtureIds.add(f.id)
  }
  const spotIds = new Set<string>()
  for (const s of g.mascotSpots) {
    const ok = !spotIds.has(s.id) && wallOk(s.at) && finite(s.height) && SPOT_SIDES.includes(s.side)
    if (!ok) bad({ spot: s.id }, 'Escondite repetido o en un lugar que no existe.')
    spotIds.add(s.id)
  }
  if (!nodeIds.has(g.entry.node) || !isSide(g.entry.facing))
    bad({ node: g.entry.node }, 'La entrada no está en un cruce que exista.')
  return out
}

// ───────────────────────── MG-02 (R-20) lados ─────────────────────────

function connectionIssues(g: MuseumGraph): MuseumIssue[] {
  const out: MuseumIssue[] = []
  const used = new Map<string, number>()
  for (const e of g.edges) {
    for (const end of [e.a, e.b])
      used.set(`${end.node}:${end.side}`, (used.get(`${end.node}:${end.side}`) ?? 0) + 1)
  }
  for (const n of g.nodes) {
    if (SIDES.some((s) => (used.get(`${n.id}:${s}`) ?? 0) > 1)) {
      out.push(err('MG-02', { node: n.id }, 'Un lado de este cruce tiene más de un tramo.'))
    }
  }
  for (const e of g.edges) {
    if (e.a.node === e.b.node)
      out.push(err('MG-02', { edge: e.id }, 'Un tramo no puede unir un cruce consigo mismo.'))
  }
  return out
}

// ───────────────────────── MG-03 / MG-04 / MG-05 (R-21…R-23) forma de los tramos ─────────────────────────

/** Recto en planta: lados opuestos que se miran, cruces alineados. Devuelve el largo de lado a lado o null. */
export function straightRun(g: MuseumGraph, e: Pick<MuseumEdge, 'a' | 'b'>): number | null {
  const ix = indexOf(g)
  const a = ix.node.get(e.a.node)!
  const b = ix.node.get(e.b.node)!
  if (e.a.side !== OPPOSITE[e.b.side]) return null
  const v = SIDE_VEC[e.a.side]
  const pa = sidePoint(a, e.a.side)
  const pb = sidePoint(b, e.b.side)
  const along = (pb[0] - pa[0]) * v[0] + (pb[1] - pa[1]) * v[1]
  const across = (pb[0] - pa[0]) * v[1] - (pb[1] - pa[1]) * v[0]
  if (along <= 0 || across !== 0) return null
  return along
}

function edgeShapeIssues(g: MuseumGraph): MuseumIssue[] {
  const ix = indexOf(g)
  const out: MuseumIssue[] = []
  for (const e of g.edges) {
    if (e.a.node === e.b.node) continue // MG-02
    const dl = ix.node.get(e.b.node)!.level - ix.node.get(e.a.node)!.level
    if (e.kind === 'hall') {
      const run = straightRun(g, e)
      if (dl !== 0 || run === null || run < MIN_EDGE_LENGTH) {
        out.push(
          err(
            'MG-03',
            { edge: e.id },
            'Un pasillo recto une cruces del mismo piso, alineados y que se miran, a 200 o más.',
          ),
        )
      }
    } else if (e.kind === 'stairs') {
      const run = straightRun(g, e)
      if (Math.abs(dl) !== 1 || run === null || run < MIN_STAIRS_RUN) {
        out.push(
          err(
            'MG-05',
            { edge: e.id },
            'Una escalera une pisos vecinos, en línea recta, con un recorrido de 1100 o más.',
          ),
        )
      }
    } else {
      const bend = e.bend ?? DEFAULT_BEND
      let problem: string | null = null
      if (dl !== 0) problem = 'Una curva une cruces del mismo piso.'
      else if (bend < MIN_BEND || bend > MAX_BEND)
        problem = 'La apertura de la curva va de 0,3 a 1.'
      else if (edgePath(g, e).length < MIN_EDGE_LENGTH)
        problem = 'La curva es demasiado corta (mínimo 200).'
      else if (Math.min(...curvatureRadii(g, e)) < MIN_CURVE_RADIUS)
        problem = 'La curva es demasiado cerrada (radio mínimo 360).'
      if (problem) out.push(err('MG-04', { edge: e.id }, problem))
    }
  }
  return out
}

// ───────────────────────── MG-07 (R-25) todo conectado ─────────────────────────

function reachIssues(g: MuseumGraph): MuseumIssue[] {
  const ix = indexOf(g)
  const out: MuseumIssue[] = []
  if (!ix.edgesAt.get(g.entry.node)!.has(g.entry.facing)) {
    out.push(err('MG-07', { node: g.entry.node }, 'La entrada mira hacia un lado sin tramo.'))
  }
  const seen = new Set([g.entry.node])
  const queue = [g.entry.node]
  while (queue.length) {
    const id = queue.shift()!
    for (const e of ix.edgesAt.get(id)!.values()) {
      const next = otherEnd(e, id).node
      if (!seen.has(next)) {
        seen.add(next)
        queue.push(next)
      }
    }
  }
  for (const n of g.nodes) {
    if (!seen.has(n.id))
      out.push(err('MG-07', { node: n.id }, 'No se llega a este cruce desde la entrada.'))
  }
  return out
}

// ───────────────────────── MG-12 (R-30) pasillo sin salida y vacío ─────────────────────────

function deadEndIssues(g: MuseumGraph): MuseumIssue[] {
  const ix = indexOf(g)
  const spots = [...g.fixtures.map((f) => f.at), ...g.mascotSpots.map((s) => s.at)]
  const used = (key: 'node' | 'edge', id: string) =>
    spots.some((at) => key in at && (at as Record<string, unknown>)[key] === id)
  return g.nodes
    .filter((n) => n.id !== g.entry.node)
    .filter((n) => {
      const edges = [...ix.edgesAt.get(n.id)!.values()]
      return edges.length === 1 && !used('node', n.id) && !used('edge', edges[0]!.id)
    })
    .map((n) => ({
      code: 'MG-12' as const,
      level: 'warning' as const,
      ref: { node: n.id },
      message: 'Pasillo sin salida y sin nada: ¿falta una puerta o una decoración?',
    }))
}

// ───────────────────────── MG-15 (R-33) acabados ─────────────────────────

function finishIssues(g: MuseumGraph, ctx: MuseumContext): MuseumIssue[] {
  const wrong = (f: Partial<Finishes> | undefined) =>
    Object.entries(f ?? {}).some(([kind, id]) => {
      if (id === null || id === undefined) return false
      const v = ctx.visuals.find((x) => x.id === id)
      // R-18: si el objeto ya no está, se usa el acabado provisorio
      return (
        v !== undefined && (v.category !== 'surface' || v.surface?.kind !== (kind as SurfaceKind))
      )
    })
  const out: MuseumIssue[] = []
  const msg = 'Un acabado no es del tipo de su superficie (pared, piso, techo o alfombra).'
  if (wrong(g.finishes)) out.push(err('MG-15', { graph: true }, msg))
  for (const n of g.nodes) if (wrong(n.finishes)) out.push(err('MG-15', { node: n.id }, msg))
  for (const e of g.edges) if (wrong(e.finishes)) out.push(err('MG-15', { edge: e.id }, msg))
  return out
}
