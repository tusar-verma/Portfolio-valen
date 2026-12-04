import type { GlobalConfig } from 'payload'

import { anyone, authenticated } from '@/access/authenticated'
import { hallPlacementField } from '@/fields/placement'

export const Storage: GlobalConfig = {
  slug: 'storage',
  label: 'Depósito',
  admin: { group: 'Ajustes' },
  access: { read: anyone, update: authenticated },
  fields: [
    { name: 'enabled', type: 'checkbox', label: 'Habilitado', defaultValue: false },
    {
      name: 'door',
      type: 'relationship',
      relationTo: 'visual-objects',
      label: 'Puerta',
      filterOptions: { category: { equals: 'door' } },
    },
    hallPlacementField,
  ],
}
