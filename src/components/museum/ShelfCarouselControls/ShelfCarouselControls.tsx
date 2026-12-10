'use client'

/**
 * Flechas del carrusel de un estante de serie (D-17, `shelf-carousel.md`). Es una mejora: sin JS la
 * fila de obras se recorre igual (desplazamiento nativo). Chico a propósito (lo baja el visitante):
 * no importa nada del editor ni de Motion.
 *
 * Mira la fila (`targetId`) con un `ResizeObserver` y, por el modo edición, los cambios de `style`
 * de sus obras (una obra corrida más allá del borde alarga la pista sin cambiar el tamaño de nada,
 * AC-car-16): solo si `scrollWidth > clientWidth` dibuja las
 * flechas y deja los atributos de región; si las obras entran, los saca (sin JS van siempre, porque
 * el servidor no sabe si desborda). Cada flecha avanza una página visible (`clientWidth`); con
 * movimiento reducido (D-05) salta en vez de animar. La rueda del mouse no se toca.
 */

import { useCallback, useEffect, useRef, useState } from 'react'

import { refreshTrackOverflow } from '../lib/track-overflow'
import styles from './ShelfCarouselControls.module.css'

export interface ShelfCarouselControlsProps {
  /** `id` de la fila desplazable (el `<ul>` de las obras). */
  targetId: string
  /** Nombre accesible del carrusel, para volver a ponerlo si la fila pasa a desbordar. */
  label: string
}

interface CarouselState {
  overflow: boolean
  atStart: boolean
  atEnd: boolean
}

/** Holgura de redondeo del navegador (px) al comparar posiciones de scroll. */
const EPSILON = 1

const REGION_ATTRS = ['aria-roledescription', 'aria-label', 'tabindex'] as const

export function ShelfCarouselControls({ targetId, label }: ShelfCarouselControlsProps) {
  const [state, setState] = useState<CarouselState>({ overflow: false, atStart: true, atEnd: true })
  const prevRef = useRef<HTMLButtonElement>(null)
  const nextRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    const row = document.getElementById(targetId)
    if (!row) return
    const update = () => {
      const overflow = row.scrollWidth > row.clientWidth + EPSILON
      if (overflow) {
        row.setAttribute('aria-roledescription', 'carrusel')
        row.setAttribute('aria-label', label)
        row.setAttribute('tabindex', '0')
        // la barra clásica le resta alto a la fila: se compensa para que las obras sigan en la línea
        // (solo si cambia: escribir el `style` de la fila despierta al `MutationObserver`)
        const bar = `${row.offsetHeight - row.clientHeight}px`
        if (row.style.getPropertyValue('--row-scrollbar') !== bar) {
          row.style.setProperty('--row-scrollbar', bar)
        }
      } else {
        for (const attr of REGION_ATTRS) row.removeAttribute(attr)
        if (row.style.getPropertyValue('--row-scrollbar'))
          row.style.removeProperty('--row-scrollbar')
      }
      const next: CarouselState = {
        overflow,
        atStart: row.scrollLeft <= EPSILON,
        atEnd: row.scrollLeft + row.clientWidth >= row.scrollWidth - EPSILON,
      }
      setState((prev) =>
        prev.overflow === next.overflow &&
        prev.atStart === next.atStart &&
        prev.atEnd === next.atEnd
          ? prev
          : next,
      )
    }
    update()
    row.addEventListener('scroll', update, { passive: true })
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(update)
    observer?.observe(row)
    for (const child of Array.from(row.children)) observer?.observe(child)
    // AC-car-16: en el editor, correr una obra (su `style`) puede crear o sacar el carrusel. Antes
    // de medir se fuerza un layout de la fila: Chromium no recalcula el desborde por un `transform`
    const mutations =
      typeof MutationObserver === 'undefined'
        ? null
        : new MutationObserver(() => {
            refreshTrackOverflow(row)
            update()
          })
    mutations?.observe(row, { subtree: true, attributes: true, attributeFilter: ['style'] })
    return () => {
      row.removeEventListener('scroll', update)
      observer?.disconnect()
      mutations?.disconnect()
    }
  }, [targetId, label])

  // Si la flecha con foco se deshabilita (llegó al extremo), el foco pasa a la otra: no se pierde.
  useEffect(() => {
    const active = document.activeElement
    if (active === prevRef.current && state.atStart) nextRef.current?.focus()
    else if (active === nextRef.current && state.atEnd) prevRef.current?.focus()
  }, [state.atStart, state.atEnd])

  const page = useCallback(
    (direction: 1 | -1) => {
      const row = document.getElementById(targetId)
      if (!row) return
      // D-05: con movimiento reducido, salto en vez de animación
      const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
      row.scrollBy({ left: direction * row.clientWidth, behavior: reduced ? 'auto' : 'smooth' })
    },
    [targetId],
  )

  if (!state.overflow) return null
  return (
    <>
      <button
        ref={prevRef}
        type="button"
        className={styles.button}
        data-carousel-control="prev"
        aria-label="Obras anteriores"
        aria-controls={targetId}
        disabled={state.atStart}
        onClick={() => page(-1)}
      >
        <span aria-hidden="true">‹</span>
      </button>
      <button
        ref={nextRef}
        type="button"
        className={styles.button}
        data-carousel-control="next"
        aria-label="Obras siguientes"
        aria-controls={targetId}
        disabled={state.atEnd}
        onClick={() => page(1)}
      >
        <span aria-hidden="true">›</span>
      </button>
    </>
  )
}
