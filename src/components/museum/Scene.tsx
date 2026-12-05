'use client'

/**
 * Isla cliente de la escena (A-30, D-01, D-02'): parallax con el puntero en escritorio y paneo con
 * `overflow-x` nativo en celular. Los objetos llegan ya dibujados por el servidor (`children` de
 * cada capa); acá solo se mueven las capas escribiendo `--mx` / `--sx` y el CSS hace el resto.
 */

import {
  useMotionValue,
  useMotionValueEvent,
  useReducedMotion,
  useScroll,
  useSpring,
} from 'motion/react'
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type PointerEvent,
  type ReactNode,
} from 'react'

import { parseAspect } from './helpers'
import styles from './Scene.module.css'

export interface SceneLayerSlot {
  key: string | number
  /** `depth` de la capa: multiplica el desplazamiento del parallax (D-01). */
  depth: number
  children: ReactNode
}

export interface SceneProps {
  /** `scene.aspect`, p. ej. `'16/9'`. */
  aspect: string
  /** Capas por `depth` ascendente (la de mayor `depth` queda arriba). */
  layers: SceneLayerSlot[]
  /** Detrás de todas las capas (el fondo de la sala principal). */
  backdrop?: ReactNode
  /** Pista "deslizá →" la primera visita, solo en celular (D-02'). Por defecto sí. */
  hint?: boolean
  /** Nombre de la región para lectores de pantalla. */
  label?: string
  className?: string
}

/** `localStorage`: la misma clave en la entrada y en la sala, para pedir la pista una sola vez. */
export const SWIPE_HINT_KEY = 'museo:swipe-hint-seen'
const HINT_AUTOHIDE_MS = 6000

function storageGet(key: string): string | null {
  try {
    return window.localStorage.getItem(key)
  } catch {
    return null
  }
}

function storageSet(key: string, value: string) {
  try {
    window.localStorage.setItem(key, value)
  } catch {
    // modo privado o cuota llena: la pista simplemente vuelve a aparecer
  }
}

const noSubscribe = () => () => {}

/**
 * Primera visita: el servidor siempre dibuja `false` (sin pista en el HTML); en el cliente es `true`
 * si `localStorage` no la recuerda. Se va al primer paneo o a los 6 s, y queda recordada.
 */
function useSwipeHint(enabled: boolean) {
  const first = useSyncExternalStore(
    noSubscribe,
    () => enabled && !storageGet(SWIPE_HINT_KEY),
    () => false,
  )
  const [hidden, setHidden] = useState(false)
  const visible = first && !hidden
  const dismiss = useCallback(() => {
    storageSet(SWIPE_HINT_KEY, '1')
    setHidden(true)
  }, [])
  useEffect(() => {
    if (!visible) return
    const timer = window.setTimeout(dismiss, HINT_AUTOHIDE_MS)
    return () => window.clearTimeout(timer)
  }, [visible, dismiss])
  return { visible, dismiss }
}

export function Scene({ aspect, layers, backdrop, hint = true, label, className }: SceneProps) {
  const ratio = parseAspect(aspect)
  const reduce = useReducedMotion()
  const scrollerRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLDivElement>(null)
  const settled = useRef(false)
  const [scrollable, setScrollable] = useState(false)
  const swipe = useSwipeHint(hint)

  // D-01: puntero → --mx (-1..1), suavizado
  const pointerX = useMotionValue(0)
  const pointerY = useMotionValue(0)
  const smoothX = useSpring(pointerX, { stiffness: 90, damping: 22 })
  const smoothY = useSpring(pointerY, { stiffness: 90, damping: 22 })
  useMotionValueEvent(smoothX, 'change', (v) => {
    if (!reduce) canvasRef.current?.style.setProperty('--mx', String(v))
  })
  useMotionValueEvent(smoothY, 'change', (v) => {
    if (!reduce) canvasRef.current?.style.setProperty('--my', String(v))
  })

  // D-02': paneo nativo → --sx (-0.5..0.5) con useScroll sobre el contenedor
  const { scrollXProgress } = useScroll({ container: scrollerRef, axis: 'x' })
  useMotionValueEvent(scrollXProgress, 'change', (progress) => {
    if (reduce || !scrollable) return
    canvasRef.current?.style.setProperty('--sx', String(progress - 0.5))
  })

  // celular: arranca centrada; el contenedor es enfocable solo si de verdad se desplaza
  useEffect(() => {
    const el = scrollerRef.current
    if (!el) return
    const measure = () => {
      const canScroll = el.scrollWidth > el.clientWidth + 1
      setScrollable(canScroll)
      return canScroll
    }
    if (measure()) el.scrollLeft = (el.scrollWidth - el.clientWidth) / 2
    // el scroll programático de arriba no cuenta como paneo del visitante
    const raf = requestAnimationFrame(() => requestAnimationFrame(() => (settled.current = true)))
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure)
    observer?.observe(el)
    return () => {
      cancelAnimationFrame(raf)
      observer?.disconnect()
    }
  }, [])

  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (reduce || e.pointerType !== 'mouse') return
    const rect = e.currentTarget.getBoundingClientRect()
    if (rect.width === 0 || rect.height === 0) return
    pointerX.set(((e.clientX - rect.left) / rect.width) * 2 - 1)
    pointerY.set(((e.clientY - rect.top) / rect.height) * 2 - 1)
  }
  const onPointerLeave = () => {
    pointerX.set(0)
    pointerY.set(0)
  }
  const onScroll = () => {
    if (settled.current && swipe.visible) swipe.dismiss()
  }

  return (
    <div
      ref={scrollerRef}
      className={`${styles.viewport} ${className ?? ''}`.trim()}
      onScroll={onScroll}
      tabIndex={scrollable ? 0 : undefined}
      role={scrollable ? 'group' : undefined}
      aria-label={scrollable ? (label ?? 'Escena del museo') : undefined}
      data-scene
    >
      <div
        ref={canvasRef}
        className={styles.canvas}
        style={{ '--ratio': ratio } as CSSProperties}
        onPointerMove={onPointerMove}
        onPointerLeave={onPointerLeave}
        data-reduced={reduce || undefined}
      >
        {backdrop ? <div className={styles.backdrop}>{backdrop}</div> : null}
        {layers.map((layer) => (
          <div
            key={layer.key}
            className={styles.layer}
            data-depth={layer.depth}
            style={{ '--depth': layer.depth } as CSSProperties}
          >
            {layer.children}
          </div>
        ))}
        {/* Fase 5: capa reservada para el bichito. Vacía y fuera del árbol de accesibilidad. */}
        <div className={styles.mascot} data-layer="mascot" aria-hidden="true" />
      </div>
      {swipe.visible ? (
        <p className={`ctx-plaque ${styles.hint}`} role="status" data-swipe-hint>
          deslizá →
        </p>
      ) : null}
    </div>
  )
}
