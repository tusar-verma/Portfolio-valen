/**
 * Límites del editor y de las salas (spec `layout-save.md`, "Límites"; decisión tomada 1).
 *
 * Acá viven SOLO los valores por defecto y los rangos: los usan los campos del global `site`
 * (`limits`, `defaultValue`/`min`/`max`) y `getLimits`. Los valores en uso se cambian desde el admin
 * (sin deploy); los rangos protegen el sistema y solo cambian con código.
 *
 * Módulo sin imports de Payload en tiempo de ejecución (solo tipos): se prueba sin base.
 */

import type { Payload, PayloadRequest } from 'payload'

export interface EditorLimits {
  /** Estantes por sala en un guardado. */
  maxShelvesPerArea: number
  /** Items (obras ajustadas) por estante en un guardado. */
  maxItemsPerShelf: number
}

export type LimitName = keyof EditorLimits

export const DEFAULT_LIMITS: Readonly<EditorLimits> = Object.freeze({
  maxShelvesPerArea: 300,
  maxItemsPerShelf: 500,
})

export const LIMIT_BOUNDS: Readonly<Record<LimitName, { min: number; max: number }>> =
  Object.freeze({
    maxShelvesPerArea: { min: 1, max: 1000 },
    maxItemsPerShelf: { min: 1, max: 1000 },
  })

const LIMIT_NAMES = Object.keys(DEFAULT_LIMITS) as LimitName[]

/**
 * Lo guardado en `site.limits` → límites en uso: lo que falta o no es un número sale del valor por
 * defecto; lo que se pasa del rango se recorta; los decimales se redondean para abajo.
 */
export function resolveLimits(raw: unknown): EditorLimits {
  const source = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const out = { ...DEFAULT_LIMITS }
  for (const name of LIMIT_NAMES) {
    const value = source[name]
    if (typeof value !== 'number' || !Number.isFinite(value)) continue
    const { min, max } = LIMIT_BOUNDS[name]
    out[name] = Math.min(max, Math.max(min, Math.floor(value)))
  }
  return out
}

/**
 * Lee `site.limits` (depth 0; con `req` si se llama dentro de una transacción). Si el global no se
 * puede leer, usa los valores por defecto (un guardado no falla por esto) y lo deja en el log.
 */
export async function getLimits(payload: Payload, req?: PayloadRequest): Promise<EditorLimits> {
  try {
    const site = (await payload.findGlobal({ slug: 'site', depth: 0, req })) as {
      limits?: unknown
    }
    return resolveLimits(site?.limits)
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    console.warn(`[limits] fallback=defaults message=${message}`)
    return { ...DEFAULT_LIMITS }
  }
}
