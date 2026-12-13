/**
 * Puertas, decoraciones y escondites (docs/specs/museum-graph.md):
 * MG-08 (R-26) paredes, MG-09…MG-11 (R-27…R-29) puertas y áreas, MG-13 (R-31) piso,
 * MG-14 (R-32) techo, MG-16 (R-34) escondites del bichito. También `visibleFixtures` (R-14, R-16).
 */

import {
  CEILING_CLEARANCE,
  DEFAULT_DECOR_ASPECT,
  DEFAULT_DOOR_ASPECT,
  DEFAULT_DOOR_WIDTH,
  FIXTURE_GAP,
  HALF_WIDTH,
  HALL_WIDTH,
  levelY,
  LINTEL_CLEARANCE,
  PASS_HALF,
  SIDE_VEC,
  WALL_HEIGHT,
} from './constants'
import { indexOf } from './graph-index'
import { edgePath, pointAt, rightOf, wallLine } from './path'
import type {
  Decor,
  Door,
  FloorSpot,
  Fixture,
  MuseumContext,
  MuseumGraph,
  MuseumIssue,
  MuseumRuleCode,
  Side,
  Vec2,
  Vec3,
  WallSpot,
} from './types'

export const isWallSpot = (at: WallSpot | FloorSpot): at is WallSpot => 'side' in at

// ───────────────────────── Paredes ─────────────────────────

export interface WallPlace {
  /** Identifica la pared: dos cosas chocan solo si están en la misma. */
  wall: string
  length: number
  /** Distancia a lo largo de la pared hasta el centro de lo colgado. */
  center: number
}

/** Dónde cae un lugar de pared, o null si esa pared no existe (escalera o lado de cruce con tramo). */
export function resolveWall(g: MuseumGraph, at: WallSpot): WallPlace | null {
  const ix = indexOf(g)
  if ('edge' in at) {
    const e = ix.edge.get(at.edge)!
    if (e.kind === 'stairs') return null
    const length = wallLine(g, e, at.side).length
    return { wall: `e:${e.id}:${at.side}`, length, center: at.along * length }
  }
  if (ix.edgesAt.get(at.node)!.has(at.side)) return null
  return {
    wall: `n:${at.node}:${at.side}`,
    length: HALL_WIDTH,
    center: HALF_WIDTH + (at.shift ?? 0),
  }
}

/** Punto de una pared a la altura del piso (en el centro de lo colgado) y su normal hacia adentro. */
export function wallAnchor(g: MuseumGraph, at: WallSpot): { point: Vec3; normal: Vec2 } {
  const ix = indexOf(g)
  if ('edge' in at) {
    const line = wallLine(g, ix.edge.get(at.edge)!, at.side)
    const s = at.along * line.length
    return { point: pointAt(line, s).p, normal: line.normal(s) }
  }
  const n = ix.node.get(at.node)!
  const d = SIDE_VEC[at.side]
  const r = rightOf(d)
  const shift = at.shift ?? 0
  return {
    point: [
      n.x + d[0] * HALF_WIDTH + r[0] * shift,
      levelY(n.level),
      n.z + d[1] * HALF_WIDTH + r[1] * shift,
    ],
    normal: [-d[0] + 0, -d[1] + 0],
  }
}

const aspectOf = (ctx: MuseumContext, visual: number | null | undefined, fallback: number) =>
  ctx.visuals.find((v) => v.id === visual)?.aspect ?? fallback

/** Dibujo de una puerta: el propio, o el de su área o del depósito. */
export function doorVisual(door: Door, ctx: MuseumContext): number | null {
  if (door.visual !== undefined) return door.visual
  if ('storage' in door.target) return ctx.storage.door ?? null
  const area = (door.target as { area: number }).area
  return ctx.areas.find((a) => a.id === area)?.door ?? null
}

export function doorSize(door: Door, ctx: MuseumContext): { width: number; height: number } {
  const width = door.width ?? DEFAULT_DOOR_WIDTH
  return { width, height: width * aspectOf(ctx, doorVisual(door, ctx), DEFAULT_DOOR_ASPECT) }
}

export const decorHeight = (d: Decor, ctx: MuseumContext) =>
  d.width * aspectOf(ctx, d.visual, DEFAULT_DECOR_ASPECT)

interface WallItem {
  id: string
  place: WallPlace
  lo: number
  hi: number
  bottom: number
  /** Alto real. */
  top: number
  /** Alto para los choques (una puerta suma el espacio libre sobre su dintel). */
  clearTop: number
  isDoor: boolean
}

function wallItems(g: MuseumGraph, ctx: MuseumContext, bad: (id: string) => void): WallItem[] {
  const items: WallItem[] = []
  for (const f of g.fixtures) {
    if (f.kind === 'decor' && f.mount !== 'wall') continue
    const place = resolveWall(g, f.at as WallSpot)
    if (!place) {
      bad(f.id)
      continue
    }
    const isDoor = f.kind === 'door'
    const { width, height } = isDoor
      ? doorSize(f, ctx)
      : { width: f.width, height: decorHeight(f, ctx) }
    const bottom = isDoor ? 0 : (f.base ?? 0)
    const item = {
      id: f.id,
      place,
      lo: place.center - width / 2,
      hi: place.center + width / 2,
      bottom,
      top: bottom + height,
      clearTop: bottom + height + (isDoor ? LINTEL_CLEARANCE - FIXTURE_GAP : 0),
      isDoor,
    }
    if (item.lo < 0 || item.hi > place.length || item.top > WALL_HEIGHT || item.bottom < 0)
      bad(f.id)
    items.push(item)
  }
  return items
}

const gap = (a0: number, a1: number, b0: number, b1: number) => Math.max(b0 - a1, a0 - b1)

// ───────────────────────── Piso y techo ─────────────────────────

interface FloorPlace {
  stairs: boolean
  /** Coordenadas locales: a lo largo y de costado (tramo) o dx/dz (cruce). */
  u: number
  v: number
  /** Límites de la pieza en esas coordenadas. */
  uMin: number
  uMax: number
  /** Franjas de paso en coordenadas locales: [u0, u1, v0, v1]. */
  bands: [number, number, number, number][]
  world: Vec2
  level: number
  floorY: number
  ceilY: number
}

const NODE_BANDS: Record<Side, [number, number, number, number]> = {
  N: [-PASS_HALF, PASS_HALF, -HALF_WIDTH, 0],
  S: [-PASS_HALF, PASS_HALF, 0, HALF_WIDTH],
  E: [0, HALF_WIDTH, -PASS_HALF, PASS_HALF],
  W: [-HALF_WIDTH, 0, -PASS_HALF, PASS_HALF],
}

export function resolveFloor(g: MuseumGraph, at: FloorSpot): FloorPlace {
  const ix = indexOf(g)
  if ('edge' in at) {
    const e = ix.edge.get(at.edge)!
    const path = edgePath(g, e)
    const u = at.along * path.length
    const { p, dir } = pointAt(path, u)
    const r = rightOf(dir)
    const a = ix.node.get(e.a.node)!
    const b = ix.node.get(e.b.node)!
    return {
      stairs: e.kind === 'stairs',
      u,
      v: at.offset,
      uMin: 0,
      uMax: path.length,
      bands: [[-Infinity, Infinity, -PASS_HALF, PASS_HALF]],
      world: [p[0] + r[0] * at.offset, p[2] + r[1] * at.offset],
      level: a.level,
      floorY: p[1],
      ceilY: Math.max(levelY(a.level), levelY(b.level)) + WALL_HEIGHT,
    }
  }
  const n = ix.node.get(at.node)!
  return {
    stairs: false,
    u: at.dx,
    v: at.dz,
    uMin: -HALF_WIDTH,
    uMax: HALF_WIDTH,
    bands: [...ix.edgesAt.get(n.id)!.keys()].map((s) => NODE_BANDS[s]),
    world: [n.x + at.dx, n.z + at.dz],
    level: n.level,
    floorY: levelY(n.level),
    ceilY: levelY(n.level) + WALL_HEIGHT,
  }
}

/** En el tramo, el primer eje es "a lo largo" y el segundo "de costado"; en el cruce, x y z. */
const insidePiece = (fp: FloorPlace, u: number, v: number) =>
  u >= fp.uMin && u <= fp.uMax && v >= -HALF_WIDTH && v <= HALF_WIDTH

const diskInside = (fp: FloorPlace, r: number) =>
  insidePiece(fp, fp.u - r, fp.v - r) && insidePiece(fp, fp.u + r, fp.v + r)

function rectInside(fp: FloorPlace, w: number, h: number, rotationDeg: number) {
  const t = (rotationDeg * Math.PI) / 180
  const [c, s] = [Math.cos(t), Math.sin(t)]
  return [
    [-w / 2, -h / 2],
    [w / 2, -h / 2],
    [w / 2, h / 2],
    [-w / 2, h / 2],
  ].every(([x, y]) => insidePiece(fp, fp.u + x! * c - y! * s, fp.v + x! * s + y! * c))
}

const diskInvadesBand = (fp: FloorPlace, r: number) =>
  fp.bands.some(([u0, u1, v0, v1]) => {
    const du = Math.max(u0 - fp.u, 0, fp.u - u1)
    const dv = Math.max(v0 - fp.v, 0, fp.v - v1)
    return Math.hypot(du, dv) < r
  })

// ───────────────────────── Reglas ─────────────────────────

const MESSAGES: Record<'MG-08' | 'MG-09' | 'MG-13' | 'MG-14' | 'MG-16', string> = {
  'MG-08': 'No entra en su pared, la pared no existe o se pisa con otra cosa colgada.',
  'MG-09': 'Puerta repetida o hacia un área que no existe.',
  'MG-13':
    'No entra en el piso de su pieza, está en una escalera, invade el paso o choca con otra.',
  'MG-14': 'No entra en el techo, deja menos de 320 de altura libre o choca con otra cosa colgada.',
  'MG-16':
    'El escondite no está en una pared que exista, no entra en su alto o queda dentro de una puerta.',
}

export function fixtureIssues(g: MuseumGraph, ctx: MuseumContext): MuseumIssue[] {
  const marked = new Map<MuseumRuleCode, Set<string>>()
  const mark = (code: MuseumRuleCode) => (id: string) => {
    if (!marked.has(code)) marked.set(code, new Set())
    marked.get(code)!.add(id)
  }

  // MG-08: paredes
  const walls = wallItems(g, ctx, mark('MG-08'))
  for (let i = 0; i < walls.length; i++) {
    for (let j = i + 1; j < walls.length; j++) {
      const [p, q] = [walls[i]!, walls[j]!]
      if (p.place.wall !== q.place.wall) continue
      if (
        gap(p.lo, p.hi, q.lo, q.hi) < FIXTURE_GAP &&
        gap(p.bottom, p.clearTop, q.bottom, q.clearTop) < FIXTURE_GAP
      ) {
        mark('MG-08')(p.id)
        mark('MG-08')(q.id)
      }
    }
  }

  // MG-09: una puerta por área y una del depósito; el área existe
  const seen = new Set<string>()
  for (const f of g.fixtures) {
    if (f.kind !== 'door') continue
    const key = 'storage' in f.target ? 'storage' : `area:${f.target.area}`
    const exists =
      'storage' in f.target || ctx.areas.some((a) => a.id === (f.target as { area: number }).area)
    if (seen.has(key) || !exists) mark('MG-09')(f.id)
    seen.add(key)
  }

  // MG-13 y MG-14: piso y techo
  const standing: { id: string; fp: FloorPlace; r: number }[] = []
  const hanging: { id: string; fp: FloorPlace; r: number }[] = []
  for (const f of g.fixtures) {
    if (f.kind !== 'decor' || f.mount === 'wall') continue
    const fp = resolveFloor(g, f.at as FloorSpot)
    const r = f.width / 2
    const h = decorHeight(f, ctx)
    if (f.mount === 'floor' || f.mount === 'floorFlat') {
      const fits =
        f.mount === 'floor'
          ? diskInside(fp, r) && !diskInvadesBand(fp, r)
          : rectInside(fp, f.width, h, f.rotation ?? 0)
      if (fp.stairs || !fits) mark('MG-13')(f.id)
      if (f.mount === 'floor') standing.push({ id: f.id, fp, r })
    } else if (f.mount === 'ceiling') {
      const drop = f.drop ?? h
      if (!diskInside(fp, r) || h > drop || fp.ceilY - drop - fp.floorY < CEILING_CLEARANCE)
        mark('MG-14')(f.id)
      hanging.push({ id: f.id, fp, r })
    } else if (!rectInside(fp, f.width, h, f.rotation ?? 0)) {
      mark('MG-14')(f.id)
    }
  }
  for (const [list, code] of [
    [standing, 'MG-13'],
    [hanging, 'MG-14'],
  ] as const) {
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        const [p, q] = [list[i]!, list[j]!]
        if (p.fp.level !== q.fp.level) continue
        const d = Math.hypot(p.fp.world[0] - q.fp.world[0], p.fp.world[1] - q.fp.world[1])
        if (d < p.r + q.r + FIXTURE_GAP) {
          mark(code)(p.id)
          mark(code)(q.id)
        }
      }
    }
  }

  // MG-16: escondites del bichito
  const doors = walls.filter((w) => w.isDoor)
  for (const spot of g.mascotSpots) {
    const place = resolveWall(g, spot.at)
    const inDoor = (c: number) =>
      doors.some((d) => d.place.wall === place!.wall && c > d.lo && c < d.hi && spot.height < d.top)
    if (
      !place ||
      spot.height < 0 ||
      spot.height > WALL_HEIGHT ||
      place.center < 0 ||
      place.center > place.length ||
      inDoor(place.center)
    ) {
      mark('MG-16')(spot.id)
    }
  }

  const issues: MuseumIssue[] = []
  for (const code of ['MG-08', 'MG-09', 'MG-13', 'MG-14'] as const) {
    for (const f of g.fixtures) {
      if (marked.get(code)?.has(f.id))
        issues.push({ code, level: 'error', ref: { fixture: f.id }, message: MESSAGES[code] })
    }
  }
  for (const s of g.mascotSpots) {
    if (marked.get('MG-16')?.has(s.id))
      issues.push({
        code: 'MG-16',
        level: 'error',
        ref: { spot: s.id },
        message: MESSAGES['MG-16'],
      })
  }

  // MG-10: área activa sin puerta (aviso)
  const withDoor = new Set(
    g.fixtures.flatMap((f) => (f.kind === 'door' && 'area' in f.target ? [f.target.area] : [])),
  )
  for (const a of ctx.areas) {
    if (a.status === 'active' && !withDoor.has(a.id)) {
      issues.push({
        code: 'MG-10',
        level: 'warning',
        ref: { area: a.id },
        message: `«${a.name}» está activa pero no tiene puerta en el museo: los visitantes no pueden llegar.`,
      })
    }
  }
  // MG-11: puerta que el visitante no ve (aviso)
  for (const f of g.fixtures) {
    if (f.kind !== 'door') continue
    const area =
      'area' in f.target
        ? ctx.areas.find((a) => a.id === (f.target as { area: number }).area)
        : undefined
    const hidden =
      'storage' in f.target ? !ctx.storage.enabled : area !== undefined && area.status !== 'active'
    if (hidden) {
      issues.push({
        code: 'MG-11',
        level: 'warning',
        ref: { fixture: f.id },
        message:
          'Esta puerta no se muestra a los visitantes: su área o el depósito no están abiertos.',
      })
    }
  }
  return issues
}

/** R-14, R-16: lo que ve el visitante (sin puertas de áreas no activas, inexistentes o del depósito apagado). */
export function visibleFixtures(g: MuseumGraph, ctx: MuseumContext): Fixture[] {
  return g.fixtures.filter((f) => {
    if (f.kind !== 'door') return true
    if ('storage' in f.target) return ctx.storage.enabled
    const id = f.target.area
    return ctx.areas.some((a) => a.id === id && a.status === 'active')
  })
}
