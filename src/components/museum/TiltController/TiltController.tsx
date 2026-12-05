'use client'

/**
 * Inclinación de las obras hacia el cursor (V-06, "2D con volumen y luz"). Una sola isla para todo
 * el museo: escucha el puntero en el documento y, sobre un elemento `[data-tilt]`, escribe
 * `data-tilt-active` y `--tilt-px/--tilt-py` (-1..1, posición dentro de la imagen). El CSS global
 * (`tokens.css`) hace el giro; así los componentes del servidor solo agregan un atributo y siguen
 * siendo de servidor. No renderiza nada.
 *
 * Solo con puntero fino y sin movimiento reducido (D-05): en táctil o con "reducir movimiento"
 * no hace nada (los tokens `--tilt-max-*` además valen 0 en CSS).
 */

import { useEffect } from 'react'

const FINE_POINTER = '(hover: hover) and (pointer: fine)'
const REDUCED_MOTION = '(prefers-reduced-motion: reduce)'

/** ¿Se permite inclinar ahora? Se consulta en cada movimiento: el sistema puede cambiar en vivo. */
export function tiltAllowed(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false
  return window.matchMedia(FINE_POINTER).matches && !window.matchMedia(REDUCED_MOTION).matches
}

function reset(el: HTMLElement) {
  el.removeAttribute('data-tilt-active')
  el.style.removeProperty('--tilt-px')
  el.style.removeProperty('--tilt-py')
}

export function TiltController() {
  useEffect(() => {
    let current: HTMLElement | null = null

    const release = () => {
      if (current) reset(current)
      current = null
    }

    const onMove = (event: PointerEvent) => {
      const target = event.target instanceof Element ? event.target : null
      const el = target?.closest<HTMLElement>('[data-tilt]') ?? null
      if (!el || !tiltAllowed()) {
        release()
        return
      }
      if (current && current !== el) reset(current)
      current = el
      // la posición se mide sobre la imagen (el link puede ser más alto que la obra)
      const box = (el.querySelector('img') ?? el).getBoundingClientRect()
      if (box.width === 0 || box.height === 0) return
      const px = ((event.clientX - box.left) / box.width) * 2 - 1
      const py = ((event.clientY - box.top) / box.height) * 2 - 1
      const clamp = (n: number) => Math.max(-1, Math.min(1, n))
      el.setAttribute('data-tilt-active', '')
      el.style.setProperty('--tilt-px', clamp(px).toFixed(3))
      el.style.setProperty('--tilt-py', clamp(py).toFixed(3))
    }

    // el puntero salió de la ventana o se canceló: la obra vuelve a su lugar
    const onOut = (event: PointerEvent) => {
      if (!event.relatedTarget) release()
    }

    document.addEventListener('pointermove', onMove)
    document.addEventListener('pointerout', onOut)
    document.addEventListener('pointercancel', release)
    return () => {
      document.removeEventListener('pointermove', onMove)
      document.removeEventListener('pointerout', onOut)
      document.removeEventListener('pointercancel', release)
      release()
    }
  }, [])

  return null
}
