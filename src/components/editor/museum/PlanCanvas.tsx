'use client'

/**
 * El plano del editor (spec `plan-editor.md`, "Pantalla" y "Piezas"): un SVG del piso elegido, con
 * el de abajo tenue. Gestos con el puntero (todos tienen alternativa con teclado en la Lista y el
 * inspector, WCAG 2.5.7):
 * - arrastrar un cruce lo mueve (una entrada del historial al soltar);
 * - arrastrar la lengüeta de un lado libre hasta otro lado libre los une; en el vacío, crea un cruce;
 * - arrastrar una puerta o decoración la mueve a la pared o piso más cercano;
 * - arrastrar el fondo desplaza; la rueda (o +/−) acerca y aleja;
 * - soltar algo de la biblioteca (drag and drop) lo agrega donde cayó.
 */

import {
  useCallback,
  useMemo,
  useRef,
  useState,
  type DragEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react'

import { HALF_WIDTH, SIDE_VEC } from '@/domain/museum/constants'
import { planOf, type FloorPlan } from '@/domain/museum/plan'
import type {
  Decor,
  Fixture,
  MuseumContext,
  MuseumGraph,
  MuseumIssue,
  Side,
} from '@/domain/museum/types'

import {
  fixturePoint,
  freeSides,
  nearestFloor,
  nearestFreeSide,
  nearestWall,
  nodeAt,
  spotLevel,
  type PlanPoint,
} from './plan-geometry'
import type { PlanAction, PlanSelection } from './reducer'
import styles from './MuseumEditor.module.css'

/** `mascot`: los escondites del bichito (P5.T7). */
export type PlanLayer = 'wall' | 'floor' | 'ceiling' | 'mascot'

/** Lo que se arrastra desde la biblioteca (en `dataTransfer`). */
export type LibraryDrag =
  | { kind: 'node' }
  | { kind: 'door'; target: { area: number } | { storage: true } }
  | { kind: 'unplaced'; id: string }
  | { kind: 'decor'; visual: number; width: number }
  | { kind: 'finish'; visual: number; surface: 'wall' | 'floor' | 'ceiling' | 'runner' }
  | { kind: 'spot' }

export const DRAG_MIME = 'application/x-museo-plano'

export interface PlanView {
  cx: number
  cz: number
  /** Unidades del museo por píxel. */
  scale: number
}

interface Props {
  graph: MuseumGraph
  ctx: MuseumContext
  level: number
  layer: PlanLayer
  selection: PlanSelection
  issues: MuseumIssue[]
  view: PlanView
  onView: (v: PlanView) => void
  dispatch: (a: PlanAction) => void
}

type Drag =
  | { kind: 'node'; id: string; from: PlanPoint; at: PlanPoint; moved: boolean }
  | { kind: 'tongue'; node: string; side: Side; at: PlanPoint }
  | { kind: 'fixture'; id: string; at: PlanPoint; moved: boolean }
  | { kind: 'spot'; id: string; at: PlanPoint; moved: boolean }
  | { kind: 'pan'; start: { x: number; y: number }; view: PlanView }

const WIDTH = 900
const HEIGHT = 640

const mountLayer = (f: Fixture): PlanLayer =>
  f.kind === 'door' || f.mount === 'wall'
    ? 'wall'
    : f.mount === 'floor' || f.mount === 'floorFlat'
      ? 'floor'
      : 'ceiling'

function safePlan(g: MuseumGraph, ctx: MuseumContext, level: number): FloorPlan | null {
  try {
    return planOf(g, ctx, level)
  } catch {
    return null
  }
}

const points = (outline: Array<[number, number]>) => outline.map((p) => p.join(',')).join(' ')

function refKey(ref: object): string {
  return JSON.stringify(ref)
}

export function PlanCanvas({
  graph: g,
  ctx,
  level,
  layer,
  selection,
  issues,
  view,
  onView,
  dispatch,
}: Props) {
  const svgRef = useRef<SVGSVGElement>(null)
  const [drag, setDrag] = useState<Drag | null>(null)
  const plan = useMemo(() => safePlan(g, ctx, level), [g, ctx, level])
  const below = useMemo(
    () => (g.floors.some((f) => f.level === level - 1) ? safePlan(g, ctx, level - 1) : null),
    [g, ctx, level],
  )

  // marcas de problemas: error (rojo) gana a aviso (ámbar)
  const marks = useMemo(() => {
    const m = new Map<string, 'error' | 'warning'>()
    for (const i of issues) {
      const key = refKey(i.ref)
      if (m.get(key) !== 'error') m.set(key, i.level)
    }
    return m
  }, [issues])

  const vw = WIDTH * view.scale
  const vh = HEIGHT * view.scale
  const viewBox = `${view.cx - vw / 2} ${view.cz - vh / 2} ${vw} ${vh}`

  const toPlan = useCallback((clientX: number, clientY: number): PlanPoint => {
    const svg = svgRef.current
    const m = svg?.getScreenCTM?.()
    if (!svg || !m || typeof svg.createSVGPoint !== 'function') return { x: 0, z: 0 }
    const p = svg.createSVGPoint()
    p.x = clientX
    p.y = clientY
    const r = p.matrixTransform(m.inverse())
    return { x: r.x, z: r.y }
  }, [])

  const isSelected = (ref: PlanSelection) =>
    selection !== null && ref !== null && refKey(selection) === refKey(ref)

  // ── puntero
  const capture = (e: ReactPointerEvent) => {
    try {
      ;(e.currentTarget as Element).setPointerCapture?.(e.pointerId)
    } catch {
      // jsdom
    }
  }

  const onPointerMove = (e: ReactPointerEvent) => {
    if (!drag) return
    if (drag.kind === 'pan') {
      const dx = (e.clientX - drag.start.x) * view.scale
      const dz = (e.clientY - drag.start.y) * view.scale
      onView({ ...drag.view, cx: drag.view.cx - dx, cz: drag.view.cz - dz })
      return
    }
    const at = toPlan(e.clientX, e.clientY)
    if (drag.kind === 'tongue') setDrag({ ...drag, at })
    else setDrag({ ...drag, at, moved: true })
  }

  const onPointerUp = () => {
    const d = drag
    setDrag(null)
    if (!d) return
    if (d.kind === 'node' && d.moved) {
      dispatch({ type: 'moveNode', id: d.id, x: d.at.x, z: d.at.z })
    } else if (d.kind === 'tongue') {
      const from = { node: d.node, side: d.side }
      const target = nearestFreeSide(g, level, d.at)
      if (target && target.node !== d.node) {
        dispatch({ type: 'connect', a: from, b: target })
        return
      }
      const inside = nodeAt(g, level, d.at)
      if (inside && inside !== d.node) {
        const sides = freeSides(g, inside)
        const n = g.nodes.find((x) => x.id === inside)!
        // el lado libre que mira hacia el cruce de origen
        const src = g.nodes.find((x) => x.id === d.node)!
        const best = sides.sort((a, b) => {
          const da = SIDE_VEC[a][0] * (src.x - n.x) + SIDE_VEC[a][1] * (src.z - n.z)
          const db = SIDE_VEC[b][0] * (src.x - n.x) + SIDE_VEC[b][1] * (src.z - n.z)
          return db - da
        })[0]
        if (best) dispatch({ type: 'connect', a: from, b: { node: inside, side: best } })
        return
      }
      if (!inside) dispatch({ type: 'connectToEmpty', from, x: d.at.x, z: d.at.z })
    } else if (d.kind === 'spot' && d.moved) {
      const at = nearestWall(g, level, d.at)
      if (at) dispatch({ type: 'moveSpot', id: d.id, at })
    } else if (d.kind === 'fixture' && d.moved) {
      const f = g.fixtures.find((x) => x.id === d.id)
      if (!f) return
      const at =
        mountLayer(f) === 'wall' ? nearestWall(g, level, d.at) : nearestFloor(g, level, d.at)
      if (at) dispatch({ type: 'moveFixture', id: d.id, at })
    }
  }

  const onWheel = (e: React.WheelEvent) => {
    const k = e.deltaY > 0 ? 1.15 : 1 / 1.15
    onView({ ...view, scale: Math.min(40, Math.max(2, view.scale * k)) })
  }

  // ── soltar desde la biblioteca
  const onDrop = (e: DragEvent) => {
    const raw = e.dataTransfer.getData(DRAG_MIME)
    if (!raw) return
    e.preventDefault()
    const item = JSON.parse(raw) as LibraryDrag
    const at = toPlan(e.clientX, e.clientY)
    if (item.kind === 'spot') {
      const spot = nearestWall(g, level, at)
      if (spot) dispatch({ type: 'addSpot', at: spot })
    } else if (item.kind === 'node') {
      dispatch({ type: 'addNode', level, x: at.x, z: at.z })
    } else if (item.kind === 'door') {
      const spot = nearestWall(g, level, at)
      if (spot) dispatch({ type: 'addDoor', target: item.target, at: spot })
    } else if (item.kind === 'unplaced') {
      const spot = nearestWall(g, level, at)
      if (spot) dispatch({ type: 'hangDoor', id: item.id, at: spot })
    } else if (item.kind === 'decor') {
      const mount: Decor['mount'] =
        layer === 'wall' ? 'wall' : layer === 'floor' ? 'floor' : 'ceiling'
      const spot = layer === 'wall' ? nearestWall(g, level, at) : nearestFloor(g, level, at)
      if (spot)
        dispatch({ type: 'addDecor', visual: item.visual, mount, at: spot, width: item.width })
    } else {
      const node = nodeAt(g, level, at)
      if (node) {
        dispatch({ type: 'setFinish', scope: { node }, kind: item.surface, visual: item.visual })
        return
      }
      const floor = nearestFloor(g, level, at)
      if (floor && 'edge' in floor) {
        dispatch({
          type: 'setFinish',
          scope: { edge: floor.edge },
          kind: item.surface,
          visual: item.visual,
        })
      }
    }
  }

  const ghostNode = drag?.kind === 'node' && drag.moved ? drag : null
  const ghostFixture = drag?.kind === 'fixture' && drag.moved ? drag : null
  const ghostSpot = drag?.kind === 'spot' && drag.moved ? drag : null

  return (
    <svg
      ref={svgRef}
      className={styles.plan}
      viewBox={viewBox}
      role="img"
      aria-label={`Plano: ${plan?.name ?? 'piso'}. Para editar con teclado, usá la Lista.`}
      data-plan-canvas
      data-level={level}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={() => setDrag(null)}
      onWheel={onWheel}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes(DRAG_MIME)) e.preventDefault()
      }}
      onDrop={onDrop}
    >
      <defs>
        <pattern id="plan-grid" width="100" height="100" patternUnits="userSpaceOnUse">
          <path d="M 100 0 L 0 0 0 100" className={styles.gridLine} />
        </pattern>
      </defs>
      <rect
        x={view.cx - vw / 2}
        y={view.cz - vh / 2}
        width={vw}
        height={vh}
        fill="url(#plan-grid)"
        className={styles.planBg}
        onPointerDown={(e) => {
          capture(e)
          dispatch({ type: 'select', selection: null })
          setDrag({ kind: 'pan', start: { x: e.clientX, y: e.clientY }, view })
        }}
      />

      {below?.pieces.map((p) => (
        <polygon key={`b-${refKey(p.ref)}`} points={points(p.outline)} className={styles.below} />
      ))}

      {plan?.pieces.map((p) => {
        const mark = marks.get(refKey(p.ref))
        const selected = isSelected(p.ref as PlanSelection)
        const isNode = 'node' in p.ref
        return (
          <polygon
            key={refKey(p.ref)}
            points={points(p.outline)}
            className={styles.piece}
            data-kind={p.kind}
            data-mark={mark}
            data-selected={selected || undefined}
            data-piece={
              isNode
                ? `node:${(p.ref as { node: string }).node}`
                : `edge:${(p.ref as { edge: string }).edge}`
            }
            onPointerDown={(e) => {
              e.stopPropagation()
              dispatch({ type: 'select', selection: p.ref as PlanSelection })
              if (isNode) {
                capture(e)
                const id = (p.ref as { node: string }).node
                const at = toPlan(e.clientX, e.clientY)
                setDrag({ kind: 'node', id, from: at, at, moved: false })
              }
            }}
          >
            <title>{p.name}</title>
          </polygon>
        )
      })}

      {ghostNode ? (
        <rect
          x={Math.round(ghostNode.at.x / 100) * 100 - HALF_WIDTH}
          y={Math.round(ghostNode.at.z / 100) * 100 - HALF_WIDTH}
          width={HALF_WIDTH * 2}
          height={HALF_WIDTH * 2}
          className={styles.ghost}
        />
      ) : null}

      {/* entrada */}
      {g.nodes
        .filter((n) => n.id === g.entry.node && n.level === level)
        .map((n) => (
          <text key="entry" x={n.x} y={n.z + 60} className={styles.entryMark} textAnchor="middle">
            Entrada
          </text>
        ))}

      {/* lengüetas de los lados libres */}
      {g.nodes
        .filter((n) => n.level === level)
        .flatMap((n) =>
          freeSides(g, n.id).map((side) => {
            const v = SIDE_VEC[side]
            return (
              <circle
                key={`t-${n.id}-${side}`}
                cx={n.x + v[0] * HALF_WIDTH}
                cy={n.z + v[1] * HALF_WIDTH}
                r={70}
                className={styles.tongue}
                data-tongue={`${n.id}:${side}`}
                onPointerDown={(e) => {
                  e.stopPropagation()
                  capture(e)
                  setDrag({
                    kind: 'tongue',
                    node: n.id,
                    side,
                    at: toPlan(e.clientX, e.clientY),
                  })
                }}
              />
            )
          }),
        )}

      {drag?.kind === 'tongue'
        ? (() => {
            const n = g.nodes.find((x) => x.id === drag.node)!
            const v = SIDE_VEC[drag.side]
            return (
              <line
                x1={n.x + v[0] * HALF_WIDTH}
                y1={n.z + v[1] * HALF_WIDTH}
                x2={drag.at.x}
                y2={drag.at.z}
                className={styles.tongueLine}
              />
            )
          })()
        : null}

      {/* escondites del bichito (capa Bichito) */}
      {layer === 'mascot'
        ? g.mascotSpots.map((m) => {
            if (spotLevel(g, m.at) !== level) return null
            const p = ghostSpot?.id === m.id ? [ghostSpot.at.x, ghostSpot.at.z] : fixturePoint(g, m)
            if (!p) return null
            return (
              <g
                key={`spot-${m.id}`}
                transform={`translate(${p[0]} ${p[1]})`}
                className={styles.spot}
                data-spot={m.id}
                data-mark={marks.get(refKey({ spot: m.id }))}
                data-selected={isSelected({ spot: m.id }) || undefined}
                onPointerDown={(e) => {
                  e.stopPropagation()
                  capture(e)
                  dispatch({ type: 'select', selection: { spot: m.id } })
                  setDrag({
                    kind: 'spot',
                    id: m.id,
                    at: toPlan(e.clientX, e.clientY),
                    moved: false,
                  })
                }}
              >
                <circle r={90} />
                <text textAnchor="middle" y={40} className={styles.spotText}>
                  {m.side === 'left' ? '◀' : m.side === 'right' ? '▶' : '▼'}
                </text>
              </g>
            )
          })
        : null}

      {/* puertas y decoraciones de la capa */}
      {g.fixtures.map((f) => {
        if (spotLevel(g, f.at) !== level) return null
        const own = mountLayer(f)
        if (f.kind === 'decor' && own !== layer) return null
        const p =
          ghostFixture?.id === f.id ? [ghostFixture.at.x, ghostFixture.at.z] : fixturePoint(g, f)
        if (!p) return null
        const mark = marks.get(refKey({ fixture: f.id }))
        const interactive = own === layer
        return (
          <g
            key={f.id}
            transform={`translate(${p[0]} ${p[1]})`}
            className={styles.fixture}
            data-fixture={f.id}
            data-kind={f.kind}
            data-mark={mark}
            data-selected={isSelected({ fixture: f.id }) || undefined}
            data-inactive={!interactive || undefined}
            onPointerDown={(e) => {
              if (!interactive) return
              e.stopPropagation()
              capture(e)
              dispatch({ type: 'select', selection: { fixture: f.id } })
              setDrag({ kind: 'fixture', id: f.id, at: toPlan(e.clientX, e.clientY), moved: false })
            }}
          >
            {f.kind === 'door' ? (
              <rect x={-90} y={-90} width={180} height={180} rx={20} />
            ) : (
              <circle r={80} />
            )}
          </g>
        )
      })}

      {plan?.doors.map((d) => (
        <text
          key={`l-${d.id}`}
          x={d.at[0] + d.normal[0] * 200}
          y={d.at[1] + d.normal[1] * 200}
          className={styles.doorLabel}
          textAnchor="middle"
        >
          {d.label}
        </text>
      ))}

      {plan?.stairs.map((s) => (
        <text
          key={`s-${s.edge}`}
          x={s.at[0]}
          y={s.at[1]}
          className={styles.doorLabel}
          textAnchor="middle"
        >
          {s.label}
        </text>
      ))}
    </svg>
  )
}

/** Vista que encuadra el piso entero. */
export function fitView(g: MuseumGraph, ctx: MuseumContext, level: number): PlanView {
  const plan = safePlan(g, ctx, level)
  if (!plan || plan.pieces.length === 0) return { cx: 0, cz: 0, scale: 12 }
  const { x0, x1, z0, z1 } = plan.bounds
  const scale = Math.max((x1 - x0 + 1200) / WIDTH, (z1 - z0 + 1200) / HEIGHT, 2)
  return { cx: (x0 + x1) / 2, cz: (z0 + z1) / 2, scale }
}
