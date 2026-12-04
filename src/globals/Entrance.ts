import type { GlobalConfig } from 'payload'

import { anyone, authenticated } from '@/access/authenticated'
import { mascotSpotsField } from '@/fields/mascotSpots'
import { sceneField } from '@/fields/scene'

export const Entrance: GlobalConfig = {
  slug: 'entrance',
  label: 'Entrada',
  admin: { group: 'Ajustes' },
  access: { read: anyone, update: authenticated },
  fields: [
    sceneField,
    mascotSpotsField,
    { name: 'mascotEnabled', type: 'checkbox', label: 'Bichito habilitado', defaultValue: true },
  ],
}
