/** Orden del depósito (`/deposito`): año descendente y después título. Función pura. */

export interface StorageSortable {
  title: string
  year?: number | null
}

/** Por año descendente (sin año al final), después por título (es, sin distinguir mayúsculas). No muta. */
export function sortStorageWorks<T extends StorageSortable>(works: T[]): T[] {
  return [...works].sort((a, b) => {
    const ya = a.year ?? Number.NEGATIVE_INFINITY
    const yb = b.year ?? Number.NEGATIVE_INFINITY
    if (ya !== yb) return yb > ya ? 1 : -1
    return a.title.localeCompare(b.title, 'es', { sensitivity: 'base' })
  })
}
