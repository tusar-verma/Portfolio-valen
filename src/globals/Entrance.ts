/** Global `entrance` (Entrada): escena de la fachada y lugares del bichito. Lectura pública, edición con sesión. */

import type { GlobalConfig } from 'payload'

import { anyone, authenticated } from '@/access/authenticated'
import { mascotSpotsField } from '@/fields/mascotSpots'
import { sceneField } from '@/fields/scene'
import { bumpEntranceVersion } from '@/hooks/entrance/entrance'
import { revalidateGlobal } from '@/hooks/revalidate/revalidate'

export const Entrance: GlobalConfig = {
  slug: 'entrance',
  label: 'Entrada',
  admin: {
    group: 'Ajustes',
    components: {
      elements: {
        // entrance-editor.md, "Entrar y salir": abre el editor de la escena en `/`
        beforeDocumentControls: [
          '/components/admin/EditInMuseum/EditInMuseum#EditEntranceInMuseum',
        ],
      },
    },
  },
  access: { read: anyone, update: authenticated },
  hooks: { beforeChange: [bumpEntranceVersion], afterChange: [revalidateGlobal('entrance')] },
  fields: [
    sceneField,
    mascotSpotsField,
    { name: 'mascotEnabled', type: 'checkbox', label: 'Bichito habilitado', defaultValue: true },
    {
      // A-44' (P5.T10): compare-and-swap de `saveEntranceScene`
      name: 'layoutVersion',
      type: 'number',
      label: 'Versión de la escena',
      defaultValue: 0,
      admin: { readOnly: true },
    },
  ],
}
