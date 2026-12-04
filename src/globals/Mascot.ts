/** Global `mascot` (Bichito): objeto visual, frases y tiempos de aparición. */

import type { GlobalConfig } from 'payload'

import { anyone, authenticated } from '@/access/authenticated'
import { revalidateGlobal } from '@/hooks/revalidate/revalidate'

export const Mascot: GlobalConfig = {
  slug: 'mascot',
  label: 'Bichito',
  admin: { group: 'Ajustes' },
  access: { read: anyone, update: authenticated },
  hooks: { afterChange: [revalidateGlobal('mascot')] },
  fields: [
    {
      name: 'visual',
      type: 'relationship',
      relationTo: 'visual-objects',
      label: 'Objeto visual',
      filterOptions: { category: { equals: 'mascot' } },
    },
    {
      name: 'phrases',
      type: 'array',
      label: 'Frases',
      labels: { singular: 'Frase', plural: 'Frases' },
      fields: [{ name: 'text', type: 'text', label: 'Texto', required: true }],
    },
    { name: 'minDelay', type: 'number', label: 'Espera mínima (s)', min: 0, defaultValue: 20 },
    { name: 'maxDelay', type: 'number', label: 'Espera máxima (s)', min: 0, defaultValue: 60 },
    {
      name: 'chance',
      type: 'number',
      label: 'Probabilidad (0 a 1)',
      min: 0,
      max: 1,
      defaultValue: 0.5,
    },
    { name: 'enabled', type: 'checkbox', label: 'Habilitado', defaultValue: true },
  ],
}
