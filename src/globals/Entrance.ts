/** Global `entrance` (Entrada): escena de la fachada y lugares del bichito. Lectura pública, edición con sesión. */

import type { GlobalConfig } from 'payload'

import { anyone, authenticated } from '@/access/authenticated'
import { mascotSpotsField } from '@/fields/mascotSpots'
import { sceneField } from '@/fields/scene'
import { revalidateGlobal } from '@/hooks/revalidate/revalidate'

export const Entrance: GlobalConfig = {
  slug: 'entrance',
  label: 'Entrada',
  admin: { group: 'Ajustes' },
  access: { read: anyone, update: authenticated },
  hooks: { afterChange: [revalidateGlobal('entrance')] },
  fields: [
    sceneField,
    mascotSpotsField,
    { name: 'mascotEnabled', type: 'checkbox', label: 'Bichito habilitado', defaultValue: true },
  ],
}
