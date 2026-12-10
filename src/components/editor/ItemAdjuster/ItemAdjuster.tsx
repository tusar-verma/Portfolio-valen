'use client'

/**
 * Ajuste de cada obra del estante seleccionado (spec `edit-mode.md`, "ItemAdjuster"; A-11, D-18,
 * AC-edit-30/39).
 *
 * - **Dos rectángulos.** La caja del estante (la celda de la grilla, contorno de selección) y el
 *   **área de las obras** (`[data-placement-area]`): la caja a lo ancho, desde su borde de arriba
 *   hasta la línea de apoyo. Cada píxel de una obra queda adentro (`work-placement.ts`); una obra
 *   más alta que el área se apoya en la línea y sobresale por arriba (D-18).
 * - `ItemAdjuster`: una manija encima de cada obra visible (el dibujo del estante es `inert`, así
 *   que la manija vive afuera, ubicada midiendo `[data-shelf-item]`). Se arrastra con Motion (`drag`
 *   sin inercia ni elasticidad y `dragConstraints` en px = el área): la obra no puede salir mientras
 *   se arrastra, así que al soltar queda exactamente donde se ve. Mientras dura, la obra sigue al
 *   puntero con la propiedad CSS `translate` (aparte del `transform` que pone React); al soltar, el
 *   corrimiento pasa a % de la caja de la obra (`dropOffset`) y entra UN paso al historial.
 * - **Obra elegida:** la manija enfocada (clic o Tab) o la que se arrastra lleva borde punteado; el
 *   estante elegido conserva su contorno.
 * - Con la manija enfocada: flechas = ¼ de fila (Shift = 1 fila), `+` / `-` = ±0,05 de escala.
 * - **Reacomodo** (`FIT_ITEMS`): si un gesto deja una obra fuera del área (agrandarla, angostar el
 *   estante), se la corre al borde sin sumar un paso al historial.
 * - **Pista de un estante de serie** (D-17/D-18, "largo automático" 2026-12-09 y "carrusel
 *   controlado" 2026-12-10): en un estante de serie (nunca en uno de obra) el área a lo ancho es la
 *   pista de la fila (desde su principio, sin final), no la caja visible, aunque las obras entren:
 *   mover una obra no toca a las otras, y llevarla más allá del borde derecho alarga la pista (crea
 *   el carrusel; traerla adentro lo saca). Mientras se arrastra, la obra no sale de la fila visible;
 *   con el puntero en la franja de un borde, después de un momento, la fila se desplaza sola a una
 *   velocidad baja que sube con la profundidad (`autoScrollTick`, px/s con el tiempo entre cuadros)
 *   y lo desplazado se suma al corrimiento. Mientras dura el arrastre la pista no se achica por
 *   debajo del final de lo visible (`data-track-hold`): traer de vuelta la última obra no arrastra
 *   la fila (antes el navegador la corría con la obra y todo volvía a toda velocidad); al soltar, la
 *   pista mide hasta la obra más lejana. Con las flechas del teclado, la fila sigue a la obra
 *   (`revealScroll`). Hay carrusel (las manijas se recortan a la fila y se vuelven a medir al
 *   desplazarla) cuando la pista es más larga que la fila visible (`trackOverflows`).
 * - `ItemScaleControl` (en el panel): el tamaño propio de la obra (D-18), de 0,2 a 3 en pasos de
 *   0,05, con vista previa en vivo y el paso de historial al soltar; − / + y "Restablecer".
 *
 * Las manijas están en el `cancel` del arrastre de react-grid-layout (`[data-adjust-work]`).
 */

import { motion, useDragControls, useMotionValue } from 'motion/react'
import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type RefObject,
} from 'react'

import {
  AUTO_SCROLL_IDLE,
  OFFSET_KEY_STEP_ROWS,
  OFFSET_KEY_STEP_SHIFT_ROWS,
  autoScrollTick,
  carouselAreas,
  clampToRange,
  dragBounds,
  dropOffset,
  isWithinRange,
  nudgeOffset,
  offsetRange,
  placementArea,
  restBox,
  revealScroll,
  trackOverflows,
  type OffsetRange,
  type Size,
} from '@/domain/work-placement'
import {
  SCALE_MAX,
  SCALE_MIN,
  SCALE_STEP,
  clampScale,
  stepScale,
  workRows,
  type Box,
} from '@/domain/work-size'
import { refreshTrackOverflow } from '@/components/museum/lib/track-overflow'
import type { ShelfView, ShelfWork } from '@/server/queries/project-shelf'

import controls from '../lib/controls.module.css'
import type { EditAction } from '../EditModeProvider/reducer'
import { rowsLabel } from './preview'
import styles from './ItemAdjuster.module.css'

type Dispatch = (action: EditAction) => void

/** Obras que se dibujan en el estante (las que `maxVisible` deja afuera no se ajustan). */
export function shownWorks(view: ShelfView): ShelfWork[] {
  return view.kind === 'work' ? [view.work] : view.works
}

/**
 * Lo medido de una obra: su caja `[data-shelf-item]` relativa al estante (marco incluido), su tamaño
 * (la referencia del % del corrimiento) y el rango que le queda.
 */
export interface WorkGeometry {
  box: HandleBox
  size: Size
  range: OffsetRange
  /**
   * Rango mientras se arrastra (Motion `dragConstraints`). Es `range`, salvo en la pista de un
   * estante de serie: ahí la obra no sale de la fila visible y la fila se desplaza sola (D-17/D-18,
   * largo automático).
   */
  dragRange?: OffsetRange
}

const EMPTY_GEOMETRY: WorkGeometry = {
  box: { left: 0, top: 0, width: 0, height: 0 },
  size: { width: 0, height: 0 },
  range: { minX: 0, maxX: 0, minY: 0, maxY: 0 },
}

/** La fila de obras (`<ul>`) del estante dibujado. */
const rowOf = (root: HTMLElement) =>
  (root.querySelector('[data-shelf-item]')?.parentElement as HTMLElement | null | undefined) ?? null

/** Bordes de lo que se ve de la fila, en px de la ventana. */
const visibleSpan = (row: HTMLElement) => {
  const r = row.getBoundingClientRect()
  return { left: r.left, right: r.left + row.clientWidth }
}

/**
 * AC-car-15: mientras se arrastra, la pista mide por lo menos hasta el final de lo visible
 * (`--track-hold`, en px desde su principio; lo dibuja el `::after` de la fila en `ShelfFrame`).
 * Sin esto, al traer de vuelta la última obra la pista se achicaba, el navegador corría la fila
 * para no mostrar el hueco y todo volvía a la misma velocidad que el puntero.
 */
const holdTrack = (row: HTMLElement, end: number) => {
  row.setAttribute('data-track-hold', '')
  row.style.setProperty('--track-hold', `${end}px`)
}
const releaseTrack = (row: HTMLElement | null) => {
  row?.removeAttribute('data-track-hold')
  row?.style.removeProperty('--track-hold')
}

/**
 * Paso de teclado de una manija: corrimiento (flechas, en filas de la sala, dentro del área) o
 * escala (+ / -). `null` si la tecla no es suya. Sin medida (obra de 0 px), las flechas no corren.
 */
export function adjustKey(
  key: string,
  shift: boolean,
  work: Pick<ShelfWork, 'scale' | 'offsetX' | 'offsetY'>,
  geometry: WorkGeometry = EMPTY_GEOMETRY,
): { scale?: number; offsetX?: number; offsetY?: number } | null {
  const rows = shift ? OFFSET_KEY_STEP_SHIFT_ROWS : OFFSET_KEY_STEP_ROWS
  const { size } = geometry
  // la obra mide `workRows(escala)` filas de alto: de ahí sale lo que mide una fila en px
  const rowPx = size.height / workRows(work.scale)
  const nudge = (axis: 'x' | 'y', direction: 1 | -1) => {
    const next = nudgeOffset(work, axis, direction, rows, rowPx, size, geometry.range)
    return axis === 'x' ? { offsetX: next.offsetX } : { offsetY: next.offsetY }
  }
  switch (key) {
    case 'ArrowLeft':
      return nudge('x', -1)
    case 'ArrowRight':
      return nudge('x', 1)
    case 'ArrowUp':
      return nudge('y', -1)
    case 'ArrowDown':
      return nudge('y', 1)
    case '+':
    case '=':
      return { scale: stepScale(work.scale, 1) }
    case '-':
    case '_':
      return { scale: stepScale(work.scale, -1) }
    default:
      return null
  }
}

interface HandleBox {
  left: number
  top: number
  width: number
  height: number
}

const toHandle = (b: Box): HandleBox => ({
  left: b.left,
  top: b.top,
  width: b.right - b.left,
  height: b.bottom - b.top,
})

function WorkHandle({
  shelfId,
  work,
  geometry,
  track,
  boxRef,
  draggingRef,
  dispatch,
}: {
  shelfId: number
  work: ShelfWork
  geometry: WorkGeometry
  /**
   * D-17/D-18: el área a lo ancho es la pista de la fila (estante de serie): la fila se desplaza al
   * arrastrar cerca de un borde y sigue a la obra con el teclado.
   */
  track: boolean
  boxRef: RefObject<HTMLElement | null>
  /** Compartido: mientras una obra se arrastra no se vuelve a medir (el `translate` la corre). */
  draggingRef: RefObject<boolean>
  dispatch: Dispatch
}) {
  const x = useMotionValue(0)
  const y = useMotionValue(0)
  const drag = useDragControls()
  const dragging = useRef(false)
  // listeners de `window` del arrastre en curso (fin del arrastre y clic que lo cierra)
  const unlisten = useRef<(() => void) | null>(null)
  const [active, setActive] = useState(false)
  // el arrastre ya mandó su corrimiento: se vuelve a 0 cuando React dibuja la obra en su lugar nuevo
  const pendingReset = useRef(false)
  const item = () => boxRef.current?.querySelector<HTMLElement>(`[data-shelf-item="${work.id}"]`)
  const { box, range, size } = geometry
  // pista: lo que se desplazó la fila desde que arrancó el arrastre, el puntero, el cuadro y el
  // estado del desplazamiento automático
  const scrollStart = useRef(0)
  const pointerX = useRef<number | null>(null)
  const frame = useRef(0)
  const autoState = useRef(AUTO_SCROLL_IDLE)
  // después de una flecha del teclado, la fila sigue a la obra (se mira después de dibujarla)
  const pendingReveal = useRef(false)
  const row = () => (boxRef.current ? rowOf(boxRef.current) : null)
  const scrolled = (scrollLeft = row()?.scrollLeft) =>
    scrollLeft === undefined ? 0 : scrollLeft - scrollStart.current
  // la obra sigue al puntero: lo arrastrado más lo que se desplazó la fila (la obra va adentro)
  const paint = (scrollLeft?: number) => {
    const el = item()
    if (el) el.style.translate = `${x.get() + scrolled(scrollLeft)}px ${y.get()}px`
  }

  /**
   * D-17/D-18 (largo automático; controlado desde el 2026-12-10, AC-car-14/15): con el puntero un
   * momento en la franja de un borde, la fila avanza a una velocidad que sube con la profundidad.
   */
  const autoScroll = (now: number) => {
    if (!dragging.current) return
    const r = row()
    if (r && pointerX.current !== null) {
      const tick = autoScrollTick(autoState.current, pointerX.current, visibleSpan(r), now)
      autoState.current = tick.state
      // el principio de la pista frena
      const target = Math.max(0, r.scrollLeft + tick.delta)
      if (target !== r.scrollLeft) {
        // primero la pista hasta el final de lo que se va a ver (al final, la alarga lo justo;
        // volviendo, la acorta con la vista), después la fila y la obra con lo que de verdad se
        // desplazó: la obra sigue al puntero y la pista nunca pasa de ella
        holdTrack(r, target + r.clientWidth)
        r.scrollLeft = target
        paint()
      }
    }
    frame.current = requestAnimationFrame(autoScroll)
  }

  const reveal = () => {
    pendingReveal.current = false
    const [r, el] = [row(), item()]
    if (!r || !el) return
    // AC-car-16: este efecto (de la manija) corre antes que el del estante: la fila se pone al día
    // acá también, o no se podría desplazar hasta una obra recién corrida más allá del final
    refreshTrackOverflow(r)
    const b = el.getBoundingClientRect()
    const step = revealScroll({ left: b.left, right: b.right }, visibleSpan(r))
    if (step !== 0) r.scrollLeft += step
  }

  const reset = () => {
    pendingReset.current = false
    const el = item()
    if (el) el.style.translate = ''
    x.set(0)
    y.set(0)
  }

  // sin saltos: la manija y la obra vuelven a 0 en el mismo cuadro en que llega el corrimiento nuevo
  useLayoutEffect(() => {
    if (pendingReset.current) reset()
    if (pendingReveal.current) reveal()
  })

  /**
   * Fin del arrastre (D-18, AC-edit-39): el corrimiento sale de los valores de Motion, ya limitados
   * al área por `dragConstraints`. Se suelte donde se suelte (fuera de la caja, de la grilla o de la
   * ventana), con `pointercancel` o si la ventana pierde el foco, lo cierra un listener de `window`
   * en el mismo evento: no espera el `onDragEnd` de Motion (llega un cuadro después).
   * Bug 2026-12-09: soltar sobre un hueco de la grilla terminaba en un clic en un ancestro común
   * (la grilla) y el editor deseleccionaba el estante; la manija se desmontaba antes de volver a 0 y
   * la obra quedaba con el `translate` del arrastre sumado a su corrimiento nuevo, fuera del área.
   */
  const finish = () => {
    if (!dragging.current) return
    dragging.current = false
    draggingRef.current = false
    unlisten.current?.()
    unlisten.current = null
    cancelAnimationFrame(frame.current)
    // cierra la sesión de Motion (si sigue) y frena su animación de soltar: nada mueve x/y después
    drag.cancel()
    // pista: lo que se desplazó la fila durante el arrastre también es corrimiento
    const next = dropOffset(work, { x: x.get() + scrolled(), y: y.get() }, size, range)
    // AC-car-15: recién ahora (con el corrimiento ya calculado: si la pista se achica, el navegador
    // corre la fila) la pista vuelve a medir hasta la obra más lejana; el `translate` del arrastre
    // sigue puesto, así que la obra suelta cuenta en su lugar nuevo
    if (track) releaseTrack(row())
    x.stop()
    y.stop()
    setActive(false)
    if (next.offsetX === work.offsetX && next.offsetY === work.offsetY) {
      reset()
      return
    }
    pendingReset.current = true
    dispatch({ type: 'ADJUST_ITEM', id: shelfId, work: work.id, ...next })
  }

  const listen = () => {
    unlisten.current?.()
    const end = () => finish()
    // el clic con que el navegador cierra el arrastre (en el ancestro común de donde se apretó y se
    // soltó) es del arrastre: no elige ni deselecciona nada
    const swallow = (event: MouseEvent) => event.stopPropagation()
    const up = () => {
      window.addEventListener('click', swallow, { capture: true, once: true })
      // si no hubo clic (se soltó fuera de la ventana), no queda armado para el próximo
      setTimeout(() => window.removeEventListener('click', swallow, { capture: true }))
      finish()
    }
    const move = (event: PointerEvent) => {
      pointerX.current = event.clientX
    }
    window.addEventListener('pointermove', move, { capture: true, passive: true })
    window.addEventListener('pointerup', up, { capture: true })
    window.addEventListener('pointercancel', end, { capture: true })
    window.addEventListener('blur', end)
    unlisten.current = () => {
      window.removeEventListener('pointermove', move, { capture: true })
      window.removeEventListener('pointerup', up, { capture: true })
      window.removeEventListener('pointercancel', end, { capture: true })
      window.removeEventListener('blur', end)
    }
  }

  // si la manija se desmonta en pleno arrastre, la obra no queda corrida por el `translate`
  useEffect(
    () => () => {
      unlisten.current?.()
      cancelAnimationFrame(frame.current)
      if (!dragging.current) return
      dragging.current = false
      draggingRef.current = false
      releaseTrack(row())
      const el = item()
      if (el) el.style.translate = ''
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps -- solo al desmontar
    [],
  )

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const change = adjustKey(event.key, event.shiftKey, work, geometry)
    if (!change) return
    // la tecla es de la obra, no del estante (el editor mira `defaultPrevented`)
    event.preventDefault()
    event.stopPropagation()
    // contra el borde del área la flecha no cambia nada: no suma un paso vacío
    const same = (Object.keys(change) as (keyof typeof change)[]).every(
      (k) => change[k] === work[k],
    )
    if (same) return
    // pista: si la flecha la lleva fuera de la página visible (o más allá del borde), la fila la sigue
    if (track && change.offsetX !== undefined) pendingReveal.current = true
    dispatch({ type: 'ADJUST_ITEM', id: shelfId, work: work.id, ...change })
  }

  return (
    <motion.div
      className={styles.handle}
      data-adjust-work={work.id}
      data-dragging={active ? '' : undefined}
      tabIndex={0}
      role="group"
      aria-roledescription="obra ajustable"
      aria-label={`«${work.title}»: arrastrá o usá las flechas para correrla dentro del área de las obras; + y − cambian su tamaño (${rowsLabel(workRows(work.scale))} de alto)`}
      style={{ ...box, x, y }}
      drag
      dragMomentum={false}
      dragElastic={0}
      // AC-edit-39: la obra no sale del área mientras se arrastra (px desde donde arranca); en la
      // pista de un estante de serie, de la fila visible (AC-car-11)
      dragConstraints={dragBounds(work, geometry.dragRange ?? range, size)}
      onPointerDown={(event) => {
        // elegir la obra: el foco la marca (borde punteado) y deja las flechas listas
        event.currentTarget.focus({ preventScroll: true })
        pointerX.current = event.clientX
      }}
      dragControls={drag}
      onDragStart={() => {
        dragging.current = true
        draggingRef.current = true
        const r = row()
        scrollStart.current = r?.scrollLeft ?? 0
        listen()
        setActive(true)
        if (track && r) {
          holdTrack(r, r.scrollLeft + r.clientWidth)
          autoState.current = AUTO_SCROLL_IDLE
          frame.current = requestAnimationFrame(autoScroll)
        }
      }}
      onDrag={() => {
        if (!dragging.current) return
        paint()
      }}
      // respaldo: si el `pointerup` ya lo cerró, no hace nada
      onDragEnd={finish}
      onKeyDown={onKeyDown}
    />
  )
}

interface Measured {
  area: HandleBox | null
  works: Record<number, WorkGeometry>
  /** D-17/D-18: estante de serie con fila desplazable: el área a lo ancho es la pista. */
  track: boolean
  /** D-17 (precisada el 2026-12-10): la pista es más larga que la fila visible (carrusel). */
  carousel: boolean
}

/**
 * Mide el estante: el área de las obras (caja del estante hasta la línea de apoyo, que es el borde
 * de abajo de la lista de obras) y, por obra, su caja y su rango. Todo relativo a la caja del
 * estante. `null` si todavía no hay nada dibujado.
 */
function measure(root: HTMLElement, works: ShelfWork[], series: boolean): Measured | null {
  const origin = root.getBoundingClientRect()
  const rel = (r: DOMRect | Box): Box => ({
    left: r.left - origin.left,
    top: r.top - origin.top,
    right: r.right - origin.left,
    bottom: r.bottom - origin.top,
  })
  const list = rowOf(root)
  if (!list) return null
  const rowBox = rel(list.getBoundingClientRect())
  const area = placementArea(rel(origin), rowBox.bottom)
  const drawn: { w: ShelfWork; drawn: Box; rest: Box }[] = []
  for (const w of works) {
    const el = root.querySelector(`[data-shelf-item="${w.id}"]`)
    if (!el) continue
    // D-18: el marco va adentro de la caja (`border-box`): la caja es todo lo que se ve
    const box = rel(el.getBoundingClientRect())
    drawn.push({ w, drawn: box, rest: restBox(box, w) })
  }
  // D-17/D-18 (largo automático, 2026-12-09; carrusel creado por la artista, 2026-12-10): en un
  // estante de serie con la fila desplazable, el área a lo ancho es la pista, entren o no las obras
  const overflowX = getComputedStyle(list).overflowX
  const track = series && list.clientWidth > 0 && (overflowX === 'auto' || overflowX === 'scroll')
  const trackLeft = rowBox.left - list.scrollLeft
  const carousel = track && trackOverflows(list.scrollWidth, list.clientWidth)
  const row = { ...area, left: rowBox.left, right: rowBox.left + list.clientWidth }
  const areas = track ? carouselAreas(row, trackLeft) : { range: area, drag: area }
  const out: Record<number, WorkGeometry> = {}
  for (const d of drawn) {
    const box = toHandle(d.drawn)
    out[d.w.id] = {
      box,
      size: { width: box.width, height: box.height },
      range: offsetRange(d.rest, areas.range),
      ...(track ? { dragRange: offsetRange(d.rest, areas.drag) } : {}),
    }
  }
  return { area: toHandle(area), works: out, track, carousel }
}

/** Huella de lo que cambia la geometría del estante: sus obras (escala y corrimiento) y su grilla. */
const signature = (view: ShelfView, works: ShelfWork[]) =>
  JSON.stringify([view.grid, works.map((w) => [w.id, w.scale, w.offsetX, w.offsetY])])

/** Manijas sobre las obras del estante seleccionado, ubicadas midiendo cada obra dibujada. */
export function ItemAdjuster({
  shelfId,
  view,
  boxRef,
  dispatch,
  canFit = true,
}: {
  shelfId: number
  view: ShelfView
  boxRef: RefObject<HTMLElement | null>
  dispatch: Dispatch
  /** `false` durante una vista previa de escala (lo dibujado no es el presente del historial). */
  canFit?: boolean
}) {
  const works = useMemo(() => shownWorks(view), [view])
  const [measured, setMeasured] = useState<Measured>({
    area: null,
    works: {},
    track: false,
    carousel: false,
  })
  const series = view.kind === 'series'
  const draggingRef = useRef(false)
  // la huella de la última medida con reacomodo: solo se reacomoda después de un cambio (no al
  // elegir el estante: lo guardado no se toca si nadie lo movió)
  const fitted = useRef<string | null>(null)

  useLayoutEffect(() => {
    const root = boxRef.current
    if (!root) return
    const update = () => {
      if (draggingRef.current) return
      const next = measure(root, works, series)
      if (!next) return
      setMeasured((prev) => (JSON.stringify(prev) === JSON.stringify(next) ? prev : next))
      return next
    }
    // AC-car-16: las obras cambiaron (corrimiento, escala): la fila se vuelve a medir con su
    // desborde al día (Chromium no lo recalcula cuando cambia solo un `transform`)
    const list = rowOf(root)
    if (list) refreshTrackOverflow(list)
    const now = update()
    // AC-edit-39: un gesto dejó obras fuera del área → al borde, sin paso nuevo
    const sig = signature(view, works)
    if (canFit && now && fitted.current !== null && fitted.current !== sig) {
      const fixes = works.flatMap((w) => {
        const g = now.works[w.id]
        if (!g || g.size.width === 0 || isWithinRange(w, g.range)) return []
        return [{ work: w.id, ...clampToRange(w, g.range) }]
      })
      if (fixes.length > 0) dispatch({ type: 'FIT_ITEMS', id: shelfId, items: fixes })
    }
    if (canFit) fitted.current = sig
    // las imágenes cambian de tamaño al cargar
    root.addEventListener('load', update, true)
    // D-17: al desplazar el carrusel, las manijas siguen a sus obras
    list?.addEventListener('scroll', update, { passive: true })
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(update)
    observer?.observe(root)
    return () => {
      root.removeEventListener('load', update, true)
      list?.removeEventListener('scroll', update)
      observer?.disconnect()
    }
  }, [boxRef, works, view, series, canFit, dispatch, shelfId])

  return (
    <div
      className={styles.layer}
      data-item-adjuster={shelfId}
      // D-17: en un carrusel, las manijas de las obras fuera de la vista se recortan
      data-carousel={measured.carousel ? '' : undefined}
    >
      {measured.area ? (
        <div
          className={styles.area}
          data-placement-area={shelfId}
          aria-hidden="true"
          style={measured.area}
        />
      ) : null}
      {works.map((w) => (
        <WorkHandle
          key={w.id}
          shelfId={shelfId}
          work={w}
          geometry={measured.works[w.id] ?? EMPTY_GEOMETRY}
          track={measured.track}
          boxRef={boxRef}
          draggingRef={draggingRef}
          dispatch={dispatch}
        />
      ))}
    </div>
  )
}

/**
 * Tamaño propio de una obra (D-18) en el panel: deslizador 0,2–3 (paso 0,05) con vista previa en
 * vivo (`onPreview`) y un paso de historial al soltar; − / +, "Restablecer" (escala 1, offset 0).
 */
export function ItemScaleControl({
  shelfId,
  work,
  dispatch,
  onPreview,
  warnings = [],
}: {
  shelfId: number
  work: ShelfWork
  dispatch: Dispatch
  /** Escala candidata mientras se mueve el deslizador (`null` = sin vista previa). */
  onPreview: (scale: number | null) => void
  /** D-18: avisos de choque de esta obra ("pisa el estante «X»"). */
  warnings?: string[]
}) {
  const [draft, setDraft] = useState<number | null>(null)
  const value = draft ?? work.scale
  const id = `scale-${shelfId}-${work.id}`

  const commit = () => {
    if (draft === null) return
    setDraft(null)
    onPreview(null)
    dispatch({ type: 'ADJUST_ITEM', id: shelfId, work: work.id, scale: clampScale(draft) })
  }

  const step = (direction: 1 | -1) =>
    dispatch({
      type: 'ADJUST_ITEM',
      id: shelfId,
      work: work.id,
      scale: stepScale(work.scale, direction),
    })

  return (
    <div className={styles.control} data-scale-control={work.id}>
      <label className={styles.label} htmlFor={id}>
        Tamaño de «{work.title}»
        <span className={styles.value}>
          {value.toLocaleString('es-AR', { minimumFractionDigits: 2 })} ·{' '}
          {rowsLabel(workRows(value))} de alto
        </span>
      </label>
      <div className={styles.row}>
        <button
          type="button"
          className={controls.button}
          aria-label={`Achicar «${work.title}»`}
          disabled={work.scale <= SCALE_MIN}
          onClick={() => step(-1)}
        >
          −
        </button>
        <input
          id={id}
          type="range"
          min={SCALE_MIN}
          max={SCALE_MAX}
          step={SCALE_STEP}
          value={value}
          className={styles.range}
          onChange={(e) => {
            const next = clampScale(Number(e.target.value))
            setDraft(next)
            onPreview(next)
          }}
          onPointerUp={commit}
          onKeyUp={commit}
          onBlur={commit}
        />
        <button
          type="button"
          className={controls.button}
          aria-label={`Agrandar «${work.title}»`}
          disabled={work.scale >= SCALE_MAX}
          onClick={() => step(1)}
        >
          +
        </button>
        <button
          type="button"
          className={controls.button}
          disabled={work.scale === 1 && work.offsetX === 0 && work.offsetY === 0}
          onClick={() => dispatch({ type: 'RESET_ITEM', id: shelfId, work: work.id })}
        >
          Restablecer
        </button>
      </div>
      <p className={styles.hint}>
        Corrida {work.offsetX} % / {work.offsetY} % de su tamaño, siempre dentro del área de las
        obras. El tamaño no depende del estante.
      </p>
      {warnings.map((w) => (
        <p key={w} className={styles.warning} data-overlap-warning>
          {w}
        </p>
      ))}
    </div>
  )
}
