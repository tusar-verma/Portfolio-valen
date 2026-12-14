/**
 * ¿Se ve un escondite del bichito desde la cámara? (mascot.md → "Escondite visible en 3D",
 * AC-mas-08). Puro: la proyección (`ndc`) y si un rayo choca otra pared (`occluded`) los calcula el
 * renderer, solo al evaluar (no en cada cuadro).
 */

import type { Vec2, Vec3 } from '@/domain/museum/types'

export const MASCOT_MAX_DIST = 1800
/** La pared tiene que mirar al visitante: menos de 75° entre su normal y la dirección a la cámara. */
export const MASCOT_MAX_ANGLE = (75 * Math.PI) / 180
/** mascot.md: en 3D mide lo que un objeto de 160 u a esa distancia. */
export const MASCOT_WORLD_SIZE = 160

export interface SpotProbe {
  camera: Vec3
  point: Vec3
  /** Normal de la pared hacia adentro del pasillo (x, z). */
  normal: Vec2
  /** Coordenadas normalizadas del punto en pantalla (−1…1; `z` > 1 queda detrás de la cámara). */
  ndc: { x: number; y: number; z: number }
  occluded: boolean
}

export function spotVisible({ camera, point, normal, ndc, occluded }: SpotProbe): boolean {
  if (occluded) return false
  if (Math.abs(ndc.x) > 1 || Math.abs(ndc.y) > 1 || ndc.z > 1 || ndc.z < -1) return false
  const dx = camera[0] - point[0]
  const dz = camera[2] - point[2]
  const dist = Math.hypot(dx, camera[1] - point[1], dz)
  if (dist > MASCOT_MAX_DIST) return false
  const flat = Math.hypot(dx, dz)
  if (flat === 0) return false
  const cos = (dx * normal[0] + dz * normal[1]) / (flat * Math.hypot(normal[0], normal[1]))
  return cos > Math.cos(MASCOT_MAX_ANGLE)
}

/** Lado en píxeles: 160 u a `dist`, con un mínimo de 48 px y un máximo de 30 % del ancho. */
export function mascotPixelSize(
  dist: number,
  viewHeight: number,
  vfov: number,
  viewWidth: number,
): number {
  const px = (MASCOT_WORLD_SIZE / (2 * dist * Math.tan(vfov / 2))) * viewHeight
  return Math.round(Math.min(viewWidth * 0.3, Math.max(48, px)) * 1000) / 1000
}
