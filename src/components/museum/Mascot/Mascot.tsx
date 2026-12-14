'use client'

/**
 * El bichito en una escena 2D (entrada y salas; spec `mascot.md`, D-07..D-11). Conecta el
 * planificador puro (`domain/mascot.ts`) con:
 * - el reloj: un `setTimeout` hasta el próximo cambio, nunca un bucle por cuadro; se pausa con la
 *   pestaña oculta;
 * - qué escondites se ven: `IntersectionObserver` sobre un marcador de 1 px en cada uno;
 * - el dibujo, el globo y el sonido.
 *
 * Es decoración: `aria-hidden` y sin foco (AC-mas-14). El único control es el botón de silencio.
 */

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
} from 'react'

import {
  initialMascotState,
  nextMascotState,
  type MascotEvent,
  type MascotState,
} from '@/domain/mascot'
import type { MascotData, MascotSpotView } from '@/server/queries/mascot'

import styles from './Mascot.module.css'

/** D-11: se recuerda en todo el sitio. */
export const MUTE_KEY = 'museo:bichito-silencio'
/** Cuánto se ve el dibujo de `flee` antes de desaparecer. */
const FLEE_MS = 700

export interface MascotProps {
  mascot: MascotData
  spots: MascotSpotView[]
  /** Para las pruebas: azar y reloj fijos. */
  rng?: () => number
  now?: () => number
  /**
   * Museo 3D: qué escondites se ven ahora (los calcula el visor) y dónde caen en pantalla, en px.
   * Sin esto (escenas 2D), se mide con `IntersectionObserver` y la posición va en % de la escena.
   */
  visible?: readonly string[]
  positions?: Readonly<Record<string, { x: number; y: number; size: number }>>
}

// ── silencio (localStorage) y movimiento reducido, como fuentes externas
const muteListeners = new Set<() => void>()
function readMuted(): boolean {
  try {
    return window.localStorage.getItem(MUTE_KEY) === '1'
  } catch {
    return false
  }
}
function writeMuted(v: boolean) {
  try {
    if (v) window.localStorage.setItem(MUTE_KEY, '1')
    else window.localStorage.removeItem(MUTE_KEY)
  } catch {
    // modo privado: dura lo que dura la página
  }
  muteListeners.forEach((l) => l())
}
function subscribeMuted(l: () => void) {
  muteListeners.add(l)
  return () => muteListeners.delete(l)
}

const REDUCED = '(prefers-reduced-motion: reduce)'
function subscribeReduced(l: () => void) {
  if (typeof window.matchMedia !== 'function') return () => {}
  const q = window.matchMedia(REDUCED)
  q.addEventListener('change', l)
  return () => q.removeEventListener('change', l)
}
const readReduced = () =>
  typeof window.matchMedia === 'function' && window.matchMedia(REDUCED).matches

export function Mascot({
  mascot,
  spots,
  rng = Math.random,
  now = Date.now,
  visible: external,
  positions,
}: MascotProps) {
  const { config, images, sounds, size } = mascot
  const [state, setState] = useState<MascotState | null>(null)
  /** Huyendo: el dibujo de `flee` se ve un momento. */
  const [fleeing, setFleeing] = useState<MascotSpotView | null>(null)
  const muted = useSyncExternalStore(subscribeMuted, readMuted, () => false)
  const reduced = useSyncExternalStore(subscribeReduced, readReduced, () => false)

  const visibleRef = useRef(new Set<string>())
  const markers = useRef(new Map<string, HTMLSpanElement>())
  const interacted = useRef(false)
  const stateRef = useRef<MascotState | null>(null)

  const playSound = useCallback(() => {
    // D-11: nunca antes de la primera interacción, nunca en silencio
    if (!interacted.current || readMuted() || sounds.length === 0) return
    try {
      const url = sounds[Math.floor(rng() * sounds.length) % sounds.length]
      void new Audio(url).play().catch(() => {})
    } catch {
      // sin Audio (jsdom) o bloqueado por el navegador
    }
  }, [rng, sounds])

  const dispatch = useCallback(
    (event: MascotEvent) => {
      const prev = stateRef.current
      if (!prev) return
      const next = nextMascotState(prev, event, config, rng)
      if (next === prev) return
      stateRef.current = next
      setState(next)
      if (next.kind === 'showing' && prev.kind !== 'showing') playSound()
    },
    [config, rng, playSound],
  )

  // arranque
  useEffect(() => {
    const s = initialMascotState(now(), config, rng)
    stateRef.current = s
    // primer estado del reloj: viene de afuera (azar y hora), no de React
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setState(s)
  }, [config, now, rng])

  // primera interacción (D-11)
  useEffect(() => {
    const mark = () => {
      interacted.current = true
    }
    const opts = { once: true, capture: true } as const
    window.addEventListener('pointerdown', mark, opts)
    window.addEventListener('keydown', mark, opts)
    return () => {
      window.removeEventListener('pointerdown', mark, opts)
      window.removeEventListener('keydown', mark, opts)
    }
  }, [])

  // qué escondites se ven (D-08); sin IntersectionObserver (jsdom), todos
  useEffect(() => {
    const visible = visibleRef.current
    if (external) {
      // 3D: lo que deja de verse mientras está asomado lo esconde antes de tiempo (AC-mas-08)
      const next = new Set(external)
      for (const id of [...visible]) {
        if (next.has(id)) continue
        visible.delete(id)
        dispatch({ type: 'spotHidden', now: now(), spot: id })
      }
      next.forEach((id) => visible.add(id))
      return
    }
    if (typeof IntersectionObserver === 'undefined') {
      spots.forEach((s) => visible.add(s.id))
      return
    }
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) {
        const id = (e.target as HTMLElement).dataset.spot!
        if (e.isIntersecting) visible.add(id)
        else {
          visible.delete(id)
          dispatch({ type: 'spotHidden', now: now(), spot: id })
        }
      }
    })
    markers.current.forEach((el) => io.observe(el))
    return () => io.disconnect()
  }, [spots, dispatch, now, external])

  // el reloj: un temporizador hasta el próximo cambio; pausado con la pestaña oculta
  useEffect(() => {
    if (!state) return
    let timer: number | undefined
    const tick = () =>
      dispatch({
        type: 'tick',
        now: now(),
        visibleSpots: spots.map((s) => s.id).filter((id) => visibleRef.current.has(id)),
      })
    const arm = () => {
      window.clearTimeout(timer)
      if (document.hidden) return
      timer = window.setTimeout(tick, Math.max(0, state.until - now()))
    }
    arm()
    document.addEventListener('visibilitychange', arm)
    return () => {
      window.clearTimeout(timer)
      document.removeEventListener('visibilitychange', arm)
    }
  }, [state, dispatch, now, spots])

  // el dibujo de huida se va solo
  useEffect(() => {
    if (!fleeing) return
    const t = window.setTimeout(() => setFleeing(null), reduced ? 150 : FLEE_MS)
    return () => window.clearTimeout(t)
  }, [fleeing, reduced])

  const showing = state?.kind === 'showing' ? state : null
  const spot = showing ? spots.find((s) => s.id === showing.spot) : (fleeing ?? null)
  const img = fleeing && !showing ? images.flee : images.peek
  const src = img ? (reduced && img.poster ? img.poster : img.url) : null

  const onClick = () => {
    if (!showing || !spot) return
    if (images.flee) setFleeing(spot)
    dispatch({ type: 'click', now: now() })
  }

  return (
    <>
      <div className={styles.layer} aria-hidden="true" data-mascot>
        {(external ? [] : spots).map((s) => (
          <span
            key={s.id}
            ref={(el) => {
              if (el) markers.current.set(s.id, el)
              else markers.current.delete(s.id)
            }}
            className={styles.marker}
            style={{ left: `${s.x}%`, top: `${s.y}%` }}
            data-spot={s.id}
          />
        ))}
        {spot && src ? (
          <div
            key={`${spot.id}-${showing ? 'peek' : 'flee'}`}
            className={styles.box}
            data-side={spot.side}
            data-reduced={reduced ? 'true' : undefined}
            data-state={showing ? 'peek' : 'flee'}
            style={
              {
                ...(positions?.[spot.id]
                  ? {
                      '--x': `${positions[spot.id].x}px`,
                      '--y': `${positions[spot.id].y}px`,
                      '--size': `${positions[spot.id].size}px`,
                    }
                  : { '--x': `${spot.x}%`, '--y': `${spot.y}%`, '--size': `${size}%` }),
              } as CSSProperties
            }
            data-mascot-shown={spot.id}
          >
            {/* eslint-disable-next-line @next/next/no-img-element -- dibujo animado tal cual */}
            <img src={src} alt="" className={styles.art} onClick={onClick} draggable={false} />
            {showing ? (
              <p className={`ctx-plaque ${styles.bubble}`} data-mascot-phrase>
                {config.phrases[showing.phrase] ?? config.phrases[0]}
              </p>
            ) : null}
          </div>
        ) : null}
      </div>
      {sounds.length > 0 ? (
        <button
          type="button"
          className={styles.mute}
          aria-pressed={muted}
          onClick={() => writeMuted(!muted)}
          data-mascot-mute
        >
          {muted ? 'Activar sonido del bichito' : 'Silenciar al bichito'}
        </button>
      ) : null}
    </>
  )
}
