/** Global `storage` (Depósito): si está habilitado, su puerta y ubicación. */

import type { GlobalConfig } from 'payload'

import { anyone, authenticated } from '@/access/authenticated'
import { hallPlacementField } from '@/fields/placement'
import { revalidateGlobal } from '@/hooks/revalidate/revalidate'

export const Storage: GlobalConfig = {
  slug: 'storage',
  label: 'Depósito',
  admin: { group: 'Ajustes' },
  access: { read: anyone, update: authenticated },
  hooks: { afterChange: [revalidateGlobal('storage')] },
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
