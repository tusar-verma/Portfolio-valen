/**
 * Atajos de teclado del modo edición (spec `edit-mode.md`, "Teclado y accesibilidad"; WCAG 2.5.7:
 * todo lo que se arrastra tiene alternativa con teclado). Puro: traduce una tecla a un comando;
 * quién lo ejecuta es `AreaEditor`.
 */

import type { GridRect } from '@/domain/types'

export interface KeyInput {
  key: string
  shiftKey: boolean
  ctrlKey: boolean
  metaKey: boolean
  altKey: boolean
}

export type EditCommand =
  | { type: 'undo' }
  | { type: 'redo' }
  | { type: 'save' }
  | { type: 'escape' }
  | { type: 'select' }
  | { type: 'remove' }
  | { type: 'move'; dx: number; dy: number }
  | { type: 'resize'; dw: number; dh: number }

const ARROWS: Record<string, [number, number]> = {
  ArrowRight: [1, 0],
  ArrowLeft: [-1, 0],
  ArrowDown: [0, 1],
  ArrowUp: [0, -1],
}

/**
 * La tabla de la spec: Ctrl/Cmd+Z deshace, Ctrl/Cmd+Shift+Z y Ctrl+Y rehacen, Ctrl/Cmd+S guarda,
 * flechas mueven 1 celda, Shift+flechas redimensionan, Supr/Retroceso quitan, Enter/Espacio
 * seleccionan, Esc deselecciona. Cualquier otra combinación queda para el navegador.
 */
export function keyCommand(e: KeyInput): EditCommand | null {
  const mod = e.ctrlKey || e.metaKey
  const k = e.key.length === 1 ? e.key.toLowerCase() : e.key
  if (mod && !e.altKey) {
    if (k === 'z') return e.shiftKey ? { type: 'redo' } : { type: 'undo' }
    if (k === 'y' && e.ctrlKey) return { type: 'redo' }
    if (k === 's') return { type: 'save' }
    return null
  }
  if (e.altKey || mod) return null
  const arrow = ARROWS[k]
  if (arrow) {
    const [a, b] = arrow
    return e.shiftKey ? { type: 'resize', dw: a, dh: b } : { type: 'move', dx: a, dy: b }
  }
  if (k === 'Delete' || k === 'Backspace') return { type: 'remove' }
  if (k === 'Enter' || k === ' ') return { type: 'select' }
  if (k === 'Escape') return { type: 'escape' }
  return null
}

/**
 * Nueva grilla tras mover o redimensionar con el teclado. No valida: lo que sale de la grilla o
 * pisa a otro lo rechaza el reducer con el motivo. El tamaño nunca baja de 1 × 1.
 */
export function applyNudge(
  grid: GridRect,
  cmd: Extract<EditCommand, { type: 'move' | 'resize' }>,
): GridRect {
  if (cmd.type === 'move') return { ...grid, x: grid.x + cmd.dx, y: grid.y + cmd.dy }
  return { ...grid, w: Math.max(1, grid.w + cmd.dw), h: Math.max(1, grid.h + cmd.dh) }
}

const TEXT_INPUTS = new Set([
  'text',
  'search',
  'email',
  'url',
  'tel',
  'password',
  'number',
  'date',
  'time',
  'datetime-local',
  'month',
  'week',
])

/** Los atajos no actúan mientras se escribe: campo de texto, `<select>`, `<textarea>`, editable. */
export function isTypingTarget(target: EventTarget | null): boolean {
  const el = target as {
    tagName?: string
    isContentEditable?: boolean
    getAttribute?: (n: string) => string | null
  } | null
  if (!el || typeof el.tagName !== 'string') return false
  if (el.isContentEditable) return true
  const tag = el.tagName.toUpperCase()
  if (tag === 'TEXTAREA' || tag === 'SELECT') return true
  if (tag === 'INPUT') {
    const type = (el.getAttribute?.('type') ?? 'text').toLowerCase()
    return TEXT_INPUTS.has(type)
  }
  return false
}
