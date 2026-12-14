'use client'

/**
 * Herramienta "Escondites" de la sala (spec `mascot.md`, "Editor de escondites"; F-14, P5.T7).
 * Una capa sobre la escena (en % de la sala, el mismo marco que el bichito público):
 * - clic en un lugar vacío agrega un escondite; se arrastra para moverlo;
 * - cada escondite es un botón: flechas lo mueven 1 % (Shift: 5 %), Supr lo borra;
 * - el panel del escondite elegido cambia el lado desde el que se asoma.
 * Se guarda con `saveAreaLayout` (los escondites viajan con el layout).
 */

import { useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'

import { useEditMode, type AreaSpot } from '../EditModeProvider'
import controls from '../lib/controls.module.css'
import styles from './SpotsLayer.module.css'

const ARROWS: Record<string, [number, number]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
}
const SIDE_LABEL: Record<AreaSpot['side'], string> = {
  left: 'la izquierda',
  right: 'la derecha',
  bottom: 'abajo',
}
const ARROW_OF: Record<AreaSpot['side'], string> = { left: '◀', right: '▶', bottom: '▼' }

export function SpotsLayer() {
  const { spots } = useEditMode()
  const ref = useRef<HTMLDivElement>(null)
  const [drag, setDrag] = useState<{ i: number; x: number; y: number } | null>(null)

  const pct = (clientX: number, clientY: number) => {
    const r = ref.current?.getBoundingClientRect()
    if (!r || r.width === 0 || r.height === 0) return { x: 50, y: 50 }
    return { x: ((clientX - r.left) / r.width) * 100, y: ((clientY - r.top) / r.height) * 100 }
  }

  const onKey = (i: number, e: KeyboardEvent<HTMLButtonElement>) => {
    const m = spots.list[i]
    if (!m) return
    const arrow = ARROWS[e.key]
    if (arrow) {
      e.preventDefault()
      e.stopPropagation()
      const step = e.shiftKey ? 5 : 1
      spots.move(i, m.x + arrow[0] * step, m.y + arrow[1] * step)
    } else if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault()
      e.stopPropagation()
      spots.remove(i)
      ref.current?.focus()
    } else if (e.key === 'Escape') {
      spots.select(null)
    }
  }

  const selected = spots.selected === null ? null : spots.list[spots.selected]

  return (
    <div
      ref={ref}
      className={styles.layer}
      data-spots-layer
      tabIndex={-1}
      aria-label="Escondites del bichito: clic en un lugar vacío para agregar uno"
      role="group"
      onPointerDown={(e: PointerEvent<HTMLDivElement>) => {
        if (e.target !== e.currentTarget) return
        const p = pct(e.clientX, e.clientY)
        spots.add(p.x, p.y)
      }}
      onPointerMove={(e) => {
        if (!drag) return
        const p = pct(e.clientX, e.clientY)
        setDrag({ ...drag, x: p.x, y: p.y })
      }}
      onPointerUp={() => {
        if (drag) spots.move(drag.i, drag.x, drag.y)
        setDrag(null)
      }}
    >
      {spots.list.map((m, i) => {
        const at = drag?.i === i ? drag : m
        return (
          <button
            key={i}
            type="button"
            className={styles.spot}
            style={{ left: `${at.x}%`, top: `${at.y}%` }}
            aria-pressed={spots.selected === i}
            aria-label={`Escondite ${i + 1}: se asoma desde ${SIDE_LABEL[m.side]}, en ${Math.round(m.x)} %, ${Math.round(m.y)} %`}
            data-area-spot={i}
            onClick={() => spots.select(i)}
            onKeyDown={(e) => onKey(i, e)}
            onPointerDown={(e) => {
              e.stopPropagation()
              try {
                ;(e.currentTarget.parentElement as HTMLElement).setPointerCapture?.(e.pointerId)
              } catch {
                // jsdom
              }
              spots.select(i)
              setDrag({ i, x: m.x, y: m.y })
            }}
          >
            {ARROW_OF[m.side]}
          </button>
        )
      })}
      {selected ? (
        <div className={`ctx-plaque ${styles.panel}`} data-spot-panel>
          <label>
            Se asoma desde{' '}
            <select
              value={selected.side}
              onChange={(e) => spots.setSide(spots.selected!, e.target.value as AreaSpot['side'])}
            >
              <option value="left">la izquierda</option>
              <option value="right">la derecha</option>
              <option value="bottom">abajo</option>
            </select>
          </label>
          <button
            type="button"
            className={controls.button}
            onClick={() => spots.remove(spots.selected!)}
          >
            Borrar
          </button>
        </div>
      ) : null}
    </div>
  )
}
