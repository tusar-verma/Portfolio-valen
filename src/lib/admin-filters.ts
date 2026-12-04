/** Filtros base del admin (sin Payload en runtime: solo tipos). */

import type { BaseFilter, Where } from 'payload'

/** ¿El `where` de la URL del listado ya filtra por `field`? (busca la clave a cualquier nivel). */
export function whereMentions(where: unknown, field: string): boolean {
  if (Array.isArray(where)) return where.some((w) => whereMentions(w, field))
  if (typeof where !== 'object' || where === null) return false
  return Object.entries(where).some(([key, value]) => key === field || whereMentions(value, field))
}

/**
 * R-14: el listado de áreas oculta las `archived` por defecto.
 * Si la persona ya filtra por Estado (p. ej. "Estado = Archivada"), no se agrega nada:
 * así las archivadas siguen alcanzables desde el propio listado.
 * `baseFilter` también rige los selectores de enlaces internos del editor de texto.
 */
export const hideArchivedByDefault: BaseFilter = ({ req }): Where | null => {
  if (whereMentions(req?.query?.where, 'status')) return null
  return { status: { not_equals: 'archived' } }
}
