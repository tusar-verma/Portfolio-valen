/** Global `hall` (Sala principal): fondo, escena, bichito, museo 3D (`museum`, P5.T3) y `layoutVersion` (A-44'). */

import type { GlobalConfig } from 'payload'

import { anyone, authenticated } from '@/access/authenticated'
import { mascotSpotsField } from '@/fields/mascotSpots'
import { sceneField } from '@/fields/scene'
import { bumpHallVersionOnMuseum, validateMuseumField } from '@/hooks/museum/museum'
import { revalidateGlobal } from '@/hooks/revalidate/revalidate'

export const Hall: GlobalConfig = {
  slug: 'hall',
  label: 'Sala principal',
  admin: { group: 'Ajustes' },
  access: { read: anyone, update: authenticated },
  hooks: {
    beforeChange: [bumpHallVersionOnMuseum],
    afterChange: [revalidateGlobal('hall')],
  },
  fields: [
    {
      name: 'background',
      type: 'relationship',
      relationTo: 'visual-objects',
      label: 'Fondo',
      filterOptions: { category: { equals: 'background' } },
    },
    sceneField,
    mascotSpotsField,
    {
      // ADR-0006, spec museum-graph.md: el museo como grafo de piezas (R-19…R-34)
      name: 'museum',
      type: 'json',
      label: 'Museo 3D',
      validate: validateMuseumField,
      admin: {
        description:
          'Plano del museo. Se edita con el editor de plano (modo edición); acá solo para casos excepcionales.',
      },
    },
    { name: 'mascotEnabled', type: 'checkbox', label: 'Bichito habilitado', defaultValue: true },
    {
      // A-44'
      name: 'layoutVersion',
      type: 'number',
      label: 'Versión del layout',
      defaultValue: 0,
      admin: { readOnly: true },
    },
  ],
}
