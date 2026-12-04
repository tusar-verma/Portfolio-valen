/** Hooks de caché (A-15): traducen un cambio a etiquetas (`lib/cache-tags`) y las mandan a `server/revalidate`. */

import type {
  CollectionAfterChangeHook,
  CollectionAfterDeleteHook,
  GlobalAfterChangeHook,
} from 'payload'

import { tagsForChange } from '@/lib/cache-tags'
import { revalidateTags } from '@/server/revalidate'

/** A-15: invalida las etiquetas del documento. Ponerlo ÚLTIMO en `afterChange`. */
export const revalidateAfterChange =
  (collection: string): CollectionAfterChangeHook =>
  ({ doc, previousDoc, req }) => {
    revalidateTags(tagsForChange({ collection, doc, previousDoc }), req)
    return doc
  }

/** A-15: al borrar, el documento borrado hace de `previousDoc`. */
export const revalidateAfterDelete =
  (collection: string): CollectionAfterDeleteHook =>
  ({ doc, req }) => {
    revalidateTags(tagsForChange({ collection, doc, previousDoc: doc }), req)
    return doc
  }

/** A-15: los globals se invalidan por su nombre. */
export const revalidateGlobal =
  (global: string): GlobalAfterChangeHook =>
  ({ doc, req }) => {
    revalidateTags(tagsForChange({ global }), req)
    return doc
  }
