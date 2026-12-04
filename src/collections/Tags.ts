/** Colección `tags` (Etiquetas): nombre y slug. Lectura pública. */

import type { CollectionConfig } from 'payload'

import { anyone, authenticated } from '@/access/authenticated'
import { slugField } from '@/fields/slug'
import { revalidateAfterChange, revalidateAfterDelete } from '@/hooks/revalidate/revalidate'

export const Tags: CollectionConfig = {
  slug: 'tags',
  labels: { singular: 'Etiqueta', plural: 'Etiquetas' },
  admin: { group: 'Biblioteca', useAsTitle: 'name', defaultColumns: ['name', 'slug'] },
  hooks: {
    afterChange: [revalidateAfterChange('tags')],
    afterDelete: [revalidateAfterDelete('tags')],
  },
  access: {
    read: anyone,
    create: authenticated,
    update: authenticated,
    delete: authenticated,
  },
  fields: [{ name: 'name', type: 'text', label: 'Nombre', required: true }, slugField('name')],
}
