'use client'

/**
 * Lienzo del editor de la entrada (spec `entrance-editor.md`, "Pantalla" y "Gestos"). Dibuja la
 * escena con los mismos dibujos que el visitante (`AnimatedObject`, base en `y`, ADR 0004) y, encima,
 * contornos y la manija de tamaño.
 *
 * - El puntero lo maneja el lienzo: busca qué objeto quedó debajo por geometría (el de más
 *   adelante; con Alt, el siguiente de atrás), lo selecciona y lo arrastra. Despacha al soltar.
 * - Al arrastrar se pega (`snapMove`, AC-ee-04; Shift no) y se frena contra el borde
 *   (`clampObject`, AC-ee-15). Las guías se ven mientras dura el gesto.
 * - Los objetos no son links: en el editor nada navega (AC-ee-11).
 * - Con la herramienta "Escondites": clic en un lugar vacío agrega uno; se arrastran; nada más.
 * - `readOnly` (Ver como visitante, Vista celular): solo dibuja.
 */

import { useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'

import {
  aspectRatio,
  clampObject,
  objectBox,
  sceneBounds,
  snapMove,
  snapTargets,
  type EntranceDoc,
  type EntranceObject,
} from '@/domain/scene'
import { AnimatedObject } from '@/components/museum/AnimatedObject'
import type { VisualView } from '@/server/queries/shared'

import type { EntranceAction, EntranceSelection } from './reducer'
import styles from './EntranceEditor.module.css'

export interface SceneCanvasProps {
  doc: EntranceDoc
  visuals: Record<number, VisualView>
  ratios: Record<number, number | null>
  selection: EntranceSelection
  /** Capas ocultas solo en el editor (índices de `scene.layers`). */
  hidden?: ReadonlySet<number>
  /** Índices `capa:objeto` con errores (ES-02/04…), para marcarlos. */
  flagged?: ReadonlySet<string>
  spotsTool?: boolean
  readOnly?: boolean
  dispatch?: (action: EntranceAction) => void
  /** Al soltar un dibujo de la biblioteca sobre el lienzo. */
  onDropVisual?: (visual: number, x: number, y: number) => void
  className?: string
}

/** MIME del arrastre desde la biblioteca. */
export const VISUAL_MIME = 'application/x-museo-visual'

type Gesture =
  | {
      kind: 'move'
      layer: number
      index: number
      startX: number
      startY: number
      o: EntranceObject
    }
  | { kind: 'resize'; layer: number; index: number; startX: number; o: EntranceObject }
  | { kind: 'spot'; index: number }

interface Ghost {
  layer: number
  index: number
  x: number
  y: number
  width: number
  guides: { x?: number; y?: number }
}

const SIDE_ARROW = { left: '◀', right: '▶', bottom: '▼' } as const
const SIDE_LABEL = { left: 'la izquierda', right: 'la derecha', bottom: 'abajo' } as const

/** Capas por profundidad (atrás → adelante) con su índice en `scene.layers`. */
export function layersByDepth(doc: EntranceDoc) {
  return doc.scene.layers
    .map((layer, index) => ({ layer, index }))
    .sort((a, b) => a.layer.depth - b.layer.depth || a.index - b.index)
}

export function SceneCanvas({
  doc,
  visuals,
  ratios,
  selection,
  hidden,
  flagged,
  spotsTool = false,
  readOnly = false,
  dispatch,
  onDropVisual,
  className,
}: SceneCanvasProps) {
  const ref = useRef<HTMLDivElement>(null)
  const gesture = useRef<Gesture | null>(null)
  const [ghost, setGhost] = useState<Ghost | null>(null)
  const [spotGhost, setSpotGhost] = useState<{ index: number; x: number; y: number } | null>(null)
  const { scene } = doc
  const bounds = sceneBounds(scene)
  const ordered = layersByDepth(doc)

  const pct = (clientX: number, clientY: number) => {
    const r = ref.current?.getBoundingClientRect()
    if (!r || r.width === 0 || r.height === 0) return { x: 50, y: 50, w: 1, h: 1 }
    return {
      x: ((clientX - r.left) / r.width) * 100,
      y: ((clientY - r.top) / r.height) * 100,
      w: r.width,
      h: r.height,
    }
  }

  /** Lo que hay bajo el puntero, de adelante hacia atrás. */
  const hits = (x: number, y: number) => {
    const out: Array<{ layer: number; index: number }> = []
    for (const { layer, index: li } of [...ordered].reverse()) {
      if (hidden?.has(li)) continue
      const byZ = layer.objects.map((o, i) => ({ o, i })).sort((a, b) => b.o.z - a.o.z || b.i - a.i)
      for (const { o, i } of byZ) {
        const box = objectBox(o, scene.aspect, ratios[o.visual] ?? 1)
        if (x >= box.left && x <= box.right && y >= box.top && y <= box.bottom)
          out.push({ layer: li, index: i })
      }
    }
    return out
  }

  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (readOnly || !dispatch || e.button !== 0) return
    const p = pct(e.clientX, e.clientY)
    if (spotsTool) {
      if (
        e.target === e.currentTarget ||
        !(e.target as HTMLElement).closest('[data-entrance-spot]')
      )
        dispatch({ type: 'addSpot', x: p.x, y: p.y })
      return
    }
    const found = hits(p.x, p.y)
    const pick = found[e.altKey && found.length > 1 ? 1 : 0]
    if (!pick) {
      dispatch({ type: 'select', selection: null })
      return
    }
    dispatch({ type: 'select', selection: { kind: 'object', ...pick } })
    const o = doc.scene.layers[pick.layer]!.objects[pick.index]!
    gesture.current = { kind: 'move', ...pick, startX: e.clientX, startY: e.clientY, o }
    try {
      e.currentTarget.setPointerCapture(e.pointerId)
    } catch {
      // jsdom
    }
  }

  const onPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const g = gesture.current
    if (!g) return
    const p = pct(e.clientX, e.clientY)
    if (g.kind === 'spot') {
      setSpotGhost({ index: g.index, x: p.x, y: p.y })
      return
    }
    const ratio = ratios[g.o.visual] ?? null
    if (g.kind === 'move') {
      const dx = ((e.clientX - g.startX) / p.w) * 100
      const dy = ((e.clientY - g.startY) / p.h) * 100
      // los demás objetos visibles, para pegarse
      const others = ordered.flatMap(({ layer, index: li }) =>
        hidden?.has(li)
          ? []
          : layer.objects
              .filter((_, i) => !(li === g.layer && i === g.index))
              .map((o) => objectBox(o, scene.aspect, ratios[o.visual] ?? null)),
      )
      const snapped = snapMove(
        { x: g.o.x + dx, y: g.o.y + dy, width: g.o.width },
        snapTargets(others),
        e.shiftKey,
      )
      const c = clampObject({ ...g.o, x: snapped.x, y: snapped.y }, scene, ratio)
      setGhost({
        layer: g.layer,
        index: g.index,
        x: c.x,
        y: c.y,
        width: c.width,
        guides: snapped.guides,
      })
    } else {
      const dw = ((e.clientX - g.startX) / p.w) * 100
      setGhost({
        layer: g.layer,
        index: g.index,
        x: g.o.x,
        y: g.o.y,
        width: Math.max(1, g.o.width + dw),
        guides: {},
      })
    }
  }

  const finish = () => {
    const g = gesture.current
    gesture.current = null
    if (g?.kind === 'spot' && spotGhost)
      dispatch?.({ type: 'moveSpot', index: g.index, x: spotGhost.x, y: spotGhost.y })
    else if (g?.kind === 'move' && ghost)
      dispatch?.({ type: 'move', layer: g.layer, index: g.index, x: ghost.x, y: ghost.y })
    else if (g?.kind === 'resize' && ghost)
      dispatch?.({ type: 'resize', layer: g.layer, index: g.index, width: ghost.width })
    setGhost(null)
    setSpotGhost(null)
  }

  const cancel = () => {
    gesture.current = null
    setGhost(null)
    setSpotGhost(null)
  }

  const bleedV = bounds.maxY - 100
  const sel = selection?.kind === 'object' ? selection : null

  return (
    <div
      ref={ref}
      className={`${styles.canvas} ${readOnly ? styles.readOnly : ''} ${className ?? ''}`}
      style={{ aspectRatio: String(aspectRatio(scene.aspect)) }}
      data-entrance-canvas={readOnly ? 'preview' : ''}
      data-spots-tool={spotsTool ? '' : undefined}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={finish}
      onPointerCancel={cancel}
      onKeyDown={(e) => {
        if (e.key === 'Escape' && gesture.current) {
          e.stopPropagation()
          cancel()
        }
      }}
      onDragOver={(e) => {
        if (onDropVisual && e.dataTransfer.types.includes(VISUAL_MIME)) e.preventDefault()
      }}
      onDrop={(e) => {
        const id = Number(e.dataTransfer.getData(VISUAL_MIME))
        if (!onDropVisual || !id) return
        e.preventDefault()
        const p = pct(e.clientX, e.clientY)
        onDropVisual(id, p.x, p.y)
      }}
    >
      {!readOnly && scene.bleed > 0 ? (
        <div
          className={styles.bleed}
          aria-hidden
          style={{
            left: `${-scene.bleed}%`,
            right: `${-scene.bleed}%`,
            top: `${-bleedV}%`,
            bottom: `${-bleedV}%`,
          }}
        />
      ) : null}
      {ordered.map(({ layer, index: li }, depthIndex) =>
        hidden?.has(li) ? null : (
          <div key={li} className={styles.layer} style={{ zIndex: depthIndex + 1 }} aria-hidden>
            {layer.objects.map((o, i) => {
              const visual = visuals[o.visual]
              const live = ghost && ghost.layer === li && ghost.index === i ? { ...o, ...ghost } : o
              const selected = !readOnly && sel?.layer === li && sel.index === i
              return (
                <div
                  key={i}
                  className={styles.object}
                  data-entrance-object={`${li}:${i}`}
                  data-selected={selected ? '' : undefined}
                  data-flagged={!readOnly && flagged?.has(`${li}:${i}`) ? '' : undefined}
                  style={{
                    left: `${live.x}%`,
                    top: `${live.y}%`,
                    width: `${live.width}%`,
                    zIndex: o.z,
                  }}
                >
                  {visual ? (
                    <AnimatedObject
                      visual={visual}
                      decorative
                      sizes="30vw"
                      className={styles.art}
                    />
                  ) : (
                    <span className={styles.missing}>?</span>
                  )}
                  {selected && !spotsTool ? (
                    <span
                      className={styles.handle}
                      data-resize-handle
                      onPointerDown={(e) => {
                        e.stopPropagation()
                        gesture.current = {
                          kind: 'resize',
                          layer: li,
                          index: i,
                          startX: e.clientX,
                          o,
                        }
                        try {
                          ref.current?.setPointerCapture(e.pointerId)
                        } catch {
                          // jsdom
                        }
                      }}
                    />
                  ) : null}
                </div>
              )
            })}
          </div>
        ),
      )}
      {ghost?.guides.x !== undefined ? (
        <div className={styles.guideX} style={{ left: `${ghost.guides.x}%` }} aria-hidden />
      ) : null}
      {ghost?.guides.y !== undefined ? (
        <div className={styles.guideY} style={{ top: `${ghost.guides.y}%` }} aria-hidden />
      ) : null}
      {spotsTool && !readOnly
        ? doc.mascotSpots.map((s, i) => {
            const at = spotGhost?.index === i ? spotGhost : s
            return (
              <button
                key={i}
                type="button"
                className={styles.spot}
                style={{ left: `${at.x}%`, top: `${at.y}%` }}
                aria-pressed={selection?.kind === 'spot' && selection.index === i}
                aria-label={`Escondite ${i + 1}: se asoma desde ${SIDE_LABEL[s.side]}`}
                data-entrance-spot={i}
                onPointerDown={(e) => {
                  e.stopPropagation()
                  dispatch?.({ type: 'select', selection: { kind: 'spot', index: i } })
                  gesture.current = { kind: 'spot', index: i }
                  try {
                    ref.current?.setPointerCapture(e.pointerId)
                  } catch {
                    // jsdom
                  }
                }}
                onClick={() =>
                  dispatch?.({ type: 'select', selection: { kind: 'spot', index: i } })
                }
              >
                {SIDE_ARROW[s.side]}
              </button>
            )
          })
        : null}
    </div>
  )
}
