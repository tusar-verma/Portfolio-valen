'use client'

/**
 * Avisos que solo se saben midiendo lo dibujado (spec `edit-mode.md`; D-16, D-17, D-18). No
 * bloquean nada: son información para la artista.
 * - **Choques de obras (D-18):** una obra (`[data-shelf-item]`) que pisa otro estante
 *   (`[data-shelf-id]`) o una cartela (`[data-text-for]`), con `findOverlaps` (pura).
 * - **Cartela que no entra (D-16):** el contenido de `[data-text-for]` mide más que su caja.
 * - **Fila más larga que el estante (D-17/D-18):** la fila (`ul`) del estante desborda, porque las
 *   obras no entran o porque la artista corrió una más allá del borde (carrusel creado por ella,
 *   2026-12-10); con el carrusel de P3.T7 eso es "se recorre con las flechas". En un carrusel,
 *   una obra fuera de la página visible está en la pista (no se ve): solo cuenta lo que se ve de
 *   ella, recortado a lo ancho de la fila (si no, "pisaba" el estante de al lado sin verse; largo
 *   automático, 2026-12-09).
 * Se vuelve a medir con cada cambio de la sala, al cambiar su tamaño y cuando carga una imagen.
 */

import { useLayoutEffect, useState, type RefObject } from 'react'

import { trackOverflows } from '@/domain/work-placement'
import { findOverlaps, type Box } from '@/domain/work-size'

export interface WorkOverlap {
  work: number
  /** Estante pisado (`kind: 'shelf'`) o estante dueño de la cartela pisada (`kind: 'text'`). */
  kind: 'shelf' | 'text'
  target: number
}

export interface RoomWarnings {
  /** Por estante: las obras que pisan algo. */
  overlaps: Record<number, WorkOverlap[]>
  /** Estantes cuya cartela no entra en su caja. */
  textOverflow: number[]
  /** Estantes cuya fila de obras es más larga que el estante (carrusel). */
  overflowing: number[]
}

export const NO_WARNINGS: RoomWarnings = { overlaps: {}, textOverflow: [], overflowing: [] }

const toBox = (r: DOMRect): Box => ({ left: r.left, top: r.top, right: r.right, bottom: r.bottom })

/**
 * D-16: la cartela no entra en su caja. Con el recorte por renglones ("…", `line-clamp`) la cartela
 * ya mide lo que entra, así que se le saca el recorte un instante (sincrónico, sin pintar) para medir
 * su alto natural y se compara con el lugar de la caja (sin su relleno).
 */
export function textOverflows(cell: HTMLElement): boolean {
  const inner = cell.firstElementChild as HTMLElement | null
  if (!inner) return false
  const saved = inner.getAttribute('style')
  inner.style.setProperty('display', 'block')
  inner.style.setProperty('-webkit-line-clamp', 'none')
  inner.style.setProperty('line-clamp', 'none')
  inner.style.setProperty('max-height', 'none')
  const natural = inner.scrollHeight
  if (saved === null) inner.removeAttribute('style')
  else inner.setAttribute('style', saved)
  const cs = getComputedStyle(cell)
  const available =
    cell.clientHeight - (parseFloat(cs.paddingTop) || 0) - (parseFloat(cs.paddingBottom) || 0)
  return natural > available + 1
}

/** Mide la sala dentro de `rootRef`. Puro sobre el DOM: lo exportado se prueba con jsdom. */
export function measureRoom(root: HTMLElement): RoomWarnings {
  const shelves = [...root.querySelectorAll<HTMLElement>('[data-shelf-id]')]
  const texts = [...root.querySelectorAll<HTMLElement>('[data-text-for]')]
  const shelfBoxes = shelves.map((el) => ({
    ...toBox(el.getBoundingClientRect()),
    kind: 'shelf' as const,
    target: Number(el.dataset.shelfId),
  }))
  const textBoxes = texts.map((el) => ({
    ...toBox(el.getBoundingClientRect()),
    kind: 'text' as const,
    target: Number(el.dataset.textFor),
  }))
  const overlaps: RoomWarnings['overlaps'] = {}
  const overflowing: number[] = []
  for (const el of shelves) {
    const id = Number(el.dataset.shelfId)
    const others = [...shelfBoxes.filter((b) => b.target !== id), ...textBoxes]
    const row = el.querySelector<HTMLElement>('[data-shelf-source] > ul')
    const scrolls = !!row && trackOverflows(row.scrollWidth, row.clientWidth)
    const clip = scrolls
      ? {
          left: row.getBoundingClientRect().left,
          right: row.getBoundingClientRect().left + row.clientWidth,
        }
      : null
    for (const item of el.querySelectorAll<HTMLElement>('[data-shelf-item]')) {
      const box = toBox(item.getBoundingClientRect())
      if (clip) {
        // carrusel: solo lo que se ve de la obra (a lo ancho de la fila)
        box.left = Math.max(box.left, clip.left)
        box.right = Math.min(box.right, clip.right)
        if (box.right <= box.left) continue
      }
      const hits = findOverlaps(box, others)
      if (hits.length === 0) continue
      const work = Number(item.dataset.shelfItem)
      overlaps[id] = [
        ...(overlaps[id] ?? []),
        ...hits.map((h) => ({ work, kind: h.kind, target: h.target })),
      ]
    }
    if (scrolls) overflowing.push(id)
  }
  const textOverflow = texts.flatMap((el) =>
    textOverflows(el) ? [Number(el.dataset.textFor)] : [],
  )
  return { overlaps, textOverflow, overflowing }
}

/** Los avisos de la sala, medidos después de dibujar (`deps`: lo que cambia el dibujo). */
export function useRoomWarnings(
  rootRef: RefObject<HTMLElement | null>,
  enabled: boolean,
  deps: unknown,
): RoomWarnings {
  const [warnings, setWarnings] = useState<RoomWarnings>(NO_WARNINGS)

  useLayoutEffect(() => {
    const root = rootRef.current
    if (!root || !enabled) return
    let frame = 0
    const measure = () => {
      const next = measureRoom(root)
      setWarnings((prev) => (JSON.stringify(prev) === JSON.stringify(next) ? prev : next))
    }
    const later = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(measure)
    }
    measure()
    root.addEventListener('load', later, true)
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(later)
    observer?.observe(root)
    return () => {
      cancelAnimationFrame(frame)
      root.removeEventListener('load', later, true)
      observer?.disconnect()
    }
  }, [rootRef, enabled, deps])

  return enabled ? warnings : NO_WARNINGS
}
