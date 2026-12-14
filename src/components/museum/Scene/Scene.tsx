'use client'

/**
 * Isla cliente de la escena (A-30, D-02', ADR 0005): las capas están FIJAS (sin parallax ni
 * movimiento con el puntero). En celular paneo con `overflow-x` nativo y la pista "deslizá →".
 * Los objetos llegan ya dibujados por el servidor (`children` de cada capa).
 */

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type ReactNode,
} from 'react'

import { parseAspect } from '../lib/helpers'
import styles from './Scene.module.css'

export interface SceneLayerSlot {
  key: string | number
  /** `depth` de la capa: solo ordena el apilado (ADR 0005); ya no hay parallax. */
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
  /** El bichito (mascot.md): va en la capa de arriba, fuera del árbol de accesibilidad. */
  mascot?: ReactNode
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

export function Scene({
  aspect,
  layers,
  backdrop,
  hint = true,
  label,
  className,
  mascot,
}: SceneProps) {
  const ratio = parseAspect(aspect)
  const scrollerRef = useRef<HTMLDivElement>(null)
  const settled = useRef(false)
  const [scrollable, setScrollable] = useState(false)
  const swipe = useSwipeHint(hint)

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
      <div className={styles.canvas} style={{ '--ratio': ratio } as CSSProperties}>
        {backdrop ? <div className={styles.backdrop}>{backdrop}</div> : null}
        {layers.map((layer) => (
          <div key={layer.key} className={styles.layer} data-depth={layer.depth}>
            {layer.children}
          </div>
        ))}
        {/* La capa del bichito (mascot.md), fuera del árbol de accesibilidad. */}
        <div className={styles.mascot} data-layer="mascot" aria-hidden="true">
          {mascot}
        </div>
      </div>
      {swipe.visible ? (
        <p className={`ctx-plaque ${styles.hint}`} role="status" data-swipe-hint>
          deslizá →
        </p>
      ) : null}
    </div>
  )
}
