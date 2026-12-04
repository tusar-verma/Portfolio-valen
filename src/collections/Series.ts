import type { CollectionConfig } from 'payload'

import { authenticated } from '@/access/authenticated'
import { DEFAULT_CONTENT_STATUS } from '@/domain/lifecycle'
import { slugField } from '@/fields/slug'

/** Series de obras. El orden del array `works` es el orden de la serie (R-07). */
export const Series: CollectionConfig = {
  slug: 'series',
  labels: { singular: 'Serie', plural: 'Series' },
  admin: {
    group: 'Museo',
    useAsTitle: 'title',
    defaultColumns: ['title', 'status', 'updatedAt'],
  },
  access: {
    read: authenticated,
    create: authenticated,
    update: authenticated,
    delete: authenticated,
  },
  fields: [
    { name: 'title', type: 'text', label: 'Título', required: true },
    slugField('title'),
    {
      name: 'status',
      type: 'select',
      label: 'Estado',
      required: true,
      defaultValue: DEFAULT_CONTENT_STATUS,
      index: true,
      options: [
        { label: 'Borrador', value: 'draft' },
        { label: 'Publicada', value: 'published' },
        { label: 'Archivada', value: 'archived' },
      ],
      admin: { position: 'sidebar' },
    },
    {
      name: 'works',
      type: 'relationship',
      relationTo: 'works',
      hasMany: true,
      label: 'Obras',
      admin: { description: 'El orden de esta lista es el orden de la serie.' },
    },
    { name: 'shortDescription', type: 'textarea', label: 'Descripción corta' },
    { name: 'description', type: 'richText', label: 'Descripción' },
    { name: 'cover', type: 'upload', relationTo: 'media', label: 'Portada' },
  ],
}
