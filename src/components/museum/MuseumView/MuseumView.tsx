'use client'

/**
 * Recorrido 3D del museo (museum-view.md, P5.T4). Solo cliente; lo carga `MuseumStage` con
 * `next/dynamic` sin SSR, así three.js queda en un fragmento aparte que solo pide `/museo`.
 *
 * React maneja la interfaz (barra, panel "Plano y Llevame a…"); el lienzo lo maneja `renderer.ts`.
 * La posición vive en refs (el caminante y la cámara): React se actualiza solo cuando cambia algo
 * de la interfaz (lugar, salidas, puertas cercanas), no en cada cuadro.
 */

import { useRouter } from 'next/navigation'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

import { Mascot } from '@/components/museum/Mascot/Mascot'
import { wallAnchor } from '@/domain/museum/fixtures'
import { placeFixtures } from '@/domain/museum/geometry'
import { planOf } from '@/domain/museum/plan'
import { entryPosition, railOf, railPoint, slope, type RailPos } from '@/domain/museum/rails'
import { routeTo } from '@/domain/museum/route'
import type { MuseumContext, MuseumGraph, Vec2 } from '@/domain/museum/types'
import { indexOf } from '@/domain/museum/graph-index'
import type { MascotData } from '@/server/queries/mascot'
import type { MuseumVisual } from '@/server/queries/museum'

import { readTheme } from './canvas-art'
import styles from './MuseumView.module.css'
import {
  decideTier,
  initialTier,
  MEASURE_MS,
  medianFps,
  TIERS,
  tierFromParam,
  type Tier,
} from './quality'
import { mascotPixelSize, spotVisible } from './mascot-visibility'
import { createMuseumRenderer, type CameraPose, type MuseumRenderer } from './renderer'
import {
  exitChoices,
  facingFor,
  nearbyDoors,
  placeOf,
  yawOf,
  type DoorLinkView,
  type ExitChoice,
} from './ui'
import {
  choose,
  follow,
  forward,
  isMoving,
  nudge,
  tick,
  turnAround,
  walkerAt,
  type Walker,
} from './walker'

export interface MuseumViewProps {
  graph: MuseumGraph
  ctx: MuseumContext
  visuals: MuseumVisual[]
  doors: DoorLinkView[]
  /** Movimiento reducido (D-05): saltos con fundido, sin mirar con el mouse ni acercamiento. */
  reduced: boolean
  /** `?prueba`: expone `window.__museum` y las animaciones son instantáneas. */
  testMode: boolean
  onReady: () => void
  onFail: () => void
  onShowPlan: () => void
  /** El plano está a la vista: el 3D se detiene del todo. */
  paused: boolean
  /** El bichito (mascot.md); `null` si está apagado. Sus escondites vienen del grafo. */
  mascot?: MascotData | null
  /**
   * Vista previa del editor de plano (plan-editor.md): no guarda la posición del visitante y la
   * cámara salta a `focus` (una puerta o decoración, o un cruce) cada vez que cambia.
   */
  preview?: boolean
  focus?: MuseumFocus | null
  /**
   * Editor de plano (AC-pe-17): un clic en una puerta o decoración (o el botón "Entrar a…") la
   * señala en vez de entrar. Que las decoraciones se puedan señalar se decide al crear el dibujo.
   */
  onPick?: (fixture: string) => void
}

interface MascotView {
  visible: string[]
  positions: Record<string, { x: number; y: number; size: number }>
}
const NO_MASCOT: MascotView = { visible: [], positions: {} }

const POS_KEY = 'museo:pos'
const DRAG_UNITS = 4 // u por píxel arrastrado
const LOOK_YAW = 0.45 // radianes a cada lado (mirar alrededor, poco)
const LOOK_PITCH = 0.15
const SLOPE_PITCH = { up: 0.14, down: -0.18, flat: 0 }

interface UiState {
  floor: string
  /** Dónde está y hacia dónde mira (para "estás acá" en el plano del panel). */
  here: [number, number, number]
  yaw: number
  place: string
  level: number
  choices: ExitChoice[]
  near: Array<DoorLinkView & { distance: number }>
  deadEnd: boolean
  moving: boolean
}

const angleDiff = (a: number, b: number) => {
  let d = b - a
  while (d > Math.PI) d -= 2 * Math.PI
  while (d < -Math.PI) d += 2 * Math.PI
  return d
}

function validPos(g: MuseumGraph, raw: unknown): RailPos | null {
  const p = raw as Partial<RailPos> | null
  if (!p || typeof p.edge !== 'string' || typeof p.s !== 'number') return null
  const e = indexOf(g).edge.get(p.edge)
  if (!e) return null
  const len = railOf(g, e).length
  return { edge: p.edge, s: Math.min(Math.max(p.s, 0), len), dir: p.dir === -1 ? -1 : 1 }
}

/** Dónde arrancar: frente a la puerta de `?desde=`, la última posición (atrás) o la entrada. */
function startWalker(g: MuseumGraph, doors: DoorLinkView[]): Walker {
  const params = new URLSearchParams(window.location.search)
  const desde = params.get('desde')
  if (desde) {
    const href = desde === 'deposito' ? '/deposito' : `/area/${desde}`
    const door = doors.find((d) => d.href === href && d.visible)
    const r = door ? routeTo(g, entryPosition(g), door.fixture) : null
    if (r) return walkerAt(r.stop, r.face)
    return walkerAt(entryPosition(g))
  }
  const nav = performance.getEntriesByType?.('navigation')[0] as
    PerformanceNavigationTiming | undefined
  if (nav?.type === 'back_forward' || nav?.type === 'reload') {
    try {
      const saved = JSON.parse(sessionStorage.getItem(POS_KEY) ?? 'null') as {
        pos?: unknown
        face?: Vec2 | null
      } | null
      const pos = validPos(g, saved?.pos)
      if (pos) return walkerAt(pos, saved?.face ?? null)
    } catch {
      // sessionStorage bloqueado o JSON roto: se arranca en la entrada
    }
  }
  return walkerAt(entryPosition(g))
}

/** Lo que mira la vista previa del editor. `n` cambia para volver a saltar a lo mismo ("Probar"). */
export type MuseumFocus = ({ fixture: string } | { node: string } | { spot: string }) & {
  n?: number
}

/** Dónde pararse para ver lo seleccionado en el editor (null si no se llega). */
export function focusWalker(g: MuseumGraph, focus: MuseumFocus): Walker | null {
  try {
    if ('spot' in focus) {
      // frente al escondite, mirando la pared (P5.T7, "Probar")
      const m = g.mascotSpots.find((x) => x.id === focus.spot)
      if (!m) return null
      if ('node' in m.at) return focusWalker(g, { node: m.at.node })
      const at = m.at
      const e = g.edges.find((x) => x.id === at.edge)
      if (!e) return null
      const { normal } = wallAnchor(g, at)
      return walkerAt({ edge: e.id, s: at.along * railOf(g, e).length, dir: 1 }, [
        -normal[0],
        -normal[1],
      ])
    }
    if ('fixture' in focus) {
      const r = routeTo(g, entryPosition(g), focus.fixture)
      return r ? walkerAt(r.stop, r.face) : null
    }
    const e = g.edges.find((x) => x.a.node === focus.node || x.b.node === focus.node)
    if (!e) return null
    const atA = e.a.node === focus.node
    return walkerAt({ edge: e.id, s: atA ? 0 : railOf(g, e).length, dir: atA ? 1 : -1 })
  } catch {
    return null
  }
}

export default function MuseumView(props: MuseumViewProps) {
  const { graph: g, ctx, visuals, doors, reduced, testMode, onReady, onFail, onShowPlan } = props
  const router = useRouter()
  const wrapRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const rendererRef = useRef<MuseumRenderer | null>(null)
  // se lee una vez al crear el dibujo (AC-pe-17)
  const pickDecorRef = useRef(!!props.onPick)
  const walkerRef = useRef<Walker | null>(null)
  const poseRef = useRef<CameraPose | null>(null)
  const lookRef = useRef({ yaw: 0, pitch: 0 })
  const zoomRef = useRef<{ t: number; to: [number, number, number]; href: string } | null>(null)
  const samplesRef = useRef<{ ms: number[]; total: number }>({ ms: [], total: 0 })
  const uiKeyRef = useRef('')
  const pausedRef = useRef(props.paused)

  const params = useMemo(
    () => (typeof window === 'undefined' ? null : new URLSearchParams(window.location.search)),
    [],
  )
  const forcedTier = testMode ? tierFromParam(params?.get('nivel') ?? null) : null
  const [tier, setTier] = useState<Tier>(
    () =>
      forcedTier ??
      initialTier({
        finePointer: window.matchMedia('(pointer: fine)').matches,
        touch: navigator.maxTouchPoints > 0,
      }),
  )
  // el antialias se fija al crear el lienzo: bajar de alto a medio pide uno nuevo
  const antialias = TIERS[tier].antialias
  const [ui, setUi] = useState<UiState | null>(null)
  const [panel, setPanel] = useState(false)
  const [tab, setTab] = useState<number | null>(null)
  const [slow, setSlow] = useState(false)
  const [fade, setFade] = useState(false)
  const [fps, setFps] = useState<number | null>(null)
  const showFps = params?.has('fps') ?? false

  // ── bichito (mascot.md): HTML encima del lienzo, ubicado proyectando cada escondite
  const mascotSpots = useMemo(
    () =>
      props.mascot
        ? g.mascotSpots.map((s) => {
            const a = wallAnchor(g, s.at)
            return {
              id: s.id,
              side: s.side,
              normal: a.normal,
              // apenas despegado de la pared, a su altura
              point: [
                a.point[0] + a.normal[0] * 4,
                a.point[1] + s.height,
                a.point[2] + a.normal[1] * 4,
              ] as [number, number, number],
            }
          })
        : [],
    [g, props.mascot],
  )
  const [mascotView, setMascotView] = useState<MascotView>(NO_MASCOT)
  const mascotKeyRef = useRef('')
  const setMascot = useCallback((v: MascotView) => {
    const key = JSON.stringify(v)
    if (key === mascotKeyRef.current) return
    mascotKeyRef.current = key
    setMascotView(v)
  }, [])
  /** Con la cámara quieta: qué escondites se ven y dónde caen (un rayo por escondite). */
  const evalMascot = useCallback(() => {
    const r = rendererRef.current
    if (!r || mascotSpots.length === 0) return
    const next: MascotView = { visible: [], positions: {} }
    for (const s of mascotSpots) {
      const p = r.probe(s.point)
      if (
        !spotVisible({
          camera: p.camera,
          point: s.point,
          normal: s.normal,
          ndc: p.ndc,
          occluded: p.occluded,
        })
      )
        continue
      next.visible.push(s.id)
      next.positions[s.id] = {
        x: Math.round(p.px[0]),
        y: Math.round(p.px[1]),
        size: mascotPixelSize(p.dist, p.height, p.vfov, p.width),
      }
    }
    setMascot(next)
  }, [mascotSpots, setMascot])
  const mascotTimer = useRef<number | undefined>(undefined)

  const placements = useMemo(() => placeFixtures(g, ctx), [g, ctx])
  const links = useMemo(() => new Map(doors.map((d) => [d.fixture, d])), [doors])
  const instant = testMode || reduced

  // dónde arranca (solo cliente: este componente no se renderiza en el servidor)
  const [initialWalker] = useState(() => startWalker(g, doors))
  const walker = useCallback(() => {
    if (walkerRef.current === null) walkerRef.current = initialWalker
    return walkerRef.current
  }, [initialWalker])

  /** Recalcula la interfaz si cambió algo que se ve (no en cada cuadro). */
  const syncUi = useCallback(() => {
    const w = walker()
    const moving = isMoving(w)
    const key = `${w.pos.edge}|${Math.round(w.pos.s / 60)}|${w.pos.dir}|${w.choice}|${w.deadEnd}|${moving}`
    if (key === uiKeyRef.current) return
    uiKeyRef.current = key
    const place = placeOf(g, w.pos)
    setUi({
      ...place,
      choices: w.choice ? exitChoices(g, ctx, w.choice, w.pos) : [],
      near: moving ? [] : nearbyDoors(g, w.pos, placements, doors),
      deadEnd: w.deadEnd,
      moving,
      here: railPoint(g, w.pos),
      yaw: yawOf(facingFor(g, w.pos, w.face)),
    })
    if (!moving && !props.preview) {
      try {
        sessionStorage.setItem(POS_KEY, JSON.stringify({ pos: w.pos, face: w.face }))
      } catch {
        // sin sessionStorage: volver atrás arranca en la entrada
      }
    }
  }, [g, ctx, placements, doors, walker, props.preview])

  const beforeFrame = useCallback(
    (dt: number) => {
      let w = walker()
      const wasMoving = isMoving(w)
      if (wasMoving) {
        if (instant) {
          for (let i = 0; i < 400 && isMoving(w); i++) w = tick(g, w, 1)
        } else {
          w = tick(g, w, dt / 1000)
        }
        walkerRef.current = w
      }
      const p = railPoint(g, w.pos)
      const look = reduced ? { yaw: 0, pitch: 0 } : lookRef.current
      const yawT = yawOf(facingFor(g, w.pos, w.face)) + look.yaw
      const pitchT = SLOPE_PITCH[slope(g, w.pos)] + look.pitch
      const prev = poseRef.current
      const k = instant || !prev ? 1 : 1 - Math.exp(-dt / 90)
      let pose: CameraPose = prev
        ? {
            p,
            yaw: prev.yaw + angleDiff(prev.yaw, yawT) * k,
            pitch: prev.pitch + (pitchT - prev.pitch) * k,
          }
        : { p, yaw: yawT, pitch: pitchT }
      const zoom = zoomRef.current
      let zooming = false
      if (zoom) {
        zoom.t += dt
        const f = Math.min(zoom.t / 350, 1)
        const e = f * f * (3 - 2 * f)
        pose = {
          ...pose,
          p: [p[0] + (zoom.to[0] - p[0]) * e * 0.7, p[1], p[2] + (zoom.to[2] - p[2]) * e * 0.7],
        }
        zooming = f < 1
        if (!zooming) {
          zoomRef.current = null
          router.push(zoom.href)
        }
      }
      poseRef.current = pose
      const settling =
        Math.abs(angleDiff(pose.yaw, yawT)) > 0.0005 || Math.abs(pose.pitch - pitchT) > 0.0005
      const more = isMoving(w) || settling || zooming
      if (wasMoving || !more) syncUi()
      if (mascotSpots.length > 0) {
        window.clearTimeout(mascotTimer.current)
        if (more) setMascot(NO_MASCOT)
        else mascotTimer.current = window.setTimeout(evalMascot, 0)
      }
      return { pose, more }
    },
    [g, instant, reduced, router, syncUi, walker, mascotSpots, setMascot, evalMascot],
  )

  const beforeFrameRef = useRef(beforeFrame)
  useEffect(() => {
    beforeFrameRef.current = beforeFrame
  }, [beforeFrame])

  /** Mide la fluidez mientras se mueve y baja de nivel si va lento (nunca sube solo). */
  const onFrame = useCallback(
    (ms: number) => {
      const s = samplesRef.current
      s.ms.push(ms)
      s.total += ms
      if (showFps && s.ms.length % 10 === 0) setFps(Math.round(medianFps(s.ms.slice(-30))))
      if (s.total < MEASURE_MS) return
      const measured = medianFps(s.ms)
      samplesRef.current = { ms: [], total: 0 }
      if (forcedTier) return
      setTier((current) => {
        const d = decideTier(current, measured)
        if (d.suggestPlan) setSlow(true)
        if (d.tier !== current) console.info(`[museum] tier=${d.tier} fps=${Math.round(measured)}`)
        return d.tier
      })
    },
    [forcedTier, showFps],
  )

  // ── lienzo: se crea de nuevo solo si cambia el antialias
  useEffect(() => {
    const canvas = canvasRef.current!
    let r: MuseumRenderer
    try {
      r = createMuseumRenderer({
        canvas,
        graph: g,
        ctx,
        visuals,
        doors,
        theme: readTheme(wrapRef.current!),
        tier,
        startLevel: placeOf(g, walker().pos).level,
        beforeFrame: (dt) => beforeFrameRef.current(dt),
        onFrame,
        onContextLost: onFail,
        pickDecor: pickDecorRef.current,
      })
    } catch (err) {
      console.warn('[museum] webgl-failed', err)
      onFail()
      return
    }
    rendererRef.current = r
    const resize = () => {
      const { clientWidth, clientHeight } = canvas
      r.resize(clientWidth, clientHeight)
    }
    resize()
    const ro = new ResizeObserver(resize)
    ro.observe(canvas)
    syncUi()
    r.invalidate()
    onReady()
    return () => {
      ro.disconnect()
      r.dispose()
      rendererRef.current = null
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `tier` solo importa por el antialias
  }, [antialias, g, ctx, visuals, doors])

  useEffect(() => {
    rendererRef.current?.setTier(tier)
  }, [tier])

  useEffect(() => {
    pausedRef.current = props.paused
    rendererRef.current?.setPaused(props.paused || document.hidden)
  }, [props.paused])

  // vista previa del editor: la cámara salta a lo seleccionado
  const focusKey = props.focus ? JSON.stringify(props.focus) : ''
  useEffect(() => {
    if (!focusKey) return
    const w = focusWalker(g, JSON.parse(focusKey) as MuseumFocus)
    if (!w) return
    walkerRef.current = w
    poseRef.current = null
    syncUi()
    rendererRef.current?.invalidate()
  }, [focusKey, g, syncUi])

  useEffect(() => {
    const onVis = () => rendererRef.current?.setPaused(document.hidden || pausedRef.current)
    document.addEventListener('visibilitychange', onVis)
    return () => document.removeEventListener('visibilitychange', onVis)
  }, [])

  // ── modo prueba: window.__museum
  useEffect(() => {
    if (!testMode) return
    const w = window as unknown as { __museum?: unknown }
    w.__museum = {
      get pos() {
        return walkerRef.current?.pos
      },
      get level() {
        return walkerRef.current ? placeOf(g, walkerRef.current.pos).level : null
      },
      get drawCalls() {
        return rendererRef.current?.stats().drawCalls ?? 0
      },
      get textureBytes() {
        return rendererRef.current?.stats().textureBytes ?? 0
      },
      get frames() {
        return rendererRef.current?.stats().frames ?? 0
      },
      get tier() {
        return tier
      },
      get ready() {
        return rendererRef.current !== null
      },
    }
    return () => {
      delete w.__museum
    }
  }, [testMode, g, tier])

  // ── acciones
  const act = useCallback(
    (next: (w: Walker) => Walker) => {
      const before = walker()
      const w = next(before)
      if (w === before) return
      zoomRef.current = null
      walkerRef.current = w
      if (reduced) {
        setFade(true)
        window.setTimeout(() => setFade(false), 150)
      }
      rendererRef.current?.invalidate()
    },
    [reduced, walker],
  )

  const doForward = useCallback(() => act((w) => forward(g, w)), [act, g])
  const doTurn = useCallback(() => act((w) => turnAround(w)), [act])
  const doChoose = useCallback((c: ExitChoice) => act((w) => choose(w, c.exit)), [act])
  const goTo = useCallback(
    (fixture: string) => {
      act((w) => {
        const r = routeTo(g, w.pos, fixture)
        return r ? follow(w, r.legs, r.face) : w
      })
      if (window.innerWidth < 900) setPanel(false)
    },
    [act, g],
  )

  const onPick = props.onPick
  const enter = useCallback(
    (fixture: string) => {
      // AC-pe-17: en la vista previa del editor, "entrar" (clic o botón) selecciona; navegar con
      // `router.push` se saltearía la guarda de cambios sin guardar
      if (onPick) {
        onPick(fixture)
        return
      }
      const link = links.get(fixture)
      if (!link) return
      try {
        const w = walker()
        sessionStorage.setItem(POS_KEY, JSON.stringify({ pos: w.pos, face: w.face }))
      } catch {
        // sin sessionStorage
      }
      const place = placements.find((p) => p.id === fixture)
      if (reduced || testMode || !place) {
        router.push(link.href)
        return
      }
      zoomRef.current = { t: 0, to: place.anchor, href: link.href }
      rendererRef.current?.invalidate()
    },
    [links, placements, reduced, testMode, router, walker, onPick],
  )

  // ── teclado: flechas en toda la página mientras el 3D está a la vista (no dentro del panel ni
  // de un campo de texto)
  const onKeyDown = useCallback(
    (e: KeyboardEvent) => {
      if (props.paused || e.altKey || e.ctrlKey || e.metaKey) return
      const t = e.target
      if (t instanceof HTMLElement && (t.closest('[data-museum-panel]') || t.isContentEditable))
        return
      if (t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement) return
      const w = walker()
      if (e.key === 'ArrowUp') doForward()
      else if (e.key === 'ArrowDown') doTurn()
      else if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && w.choice) {
        const arrow = e.key === 'ArrowLeft' ? '←' : '→'
        const c = exitChoices(g, ctx, w.choice, w.pos).find((x) => x.exit.arrow === arrow)
        if (c) doChoose(c)
      } else return
      e.preventDefault()
    },
    [doForward, doTurn, doChoose, g, ctx, props.paused, walker],
  )
  useEffect(() => {
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [onKeyDown])

  // ── puntero: mirar, apuntar, arrastrar para caminar, tocar una puerta
  const drag = useRef<{ x: number; y: number; moved: boolean; id: number; t: number } | null>(null)
  const pressTimer = useRef<number | null>(null)

  const ndc = (e: React.PointerEvent) => {
    const r = canvasRef.current!.getBoundingClientRect()
    return [((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1]
  }

  const onPointerMove = (e: React.PointerEvent) => {
    const r = rendererRef.current
    if (!r) return
    const [x, y] = ndc(e)
    const d = drag.current
    if (d && d.id === e.pointerId) {
      const dx = e.clientX - d.x
      const dy = e.clientY - d.y
      if (!d.moved && Math.hypot(dx, dy) > 8) d.moved = true
      if (d.moved) {
        if (pressTimer.current) window.clearTimeout(pressTimer.current)
        if (Math.abs(dy) >= Math.abs(dx)) {
          walkerRef.current = nudge(g, walker(), -dy * DRAG_UNITS * (reduced ? 0 : 1))
          d.y = e.clientY
          d.x = e.clientX
        } else if (e.pointerType !== 'mouse' && !reduced) {
          lookRef.current = { yaw: Math.max(-LOOK_YAW, Math.min(LOOK_YAW, dx / 300)), pitch: 0 }
        }
        r.invalidate()
      }
      return
    }
    if (e.pointerType === 'mouse') {
      if (!reduced) lookRef.current = { yaw: -x * LOOK_YAW, pitch: y * LOOK_PITCH }
      const hit = r.pick(x, y)
      r.setHover(hit)
      canvasRef.current!.style.cursor = hit ? 'pointer' : 'grab'
      r.invalidate()
    }
  }

  const onPointerDown = (e: React.PointerEvent) => {
    drag.current = { x: e.clientX, y: e.clientY, moved: false, id: e.pointerId, t: Date.now() }
    canvasRef.current!.setPointerCapture?.(e.pointerId)
    if (e.pointerType !== 'mouse') {
      const [x, y] = ndc(e)
      // dedo apoyado más de 300 ms sin arrastrar: apunta la puerta (D-04)
      pressTimer.current = window.setTimeout(() => {
        rendererRef.current?.setHover(rendererRef.current.pick(x, y))
      }, 300)
    }
  }

  const onPointerUp = (e: React.PointerEvent) => {
    const d = drag.current
    drag.current = null
    if (pressTimer.current) window.clearTimeout(pressTimer.current)
    const r = rendererRef.current
    if (!r || !d) return
    if (e.pointerType !== 'mouse') {
      lookRef.current = { yaw: 0, pitch: 0 }
      r.invalidate()
    }
    if (d.moved) {
      syncUi()
      return
    }
    const [x, y] = ndc(e)
    const hit = r.pick(x, y)
    if (hit) enter(hit)
  }

  const onWheel = (e: React.WheelEvent) => {
    if (reduced) return
    walkerRef.current = nudge(g, walker(), -e.deltaY * 1.5)
    rendererRef.current?.invalidate()
    window.setTimeout(syncUi, 50)
  }

  // ── panel "Plano y Llevame a…"
  const levels = useMemo(() => [...g.floors].map((f) => f.level).sort((a, b) => b - a), [g])
  const shownLevel = tab ?? ui?.level ?? levels[0]
  const plan = useMemo(() => planOf(g, ctx, shownLevel), [g, ctx, shownLevel])
  const byFloor = useMemo(
    () =>
      levels.map((level) => ({
        level,
        name: planOf(g, ctx, level).name,
        doors: planOf(g, ctx, level)
          .doors.map((d) => links.get(d.id))
          .filter((d): d is DoorLinkView => !!d && d.visible),
      })),
    [levels, g, ctx, links],
  )

  return (
    <div ref={wrapRef} className={styles.view} data-museum-view data-ready={ui ? 'true' : 'false'}>
      <canvas
        ref={canvasRef}
        className={styles.canvas}
        data-fade={fade ? 'true' : undefined}
        aria-hidden="true"
        tabIndex={-1}
        onPointerMove={onPointerMove}
        onPointerDown={onPointerDown}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onPointerLeave={() => rendererRef.current?.setHover(null)}
        onWheel={onWheel}
      />
      {props.mascot && mascotSpots.length > 0 && !props.paused ? (
        <Mascot
          mascot={props.mascot}
          spots={mascotSpots.map((s) => ({ id: s.id, x: 0, y: 0, side: s.side }))}
          visible={mascotView.visible}
          positions={mascotView.positions}
        />
      ) : null}

      <div className={styles.where} aria-live="polite" data-museum-where>
        {ui ? (
          <>
            <strong>{ui.floor}</strong> · {ui.place}
          </>
        ) : null}
      </div>

      {showFps && fps !== null ? <div className={styles.fps}>{fps} fps</div> : null}

      {slow ? (
        <div className={styles.slow} role="status">
          Tu dispositivo va lento: probá el plano.{' '}
          <button type="button" onClick={onShowPlan}>
            Ver plano
          </button>
        </div>
      ) : null}

      <div className={styles.bar} role="toolbar" aria-label="Recorrido">
        {ui?.deadEnd ? (
          <p className={styles.message}>Fin del pasillo: date vuelta para seguir</p>
        ) : null}
        {ui?.choices.length ? (
          <div className={styles.choices} data-museum-choices>
            {ui.choices.map((c) => (
              <button
                key={c.exit.edge}
                type="button"
                className={styles.choice}
                onClick={() => doChoose(c)}
                data-exit={c.exit.arrow}
              >
                {c.label}
                {c.floors.length ? <small> {c.floors.join(' ')}</small> : null}
              </button>
            ))}
          </div>
        ) : null}
        <div className={styles.controls}>
          <button type="button" onClick={doForward} data-museum-forward>
            ▲ Avanzar
          </button>
          <button type="button" onClick={doTurn} data-museum-turn>
            ↻ Darse vuelta
          </button>
          {ui?.near.map((d) => (
            <button
              key={d.fixture}
              type="button"
              className={styles.enter}
              onClick={() => enter(d.fixture)}
              data-museum-enter={d.fixture}
            >
              Entrar a {d.name}
            </button>
          ))}
          <button
            type="button"
            onClick={() => setPanel((p) => !p)}
            aria-expanded={panel}
            aria-controls="museo-panel"
          >
            Plano y Llevame a…
          </button>
          <button type="button" onClick={onShowPlan} data-museum-show-plan>
            Ver plano
          </button>
        </div>
      </div>

      {panel ? (
        <aside id="museo-panel" className={styles.panel} data-museum-panel aria-label="Plano">
          <button
            type="button"
            className={styles.close}
            onClick={() => setPanel(false)}
            aria-label="Cerrar el plano"
          >
            ×
          </button>
          {levels.length > 1 ? (
            <div className={styles.tabs} role="tablist">
              {levels.map((l) => (
                <button
                  key={l}
                  type="button"
                  role="tab"
                  aria-selected={l === shownLevel}
                  onClick={() => setTab(l)}
                >
                  {byFloor.find((f) => f.level === l)?.name}
                </button>
              ))}
            </div>
          ) : null}
          <svg
            className={styles.mini}
            viewBox={`${plan.bounds.x0 - 300} ${plan.bounds.z0 - 300} ${plan.bounds.x1 - plan.bounds.x0 + 600} ${plan.bounds.z1 - plan.bounds.z0 + 600}`}
            role="img"
            aria-label={`Plano de ${plan.name}`}
          >
            {plan.pieces.map((p, i) => (
              <polygon key={i} points={p.outline.map(([x, z]) => `${x},${z}`).join(' ')} />
            ))}
            {plan.doors
              .filter((d) => links.get(d.id)?.visible)
              .map((d) => (
                <circle key={d.id} cx={d.at[0]} cy={d.at[1]} r={110} className={styles.miniDoor} />
              ))}
            {ui && ui.level === shownLevel ? (
              <g
                transform={`translate(${ui.here[0]} ${ui.here[2]}) rotate(${(-ui.yaw * 180) / Math.PI})`}
              >
                <polygon points="0,-260 170,170 0,80 -170,170" className={styles.miniHere} />
              </g>
            ) : null}
          </svg>
          <h2 className={styles.panelTitle}>Llevame a…</h2>
          {byFloor.map((f) =>
            f.doors.length ? (
              <section key={f.level}>
                <h3>{f.name}</h3>
                <ul>
                  {f.doors.map((d) => (
                    <li key={d.fixture}>
                      <button
                        type="button"
                        onClick={() => goTo(d.fixture)}
                        data-museum-goto={d.fixture}
                      >
                        {d.name}
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            ) : null,
          )}
        </aside>
      ) : null}
    </div>
  )
}
