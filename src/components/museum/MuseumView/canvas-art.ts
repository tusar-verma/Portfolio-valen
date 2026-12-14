/**
 * Dibujos por código del visor 3D (en un `<canvas>`, sin pedir imágenes): los acabados
 * provisorios (pared, piso, techo y alfombra con los colores del tema), la puerta genérica, las
 * cartelas con nombre y los carteles de los cruces. Solo navegador.
 */

import type { SurfaceKind } from '@/domain/museum/types'

export interface ThemeColors {
  wall: string
  wallAccent: string
  floor: string
  ink: string
  inkMuted: string
  plaque: string
  plaqueInk: string
  frame: string
}

export const FALLBACK_THEME: ThemeColors = {
  wall: '#efe7da',
  wallAccent: '#c4572e',
  floor: '#b98d5f',
  ink: '#2b2118',
  inkMuted: '#6e5f50',
  plaque: '#fbf6ee',
  plaqueInk: '#2b2118',
  frame: '#5a4330',
}

/** Lee los colores del tema de las variables CSS (`--color-*`) del documento. */
export function readTheme(el: Element): ThemeColors {
  const css = getComputedStyle(el)
  const v = (name: string, fallback: string) => css.getPropertyValue(name).trim() || fallback
  return {
    wall: v('--color-wall', FALLBACK_THEME.wall),
    wallAccent: v('--color-wall-accent', FALLBACK_THEME.wallAccent),
    floor: v('--color-floor', FALLBACK_THEME.floor),
    ink: v('--color-wall-ink', FALLBACK_THEME.ink),
    inkMuted: v('--color-wall-ink-muted', FALLBACK_THEME.inkMuted),
    plaque: v('--color-plaque', FALLBACK_THEME.plaque),
    plaqueInk: v('--color-plaque-ink', v('--color-wall-ink', FALLBACK_THEME.plaqueInk)),
    frame: v('--color-frame', FALLBACK_THEME.frame),
  }
}

function canvas(w: number, h: number) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  return { c, g: c.getContext('2d')! }
}

/** Tamaño (u) que cubre un dibujo provisorio antes de repetirse. */
export const PROVISIONAL_REPEAT: Record<SurfaceKind, number> = {
  wall: 500,
  floor: 240,
  ceiling: 500,
  runner: 240,
}

/** Acabado provisorio: un patrón suave con los colores del tema. */
export function provisionalSurface(kind: SurfaceKind, t: ThemeColors): HTMLCanvasElement {
  const { c, g } = canvas(256, 256)
  if (kind === 'wall') {
    g.fillStyle = t.wall
    g.fillRect(0, 0, 256, 256)
    // zócalo y moldura: el alto de la textura es el de la pared (500 u)
    g.fillStyle = t.inkMuted
    g.globalAlpha = 0.25
    g.fillRect(0, 256 - 20, 256, 20)
    g.globalAlpha = 0.12
    g.fillRect(0, 14, 256, 4)
    g.fillRect(0, 0, 2, 256)
  } else if (kind === 'floor') {
    g.fillStyle = t.floor
    g.fillRect(0, 0, 256, 256)
    g.strokeStyle = t.ink
    g.globalAlpha = 0.15
    g.lineWidth = 3
    g.strokeRect(0, 0, 256, 256)
    g.globalAlpha = 0.06
    g.fillStyle = t.ink
    g.fillRect(0, 0, 128, 128)
    g.fillRect(128, 128, 128, 128)
  } else if (kind === 'ceiling') {
    g.fillStyle = t.wall
    g.fillRect(0, 0, 256, 256)
    g.globalAlpha = 0.08
    g.fillStyle = t.ink
    g.fillRect(0, 0, 256, 3)
    g.fillRect(0, 0, 3, 256)
  } else {
    g.fillStyle = t.wallAccent
    g.fillRect(0, 0, 256, 256)
    g.globalAlpha = 0.25
    g.fillStyle = t.plaque
    g.fillRect(0, 18, 256, 8)
    g.fillRect(0, 230, 256, 8)
  }
  return c
}

/** Puerta genérica por código (el área no tiene dibujo de puerta), con su nombre. */
export function genericDoor(name: string, t: ThemeColors): HTMLCanvasElement {
  const { c, g } = canvas(256, 512)
  g.fillStyle = t.frame
  g.fillRect(0, 0, 256, 512)
  g.fillStyle = t.wallAccent
  g.fillRect(18, 18, 220, 494)
  g.globalAlpha = 0.2
  g.fillStyle = t.ink
  g.fillRect(40, 50, 176, 180)
  g.fillRect(40, 270, 176, 200)
  g.globalAlpha = 1
  g.fillStyle = t.plaque
  g.beginPath()
  g.arc(205, 290, 10, 0, Math.PI * 2)
  g.fill()
  g.fillStyle = t.plaque
  g.font = 'bold 30px system-ui, sans-serif'
  g.textAlign = 'center'
  g.fillText(name.slice(0, 14), 128, 250, 200)
  return c
}

/** Cartela con el nombre de una puerta. `highlight`: apuntada (D-04). */
export function plaque(name: string, t: ThemeColors, highlight = false): HTMLCanvasElement {
  const { c, g } = canvas(512, 96)
  g.fillStyle = highlight ? t.wallAccent : t.plaque
  g.fillRect(0, 0, 512, 96)
  g.strokeStyle = t.frame
  g.lineWidth = 6
  g.strokeRect(3, 3, 506, 90)
  g.fillStyle = highlight ? t.plaque : t.plaqueInk
  g.font = 'bold 44px system-ui, sans-serif'
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  g.fillText(name, 256, 50, 480)
  return c
}

/** Cartel de un cruce: una línea por salida ("← Escultura · Bocetos", "↑ Primer piso"). */
export function signBoard(lines: string[], t: ThemeColors): HTMLCanvasElement {
  const lineH = 64
  const { c, g } = canvas(768, 40 + lineH * Math.max(lines.length, 1))
  g.fillStyle = t.frame
  g.fillRect(0, 0, c.width, c.height)
  g.fillStyle = t.plaque
  g.fillRect(8, 8, c.width - 16, c.height - 16)
  g.fillStyle = t.plaqueInk
  g.font = 'bold 40px system-ui, sans-serif'
  g.textBaseline = 'middle'
  lines.forEach((line, i) => g.fillText(line, 32, 20 + lineH * (i + 0.5), c.width - 64))
  return c
}
