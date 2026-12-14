import type { CollectionConfig } from 'payload'

import { anyone, authenticated } from '@/access/authenticated'
import { assertAudio } from '@/hooks/audio/assertAudio'
import { revalidateAfterChange, revalidateAfterDelete } from '@/hooks/revalidate/revalidate'
import { ACCEPTED_AUDIO_TYPES } from '@/lib/upload-limits'

/**
 * Audio: los sonidos del bichito (mascot.md, D-11; resuelve la deuda UP-M6). Va aparte de `media`
 * para que `media` siga siendo solo de imágenes, con su procesamiento. Mismo almacenamiento (R2 con
 * `clientUploads`, o disco local sin R2); sin tamaños ni sharp.
 */
export const Audio: CollectionConfig = {
  slug: 'audio',
  labels: { singular: 'Sonido', plural: 'Sonidos' },
  admin: { group: 'Biblioteca', defaultColumns: ['filename', 'filesize', 'updatedAt'] },
  access: {
    read: anyone,
    create: authenticated,
    update: authenticated,
    delete: authenticated,
  },
  hooks: {
    beforeOperation: [assertAudio],
    afterChange: [revalidateAfterChange('audio')],
    afterDelete: [revalidateAfterDelete('audio')],
  },
  upload: {
    staticDir: process.env.AUDIO_DIR || 'media/audio',
    mimeTypes: [...ACCEPTED_AUDIO_TYPES],
  },
  fields: [],
}
