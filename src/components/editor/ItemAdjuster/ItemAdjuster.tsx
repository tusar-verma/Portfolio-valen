'use client'

/**
 * Ajuste de cada obra del estante seleccionado (spec `edit-mode.md`, "ItemAdjuster"; A-11, D-18).
 *
 * - `ItemAdjuster`: una manija encima de cada obra visible (el dibujo del estante es `inert`, así
 *   que la manija vive afuera, ubicada midiendo `[data-shelf-item]`). Se arrastra con Motion
 *   (`drag`, sin inercia ni elasticidad): mientras dura, la obra sigue al puntero con la propiedad
 *   CSS `translate` (aparte del `transform` que pone React); al soltar, el corrimiento pasa a % de la
 *   caja de la obra (`offsetFromDrag`, [-100, 100] en pasos de 0,5) y entra UN paso al historial.
 *   Con la manija enfocada: flechas = 1 % (Shift = 10 %), `+` / `-` = ±0,05 de escala.
 * - `ItemScaleControl` (en el panel): el tamaño propio de la obra (D-18), de 0,2 a 3 en pasos de
 *   0,05, con vista previa en vivo y el paso de historial al soltar; − / + y "Restablecer".
 *
 * Las manijas están en el `cancel` del arrastre de react-grid-layout (`[data-adjust-work]`).
 */

import { motion, useMotionValue } from 'motion/react'
import {
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type RefObject,
} from 'react'

import {
  OFFSET_LIMIT,
  SCALE_MAX,
  SCALE_MIN,
  SCALE_STEP,
  clampOffset,
  clampScale,
  offsetFromDrag,
  stepScale,
  workRows,
} from '@/domain/work-size'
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

/** Paso de teclado de una manija: corrimiento (flechas) o escala (+ / -). `null` si no es suyo. */
export function adjustKey(
  key: string,
  shift: boolean,
  work: Pick<ShelfWork, 'scale' | 'offsetX' | 'offsetY'>,
): { scale?: number; offsetX?: number; offsetY?: number } | null {
  const step = shift ? 10 : 1
  switch (key) {
    case 'ArrowLeft':
      return { offsetX: clampOffset(work.offsetX - step) }
    case 'ArrowRight':
      return { offsetX: clampOffset(work.offsetX + step) }
    case 'ArrowUp':
      return { offsetY: clampOffset(work.offsetY - step) }
    case 'ArrowDown':
      return { offsetY: clampOffset(work.offsetY + step) }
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

function WorkHandle({
  shelfId,
  work,
  box,
  boxRef,
  dispatch,
}: {
  shelfId: number
  work: ShelfWork
  box: HandleBox
  boxRef: RefObject<HTMLElement | null>
  dispatch: Dispatch
}) {
  const x = useMotionValue(0)
  const y = useMotionValue(0)
  const dragging = useRef(false)
  const item = () => boxRef.current?.querySelector<HTMLElement>(`[data-shelf-item="${work.id}"]`)

  /**
   * Fin del arrastre: el corrimiento sale de los valores de Motion (lo que se movió la manija). Lo
   * llaman `onDragEnd` y, de respaldo, el `pointerup` de la manija: si se suelta en el mismo cuadro
   * del último movimiento, Motion a veces no avisa el fin y la obra quedaba corrida a medias.
   */
  const finish = () => {
    if (!dragging.current) return
    dragging.current = false
    const dx = x.get()
    const dy = y.get()
    const el = item()
    const w = el?.offsetWidth ?? 0
    const h = el?.offsetHeight ?? 0
    if (el) el.style.translate = ''
    x.set(0)
    y.set(0)
    if (dx === 0 && dy === 0) return
    dispatch({
      type: 'ADJUST_ITEM',
      id: shelfId,
      work: work.id,
      offsetX: offsetFromDrag(work.offsetX, dx, w),
      offsetY: offsetFromDrag(work.offsetY, dy, h),
    })
  }

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const change = adjustKey(event.key, event.shiftKey, work)
    if (!change) return
    // la tecla es de la obra, no del estante (el editor mira `defaultPrevented`)
    event.preventDefault()
    event.stopPropagation()
    dispatch({ type: 'ADJUST_ITEM', id: shelfId, work: work.id, ...change })
  }

  return (
    <motion.div
      className={styles.handle}
      data-adjust-work={work.id}
      tabIndex={0}
      role="group"
      aria-roledescription="obra ajustable"
      aria-label={`«${work.title}»: arrastrá o usá las flechas para correrla; + y − cambian su tamaño (${rowsLabel(workRows(work.scale))} de alto)`}
      style={{ ...box, x, y }}
      drag
      dragMomentum={false}
      dragElastic={0}
      onDragStart={() => {
        dragging.current = true
      }}
      onDrag={() => {
        const el = item()
        if (el) el.style.translate = `${x.get()}px ${y.get()}px`
      }}
      onDragEnd={finish}
      // respaldo: después del `pointerup` de Motion (si ya terminó, no hace nada)
      onPointerUp={() => requestAnimationFrame(finish)}
      onKeyDown={onKeyDown}
    />
  )
}

/** Manijas sobre las obras del estante seleccionado, ubicadas midiendo cada obra dibujada. */
export function ItemAdjuster({
  shelfId,
  view,
  boxRef,
  dispatch,
}: {
  shelfId: number
  view: ShelfView
  boxRef: RefObject<HTMLElement | null>
  dispatch: Dispatch
}) {
  const works = useMemo(() => shownWorks(view), [view])
  const [boxes, setBoxes] = useState<Record<number, HandleBox>>({})

  useLayoutEffect(() => {
    const root = boxRef.current
    if (!root) return
    const measure = () => {
      const origin = root.getBoundingClientRect()
      const next: Record<number, HandleBox> = {}
      for (const w of works) {
        const el = root.querySelector(`[data-shelf-item="${w.id}"]`)
        if (!el) continue
        const r = el.getBoundingClientRect()
        next[w.id] = {
          left: r.left - origin.left,
          top: r.top - origin.top,
          width: r.width,
          height: r.height,
        }
      }
      setBoxes((prev) => (JSON.stringify(prev) === JSON.stringify(next) ? prev : next))
    }
    measure()
    // las imágenes cambian de tamaño al cargar
    root.addEventListener('load', measure, true)
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure)
    observer?.observe(root)
    return () => {
      root.removeEventListener('load', measure, true)
      observer?.disconnect()
    }
  }, [boxRef, works])

  return (
    <div className={styles.layer} data-item-adjuster={shelfId}>
      {works.map((w) => (
        <WorkHandle
          key={w.id}
          shelfId={shelfId}
          work={w}
          box={boxes[w.id] ?? { left: 0, top: 0, width: 0, height: 0 }}
          boxRef={boxRef}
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
        Corrida {work.offsetX} % / {work.offsetY} % (máx. ±{OFFSET_LIMIT} %). El tamaño no depende
        del estante.
      </p>
      {warnings.map((w) => (
        <p key={w} className={styles.warning} data-overlap-warning>
          {w}
        </p>
      ))}
    </div>
  )
}
