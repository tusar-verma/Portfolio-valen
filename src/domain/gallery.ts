/** Orden de la galería de imágenes de una obra por rol (D-13). Función pura. */

import type { ImageRole } from './types'

const ROLE_ORDER: Record<ImageRole, number> = { principal: 0, detalle: 1, proceso: 2, ambiente: 3 }

/** D-13: principal → detalle → proceso → ambiente; dentro de cada rol, el orden manual (estable). */
export function sortGallery<T extends { role: ImageRole }>(images: T[]): T[] {
  return [...images].sort((a, b) => ROLE_ORDER[a.role] - ROLE_ORDER[b.role])
}
