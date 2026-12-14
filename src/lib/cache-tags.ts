/**
 * Etiquetas de caché (A-15, A-15'). Módulo PURO: sin imports de Next ni de Payload.
 *
 * Esquema: las páginas etiquetan lo que LEEN; un cambio invalida (1) la etiqueta del propio
 * documento, (2) la etiqueta de lista de su colección y (3) las salas (`area:{id}`) donde
 * aparece, cuando eso se deduce del propio documento.
 *
 * | Cambia      | Se invalidan                                                              |
 * | ----------- | ------------------------------------------------------------------------- |
 * | work        | work:{id}, works, storage, area:{area} y area:{areaAnterior} si cambió    |
 * | shelf       | area:{area} y area:{areaAnterior}                                         |
 * | series      | series:{id}, series-list                                                  |
 * | area        | area:{id}, areas, hall (las puertas)                                      |
 * | tag         | tags                                                                      |
 * | visual      | visual:{id}, visual (lista)                                               |
 * | media       | media:{id}, media (lista)                                                 |
 * | global      | su nombre (hall, entrance, mascot, storage, site)                         |
 *
 * Contrato con las páginas (Fase 2), porque el documento no dice dónde se muestra:
 * - La página de área etiqueta `area:{id}` y TODA serie que dibuja (`series:{id}`).
 * - La página de serie etiqueta `series:{id}` y `works` (lista de obras de la serie).
 * - Todo componente que dibuja un objeto visual o una foto etiqueta `visual:{id}` / `media:{id}`.
 * - El depósito etiqueta `storage` y `works`; el índice de etiquetas, `tags`.
 */

export type GlobalName = 'hall' | 'entrance' | 'mascot' | 'storage' | 'site' | 'theme'

export interface TagsForChangeInput {
  collection?: string
  global?: string
  doc?: Record<string, unknown> | null
  previousDoc?: Record<string, unknown> | null
}

export const tag = {
  area: (id: number | string) => `area:${id}`,
  work: (id: number | string) => `work:${id}`,
  series: (id: number | string) => `series:${id}`,
  visual: (id: number | string) => `visual:${id}`,
  media: (id: number | string) => `media:${id}`,
} as const

/** Id de una relación de Payload, venga como número o como documento poblado. */
function idOf(value: unknown): number | string | null {
  if (value === null || value === undefined) return null
  if (typeof value === 'number' || typeof value === 'string') return value
  if (typeof value === 'object' && 'id' in value) return (value as { id: number | string }).id
  return null
}

/** Etiquetas `area:{id}` del documento actual y del anterior (si el área cambió). */
function areaTags(
  doc?: Record<string, unknown> | null,
  previousDoc?: Record<string, unknown> | null,
) {
  const out: string[] = []
  for (const d of [doc, previousDoc]) {
    const id = idOf(d?.area)
    if (id !== null) out.push(tag.area(id))
  }
  return out
}

function docId(doc?: Record<string, unknown> | null): number | string | null {
  return idOf(doc?.id)
}

/** Etiquetas a invalidar tras crear, editar o borrar un documento o un global. Sin duplicados. */
export function tagsForChange({
  collection,
  global,
  doc,
  previousDoc,
}: TagsForChangeInput): string[] {
  const tags: string[] = []
  const id = docId(doc) ?? docId(previousDoc)

  if (global) {
    tags.push(global)
  } else {
    switch (collection) {
      case 'works':
        if (id !== null) tags.push(tag.work(id))
        tags.push('works', 'storage', ...areaTags(doc, previousDoc))
        break
      case 'shelves':
        tags.push(...areaTags(doc, previousDoc))
        break
      case 'series':
        if (id !== null) tags.push(tag.series(id))
        tags.push('series-list')
        break
      case 'areas':
        if (id !== null) tags.push(tag.area(id))
        tags.push('areas', 'hall')
        break
      case 'tags':
        tags.push('tags')
        break
      case 'visual-objects':
        if (id !== null) tags.push(tag.visual(id))
        // Etiqueta de lista: `compactTags` colapsa `visual:*` a `visual`
        tags.push('visual')
        break
      case 'media':
        if (id !== null) tags.push(tag.media(id))
        // Etiqueta de lista: `compactTags` colapsa `media:*` a `media`
        tags.push('media')
        break
      case 'audio':
        // mascot.md: los sonidos solo los usa el global del bichito
        tags.push('mascot')
        break
      default:
        break
    }
  }
  return [...new Set(tags)]
}
