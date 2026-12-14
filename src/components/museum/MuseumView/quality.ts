/**
 * Niveles de calidad del visor 3D (museum-view.md → "Eficiencia"). Puro: el visor mide y decide con
 * esto (AC-mv-18). Se arranca en medio (alto en computadoras); si va lento baja un nivel; nunca sube
 * solo en la misma visita.
 */

export type Tier = 'high' | 'medium' | 'low'

export interface TierSettings {
  /** Tope de la densidad de píxeles. */
  pixelRatio: number
  /** Lado máximo de las texturas. */
  textureSize: number
  anisotropy: number
  fogEnd: number
  antialias: boolean
}

export const TIERS: Record<Tier, TierSettings> = {
  high: { pixelRatio: 2, textureSize: 1024, anisotropy: 4, fogEnd: 9000, antialias: true },
  medium: { pixelRatio: 1.5, textureSize: 512, anisotropy: 2, fogEnd: 7000, antialias: false },
  low: { pixelRatio: 1, textureSize: 256, anisotropy: 1, fogEnd: 5000, antialias: false },
}

export const FOG_START = 2200
/** Bajo esta mediana (fps) se baja un nivel. */
export const SLOW_FPS = 45
/** En el nivel bajo, bajo esta mediana se sugiere el plano. */
export const TOO_SLOW_FPS = 25
/** Cuánto movimiento (ms) se mide antes de decidir. */
export const MEASURE_MS = 2000

const LOWER: Record<Tier, Tier | null> = { high: 'medium', medium: 'low', low: null }

/** Nivel de arranque: alto en computadoras (puntero fino y sin pantalla táctil), medio en el resto. */
export function initialTier(env: { finePointer: boolean; touch: boolean }): Tier {
  return env.finePointer && !env.touch ? 'high' : 'medium'
}

/** `?nivel=bajo|medio|alto` (modo prueba) fija el nivel. */
export function tierFromParam(value: string | null): Tier | null {
  if (value === 'alto') return 'high'
  if (value === 'medio') return 'medium'
  if (value === 'bajo') return 'low'
  return null
}

export function median(values: number[]): number {
  if (values.length === 0) return Number.NaN
  const s = [...values].sort((a, b) => a - b)
  const m = Math.floor(s.length / 2)
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2
}

/** fps de mediana a partir de las duraciones de cuadro (ms). */
export const medianFps = (frameMs: number[]) => 1000 / median(frameMs)

export interface TierDecision {
  tier: Tier
  /** Ya en el nivel bajo y sigue lento: sugerir el plano (no forzarlo). */
  suggestPlan: boolean
}

/** AC-mv-18: con la mediana medida, quedarse, bajar un nivel o (en bajo) sugerir el plano. */
export function decideTier(current: Tier, fps: number): TierDecision {
  if (!(fps < SLOW_FPS)) return { tier: current, suggestPlan: false }
  const lower = LOWER[current]
  if (lower) return { tier: lower, suggestPlan: false }
  return { tier: 'low', suggestPlan: fps < TOO_SLOW_FPS }
}
