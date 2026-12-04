/** Hook `beforeChange` de `shelves`: calcula el `label` legible ("Obra: …" / "Serie: …"). */

import type { CollectionBeforeChangeHook } from 'payload'

/** Título legible para la lista del admin: "Obra: <título>" o "Serie: <título>". */
export const setShelfLabel: CollectionBeforeChangeHook = async ({ data, originalDoc, req }) => {
  const kind = data.kind ?? originalDoc?.kind
  const id =
    kind === 'work' ? (data.work ?? originalDoc?.work) : (data.series ?? originalDoc?.series)
  const ref = typeof id === 'object' && id !== null ? id.id : id
  if (ref === undefined || ref === null) return data
  const doc = await req.payload.findByID({
    collection: kind === 'work' ? 'works' : 'series',
    id: ref,
    depth: 0,
    select: { title: true },
    req,
    overrideAccess: true,
  })
  data.label = `${kind === 'work' ? 'Obra' : 'Serie'}: ${doc.title}`
  return data
}
