/**
 * Geometría del museo (docs/specs/museum-graph.md → `museumGeometry`): cuadriláteros con su rol,
 * su pieza, su acabado y coordenadas de textura en u, más dónde va cada puerta, decoración y
 * escondite. Puro: el visor (three.js) solo convierte esto en mallas.
 *
 * Convenciones (las mismas que three.js): y hacia arriba; los vértices de cada cuadrilátero van en
 * sentido antihorario vistos desde el lado de su normal.
 * Texturas: pisos y techos usan (x, z) del museo; las paredes usan "a lo largo" (hacia la derecha de
 * quien mira la pared, medido en coordenadas del museo) y la altura desde el piso. Así el patrón
 * sigue de una pared a la siguiente que está en la misma línea, sin saltos.
 */

import {
  DEFAULT_RUNNER_WIDTH,
  FLOOR_HEIGHT,
  HALF_WIDTH,
  levelY,
  MAX_STEP_RISE,
  SIDE_VEC,
  SIDES,
  WALL_HEIGHT,
} from './constants'
import { decorHeight, doorSize, doorVisual, resolveFloor, wallAnchor } from './fixtures'
import { indexOf } from './graph-index'
import { edgePath, leftOf, pointAt, rightOf, sidePoint, wallLine } from './path'
import type {
  DecorMount,
  DoorTarget,
  Finishes,
  FloorSpot,
  MuseumContext,
  MuseumEdge,
  MuseumGraph,
  SurfaceKind,
  Vec2,
  Vec3,
  WallSpot,
} from './types'
import type { Id } from '../types'

export type QuadRole =
  'wall' | 'floor' | 'ceiling' | 'riser' | 'tread' | 'stairWall' | 'lintel' | 'runner'
export type PieceKind = 'node' | 'hall' | 'curve' | 'stairs'

export interface Quad {
  role: QuadRole
  piece: { node: string } | { edge: string }
  pieceKind: PieceKind
  level: number
  /** Objeto visual `surface`, o null = el acabado provisorio. */
  finish: Id | null
  v: [Vec3, Vec3, Vec3, Vec3]
  uv: [Vec2, Vec2, Vec2, Vec2]
  normal: Vec3
}

export interface FixturePlacement {
  id: string
  kind: 'door' | 'decor'
  mount: DecorMount
  visual: Id | null
  target?: DoorTarget
  level: number
  /** Centro de la base del dibujo. */
  anchor: Vec3
  /** Hacia dónde mira el dibujo (en los apoyados y pegados: arriba o abajo). */
  normal: Vec3
  /** Solo apoyados y pegados: hacia dónde queda el borde de arriba del dibujo, en planta. */
  forward: Vec2 | null
  width: number
  height: number
}

export interface SpotPlacement {
  id: string
  side: 'left' | 'right' | 'bottom'
  anchor: Vec3
  normal: Vec3
}

export interface MuseumGeometry {
  quads: Quad[]
  fixtures: FixturePlacement[]
  spots: SpotPlacement[]
}

const SURFACE: Record<QuadRole, SurfaceKind> = {
  wall: 'wall',
  stairWall: 'wall',
  lintel: 'wall',
  floor: 'floor',
  tread: 'floor',
  riser: 'floor',
  ceiling: 'ceiling',
  runner: 'runner',
}

const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const cross = (a: Vec3, b: Vec3): Vec3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
]
const dot3 = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const dot2 = (a: Vec2, b: Vec2) => a[0] * b[0] + a[1] * b[1]
const at3 = (p: Vec2, y: number): Vec3 => [p[0], y, p[1]]
const add2 = (p: Vec2, d: Vec2, k: number): Vec2 => [p[0] + d[0] * k, p[1] + d[1] * k]
const UP: Vec3 = [0, 1, 0]
const DOWN: Vec3 = [0, -1, 0]

/** Gira un vector en planta `deg` grados (sentido horario visto desde arriba). */
export const rotate = (v: Vec2, deg: number): Vec2 => {
  const t = (deg * Math.PI) / 180
  const [c, s] = [Math.cos(t), Math.sin(t)]
  const round = (x: number) => Math.round(x * 1e9) / 1e9 + 0
  return [round(v[0] * c - v[1] * s), round(v[0] * s + v[1] * c)]
}

/** Qué acabado usa una superficie de una pieza, y si se dibuja (la alfombra se puede sacar con null). */
export function resolveFinish(
  g: MuseumGraph,
  ctx: MuseumContext,
  own: Partial<Finishes> | undefined,
  kind: SurfaceKind,
): { draw: boolean; finish: Id | null } {
  const raw = own?.[kind] !== undefined ? own[kind] : g.finishes[kind]
  if (raw === null) return { draw: false, finish: null }
  if (raw === undefined) return { draw: true, finish: null }
  const v = ctx.visuals.find((x) => x.id === raw)
  const ok = v && !v.archived && v.category === 'surface' && v.surface?.kind === kind
  return { draw: true, finish: ok ? raw : null }
}

export function museumGeometry(g: MuseumGraph, ctx: MuseumContext): MuseumGeometry {
  const ix = indexOf(g)
  const quads: Quad[] = []

  const runnerWidth = (own: Partial<Finishes> | undefined) => {
    const { finish } = resolveFinish(g, ctx, own, 'runner')
    const v = ctx.visuals.find((x) => x.id === finish)
    return v?.surface && v.aspect ? v.surface.repeat * v.aspect : DEFAULT_RUNNER_WIDTH
  }

  function push(
    role: QuadRole,
    piece: Quad['piece'],
    pieceKind: PieceKind,
    level: number,
    own: Partial<Finishes> | undefined,
    v: [Vec3, Vec3, Vec3, Vec3],
    normal: Vec3,
    uvOf: (p: Vec3) => Vec2,
  ) {
    const { draw, finish } = resolveFinish(g, ctx, own, SURFACE[role])
    if (!draw) return
    const w = cross(sub(v[1], v[0]), sub(v[2], v[0]))
    const verts: [Vec3, Vec3, Vec3, Vec3] = dot3(w, normal) >= 0 ? v : [v[0], v[3], v[2], v[1]]
    quads.push({
      role,
      piece,
      pieceKind,
      level,
      finish,
      v: verts,
      normal,
      uv: verts.map(uvOf) as Quad['uv'],
    })
  }

  const planUV = (p: Vec3): Vec2 => [p[0], p[2]]

  // ── Cruces
  for (const n of g.nodes) {
    const y = levelY(n.level)
    const piece = { node: n.id }
    const own = n.finishes
    const c = (dx: number, dz: number, yy: number): Vec3 => [n.x + dx, yy, n.z + dz]
    const H = HALF_WIDTH
    push(
      'floor',
      piece,
      'node',
      n.level,
      own,
      [c(-H, H, y), c(H, H, y), c(H, -H, y), c(-H, -H, y)],
      UP,
      planUV,
    )
    const yc = y + WALL_HEIGHT
    push(
      'ceiling',
      piece,
      'node',
      n.level,
      own,
      [c(-H, H, yc), c(H, H, yc), c(H, -H, yc), c(-H, -H, yc)],
      DOWN,
      planUV,
    )
    const sides = ix.edgesAt.get(n.id)!
    for (const s of SIDES) {
      if (sides.has(s)) continue
      const d = SIDE_VEC[s]
      const r = rightOf(d)
      const mid = sidePoint(n, s)
      const p0 = add2(mid, r, -H)
      const p1 = add2(mid, r, H)
      push(
        'wall',
        piece,
        'node',
        n.level,
        own,
        [at3(p0, y), at3(p1, y), at3(p1, yc), at3(p0, yc)],
        [-d[0] + 0, 0, -d[1] + 0],
        (p) => [dot2([p[0], p[2]], r), p[1] - y],
      )
    }
    // alfombra: un cuadrado en el centro y un brazo hacia cada lado con tramo
    if (sides.size) {
      const W = runnerWidth(own) / 2
      const yr = y + 1
      push(
        'runner',
        piece,
        'node',
        n.level,
        own,
        [c(-W, W, yr), c(W, W, yr), c(W, -W, yr), c(-W, -W, yr)],
        UP,
        planUV,
      )
      for (const s of sides.keys()) {
        const d = SIDE_VEC[s]
        const r = rightOf(d)
        const near = add2([n.x, n.z], d, W)
        const far = sidePoint(n, s)
        push(
          'runner',
          piece,
          'node',
          n.level,
          own,
          [
            at3(add2(near, r, -W), yr),
            at3(add2(near, r, W), yr),
            at3(add2(far, r, W), yr),
            at3(add2(far, r, -W), yr),
          ],
          UP,
          planUV,
        )
      }
    }
  }

  // ── Tramos
  for (const e of g.edges) {
    if (e.a.node === e.b.node) continue // MG-02
    if (e.kind === 'stairs') stairs(e)
    else hall(e)
  }

  function hall(e: MuseumEdge) {
    const level = ix.node.get(e.a.node)!.level
    const y = levelY(level)
    const yc = y + WALL_HEIGHT
    const piece = { edge: e.id }
    const own = e.finishes
    const path = edgePath(g, e)
    const L = wallLine(g, e, 'L')
    const R = wallLine(g, e, 'R')
    const plan = (p: Vec3): Vec2 => [p[0], p[2]]
    for (let i = 0; i < path.points.length - 1; i++) {
      const [l0, l1, r0, r1] = [
        plan(L.points[i]!),
        plan(L.points[i + 1]!),
        plan(R.points[i]!),
        plan(R.points[i + 1]!),
      ]
      push(
        'floor',
        piece,
        e.kind,
        level,
        own,
        [at3(l0, y), at3(l1, y), at3(r1, y), at3(r0, y)],
        UP,
        planUV,
      )
      push(
        'ceiling',
        piece,
        e.kind,
        level,
        own,
        [at3(l0, yc), at3(l1, yc), at3(r1, yc), at3(r0, yc)],
        DOWN,
        planUV,
      )
    }
    for (const line of [L, R]) {
      // u acumulado a lo largo de la pared, hacia la derecha de quien la mira
      const rights = line.points.map((_, i) => {
        const n = line.normal(line.s[i]!)
        return rightOf([-n[0], -n[1]])
      })
      const us = [dot2(plan(line.points[0]!), rights[0]!)]
      for (let i = 1; i < line.points.length; i++) {
        const step: Vec2 = [
          line.points[i]![0] - line.points[i - 1]![0],
          line.points[i]![2] - line.points[i - 1]![2],
        ]
        us.push(us[i - 1]! + dot2(step, rights[i - 1]!))
      }
      for (let i = 0; i < line.points.length - 1; i++) {
        const [p0, p1] = [plan(line.points[i]!), plan(line.points[i + 1]!)]
        const n = line.normal((line.s[i]! + line.s[i + 1]!) / 2)
        const [u0, u1] = [us[i]!, us[i + 1]!]
        const uvOf = (p: Vec3): Vec2 => [
          Math.hypot(p[0] - p0[0], p[2] - p0[1]) <= Math.hypot(p[0] - p1[0], p[2] - p1[1])
            ? u0
            : u1,
          p[1] - y,
        ]
        push(
          'wall',
          piece,
          e.kind,
          level,
          own,
          [at3(p0, y), at3(p1, y), at3(p1, yc), at3(p0, yc)],
          [n[0], 0, n[1]],
          uvOf,
        )
      }
    }
    const W = runnerWidth(own) / 2
    for (let i = 0; i < path.points.length - 1; i++) {
      const [p0, p1] = [plan(path.points[i]!), plan(path.points[i + 1]!)]
      const [r0, r1] = [rightOf(path.tangents[i]!), rightOf(path.tangents[i + 1]!)]
      const [s0, s1] = [path.s[i]!, path.s[i + 1]!]
      const v: [Vec3, Vec3, Vec3, Vec3] = [
        at3(add2(p0, r0, -W), y + 1),
        at3(add2(p1, r1, -W), y + 1),
        at3(add2(p1, r1, W), y + 1),
        at3(add2(p0, r0, W), y + 1),
      ]
      push('runner', piece, e.kind, level, own, v, UP, (p) => {
        const first =
          Math.hypot(p[0] - p0[0], p[2] - p0[1]) <= Math.hypot(p[0] - p1[0], p[2] - p1[1])
        const side = dot2(
          [p[0] - (first ? p0 : p1)[0], p[2] - (first ? p0 : p1)[1]],
          first ? r0 : r1,
        )
        return [first ? s0 : s1, side + W]
      })
    }
  }

  function stairs(e: MuseumEdge) {
    const a = ix.node.get(e.a.node)!
    const b = ix.node.get(e.b.node)!
    const [lo, hi] = a.level < b.level ? [e.a, e.b] : [e.b, e.a]
    const level = Math.min(a.level, b.level)
    const yL = levelY(level)
    const yH = yL + FLOOR_HEIGHT
    const piece = { edge: e.id }
    const own = e.finishes
    const pLo = sidePoint(ix.node.get(lo.node)!, lo.side)
    const pHi = sidePoint(ix.node.get(hi.node)!, hi.side)
    const run = Math.hypot(pHi[0] - pLo[0], pHi[1] - pLo[1])
    const f: Vec2 = [(pHi[0] - pLo[0]) / run, (pHi[1] - pLo[1]) / run]
    const r = rightOf(f)
    const l = leftOf(f)
    const H = HALF_WIDTH
    const steps = Math.ceil(FLOOR_HEIGHT / MAX_STEP_RISE)
    const depth = run / steps
    const rise = FLOOR_HEIGHT / steps
    const back: Vec3 = [-f[0] + 0, 0, -f[1] + 0]
    // quien mira un escalón o el dintel mira hacia arriba de la escalera (f): su derecha es r
    const across = (p: Vec3): Vec2 => [dot2([p[0], p[2]], r), p[1] - yL]
    const W = runnerWidth(own) / 2
    for (let k = 0; k < steps; k++) {
      const x0 = add2(pLo, f, k * depth)
      const x1 = add2(pLo, f, (k + 1) * depth)
      const [y0, y1] = [yL + k * rise, yL + (k + 1) * rise]
      push(
        'riser',
        piece,
        'stairs',
        level,
        own,
        [
          at3(add2(x0, r, -H), y0),
          at3(add2(x0, r, H), y0),
          at3(add2(x0, r, H), y1),
          at3(add2(x0, r, -H), y1),
        ],
        back,
        across,
      )
      push(
        'tread',
        piece,
        'stairs',
        level,
        own,
        [
          at3(add2(x0, r, -H), y1),
          at3(add2(x0, r, H), y1),
          at3(add2(x1, r, H), y1),
          at3(add2(x1, r, -H), y1),
        ],
        UP,
        planUV,
      )
      push(
        'runner',
        piece,
        'stairs',
        level,
        own,
        [
          at3(add2(x0, r, -W), y1 + 1),
          at3(add2(x0, r, W), y1 + 1),
          at3(add2(x1, r, W), y1 + 1),
          at3(add2(x1, r, -W), y1 + 1),
        ],
        UP,
        (p) => [dot2([p[0] - pLo[0], p[2] - pLo[1]], f), dot2([p[0] - x0[0], p[2] - x0[1]], r) + W],
      )
    }
    for (const side of [l, r]) {
      const n: Vec3 = [-side[0] + 0, 0, -side[1] + 0]
      const right = rightOf(side)
      const q0 = add2(pLo, side, H)
      const q1 = add2(pHi, side, H)
      push(
        'stairWall',
        piece,
        'stairs',
        level,
        own,
        [at3(q0, yL), at3(q1, yH), at3(q1, yH + WALL_HEIGHT), at3(q0, yH + WALL_HEIGHT)],
        n,
        (p) => [dot2([p[0], p[2]], right), p[1] - yL],
      )
    }
    const yc = yH + WALL_HEIGHT
    push(
      'ceiling',
      piece,
      'stairs',
      level,
      own,
      [
        at3(add2(pLo, r, -H), yc),
        at3(add2(pLo, r, H), yc),
        at3(add2(pHi, r, H), yc),
        at3(add2(pHi, r, -H), yc),
      ],
      DOWN,
      planUV,
    )
    // dintel: cierra arriba de la abertura baja, entre el techo del cruce de abajo y el de la escalera
    push(
      'lintel',
      piece,
      'stairs',
      level,
      own,
      [
        at3(add2(pLo, r, -H), yL + WALL_HEIGHT),
        at3(add2(pLo, r, H), yL + WALL_HEIGHT),
        at3(add2(pLo, r, H), yc),
        at3(add2(pLo, r, -H), yc),
      ],
      back,
      across,
    )
  }

  return { quads, fixtures: placeFixtures(g, ctx), spots: placeSpots(g) }
}

/** Dónde va cada puerta y decoración (todas: el visor filtra con `visibleFixtures`). */
export function placeFixtures(g: MuseumGraph, ctx: MuseumContext): FixturePlacement[] {
  const ix = indexOf(g)
  let flats = 0
  return g.fixtures.map((f) => {
    if (f.kind === 'door' || f.mount === 'wall') {
      const { point, normal } = wallAnchor(g, f.at as WallSpot)
      const size =
        f.kind === 'door' ? doorSize(f, ctx) : { width: f.width, height: decorHeight(f, ctx) }
      const base = f.kind === 'door' ? 0 : (f.base ?? 0)
      return {
        id: f.id,
        kind: f.kind,
        mount: 'wall' as const,
        visual: f.kind === 'door' ? doorVisual(f, ctx) : f.visual,
        ...(f.kind === 'door' ? { target: f.target } : {}),
        level: wallLevel(g, f.at as WallSpot),
        anchor: [point[0] + normal[0], point[1] + base, point[2] + normal[1]] as Vec3,
        normal: [normal[0], 0, normal[1]] as Vec3,
        forward: null,
        ...size,
      }
    }
    const at = f.at as FloorSpot
    const fp = resolveFloor(g, at)
    // hacia dónde mira por defecto: los parados y colgados, hacia el centro; los planos, a lo largo
    let along: Vec2
    let toCenter: Vec2
    if ('edge' in at) {
      const e = ix.edge.get(at.edge)!
      const path = edgePath(g, e)
      along = pointAt(path, at.along * path.length).dir
      toCenter =
        at.offset === 0
          ? [-along[0] + 0, -along[1] + 0]
          : (rightOf(along).map((x) => x * -Math.sign(at.offset) + 0) as Vec2)
    } else {
      along = [0, -1]
      const l = Math.hypot(at.dx, at.dz)
      toCenter = l === 0 ? [0, 1] : [-at.dx / l + 0, -at.dz / l + 0]
    }
    const rot = f.rotation ?? 0
    const height = decorHeight(f, ctx)
    const flat = f.mount === 'floorFlat' || f.mount === 'ceilingFlat'
    const facing = rotate(toCenter, rot)
    const y =
      f.mount === 'floor'
        ? fp.floorY
        : f.mount === 'floorFlat'
          ? fp.floorY + 2 + flats++ * 0.01
          : f.mount === 'ceiling'
            ? fp.ceilY - (f.drop ?? height)
            : fp.ceilY - 2
    return {
      id: f.id,
      kind: 'decor' as const,
      mount: f.mount,
      visual: f.visual,
      level: fp.level,
      anchor: [fp.world[0], y, fp.world[1]] as Vec3,
      normal: (f.mount === 'floorFlat'
        ? UP
        : f.mount === 'ceilingFlat'
          ? DOWN
          : [facing[0], 0, facing[1]]) as Vec3,
      forward: flat ? rotate(along, rot) : null,
      width: f.width,
      height,
    }
  })
}

const wallLevel = (g: MuseumGraph, at: WallSpot) => {
  const ix = indexOf(g)
  return ix.node.get('edge' in at ? ix.edge.get(at.edge)!.a.node : at.node)!.level
}

export function placeSpots(g: MuseumGraph): SpotPlacement[] {
  return g.mascotSpots.map((s) => {
    const { point, normal } = wallAnchor(g, s.at)
    return {
      id: s.id,
      side: s.side,
      anchor: [point[0] + normal[0], point[1] + s.height, point[2] + normal[1]],
      normal: [normal[0], 0, normal[1]],
    }
  })
}
