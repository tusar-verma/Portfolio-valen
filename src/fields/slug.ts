/** Campo compartido `slug`: se genera del título/nombre, único con sufijo `-2`, `-3`… (A-12, AC-cm-03). */

import type { CollectionSlug, Field, Where } from 'payload'

import { slugify, uniqueSlug } from '@/domain/slug'

/**
 * Slug único generado de otro campo (A-12). Editable: si se escribe uno a mano
 * también se normaliza y se hace único (AC-cm-03).
 */
export const slugField = (source = 'title'): Field => ({
  name: 'slug',
  type: 'text',
  label: 'Slug (URL)',
  unique: true,
  index: true,
  admin: {
    position: 'sidebar',
    description: 'Se genera solo a partir del nombre. Podés editarlo.',
  },
  hooks: {
    beforeValidate: [
      async ({ value, data, originalDoc, req, collection }) => {
        if (!collection) return value
        const typed = typeof value === 'string' ? value.trim() : ''
        const src = data?.[source] ?? originalDoc?.[source]
        if (typed === '' && (typeof src !== 'string' || src.trim() === '')) return value
        // A-12
        const base = slugify(typed !== '' ? typed : String(src))
        const where: Where = { slug: { like: base } }
        if (originalDoc?.id !== undefined) {
          where.and = [{ id: { not_equals: originalDoc.id } }]
        }
        const found = await req.payload.find({
          collection: collection.slug as CollectionSlug,
          where,
          limit: 0,
          depth: 0,
          pagination: false,
          select: { slug: true },
          // Misma transacción (CLAUDE.md #5)
          req,
          overrideAccess: true,
        })
        const taken = found.docs.map((d) => (d as { slug?: string }).slug ?? '')
        return uniqueSlug(base, taken)
      },
    ],
  },
})
